-- Services the portal is really connected to, and what it may show from Google.
-- The key of a service comes here sealed by the server of the portal. The database and its backups cannot open it.
create table public.service_connections (
  service text primary key check (service in ('google')),
  account text not null check (length(account) <= 300),
  sealed text not null check (length(sealed) <= 20000),
  added_by uuid references public.people (id) on delete set null,
  added_at timestamptz not null default now(),
  checked_at timestamptz,
  ok_at timestamptz,
  -- In words for people. Empty while it works.
  problem text not null default '' check (length(problem) <= 1000)
);
alter table public.service_connections enable row level security;
revoke all on public.service_connections from public, anon, authenticated, fon_outside;
grant select (service, account, added_by, added_at, checked_at, ok_at, problem) on public.service_connections to authenticated;
create policy "whoever looks after the settings" on public.service_connections for select to authenticated using ((select private.runs_event('company')));

-- Folders and files of Google that the portal shows, each to one event. Only names and links: the files themselves stay at Google.
create table public.google_places (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{10,200}$'),
  scope_id text not null references public.scopes (id),
  audience text not null check (audience in ('staff', 'finance', 'run')),
  name text not null check (length(name) <= 1000),
  files jsonb not null default '[]' check (jsonb_typeof(files) = 'array' and length(files::text) < 3000000),
  more boolean not null default false,
  tried_at timestamptz,
  listed_at timestamptz,
  problem text not null default '' check (length(problem) <= 1000),
  added_by uuid references public.people (id) on delete set null,
  added_at timestamptz not null default now()
);
create index google_places_by_file on public.google_places using gin (files jsonb_path_ops);
create function private.sees_google(place text, who text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.agent() is null and private.can_open(place) and case who
    when 'finance' then private.has_right(place, 'Budgets, cash & settlements', 'finance')
    when 'run' then private.runs_event(place)
    else true end
$$;
alter table public.google_places enable row level security;
revoke all on public.google_places from public, anon, authenticated, fon_outside;
grant select on public.google_places to authenticated;
create policy "open what is shown to you" on public.google_places for select to authenticated using (private.sees_google(scope_id, audience));

create function private.need_settings() returns void language plpgsql stable set search_path = '' as $$
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if private.agent() is not null or not private.runs_event('company') then raise exception 'Only administrators and people with full access to the company can change connections.' using errcode = 'PT403'; end if;
end $$;
create function public.save_connection(of_service text, new_account text, new_sealed text) returns void language plpgsql security definer set search_path = '' as $$
declare old public.service_connections;
begin
  perform private.need_settings();
  select * into old from public.service_connections c where c.service = of_service for update;
  insert into public.service_connections as c (service, account, sealed, added_by, checked_at, ok_at) values (of_service, new_account, new_sealed, private.me(), now(), now())
  on conflict (service) do update set account = excluded.account, sealed = excluded.sealed, added_by = excluded.added_by, added_at = now(), checked_at = now(), ok_at = now(), problem = '';
  -- Everything is read again with the new key.
  update public.google_places p set tried_at = null where of_service = 'google';
  insert into public.access_changes (by_user, table_name, action, before, after) values (auth.uid(), 'service_connections', case when old.service is null then 'insert' else 'update' end,
    case when old.service is not null then to_jsonb(old) - 'sealed' end, jsonb_build_object('service', of_service, 'account', new_account));
end $$;
-- Nothing from Google stays visible without the connection. Which folders were shown is kept for the next key.
create function public.remove_connection(of_service text) returns void language plpgsql security definer set search_path = '' as $$
declare old public.service_connections;
begin
  perform private.need_settings();
  delete from public.service_connections c where c.service = of_service returning * into old;
  if old.service is null then return; end if;
  update public.google_places p set files = '[]', more = false, tried_at = null, listed_at = null, problem = '' where of_service = 'google';
  insert into public.access_changes (by_user, table_name, action, before) values (auth.uid(), 'service_connections', 'delete', to_jsonb(old) - 'sealed');
end $$;
-- Still sealed. Staff need it because their visit is what refreshes the list.
create function public.connection_key(of_service text) returns text language sql stable security definer set search_path = '' as $$
  select c.sealed from public.service_connections c where c.service = of_service and private.me() is not null and private.agent() is null
$$;
create function public.note_connection(of_service text, new_problem text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.me() is null or private.agent() is not null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  update public.service_connections c set checked_at = now(), ok_at = case when new_problem = '' then now() else c.ok_at end, problem = left(new_problem, 1000) where c.service = of_service;
end $$;

-- Whoever shows a folder decides who sees it, so this is not for people who run one event only: the key may open more than their event.
create function public.save_google_place(place_id text, place text, new_audience text, new_name text) returns void language plpgsql security definer set search_path = '' as $$
declare old public.google_places;
begin
  perform private.need_settings();
  if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'This event does not exist.' using errcode = 'PT422'; end if;
  select * into old from public.google_places p where p.id = place_id for update;
  insert into public.google_places as p (id, scope_id, audience, name, added_by) values (place_id, place, new_audience, new_name, private.me())
  on conflict (id) do update set scope_id = excluded.scope_id, audience = excluded.audience, name = excluded.name;
  insert into public.access_changes (by_user, table_name, action, before, after) values (auth.uid(), 'google_places', case when old.id is null then 'insert' else 'update' end,
    case when old.id is not null then to_jsonb(old) - 'files' end, jsonb_build_object('id', place_id, 'scope_id', place, 'audience', new_audience, 'name', new_name));
end $$;
create function public.remove_google_place(place_id text) returns void language plpgsql security definer set search_path = '' as $$
declare old public.google_places;
begin
  perform private.need_settings();
  delete from public.google_places p where p.id = place_id returning * into old;
  if old.id is not null then insert into public.access_changes (by_user, table_name, action, before) values (auth.uid(), 'google_places', 'delete', to_jsonb(old) - 'files'); end if;
end $$;
-- One reader at a time. Everybody else sees the last list meanwhile.
create function public.claim_google_place(place_id text, at_once boolean) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.google_places p set tried_at = now() where p.id = place_id and private.sees_google(p.scope_id, p.audience)
    and (p.tried_at is null or p.tried_at < now() - case when at_once then interval '15 seconds' else interval '10 minutes' end);
  return found;
end $$;
-- A problem leaves the last list as it was. When Google no longer shows the folder to the portal, its list goes at once.
create function public.save_google_files(place_id text, new_name text, new_files jsonb, has_more boolean, new_problem text, is_gone boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.google_places p set
    problem = left(new_problem, 1000), name = case when new_problem = '' then new_name else p.name end, more = case when new_problem = '' then has_more else p.more and not is_gone end,
    files = case when is_gone then '[]' when new_problem = '' then new_files else p.files end, listed_at = case when new_problem = '' then now() else p.listed_at end
  where p.id = place_id and private.sees_google(p.scope_id, p.audience);
  if not found then raise exception 'You cannot open this folder.' using errcode = 'PT403'; end if;
end $$;

revoke all on all functions in schema private from public;
grant execute on function private.sees_google(text, text) to authenticated;
revoke all on function public.save_connection(text, text, text), public.remove_connection(text), public.connection_key(text), public.note_connection(text, text), public.save_google_place(text, text, text, text),
  public.remove_google_place(text), public.claim_google_place(text, boolean), public.save_google_files(text, text, jsonb, boolean, text, boolean) from public, anon;
grant execute on function public.save_connection(text, text, text), public.remove_connection(text), public.connection_key(text), public.note_connection(text, text), public.save_google_place(text, text, text, text),
  public.remove_google_place(text), public.claim_google_place(text, boolean), public.save_google_files(text, text, jsonb, boolean, text, boolean) to authenticated;
