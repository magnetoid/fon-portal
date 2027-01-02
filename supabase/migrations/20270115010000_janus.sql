-- Janus talks with one signed-in person at a time. Conversations are private: nobody else can read them, not even an administrator.
-- While it answers, Janus reads the portal as that person with a pass that works for one message. It changes nothing itself:
-- it prepares a change, and the person lets it in.
create table public.janus_settings (
  only_one boolean primary key default true check (only_one),
  is_on boolean not null default false,
  -- What everybody together may use in one month.
  month_tokens bigint not null default 20000000 check (month_tokens between 100000 and 10000000000),
  changed_by uuid references public.people (id) on delete set null,
  changed_at timestamptz not null default now()
);
insert into public.janus_settings default values;
create table public.janus_talks (
  id uuid primary key,
  person_id uuid not null references public.people (id) on delete cascade,
  title text not null check (btrim(title) <> '' and length(title) <= 80),
  -- The same conversation inside Janus.
  session_id text check (length(session_id) <= 200),
  at timestamptz not null default now()
);
create index janus_talks_by_person on public.janus_talks (person_id, at desc);
create table public.janus_turns (
  id uuid primary key,
  talk_id uuid not null references public.janus_talks (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  asked text not null check (btrim(asked) <> '' and length(asked) <= 8000),
  state text not null default 'running' check (state in ('running', 'answered', 'failed', 'stopped')),
  answer text not null default '',
  problem text not null default '',
  -- The records it read for this answer.
  sources jsonb not null default '[]' check (jsonb_typeof(sources) = 'array'),
  model text not null default '',
  tokens integer not null default 0 check (tokens >= 0),
  run_id text,
  pass_hash text unique check (pass_hash ~ '^[0-9a-f]{64}$'),
  pass_until timestamptz not null,
  at timestamptz not null default now(),
  ended_at timestamptz
);
create index janus_turns_by_talk on public.janus_turns (talk_id, at);
create index janus_turns_by_person on public.janus_turns (person_id);
-- One question at a time in a conversation.
create unique index janus_turns_running on public.janus_turns (talk_id) where state = 'running';
create table public.janus_proposals (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null references public.janus_turns (id) on delete cascade,
  person_id uuid not null references public.people (id) on delete cascade,
  tool text not null check (length(tool) <= 64),
  args jsonb not null check (jsonb_typeof(args) = 'object' and length(args::text) <= 200000),
  -- What the person reads before they decide.
  preview jsonb not null check (jsonb_typeof(preview) = 'object' and length(preview::text) <= 200000),
  state text not null default 'waiting' check (state in ('waiting', 'saving', 'applied', 'failed', 'dropped')),
  problem text not null default '',
  at timestamptz not null default now(),
  decided_at timestamptz
);
create index janus_proposals_by_turn on public.janus_proposals (turn_id);
create index janus_proposals_by_person on public.janus_proposals (person_id);
-- Apart from the conversations, so that deleting one does not give the month back.
create table public.janus_usage (
  person_id uuid not null references public.people (id) on delete cascade,
  month date not null,
  messages integer not null default 0,
  tokens bigint not null default 0,
  primary key (person_id, month)
);

do $$ declare t text; begin
  foreach t in array array['janus_settings', 'janus_talks', 'janus_turns', 'janus_proposals', 'janus_usage'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, fon_outside', t);
  end loop;
end $$;
grant select on public.janus_settings, public.janus_talks, public.janus_proposals, public.janus_usage to authenticated;
grant select (id, talk_id, person_id, asked, state, answer, problem, sources, model, tokens, run_id, at, ended_at) on public.janus_turns to authenticated;
create policy "staff" on public.janus_settings for select to authenticated using ((select private.me()) is not null);
create policy "your own" on public.janus_talks for select to authenticated using (person_id = (select private.me()));
create policy "your own" on public.janus_turns for select to authenticated using (person_id = (select private.me()));
create policy "your own" on public.janus_proposals for select to authenticated using (person_id = (select private.me()));
create policy "your own, and how much for those who run the company" on public.janus_usage for select to authenticated using (person_id = (select private.me()) or (select private.runs_event('company')));

create function private.janus_person() returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if private.agent() is not null then raise exception 'Only a person can do this.' using errcode = 'PT403'; end if;
  return private.me();
end $$;
create function private.this_month() returns date language sql stable set search_path = '' as $$ select date_trunc('month', now() at time zone 'Europe/Lisbon')::date $$;

-- What everybody together used this month. Only the sum, so everybody may know it.
create function public.janus_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.janus_person();
  return (select jsonb_build_object('on', s.is_on, 'monthTokens', s.month_tokens, 'used', coalesce((select sum(u.tokens) from public.janus_usage u where u.month = private.this_month()), 0)) from public.janus_settings s);
end $$;
create function public.set_janus(turn_on boolean, most bigint) returns void language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.janus_person();
  old jsonb;
begin
  -- What Janus reads goes to an AI service, so this belongs to whoever looks after the settings.
  if not private.runs_event('company') then raise exception 'Only administrators and people with full access to the company can change this.' using errcode = 'PT403'; end if;
  if turn_on is null or most is null or most not between 100000 and 10000000000 then raise exception 'Enter a limit between 0.1 and 10,000 million.' using errcode = 'PT422'; end if;
  select to_jsonb(s) into old from public.janus_settings s for update;
  update public.janus_settings s set is_on = turn_on, month_tokens = most, changed_by = who, changed_at = now() where s.only_one;
  insert into public.access_changes (by_user, table_name, action, before, after) values (auth.uid(), 'janus_settings', 'update', old, (select to_jsonb(s) from public.janus_settings s));
end $$;

-- A message, and the pass with which Janus may read while it answers. It gives back what became of the changes it prepared before.
create function public.janus_ask(talk uuid, turn uuid, message text, hash text, seconds integer) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.janus_person();
  s public.janus_settings;
  t public.janus_talks;
  title text := btrim(regexp_replace(message, '\s+', ' ', 'g'));
begin
  select * into s from public.janus_settings;
  if not s.is_on then raise exception 'Janus is switched off.' using errcode = 'PT422'; end if;
  if title = '' or length(message) > 8000 then raise exception 'Write a message of at most 8,000 characters.' using errcode = 'PT422'; end if;
  if seconds not between 30 and 900 or hash !~ '^[0-9a-f]{64}$' then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon janus ' || who));
  if (select coalesce(sum(u.tokens), 0) from public.janus_usage u where u.month = private.this_month()) >= s.month_tokens then
    raise exception 'The limit for this month is used up. Whoever looks after the settings can raise it.' using errcode = 'PT429';
  end if;
  select * into t from public.janus_talks x where x.id = talk;
  if t.id is null then
    if (select count(*) from public.janus_talks x where x.person_id = who) >= 500 then raise exception 'You have 500 conversations. Delete some you no longer need.' using errcode = 'PT422'; end if;
    insert into public.janus_talks (id, person_id, title) values (talk, who, case when length(title) > 60 then left(title, 59) || '…' else title end) returning * into t;
  elsif t.person_id <> who then raise exception 'This conversation is no longer here.' using errcode = 'PT404'; end if;
  -- Whatever should have ended long ago does not block the next question.
  update public.janus_turns x set state = 'failed', problem = 'No answer came.', ended_at = now() where x.talk_id = talk and x.state = 'running' and x.pass_until < now() - interval '1 minute';
  if exists (select 1 from public.janus_turns x where x.talk_id = talk and x.state = 'running') then raise exception 'Janus is still answering. Wait, or stop it first.' using errcode = 'PT409'; end if;
  insert into public.janus_turns (id, talk_id, person_id, asked, pass_hash, pass_until) values (turn, talk, who, message, hash, now() + make_interval(secs => seconds));
  update public.janus_talks x set at = now() where x.id = talk;
  insert into public.janus_usage as u (person_id, month, messages) values (who, private.this_month(), 1) on conflict (person_id, month) do update set messages = u.messages + 1;
  return jsonb_build_object('session', t.session_id, 'changes', coalesce((
    select jsonb_agg(jsonb_build_object('title', p.preview ->> 'title', 'state', p.state) order by p.at) from public.janus_proposals p
    where p.turn_id = (select x.id from public.janus_turns x where x.talk_id = talk and x.id <> turn order by x.at desc limit 1)), '[]'));
end $$;
create function public.janus_forget(talk uuid) returns text language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.janus_person();
  session text;
begin
  delete from public.janus_talks x where x.id = talk and x.person_id = who returning x.session_id into session;
  if not found then raise exception 'This conversation is no longer here.' using errcode = 'PT404'; end if;
  return session;
end $$;

-- The person decides. Two clicks save once.
create function public.janus_take(proposal uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.janus_person();
  p public.janus_proposals;
begin
  select * into p from public.janus_proposals x where x.id = proposal and x.person_id = who for update;
  if p.id is null then raise exception 'This change is no longer here.' using errcode = 'PT404'; end if;
  if p.state not in ('waiting', 'failed') and not (p.state = 'saving' and p.decided_at < now() - interval '1 minute') then raise exception 'This was already decided.' using errcode = 'PT409'; end if;
  update public.janus_proposals x set state = 'saving', problem = '', decided_at = now() where x.id = proposal;
  return jsonb_build_object('tool', p.tool, 'args', p.args);
end $$;
create function public.janus_decided(proposal uuid, new_state text, why text) returns void language plpgsql security definer set search_path = '' as $$
declare who uuid := private.janus_person();
begin
  if new_state not in ('applied', 'failed', 'dropped') then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  update public.janus_proposals x set state = new_state, problem = left(why, 500), decided_at = now()
    where x.id = proposal and x.person_id = who and x.state = any (case when new_state = 'dropped' then array['waiting', 'failed'] else array['saving'] end);
  if not found then raise exception 'This was already decided.' using errcode = 'PT409'; end if;
end $$;

-- Only for the server of the portal, while the answer is made.
create function public.janus_enter(hash text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare found jsonb := public.agent_of(hash);
begin
  if found is null or not (found ->> 'janus')::boolean then raise exception 'This pass does not work. It ended or was stopped.' using errcode = 'PT401'; end if;
  return jsonb_build_object('me', found -> 'me', 'turn', (select t.id from public.janus_turns t where t.pass_hash = hash));
end $$;
create function public.janus_started(hash text, run text, session text) returns void language sql security definer set search_path = '' as $$
  with t as (update public.janus_turns x set run_id = run where x.pass_hash = hash and x.state = 'running' returning x.talk_id)
  update public.janus_talks k set session_id = session from t where k.id = t.talk_id
$$;
create function public.janus_propose(hash text, tool_name text, tool_args jsonb, shown jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t public.janus_turns;
  made uuid;
begin
  select * into t from public.janus_turns x where x.pass_hash = hash and x.state = 'running' and x.pass_until > now() for update;
  if t.id is null then raise exception 'This pass does not work. It ended or was stopped.' using errcode = 'PT401'; end if;
  if (select count(*) from public.janus_proposals p where p.turn_id = t.id) >= 20 then raise exception 'That is enough for one answer. Let the person decide first.' using errcode = 'PT422'; end if;
  insert into public.janus_proposals (id, turn_id, person_id, tool, args, preview) values ((tool_args ->> 'new_id')::uuid, t.id, t.person_id, tool_name, tool_args, shown) returning id into made;
  return made;
end $$;
create function public.janus_ended(turn uuid, new_state text, said text, why text, used_model text, used integer, read_records jsonb) returns boolean language plpgsql security definer set search_path = '' as $$
declare t public.janus_turns;
begin
  -- The pass ends here: it only works while the message is being answered.
  update public.janus_turns x set state = new_state, answer = left(said, 100000), problem = left(why, 500), model = left(used_model, 100), tokens = greatest(used, 0), sources = read_records, ended_at = now(), pass_until = least(x.pass_until, now())
    where x.id = turn and x.state = 'running' returning * into t;
  if t.id is null then return false; end if;
  insert into public.janus_usage as u (person_id, month, tokens) values (t.person_id, private.this_month(), t.tokens) on conflict (person_id, month) do update set tokens = u.tokens + excluded.tokens;
  return true;
end $$;

-- As before, and the pass of Janus counts like a key that only reads.
create or replace function public.agent_of(hash text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', k.name, 'mayChange', k.may_change, 'janus', k.janus, 'user', p.user_id, 'me', jsonb_build_object('id', p.id, 'name', p.name, 'title', p.title, 'isAdmin', p.is_admin))
  from (
    select a.person_id, a.name, a.may_change, false as janus from public.agent_keys a where a.key_hash = hash and a.ended_at is null and a.until > now()
    union all
    select t.person_id, 'Janus', false, true from public.janus_turns t where t.pass_hash = hash and t.state = 'running' and t.pass_until > now() and (select s.is_on from public.janus_settings s)
  ) k join public.people p on p.id = k.person_id where p.active and p.user_id is not null
$$;
create or replace function public.begin_request() returns void language plpgsql as $$
declare
  headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
  hash text := headers ->> 'x-agent-key';
  path text := current_setting('request.path', true);
  claims jsonb;
  k jsonb;
begin
  -- A person who lets in what Janus prepared. The history then names both, and the rules for agents count as well, so this can only do less.
  if current_user = 'authenticated' and headers ? 'x-with-janus' then
    claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    if claims is not null then perform set_config('request.jwt.claims', (claims || '{"agent":"Janus"}')::text, true); end if;
    return;
  end if;
  if current_user <> 'fon_outside' or hash is null then return; end if;
  k := public.agent_of(hash);
  if k is null then raise exception 'This key does not work. It ended or was stopped.' using errcode = 'PT401'; end if;
  if path not in ('/work', '/events', '/pages', '/page_comments', '/page_links', '/calendar_dates', '/rpc/colleagues', '/rpc/my_business',
    '/imports', '/import_links', '/rpc/propose_import', '/rpc/save_work', '/rpc/add_work_comment', '/rpc/save_page', '/rpc/save_date', '/rpc/save_business') then raise exception 'Agents cannot do this.' using errcode = 'PT403'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'aud', 'authenticated', 'sub', k ->> 'user', 'agent', k ->> 'name')::text, true);
  perform set_config('role', 'authenticated', true);
  -- A list that Janus proposes waits for a person anyway.
  if not (k ->> 'mayChange')::boolean and not ((k ->> 'janus')::boolean and path = '/rpc/propose_import') then perform set_config('transaction_read_only', 'on', true); end if;
end $$;

revoke all on function private.janus_person(), private.this_month() from public;
revoke all on function public.janus_state(), public.set_janus(boolean, bigint), public.janus_ask(uuid, uuid, text, text, integer), public.janus_forget(uuid), public.janus_take(uuid), public.janus_decided(uuid, text, text),
  public.janus_enter(text), public.janus_started(text, text, text), public.janus_propose(text, text, jsonb, jsonb), public.janus_ended(uuid, text, text, text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.janus_state(), public.set_janus(boolean, bigint), public.janus_ask(uuid, uuid, text, text, integer), public.janus_forget(uuid), public.janus_take(uuid), public.janus_decided(uuid, text, text) to authenticated;
grant execute on function public.janus_enter(text), public.janus_started(text, text, text), public.janus_propose(text, text, jsonb, jsonb), public.janus_ended(uuid, text, text, text, text, integer, jsonb) to fon_outside;
