-- Who works at FoN, which events they may open, and what they may do there.
-- The rules are the same as accessFor in src/data/settings.ts. A test compares the two.

create schema if not exists private;
revoke all on schema private from public;

create type public.access_right as enum ('read', 'edit', 'approve', 'share', 'finance');

/* ---------- Tables ---------- */

-- The company, and every event. Work, files and rights always belong to one of them.
create table public.scopes (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null check (btrim(name) <> ''),
  kind text not null default 'event' check (kind in ('company', 'event')),
  archived boolean not null default false
);
create unique index one_company on public.scopes (kind) where kind = 'company';

-- One record for one person. The sign-in is joined to it, never the other way round.
create table public.people (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  name text not null check (btrim(name) <> ''),
  title text not null default '',
  is_admin boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index one_person_per_email on public.people (email);

create table public.presets (id text primary key, label text not null);
create table public.portal_functions (name text primary key, module text not null, area text not null);
create table public.preset_rights (
  preset_id text not null references public.presets (id),
  function_name text not null references public.portal_functions (name) on update cascade,
  "right" public.access_right not null,
  primary key (preset_id, function_name, "right")
);

-- A person can have one role in Lisbon and another in Club Takeover.
create table public.memberships (
  person_id uuid not null references public.people (id) on delete cascade,
  scope_id text not null references public.scopes (id) on delete cascade,
  preset_id text not null references public.presets (id),
  primary key (person_id, scope_id)
);
create index memberships_by_scope on public.memberships (scope_id);

-- An exception for one person, or for a role in one event.
create table public.grants (
  id bigint generated always as identity primary key,
  scope_id text not null references public.scopes (id) on delete cascade,
  person_id uuid references public.people (id) on delete cascade,
  preset_id text references public.presets (id),
  function_name text not null references public.portal_functions (name) on update cascade,
  "right" public.access_right not null,
  allowed boolean not null,
  check (num_nonnulls(person_id, preset_id) = 1),
  unique nulls not distinct (scope_id, person_id, preset_id, function_name, "right")
);
create index grants_by_person on public.grants (person_id);

-- What changed in rights, when, and by whom. Nobody can write or remove a line through the API.
create table public.access_changes (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_user uuid,
  table_name text not null,
  action text not null,
  before jsonb,
  after jsonb
);

/* ---------- Rules ---------- */

-- The active person who is signed in now. Empty for everybody else.
create function private.me() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.people p where p.user_id = (select auth.uid()) and p.active
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.people p where p.id = private.me() and p.is_admin)
$$;

-- Person first, then the role in that event, then the preset. Nothing works without Read.
create function private.person_has_right(person uuid, scope text, fn text, wanted public.access_right) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  who public.people;
  preset text;
  answer boolean;
begin
  select * into who from public.people p where p.id = person;
  if who.id is null or not who.active then return false; end if;
  if not exists (select 1 from public.scopes s where s.id = scope)
    or not exists (select 1 from public.portal_functions f where f.name = fn) then return false; end if;
  if who.is_admin then return true; end if;
  select m.preset_id into preset from public.memberships m where m.person_id = person and m.scope_id = scope;
  if preset is null then return false; end if;
  if preset = 'full' then return true; end if;
  if wanted <> 'read' and not private.person_has_right(person, scope, fn, 'read') then return false; end if;
  select g.allowed into answer from public.grants g
    where g.scope_id = scope and g.person_id = person and g.function_name = fn and g."right" = wanted;
  if answer is not null then return answer; end if;
  select g.allowed into answer from public.grants g
    where g.scope_id = scope and g.preset_id = preset and g.function_name = fn and g."right" = wanted;
  if answer is not null then return answer; end if;
  return exists (select 1 from public.preset_rights r
    where r.preset_id = preset and r.function_name = fn and r."right" = wanted);
end $$;

-- Every later table asks this one question in its policies.
create function private.has_right(scope text, fn text, wanted public.access_right) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.person_has_right(private.me(), scope, fn, wanted)
$$;

create function private.can_open(scope text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or exists (
    select 1 from public.memberships m where m.person_id = private.me() and m.scope_id = scope)
$$;

-- Everything the signed-in person may do, for menus and buttons. The tables still check for themselves.
create function public.my_access() returns table (scope_id text, function_name text, "right" public.access_right)
language sql stable security invoker set search_path = '' as $$
  select s.id, f.name, r.r
  from public.scopes s cross join public.portal_functions f
  cross join unnest(enum_range(null::public.access_right)) as r(r)
  where private.has_right(s.id, f.name, r.r)
$$;

/* ---------- Sign-in ---------- */

-- Only an email that was confirmed joins a sign-in to a person. An unknown email gets nothing.
create function private.join_sign_in() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null then
    update public.people p set user_id = new.id where p.email = lower(new.email) and p.user_id is null
      and not exists (select 1 from public.people q where q.user_id = new.id);
  end if;
  return new;
end $$;
create trigger join_sign_in after insert or update of email_confirmed_at, email on auth.users
  for each row execute function private.join_sign_in();

-- The same when somebody signed in before they were added.
create function private.join_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null then
    select u.id into new.user_id from auth.users u
      where lower(u.email) = new.email and u.email_confirmed_at is not null
        and not exists (select 1 from public.people p where p.user_id = u.id);
  end if;
  return new;
end $$;
create trigger join_person before insert on public.people for each row execute function private.join_person();

/* ---------- Safety ---------- */

create function private.keep_an_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Two administrators removing each other at the same moment wait for one another here.
  perform pg_advisory_xact_lock(hashtext('fon keep an admin'));
  if not exists (select 1 from public.people p where p.is_admin and p.active) then
    raise exception 'At least one active administrator has to stay.' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create trigger keep_an_admin_update after update of is_admin, active on public.people
  for each row when (old.is_admin and old.active and not (new.is_admin and new.active)) execute function private.keep_an_admin();
create trigger keep_an_admin_delete after delete on public.people
  for each row when (old.is_admin and old.active) execute function private.keep_an_admin();

create function private.note_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.access_changes (by_user, table_name, action, before, after)
  values (auth.uid(), tg_table_name, lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
create trigger note_people after insert or update or delete on public.people for each row execute function private.note_change();
create trigger note_memberships after insert or update or delete on public.memberships for each row execute function private.note_change();
create trigger note_grants after insert or update or delete on public.grants for each row execute function private.note_change();
create trigger note_preset_rights after insert or update or delete on public.preset_rights for each row execute function private.note_change();

/* ---------- Who may use the API ---------- */

alter table public.scopes enable row level security;
alter table public.people enable row level security;
alter table public.presets enable row level security;
alter table public.portal_functions enable row level security;
alter table public.preset_rights enable row level security;
alter table public.memberships enable row level security;
alter table public.grants enable row level security;
alter table public.access_changes enable row level security;

-- Supabase may give new tables to everybody, so take that back first and name what is allowed.
revoke all on public.scopes, public.people, public.presets, public.portal_functions, public.preset_rights,
  public.memberships, public.grants, public.access_changes from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.my_access() from public, anon;

grant usage on schema private to authenticated;
grant execute on function private.me(), private.is_admin(), private.can_open(text),
  private.has_right(text, text, public.access_right) to authenticated;
grant execute on function public.my_access() to authenticated;
grant select on public.presets, public.portal_functions, public.preset_rights, public.access_changes to authenticated;
grant select, insert, update, delete on public.memberships, public.grants, public.scopes to authenticated;
grant select, delete on public.people to authenticated;
-- The sign-in of a person is joined by the database only.
grant insert (email, name, title, is_admin, active), update (email, name, title, is_admin, active) on public.people to authenticated;

create policy "signed-in staff read the lists" on public.presets for select to authenticated using ((select private.me()) is not null);
create policy "signed-in staff read the lists" on public.portal_functions for select to authenticated using ((select private.me()) is not null);
create policy "signed-in staff read the lists" on public.preset_rights for select to authenticated using ((select private.me()) is not null);

create policy "open your events" on public.scopes for select to authenticated using (private.can_open(id));
create policy "admins add events" on public.scopes for insert to authenticated with check ((select private.is_admin()));
create policy "admins change events" on public.scopes for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins remove events" on public.scopes for delete to authenticated using ((select private.is_admin()));

create policy "see yourself, admins see all" on public.people for select to authenticated using (id = (select private.me()) or (select private.is_admin()));
create policy "admins add people" on public.people for insert to authenticated with check ((select private.is_admin()));
create policy "admins change people" on public.people for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins remove people" on public.people for delete to authenticated using ((select private.is_admin()));

create policy "see your own, admins see all" on public.memberships for select to authenticated using (person_id = (select private.me()) or (select private.is_admin()));
create policy "admins add memberships" on public.memberships for insert to authenticated with check ((select private.is_admin()));
create policy "admins change memberships" on public.memberships for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins remove memberships" on public.memberships for delete to authenticated using ((select private.is_admin()));

create policy "admins manage exceptions" on public.grants for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "admins read the history" on public.access_changes for select to authenticated using ((select private.is_admin()));

/* ---------- The lists of the portal ---------- */

insert into public.scopes (id, name, kind) values ('company', 'Company', 'company');
insert into public.presets (id, label) values ('full', 'Full access'), ('creative', 'Creative'), ('local-hero', 'Local Hero');
insert into public.portal_functions (name, module, area) values
  ('Creative production', 'Creative & Content', 'Overview'),
  ('Episode DNA', 'Creative & Content', 'Planning'),
  ('Reference bank', 'Creative & Content', 'Planning'),
  ('Moodboard', 'Creative & Content', 'Planning'),
  ('Media & assets', 'Creative & Content', 'Operations'),
  ('Hosted guide', 'Creative & Content', 'Operations'),
  ('Creative direction', 'Creative & Content', 'Review'),
  ('Creative learning', 'Creative & Content', 'Reporting'),
  ('Performance', 'Marketing & CRM', 'Overview'),
  ('Customer journey', 'Marketing & CRM', 'Planning'),
  ('Campaign drafts', 'Marketing & CRM', 'Planning'),
  ('Audience CRM', 'Marketing & CRM', 'Operations'),
  ('Automated journeys', 'Marketing & CRM', 'Operations'),
  ('Posts & calendar', 'Marketing & CRM', 'Operations'),
  ('Promoter & creator links', 'Marketing & CRM', 'Operations'),
  ('Customer service', 'Marketing & CRM', 'Operations'),
  ('PR workspace', 'Marketing & CRM', 'Operations'),
  ('Website CMS', 'Marketing & CRM', 'Operations'),
  ('Ads & decisions', 'Marketing & CRM', 'Review'),
  ('Attribution', 'Marketing & CRM', 'Reporting'),
  ('Ticket sales', 'Marketing & CRM', 'Reporting'),
  ('Bookings', 'Artists', 'Overview'),
  ('Offers', 'Artists', 'Planning'),
  ('Advancing', 'Artists', 'Operations'),
  ('Visual production / LIVUALS', 'Artists', 'Operations'),
  ('Artist approvals', 'Artists', 'Review'),
  ('Production overview', 'Production', 'Overview'),
  ('Stage scheduling', 'Production', 'Planning'),
  ('Accreditation planning', 'Production', 'Planning'),
  ('Show day', 'Production', 'Operations'),
  ('Vendors & venue', 'Production', 'Operations'),
  ('Readiness & documents', 'Production', 'Review'),
  ('Sponsor pipeline', 'Commercial & Partners', 'Overview'),
  ('Sponsorship proposals', 'Commercial & Partners', 'Planning'),
  ('Partners & Local Heroes', 'Commercial & Partners', 'Operations'),
  ('Forms, consent & access', 'Commercial & Partners', 'Operations'),
  ('Sponsorship fulfilment', 'Commercial & Partners', 'Review'),
  ('Budgets, cash & settlements', 'Finance', 'Operations'),
  ('Catalog, stock & orders', 'Merchandise', 'Operations'),
  ('People & organisation', 'People', 'Overview'),
  ('Crew & freelancers', 'People', 'Planning'),
  ('My profile', 'People', 'Operations'),
  ('Contracts & onboarding', 'People', 'Operations'),
  ('AI employees', 'Intelligence', 'Operations'),
  ('Integrations', 'Intelligence', 'Operations'),
  ('Dashboards & reporting', 'Intelligence', 'Reporting'),
  ('Purchases', 'Procurement', 'Operations'),
  ('Asset Library', 'Asset Library', 'Overview'),
  ('Media Library', 'Media Library', 'Overview');

-- "Full access" needs no lines here: it opens everything in its event.
insert into public.preset_rights (preset_id, function_name, "right")
select 'creative', name, r::public.access_right from public.portal_functions cross join unnest(array['read', 'edit']) r
  where module in ('Creative & Content', 'Asset Library', 'Media Library')
union all select 'creative', name, 'read' from public.portal_functions
  where module in ('Marketing & CRM', 'Artists', 'Production') or name = 'AI employees'
union all select 'local-hero', name, 'read' from public.portal_functions
  where name in ('Partners & Local Heroes', 'Stage scheduling', 'Readiness & documents');
