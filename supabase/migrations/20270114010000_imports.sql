-- Rows that an agent read from a file wait here until a person lets them in. An agent can only propose: it cannot approve, not even for an administrator.
create table public.imports (
  id uuid primary key default gen_random_uuid(),
  -- The person behind the agent. Only they see and decide it, because the rows were checked with their rights.
  person_id uuid not null references public.people (id) on delete cascade,
  agent text not null default '' check (length(agent) <= 80),
  kind text not null check (kind in ('supplier', 'company', 'cost', 'task')),
  scope_id text not null references public.scopes (id),
  source text not null check (btrim(source) <> '' and length(source) <= 200),
  rows jsonb not null check (jsonb_typeof(rows) = 'array' and jsonb_array_length(rows) between 1 and 300 and length(rows::text) < 1000000),
  made_at timestamptz not null default now(),
  decided_at timestamptz,
  approved boolean,
  counts jsonb,
  check ((decided_at is null) = (approved is null))
);
create index imports_by_person on public.imports (person_id, made_at desc);
-- The same file again replaces the list that still waits.
create unique index imports_waiting on public.imports (person_id, kind, scope_id, source) where decided_at is null;

-- Which record each row became, and what the file said then. Without this a second run could not tell a new row from an old one.
create table public.import_links (
  person_id uuid not null references public.people (id) on delete cascade,
  kind text not null,
  scope_id text not null references public.scopes (id),
  source text not null,
  row_key text not null check (length(row_key) between 1 and 200),
  record_id text not null,
  row_values jsonb not null,
  import_id uuid not null references public.imports (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (person_id, kind, scope_id, source, row_key)
);
create index import_links_by_import on public.import_links (import_id);

alter table public.imports enable row level security;
alter table public.import_links enable row level security;
revoke all on public.imports, public.import_links from public, anon, authenticated, fon_outside;
grant select on public.imports, public.import_links to authenticated;
create policy "your own" on public.imports for select to authenticated using (person_id = (select private.me()));
create policy "your own" on public.import_links for select to authenticated using (person_id = (select private.me()));

create function public.propose_import(of_kind text, place text, from_source text, new_rows jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  made uuid;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not private.can_open(place) then raise exception 'You do not belong to this event.' using errcode = 'PT403'; end if;
  perform pg_advisory_xact_lock(hashtext('fon imports ' || who));
  delete from public.imports i where i.person_id = who and i.kind = of_kind and i.scope_id = place and i.source = from_source and i.decided_at is null;
  if (select count(*) from public.imports i where i.person_id = who and i.decided_at is null) >= 20 then raise exception '20 lists already wait. A person has to decide them first.' using errcode = 'PT422'; end if;
  insert into public.imports (person_id, agent, kind, scope_id, source, rows) values (who, coalesce(private.agent(), ''), of_kind, place, from_source, new_rows) returning id into made;
  return made;
end $$;

create function private.open_import(target uuid) returns public.imports language plpgsql security definer set search_path = '' as $$
declare i public.imports;
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if private.agent() is not null then raise exception 'Only a person can decide this.' using errcode = 'PT403'; end if;
  select * into i from public.imports x where x.id = target and x.person_id = private.me() for update;
  if i.id is null then raise exception 'This list is no longer here. The agent may have sent a newer one.' using errcode = 'PT404'; end if;
  if i.decided_at is not null then raise exception 'This list was already decided.' using errcode = 'PT422'; end if;
  return i;
end $$;
create function public.decline_import(target uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.open_import(target);
  update public.imports x set decided_at = now(), approved = false where x.id = target;
end $$;
-- All rows or none. They are saved by the same functions that the screens use, so every right and every rule counts here as well.
create function public.approve_import(target uuid, entries jsonb, tasks jsonb, links jsonb, new_counts jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  i public.imports := private.open_import(target);
  wanted text := case i.kind when 'supplier' then 'vendor' when 'company' then 'company' when 'cost' then 'expense' end;
  n integer := jsonb_array_length(entries);
  t jsonb;
begin
  if n + jsonb_array_length(tasks) > 300 or (n > 0 and wanted is null) or (jsonb_array_length(tasks) > 0 and i.kind <> 'task')
    or exists (select 1 from jsonb_array_elements(entries) e where e ->> 'kind' is distinct from wanted)
    or exists (select 1 from jsonb_array_elements(links) l where not exists (select 1 from jsonb_array_elements(i.rows) r where r ->> 'key' = l ->> 'key')) then
    raise exception 'This cannot be saved.' using errcode = 'PT422';
  end if;
  for part in 0 .. (n - 1) / 50 loop
    exit when n = 0;
    perform public.save_business((select jsonb_agg(e.value order by e.ordinality) from jsonb_array_elements(entries) with ordinality e where (e.ordinality - 1) / 50 = part));
  end loop;
  for t in select value from jsonb_array_elements(tasks) loop
    perform public.save_work(t ->> 'id', t ->> 'scope', 'task', t ->> 'projectId', t ->> 'title', t ->> 'status', (t ->> 'due')::date, (t ->> 'ownerId')::uuid, t -> 'details', (t ->> 'version')::integer);
  end loop;
  insert into public.import_links as k (person_id, kind, scope_id, source, row_key, record_id, row_values, import_id)
    select i.person_id, i.kind, i.scope_id, i.source, l ->> 'key', l ->> 'recordId', l -> 'values', i.id from jsonb_array_elements(links) l
    on conflict (person_id, kind, scope_id, source, row_key) do update set record_id = excluded.record_id, row_values = k.row_values || excluded.row_values, import_id = excluded.import_id, at = now();
  update public.imports x set decided_at = now(), approved = true, counts = new_counts where x.id = target;
end $$;

-- As before, and agents may now also propose a list and see what became of it.
create or replace function public.begin_request() returns void language plpgsql as $$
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
    '/imports', '/import_links', '/rpc/propose_import', '/rpc/save_work', '/rpc/add_work_comment', '/rpc/save_page', '/rpc/save_date', '/rpc/save_business') then raise exception 'Agents cannot do this.' using errcode = 'PT403'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'aud', 'authenticated', 'sub', k ->> 'user', 'agent', k ->> 'name')::text, true);
  perform set_config('role', 'authenticated', true);
  if not (k ->> 'mayChange')::boolean then perform set_config('transaction_read_only', 'on', true); end if;
end $$;

revoke all on function private.open_import(uuid) from public;
revoke all on function public.propose_import(text, text, text, jsonb), public.decline_import(uuid), public.approve_import(uuid, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.propose_import(text, text, text, jsonb), public.decline_import(uuid), public.approve_import(uuid, jsonb, jsonb, jsonb, jsonb) to authenticated;
