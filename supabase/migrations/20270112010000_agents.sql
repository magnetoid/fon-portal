-- Agents and other AI tools work in the portal with a key that somebody made for them. They can do what that person can, and less:
-- they never approve, publish or share, and a key for reading changes nothing. Each change in the history carries the name of the key.
create table public.agent_keys (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id) on delete cascade,
  name text not null check (btrim(name) <> '' and length(name) <= 80),
  may_change boolean not null,
  -- Only the hash. The key itself is shown once, to the person who made it.
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  until timestamptz not null,
  made_at timestamptz not null default now(),
  used_at timestamptz,
  ended_at timestamptz
);
create index agent_keys_by_person on public.agent_keys (person_id);
alter table public.agent_keys enable row level security;
revoke all on public.agent_keys from public, anon, authenticated, fon_outside;
grant select (id, person_id, name, may_change, until, made_at, used_at, ended_at) on public.agent_keys to authenticated;
create policy "see your own keys, administrators all" on public.agent_keys for select to authenticated using (person_id = (select private.me()) or (select private.is_admin()));

-- The name of the key behind this request. Nothing when a person works in the portal.
create function private.agent() returns text language sql stable set search_path = '' as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'agent', '')
$$;
alter table public.record_changes add column agent text default private.agent();
-- Every table asks this one question, so an agent is stopped here for all of them.
create or replace function private.has_right(scope text, fn text, wanted public.access_right) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when private.agent() is null then true else wanted not in ('approve', 'share') end
    and private.person_has_right(private.me(), scope, fn, wanted)
$$;

create function public.make_agent_key(key_name text, changes boolean, days integer, hash text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  made uuid;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if private.agent() is not null then raise exception 'Only a person can make a key.' using errcode = 'PT403'; end if;
  -- What an agent reads goes to an AI service, so this belongs to whoever looks after the settings.
  if not private.runs_event('company') then raise exception 'Only administrators and people with full access to the company can make a key.' using errcode = 'PT403'; end if;
  if btrim(key_name) = '' or length(key_name) > 80 then raise exception 'Enter a name for the agent.' using errcode = 'PT422'; end if;
  if days not in (7, 30, 90, 365) or hash !~ '^[0-9a-f]{64}$' then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon agent keys ' || who));
  if (select count(*) from public.agent_keys k where k.person_id = who and k.ended_at is null and k.until > now()) >= 10 then raise exception 'You have 10 keys already. Stop one you no longer use.' using errcode = 'PT422'; end if;
  insert into public.agent_keys (person_id, name, may_change, key_hash, until) values (who, btrim(key_name), changes, hash, now() + make_interval(days => days)) returning id into made;
  insert into public.access_changes (by_user, table_name, action, after) values (auth.uid(), 'agent_keys', 'insert', (select to_jsonb(k) - 'key_hash' from public.agent_keys k where k.id = made));
  return made;
end $$;
-- Your own, and for administrators everybody's.
create function public.stop_agent_key(target uuid) returns void language plpgsql security definer set search_path = '' as $$
declare k public.agent_keys;
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select * into k from public.agent_keys x where x.id = target for update;
  if k.id is null or private.agent() is not null or not (k.person_id = private.me() or private.is_admin()) then raise exception 'You cannot stop this key.' using errcode = 'PT403'; end if;
  if k.ended_at is not null then return; end if;
  update public.agent_keys x set ended_at = now() where x.id = target;
  insert into public.access_changes (by_user, table_name, action, before) values (auth.uid(), 'agent_keys', 'delete', to_jsonb(k) - 'key_hash');
end $$;

-- Only for the server of the portal. Asked every time, so a stopped key and a person who is switched off are out at once.
create function public.agent_of(hash text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', k.name, 'mayChange', k.may_change, 'user', p.user_id, 'me', jsonb_build_object('id', p.id, 'name', p.name, 'title', p.title, 'isAdmin', p.is_admin))
  from public.agent_keys k join public.people p on p.id = k.person_id where k.key_hash = hash and k.ended_at is null and k.until > now() and p.active and p.user_id is not null
$$;
create function public.agent_enter(hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare found jsonb := public.agent_of(hash);
begin
  if found is null then raise exception 'This key does not work. It ended or was stopped.' using errcode = 'PT401'; end if;
  update public.agent_keys k set used_at = now() where k.key_hash = hash and (k.used_at is null or k.used_at < now() - interval '1 minute');
  return found - 'user';
end $$;
-- Runs before every request. When the server of the portal brings the key of an agent, the rest of the request is done as the person behind it,
-- only in the places below, and with a key for reading the database itself refuses every change.
create function public.begin_request() returns void language plpgsql as $$
declare
  hash text;
  k jsonb;
begin
  if current_user <> 'fon_outside' then return; end if;
  hash := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-agent-key';
  if hash is null then return; end if;
  k := public.agent_of(hash);
  if k is null then raise exception 'This key does not work. It ended or was stopped.' using errcode = 'PT401'; end if;
  if current_setting('request.path', true) not in ('/work', '/events', '/pages', '/page_comments', '/page_links', '/calendar_dates', '/rpc/colleagues', '/rpc/my_business',
    '/rpc/save_work', '/rpc/add_work_comment', '/rpc/save_page', '/rpc/save_date', '/rpc/save_business') then raise exception 'Agents cannot do this.' using errcode = 'PT403'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'aud', 'authenticated', 'sub', k ->> 'user', 'agent', k ->> 'name')::text, true);
  perform set_config('role', 'authenticated', true);
  if not (k ->> 'mayChange')::boolean then perform set_config('transaction_read_only', 'on', true); end if;
end $$;

-- As before, and now it says which agent did it.
create or replace function public.work_history(on_work text) returns table (id bigint, at timestamptz, who text, before jsonb, after jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.at, coalesce(p.name, '') || coalesce(' with ' || c.agent, ''), c.before, c.after
  from public.record_changes c left join public.people p on p.id = c.person_id
  where c.kind = 'work' and c.record_id = on_work and private.can_open(c.scope_id)
    and (c.before is null or private.can_open(c.before ->> 'scope_id'))
    and exists (select 1 from public.work w where w.id = on_work and private.can_open(w.scope_id))
  order by c.id desc limit 200
$$;

revoke all on all functions in schema private from public;
revoke all on function public.make_agent_key(text, boolean, integer, text), public.stop_agent_key(uuid), public.agent_of(text), public.agent_enter(text), public.begin_request() from public, anon, authenticated;
grant execute on function public.make_agent_key(text, boolean, integer, text), public.stop_agent_key(uuid) to authenticated;
grant execute on function public.agent_of(text), public.agent_enter(text) to fon_outside;
grant execute on function public.begin_request() to anon, authenticated, service_role, fon_outside;
