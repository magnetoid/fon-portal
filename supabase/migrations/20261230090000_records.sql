-- Settings, company knowledge and suggested changes to it. Later groups of records add their kinds here.
-- Samples never come here, and a built-in team or email comes only after somebody changed it.
create table public.records (
  kind text not null check (kind in ('defaults', 'team', 'email-rule', 'connection', 'knowledge', 'suggestion')),
  id text not null check (btrim(id) <> '' and length(id) <= 200),
  scope_id text not null references public.scopes (id),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 200000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null,
  primary key (kind, id)
);
create index records_by_scope on public.records (scope_id);

-- Staff of one event. What belongs to the company is for the staff of every event, but not for Local Heroes.
create function private.is_staff_in(scope text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (select 1 from public.memberships m
    where m.person_id = private.me() and m.preset_id in ('full', 'creative') and (m.scope_id = scope or scope = 'company'))
$$;

create function private.may_read_record(kind text, scope text, data jsonb, creator uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case kind
    when 'connection' then private.runs_event(scope)
    when 'suggestion' then private.runs_event(scope) or (creator = private.me() and private.is_staff_in(scope))
    when 'knowledge' then private.runs_event(scope) or (private.is_staff_in(scope) and data ->> 'access' <> 'admin' and data ->> 'rights' <> 'hold')
    else private.is_staff_in('company')
  end, false)
$$;

-- The only way to write a record. Those who run a place change what belongs to it. All its staff may suggest.
create function public.save_record(record_kind text, record_id text, record_scope text, new_data jsonb, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.records;
  saved public.records;
  fact public.records;
  next_data jsonb := new_data;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon record ' || record_kind || ' ' || record_id));
  if not exists (select 1 from public.scopes s where s.id = record_scope) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
  select * into old from public.records r where r.kind = record_kind and r.id = record_id for update;
  if old.id is null and record_kind = 'suggestion' then
    if not private.is_staff_in(record_scope) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  elsif old.id is null and record_kind = 'knowledge' and jsonb_typeof(new_data -> 'released') = 'null' then
    -- Staff may write a draft. Somebody who runs the place releases it.
    if not private.is_staff_in(record_scope) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  elsif not (private.runs_event(record_scope) and (old.id is null or private.runs_event(old.scope_id))) then
    raise exception 'Only administrators and people with full access here can change this.' using errcode = 'PT403';
  end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  if record_kind in ('defaults', 'team', 'email-rule') and record_scope <> 'company' then raise exception 'This belongs to the company.' using errcode = 'PT422'; end if;
  -- The place is part of the name of a connection, so nobody can fill in the one of another event.
  if record_kind = 'connection' and not starts_with(record_id, record_scope || '|') then raise exception 'This connection belongs to another event.' using errcode = 'PT422'; end if;

  if record_kind = 'suggestion' and old.id is null then
    if coalesce(new_data ->> 'state', '') <> 'waiting' then raise exception 'A new suggestion waits for a decision first.' using errcode = 'PT422'; end if;
    if coalesce(new_data ->> 'recordId', '') <> '' then
      select * into fact from public.records r where r.kind = 'knowledge' and r.id = new_data ->> 'recordId';
      if fact.id is null then raise exception 'The record it is about is not saved yet.' using errcode = 'PT424'; end if;
      if fact.scope_id <> record_scope or not private.may_read_record('knowledge', fact.scope_id, fact.data, fact.created_by) then
        raise exception 'You cannot suggest a change to this record.' using errcode = 'PT403';
      end if;
    end if;
    next_data := new_data || '{"decided": null}'::jsonb;
  elsif record_kind = 'suggestion' then
    if old.scope_id <> record_scope then raise exception 'A suggestion cannot move to another event.' using errcode = 'PT422'; end if;
    if old.data ->> 'state' in ('approved', 'rejected') then raise exception 'This was already decided.' using errcode = 'PT422'; end if;
    -- Only the decision changes. What was suggested stays as it was written.
    next_data := old.data || jsonb_build_object('state', new_data -> 'state', 'until', new_data -> 'until', 'reason', new_data -> 'reason');
    if new_data ->> 'state' in ('approved', 'rejected') then
      next_data := next_data || jsonb_build_object('decided', jsonb_build_object('by', who, 'at', now()));
    end if;
    if new_data ->> 'state' = 'approved' then
      select * into fact from public.records r where r.kind = 'knowledge' and r.id = new_data ->> 'recordId' for share;
      if fact.id is null or fact.scope_id <> record_scope or (old.data ->> 'recordId' <> '' and old.data ->> 'recordId' <> fact.id)
        or fact.data -> 'released' ->> 'text' is distinct from new_data ->> 'text' then
        raise exception 'The approved wording is not in company knowledge, so the suggestion is still open.' using errcode = 'PT422';
      end if;
      next_data := next_data || jsonb_build_object('recordId', new_data -> 'recordId', 'text', new_data -> 'text');
    end if;
  end if;

  insert into public.records as r (kind, id, scope_id, data, version, created_by, updated_by)
    values (record_kind, record_id, record_scope, next_data, seen_version + 1, who, who)
    on conflict (kind, id) do update set scope_id = excluded.scope_id, data = excluded.data, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by
    returning * into saved;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after)
    values (who, record_scope, record_kind, record_id, case when old.id is not null then to_jsonb(old) end, to_jsonb(saved));
  return saved.version;
end $$;

-- What people report from a screen. Only its writer and those who run the company see it, because a picture can show anything.
create table public.feedback (
  id uuid primary key,
  kind text not null check (kind in ('problem', 'idea')),
  text text not null check (btrim(text) <> '' and length(text) <= 10000),
  context jsonb not null check (jsonb_typeof(context) = 'object' and length(context::text) < 200000),
  -- A JPEG. The web servers in front take no more than 1 MB at once.
  picture bytea check (length(picture) <= 720000 and substring(picture from 1 for 3) = '\xffd8ff'::bytea),
  has_picture boolean generated always as (picture is not null) stored,
  done boolean not null default false,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null
);

-- A new report, or whether an old one is done. The words never change.
create function public.save_feedback(feedback_id uuid, feedback_kind text, feedback_text text, new_context jsonb, is_done boolean, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.feedback;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon feedback ' || feedback_id));
  select * into old from public.feedback f where f.id = feedback_id for update;
  if old.id is not null and not private.runs_event('company') then
    raise exception 'Only administrators and people with full access to the company can change this.' using errcode = 'PT403';
  end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  if old.id is null then
    -- The name comes from the sign-in, not from what the browser says.
    insert into public.feedback (id, kind, text, context, created_by)
      values (feedback_id, feedback_kind, feedback_text, new_context || jsonb_build_object('person', (select p.name from public.people p where p.id = who)), who);
  else
    update public.feedback f set done = is_done, version = f.version + 1 where f.id = feedback_id;
    insert into public.record_changes (person_id, scope_id, kind, record_id, before, after)
      values (who, 'company', 'feedback', feedback_id::text, jsonb_build_object('done', old.done), jsonb_build_object('done', is_done));
  end if;
  return seen_version + 1;
end $$;

create function public.add_feedback_picture(feedback_id uuid, picture_base64 text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.feedback;
  sent bytea;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select * into old from public.feedback f where f.id = feedback_id for update;
  if old.id is null then raise exception 'This feedback is not saved yet.' using errcode = 'PT424'; end if;
  if old.created_by is distinct from who then raise exception 'Only the person who wrote it can add a picture.' using errcode = 'PT403'; end if;
  sent := decode(picture_base64, 'base64');
  if old.picture is null then update public.feedback f set picture = sent where f.id = feedback_id;
  elsif old.picture <> sent then raise exception 'It already has a picture.' using errcode = 'PT422'; end if;
end $$;

-- Really gone, with its picture. Only who removed it, and when, stays in the history.
create function public.remove_feedback(feedback_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old public.feedback;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select * into old from public.feedback f where f.id = feedback_id for update;
  if old.id is null then return; end if;
  if not (private.runs_event('company') or coalesce(old.created_by = who, false)) then raise exception 'You cannot delete this feedback.' using errcode = 'PT403'; end if;
  delete from public.feedback f where f.id = feedback_id;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before)
    values (who, 'company', 'feedback', feedback_id::text, jsonb_build_object('created_by', old.created_by, 'created_at', old.created_at));
end $$;

alter table public.records enable row level security;
alter table public.feedback enable row level security;
revoke all on public.records, public.feedback from anon, authenticated;
revoke all on function private.is_staff_in(text), private.may_read_record(text, text, jsonb, uuid) from public;
revoke all on function public.save_record(text, text, text, jsonb, integer), public.save_feedback(uuid, text, text, jsonb, boolean, integer),
  public.add_feedback_picture(uuid, text), public.remove_feedback(uuid) from public, anon;
grant execute on function private.may_read_record(text, text, jsonb, uuid) to authenticated;
grant execute on function public.save_record(text, text, text, jsonb, integer), public.save_feedback(uuid, text, text, jsonb, boolean, integer),
  public.add_feedback_picture(uuid, text), public.remove_feedback(uuid) to authenticated;
grant select on public.records, public.feedback to authenticated;

create policy "see what your place may see" on public.records for select to authenticated using (private.may_read_record(kind, scope_id, data, created_by));
create policy "see your own, those who run the company see all" on public.feedback for select to authenticated
  using (created_by = (select private.me()) or (select private.runs_event('company')));
