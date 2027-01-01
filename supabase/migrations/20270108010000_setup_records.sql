-- Templates, the letterhead, links to design files, drafts of documents and ideas for events join the shared records.
alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check check (kind in ('defaults', 'team', 'email-rule', 'connection', 'knowledge', 'suggestion', 'template', 'letterhead', 'figma', 'document', 'idea'));
-- A template carries its earlier versions, and a draft its own copy of the logo.
alter table public.records drop constraint records_data_check;
alter table public.records add constraint records_data_check check (jsonb_typeof(data) = 'object' and length(data::text) < case when kind in ('template', 'letterhead', 'document') then 600000 else 200000 end);

create or replace function private.may_read_record(kind text, scope text, data jsonb, creator uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case kind
    when 'connection' then private.runs_event(scope)
    when 'suggestion' then private.runs_event(scope) or (creator = private.me() and private.is_staff_in(scope))
    -- Fees, pay and budgets stand in these, so colleagues do not see each other's.
    when 'document' then private.runs_event(scope) or (creator = private.me() and private.is_staff_in(scope))
    when 'idea' then private.runs_event(scope) or (creator = private.me() and private.is_staff_in(scope))
    when 'knowledge' then private.runs_event(scope) or (private.is_staff_in(scope) and data ->> 'access' <> 'admin' and data ->> 'rights' <> 'hold')
    when 'template' then private.is_staff_in(scope)
    else private.is_staff_in('company')
  end, false)
$$;

-- What one of these records may turn into. Who may write at all is decided in save_record.
create function private.check_setup(record_kind text, record_id text, record_scope text, old public.records, saved jsonb, who uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  was jsonb := coalesce(old.data -> 'past', '[]'::jsonb);
  past jsonb := coalesce(saved -> 'past', '[]'::jsonb);
  added integer := jsonb_array_length(past) - jsonb_array_length(was);
  p jsonb;
begin
  if record_kind in ('letterhead', 'figma', 'idea') and record_scope <> 'company' then raise exception 'This belongs to the company.' using errcode = 'PT422'; end if;
  if record_kind = 'letterhead' and record_id <> 'workspace' then raise exception 'There is one letterhead.' using errcode = 'PT422'; end if;
  if record_kind = 'document' and old.id is not null then
    if old.scope_id <> record_scope then raise exception 'A draft cannot move to another event.' using errcode = 'PT422'; end if;
    -- A draft keeps the wording and the letterhead it started with.
    if (old.data - array['title', 'values', 'version']) is distinct from (saved - array['title', 'values', 'version']) then
      raise exception 'A draft keeps the wording and letterhead it started with.' using errcode = 'PT422';
    end if;
  end if;
  if record_kind = 'template' then
    if added < 0 or exists (select 1 from jsonb_array_elements(was) with ordinality o(x, n) where past -> (o.n - 1)::integer is distinct from o.x) then
      raise exception 'Earlier versions of a template cannot change.' using errcode = 'PT422';
    end if;
    for p in select x from jsonb_array_elements(past) with ordinality o(x, n) where o.n > jsonb_array_length(was) loop
      if p ->> 'by' is distinct from who::text then raise exception 'This was written under another name.' using errcode = 'PT422'; end if;
    end loop;
    if old.id is not null then
      p := past -> jsonb_array_length(was);
      if added < 1 or (saved ->> 'version')::integer <> (old.data ->> 'version')::integer + added
        or p -> 'name' is distinct from old.data -> 'name' or p -> 'type' is distinct from old.data -> 'type' or p -> 'body' is distinct from old.data -> 'body' or p -> 'version' is distinct from old.data -> 'version'
        or coalesce(p -> 'signers', '[]'::jsonb) <> coalesce(old.data -> 'signers', '[]'::jsonb) then
        raise exception 'The version before has to stay readable.' using errcode = 'PT422';
      end if;
    end if;
  end if;
end $$;
revoke all on function private.check_setup(text, text, text, public.records, jsonb, uuid) from public;

-- As before, with the new kinds.
create or replace function public.save_record(record_kind text, record_id text, record_scope text, new_data jsonb, seen_version integer)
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
  elsif record_kind in ('document', 'idea') then
    -- Staff write their own. Those who run the place may work on all of them.
    if not private.is_staff_in(record_scope) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
    if old.id is not null and old.created_by is distinct from who and not private.runs_event(old.scope_id) then raise exception 'Only the person who made it and people with full access can change this.' using errcode = 'PT403'; end if;
  elsif not (private.runs_event(record_scope) and (old.id is null or private.runs_event(old.scope_id))) then
    raise exception 'Only administrators and people with full access here can change this.' using errcode = 'PT403';
  end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  if record_kind in ('defaults', 'team', 'email-rule') and record_scope <> 'company' then raise exception 'This belongs to the company.' using errcode = 'PT422'; end if;
  -- The place is part of the name of a connection, so nobody can fill in the one of another event.
  if record_kind = 'connection' and not starts_with(record_id, record_scope || '|') then raise exception 'This connection belongs to another event.' using errcode = 'PT422'; end if;

  perform private.check_setup(record_kind, record_id, record_scope, old, new_data, who);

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
