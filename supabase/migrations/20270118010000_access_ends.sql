-- Access to an event can have a last day. After it, that event is closed for the person at once, and their other events stay as they are.
-- Nothing has to run for this: every question about rights looks only at the places that are open today. What they did, and the line itself, stay.

alter table public.memberships add column ends_on date;
create view private.open_memberships as
  select m.person_id, m.scope_id, m.preset_id from public.memberships m where m.ends_on is null or m.ends_on >= private.today();
revoke all on private.open_memberships from public, anon, authenticated;

-- Somebody whose every place has ended is out, as if switched off. Somebody new, who has no place yet, is not.
create function private.is_over(person uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m where m.person_id = person) and not exists (select 1 from private.open_memberships m where m.person_id = person)
    and not exists (select 1 from public.people p where p.id = person and p.is_admin)
$$;

-- Small changes in functions. Each has to fit exactly, or nothing is changed.
create function pg_temp.change(fn regprocedure, old text, new text) returns void language plpgsql as $$
declare def text := pg_get_functiondef(fn);
begin
  if array_length(string_to_array(def, old), 1) is distinct from 2 then raise exception '% does not have this once: %', fn, old; end if;
  execute replace(def, old, new);
end $$;
select pg_temp.change(fn, 'public.memberships m', 'private.open_memberships m') from unnest(array['private.person_has_right(uuid, text, text, public.access_right)', 'private.can_open(text)', 'private.runs_event(text)',
  'private.person_can_open(uuid, text)', 'private.is_staff_in(text)', 'public.my_grants()', 'public.send_message(uuid, text, text, uuid, text, text[])']::regprocedure[]) fn;
select pg_temp.change('private.me()', 'and p.active', 'and p.active and not private.is_over(p.id)');
select pg_temp.change('public.agent_of(text)', 'where p.active and', 'where p.active and not private.is_over(p.id) and');
select pg_temp.change('public.colleagues()', 'where p.active and', 'where p.active and not private.is_over(p.id) and');
alter policy "see your own, admins see all" on public.memberships using ((select private.is_admin()) or (person_id = (select private.me()) and (ends_on is null or ends_on >= (select private.today()))));

-- As before, and `ends` is the last day in a place, as {"event": "2027-06-30"}. What is missing in it has no end.
drop function public.save_person(uuid, text, text, text, text, boolean, boolean, jsonb, integer);
create function public.save_person(target uuid, new_email text, new_name text, new_title text, new_team text, new_admin boolean, new_active boolean, places jsonb, seen_version integer, ends jsonb default '{}')
returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  mail text := lower(btrim(new_email));
  old public.people;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not private.is_admin() then raise exception 'Only administrators can add people and change their access.' using errcode = 'PT403'; end if;
  perform pg_advisory_xact_lock(hashtext('fon people'));
  select * into old from public.people p where p.id = target for update;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this person.' using errcode = 'PT409'; end if;
  if target = who and not (new_admin and new_active) then
    raise exception 'You cannot take away your own administrator access. Ask another administrator.' using errcode = 'PT422';
  end if;
  if old.user_id is not null and old.email <> mail then
    raise exception 'This person already signs in with %, so the email cannot change here.', old.email using errcode = 'PT422';
  end if;
  if exists (select 1 from public.people p where p.email = mail and p.id <> target) then
    raise exception 'Another person already has this email.' using errcode = 'PT422';
  end if;
  if old.id is null then
    insert into public.people (id, email, name, title, team, is_admin, active) values (target, mail, btrim(new_name), btrim(new_title), new_team, new_admin, new_active);
  else
    update public.people p set email = mail, name = btrim(new_name), title = btrim(new_title), team = new_team, is_admin = new_admin, active = new_active, version = p.version + 1 where p.id = target;
  end if;
  -- A day that was saved before may have passed. A new one may not, because nobody can have worked until a day that is over.
  if exists (select 1 from jsonb_each_text(ends) e where places ? e.key and e.value is not null and e.value::date < private.today()
    and not exists (select 1 from public.memberships m where m.person_id = target and m.scope_id = e.key and m.ends_on = e.value::date)) then
    raise exception 'This last day has passed. Choose today or later, or take the role away.' using errcode = 'PT422';
  end if;
  -- Only what is different is written, so the history shows real changes.
  delete from public.memberships m where m.person_id = target and not places ? m.scope_id;
  insert into public.memberships as m (person_id, scope_id, preset_id, ends_on) select target, x.key, x.value, (ends ->> x.key)::date from jsonb_each_text(places) x
    on conflict (person_id, scope_id) do update set preset_id = excluded.preset_id, ends_on = excluded.ends_on where (m.preset_id, m.ends_on) is distinct from (excluded.preset_id, excluded.ends_on);
  return seen_version + 1;
end $$;

revoke all on all functions in schema private from public;
grant execute on function private.today() to authenticated;
revoke all on function public.save_person(uuid, text, text, text, text, boolean, boolean, jsonb, integer, jsonb) from public, anon;
grant execute on function public.save_person(uuid, text, text, text, text, boolean, boolean, jsonb, integer, jsonb) to authenticated;
