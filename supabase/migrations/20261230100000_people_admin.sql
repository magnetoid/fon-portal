-- Administrators manage people and rights from the portal. A person and their places change together or not at all.
alter table public.people add column team text not null default '' check (length(team) <= 200), add column version integer not null default 1;

-- `places` is the full list, as {"event": "role"}. What is missing in it is taken away.
create function public.save_person(target uuid, new_email text, new_name text, new_title text, new_team text, new_admin boolean, new_active boolean, places jsonb, seen_version integer)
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
  -- Only what is different is written, so the history shows real changes.
  delete from public.memberships m where m.person_id = target and not places ? m.scope_id;
  insert into public.memberships as m (person_id, scope_id, preset_id) select target, x.key, x.value from jsonb_each_text(places) x
    on conflict (person_id, scope_id) do update set preset_id = excluded.preset_id where m.preset_id <> excluded.preset_id;
  return seen_version + 1;
end $$;

-- Exceptions to the roles. Each change says what the administrator saw before it. If one of them is old, none is saved.
create function public.save_rights(changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c record;
  now_allowed boolean;
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not private.is_admin() then raise exception 'Only administrators can change rights.' using errcode = 'PT403'; end if;
  perform pg_advisory_xact_lock(hashtext('fon rights'));
  for c in select * from jsonb_to_recordset(changes) as x(scope text, person uuid, preset text, fn text, "right" public.access_right, was boolean, allowed boolean) loop
    if c.preset = 'full' then raise exception 'Full access always has every right.' using errcode = 'PT422'; end if;
    now_allowed := (select g.allowed from public.grants g where g.scope_id = c.scope and g.person_id is not distinct from c.person
      and g.preset_id is not distinct from c.preset and g.function_name = c.fn and g."right" = c."right");
    if now_allowed is distinct from c.was then raise exception 'Somebody else changed these rights.' using errcode = 'PT409'; end if;
    delete from public.grants g where c.allowed is null and g.scope_id = c.scope and g.person_id is not distinct from c.person
      and g.preset_id is not distinct from c.preset and g.function_name = c.fn and g."right" = c."right";
    if c.allowed is not null then
      insert into public.grants (scope_id, person_id, preset_id, function_name, "right", allowed) values (c.scope, c.person, c.preset, c.fn, c."right", c.allowed)
        on conflict (scope_id, person_id, preset_id, function_name, "right") do update set allowed = excluded.allowed;
    end if;
  end loop;
end $$;

-- The exceptions that count for the signed-in person. Administrators also get those of every role, to preview it.
create function public.my_grants() returns table (scope_id text, preset_id text, function_name text, "right" public.access_right, allowed boolean)
language sql stable security definer set search_path = '' as $$
  select g.scope_id, g.preset_id, g.function_name, g."right", g.allowed from public.grants g
  where g.person_id = private.me() or (g.preset_id is not null and (private.is_admin()
    or exists (select 1 from public.memberships m where m.person_id = private.me() and m.scope_id = g.scope_id and m.preset_id = g.preset_id)))
$$;

revoke all on function public.save_person(uuid, text, text, text, text, boolean, boolean, jsonb, integer), public.save_rights(jsonb), public.my_grants() from public, anon;
grant execute on function public.save_person(uuid, text, text, text, text, boolean, boolean, jsonb, integer), public.save_rights(jsonb), public.my_grants() to authenticated;
