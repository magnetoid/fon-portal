-- What the portal knows about an event. Its name and place among the scopes stay in public.scopes.
-- Drafts stay with the person who writes them, and sample events never come here.
create table public.events (
  scope_id text primary key references public.scopes (id) on delete cascade,
  code text not null unique check (code ~ '^S[0-9]{1,2}/E[0-9]{2}$'),
  details jsonb not null check (jsonb_typeof(details) = 'object' and length(details::text) < 200000),
  -- Goes up with every change, so that a second person cannot save over something they have not seen.
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null
);
-- Money is apart, because not everybody in an event may see it.
create table public.event_plans (
  scope_id text primary key references public.events (scope_id) on delete cascade,
  plan jsonb not null check (jsonb_typeof(plan) = 'object' and length(plan::text) < 200000)
);
-- Who changed which record, and what it was before. Nobody can write or remove a line through the API.
create table public.record_changes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  person_id uuid,
  scope_id text not null,
  kind text not null,
  record_id text not null,
  before jsonb,
  after jsonb
);
create index record_changes_by_record on public.record_changes (kind, record_id, id);

-- Administrators, and people with full access in this event.
create function private.runs_event(scope text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (
    select 1 from public.memberships m where m.person_id = private.me() and m.scope_id = scope and m.preset_id = 'full')
$$;

-- The only way to write an event. Name, details, plan and history change together or not at all.
create function public.save_event(event_id text, event_code text, event_name text, is_archived boolean, new_details jsonb, new_plan jsonb, seen_version integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  old_event public.events;
  old_scope public.scopes;
  old_plan jsonb;
  next_version integer;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  -- Two people who save the same event at the same moment wait for one another here.
  perform pg_advisory_xact_lock(hashtext('fon event ' || event_id));
  select * into old_scope from public.scopes s where s.id = event_id;
  if old_scope.id is null then
    if not private.is_admin() then raise exception 'Only an administrator can create an event.' using errcode = 'PT403'; end if;
  elsif old_scope.kind <> 'event' or not private.runs_event(event_id) then
    raise exception 'You cannot change this event.' using errcode = 'PT403';
  end if;
  select * into old_event from public.events e where e.scope_id = event_id;
  select p.plan into old_plan from public.event_plans p where p.scope_id = event_id;
  if coalesce(old_event.version, 0) <> seen_version then raise exception 'Somebody else changed this event.' using errcode = 'PT409'; end if;
  if old_event.code <> event_code then raise exception 'The ID of an event never changes.' using errcode = 'PT422'; end if;
  if exists (select 1 from public.events e where e.code = event_code and e.scope_id <> event_id) then
    raise exception '% already belongs to another event.', event_code using errcode = 'PT422';
  end if;
  next_version := seen_version + 1;
  insert into public.scopes (id, name, archived) values (event_id, event_name, is_archived)
    on conflict (id) do update set name = excluded.name, archived = excluded.archived;
  insert into public.events (scope_id, code, details, version, updated_by) values (event_id, event_code, new_details, next_version, who)
    on conflict (scope_id) do update set details = excluded.details, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by;
  insert into public.event_plans (scope_id, plan) values (event_id, new_plan)
    on conflict (scope_id) do update set plan = excluded.plan;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (who, event_id, 'event', event_id,
    case when old_event.scope_id is not null then jsonb_build_object('name', old_scope.name, 'archived', old_scope.archived, 'details', old_event.details, 'plan', old_plan) end,
    jsonb_build_object('name', event_name, 'archived', is_archived, 'details', new_details, 'plan', new_plan));
  return next_version;
end $$;

alter table public.events enable row level security;
alter table public.event_plans enable row level security;
alter table public.record_changes enable row level security;
revoke all on public.events, public.event_plans, public.record_changes from anon, authenticated;
revoke all on function private.runs_event(text) from public;
revoke all on function public.save_event(text, text, text, boolean, jsonb, jsonb, integer) from public, anon;
grant execute on function private.runs_event(text) to authenticated;
grant execute on function public.save_event(text, text, text, boolean, jsonb, jsonb, integer) to authenticated;
grant select on public.events, public.event_plans, public.record_changes to authenticated;

create policy "open your events" on public.events for select to authenticated using (private.can_open(scope_id));
create policy "see the money with the right to" on public.event_plans for select to authenticated
  using (private.has_right(scope_id, 'Budgets, cash & settlements', 'finance'));
create policy "those who run it read its history" on public.record_changes for select to authenticated using (private.runs_event(scope_id));
