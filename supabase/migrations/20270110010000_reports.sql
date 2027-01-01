-- Reports, goals, followed differences, regular reports, entrance scans and broken sources.
-- Nobody reads or writes the table itself. my_reports() leaves out every figure a person may not read, also inside a saved report.
create table public.report_records (
  kind text not null check (kind in ('report', 'target', 'look', 'plan', 'scans', 'off')),
  id text not null check (case when kind = 'look' then id ~ '^l-[a-z0-9-]{1,178}$' else id ~ '^[a-z][a-z0-9]{6}$' end),
  scope_id text not null references public.scopes (id),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 1500000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null,
  primary key (kind, id)
);
create index report_records_by_scope on public.report_records (scope_id);
alter table public.report_records enable row level security;
revoke all on public.report_records from public, anon, authenticated, fon_outside;

-- Which function opens each figure, and whether it is an amount. The same list as METRICS in src/data/metrics.ts, and a test compares them.
create table private.figures (id text primary key, fn text not null references public.portal_functions (name) on update cascade, money boolean not null);
insert into private.figures (id, fn, money) values
  ('orders', 'Ticket sales', false),
  ('sold', 'Ticket sales', false),
  ('refunded', 'Ticket sales', false),
  ('valid', 'Ticket sales', false),
  ('pace', 'Ticket sales', false),
  ('scans', 'Ticket sales', false),
  ('entries', 'Ticket sales', false),
  ('visitors', 'Ticket sales', false),
  ('ticket-income', 'Budgets, cash & settlements', true),
  ('ad-spend', 'Ads & decisions', true),
  ('clicks', 'Ads & decisions', false),
  ('traced', 'Attribution', true),
  ('return', 'Attribution', true),
  ('known', 'Attribution', false),
  ('interested', 'Audience CRM', false),
  ('reachable', 'Audience CRM', false),
  ('returned', 'Audience CRM', false),
  ('pipeline', 'Sponsor pipeline', true),
  ('contracted', 'Sponsor pipeline', true),
  ('to-invoice', 'Budgets, cash & settlements', true),
  ('collected', 'Budgets, cash & settlements', true),
  ('benefits', 'Sponsorship fulfilment', false),
  ('commission', 'Promoter & creator links', true),
  ('costs', 'Budgets, cash & settlements', true),
  ('suppliers', 'Budgets, cash & settlements', true),
  ('paid', 'Budgets, cash & settlements', true),
  ('late-out', 'Budgets, cash & settlements', true),
  ('late-in', 'Budgets, cash & settlements', true),
  ('result', 'Budgets, cash & settlements', true),
  ('cash-need', 'Budgets, cash & settlements', true),
  ('documents', 'Readiness & documents', false),
  ('documents-late', 'Readiness & documents', false),
  ('gates', 'Production overview', false),
  ('gates-stale', 'Production overview', false),
  ('conflicts', 'Stage scheduling', false),
  ('unreleased', 'Stage scheduling', false),
  ('artists', 'Bookings', false),
  ('advancing', 'Advancing', false),
  ('crew-places', 'Crew & freelancers', false),
  ('crew-ready', 'Contracts & onboarding', false),
  ('incidents', 'Show day', false),
  ('unread', 'Stage scheduling', false),
  ('guests', 'Customer service', false),
  ('shop-sold', 'Catalog, stock & orders', false),
  ('shop-returned', 'Catalog, stock & orders', false),
  ('shop-left', 'Catalog, stock & orders', false),
  ('shop-income', 'Catalog, stock & orders', true)
;
create function private.may_read_figure(place text, figure text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select private.has_right(place, f.fn, 'read') and (not f.money or private.has_right(place, f.fn, 'finance')) from private.figures f where f.id = figure), false)
$$;
-- "s2-e03|metric|sold". A source is no figure, so whoever reads reports sees it.
create function private.may_see_look(place text, key text) returns boolean language sql stable security definer set search_path = '' as $$
  select split_part(key, '|', 1) = place and (split_part(key, '|', 2) = 'source' or (split_part(key, '|', 2) = 'metric' and private.may_read_figure(place, split_part(key, '|', 3))))
$$;
-- A record as this person may see it, or nothing. Who may open reports of this place at all is asked before.
create function private.shown_report(kind text, place text, data jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if kind = 'target' then return case when private.may_read_figure(place, data ->> 'metricId') then data end; end if;
  if kind = 'look' then return case when private.may_see_look(place, data ->> 'key') then data end; end if;
  if kind <> 'report' then return data; end if;
  return data || jsonb_build_object(
    'values', (select coalesce(jsonb_agg(case when private.may_read_figure(place, v ->> 'id') then v else v || '{"state": "hidden", "value": null, "records": [], "notes": [], "goal": null, "asOf": ""}'::jsonb end order by o), '[]'::jsonb) from jsonb_array_elements(data -> 'values') with ordinality x(v, o)),
    'looks', (select coalesce(jsonb_agg(l order by o), '[]'::jsonb) from jsonb_array_elements(data -> 'looks') with ordinality x(l, o) where private.may_see_look(place, l ->> 'key')));
end $$;
create function public.my_reports() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.kind || ':' || x.id, 'kind', x.kind, 'recordId', x.id, 'scope', x.scope_id, 'version', x.version, 'data', x.shown) order by x.created_at, x.id), '[]'::jsonb) from (
    select r.kind, r.id, r.scope_id, r.version, r.created_at, private.shown_report(r.kind, r.scope_id, r.data) as shown from public.report_records r
      where r.scope_id in (select s.id from public.scopes s where private.can_open(s.id) and private.has_right(s.id, 'Dashboards & reporting', 'read'))) x where x.shown is not null);
end $$;

create function public.save_report(record_kind text, record_id text, place text, new_data jsonb, seen_version integer) returns integer language plpgsql security definer set search_path = '' as $$
declare
  fn constant text := 'Dashboards & reporting';
  who uuid := private.me();
  old public.report_records;
  saved public.report_records;
  d jsonb := new_data;
  stamp jsonb;
  seen jsonb;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
  -- One after another for a place, so that two reports never get one number.
  perform pg_advisory_xact_lock(hashtext('fon reports ' || place));
  select * into old from public.report_records r where r.kind = record_kind and r.id = record_id for update;
  if not (private.can_open(place) and private.has_right(place, fn, 'read')) then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
  if old.id is not null and old.scope_id <> place then raise exception 'This cannot move to another event.' using errcode = 'PT422'; end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  if (record_kind = 'target' and not private.may_read_figure(place, d ->> 'metricId')) or (record_kind = 'look' and not private.may_see_look(place, coalesce(old.data, d) ->> 'key')) then
    raise exception 'You do not have access to this figure.' using errcode = 'PT403'; end if;
  -- Names and times come from the sign-in, not from what the browser says.
  stamp := jsonb_build_object('by', who, 'at', private.stamp_now());

  if old.id is null then
    if not private.has_right(place, fn, 'edit') then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
    if record_kind in ('report', 'target', 'look', 'off') then d := d || stamp; end if;
    if record_kind = 'report' then
      if coalesce(d ->> 'replaces', '') <> '' then
        if not exists (select 1 from public.report_records r where r.kind = 'report' and r.id = d ->> 'replaces' and r.scope_id = place) then raise exception 'The report it replaces is not saved yet.' using errcode = 'PT424'; end if;
        if exists (select 1 from public.report_records r where r.kind = 'report' and r.scope_id = place and r.data ->> 'replaces' = d ->> 'replaces') then raise exception 'Somebody else already replaced this report.' using errcode = 'PT422'; end if;
        if btrim(d ->> 'note') = '' then raise exception 'Say what is corrected.' using errcode = 'PT422'; end if;
      end if;
      -- Nobody can write down a figure that they may not read.
      d := private.shown_report('report', place, d) || jsonb_build_object('n', (select coalesce(max((r.data ->> 'n')::integer), 0) + 1 from public.report_records r where r.kind = 'report' and r.scope_id = place));
    elsif record_kind = 'look' then
      if d -> 'closed' <> 'null'::jsonb or d -> 'seen' <> '[]'::jsonb or d ->> 'taskId' <> 'look-' || record_id or not starts_with(record_id, 'l-' || replace(d ->> 'key', '|', '-') || '-') then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
      if exists (select 1 from public.report_records r where r.kind = 'look' and r.data ->> 'key' = d ->> 'key' and r.data -> 'closed' = 'null'::jsonb) then raise exception 'Somebody already follows this.' using errcode = 'PT422'; end if;
    elsif record_kind = 'scans' then
      if exists (select 1 from jsonb_array_elements(d -> 'rows') x group by x ->> 'id' having count(*) > 1)
        or exists (select 1 from public.report_records r cross join jsonb_array_elements(r.data -> 'rows') y join jsonb_array_elements(d -> 'rows') x on x ->> 'id' = y ->> 'id' where r.kind = 'scans' and r.scope_id = place) then
        raise exception 'Somebody already added some of these scans. Add the list again, and only the new ones are taken.' using errcode = 'PT422'; end if;
    elsif record_kind = 'off' then
      if d -> 'back' <> 'null'::jsonb then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
      if exists (select 1 from public.report_records r where r.kind = 'off' and r.scope_id = place and r.data ->> 'source' = d ->> 'source' and r.data -> 'back' = 'null'::jsonb) then raise exception 'This is already marked.' using errcode = 'PT422'; end if;
    end if;
  elsif record_kind = 'look' then
    if (d - array['seen', 'closed']) is distinct from (old.data - array['seen', 'closed']) then raise exception 'What was written down cannot change.' using errcode = 'PT422'; end if;
    -- Somebody can only say of themselves that they saw it.
    seen := old.data -> 'seen';
    if exists (select 1 from jsonb_array_elements(d -> 'seen') x where x ->> 'by' = who::text) and not exists (select 1 from jsonb_array_elements(seen) x where x ->> 'by' = who::text) then seen := seen || jsonb_build_array(stamp); end if;
    if old.data -> 'closed' <> 'null'::jsonb then d := old.data || jsonb_build_object('seen', seen);
    elsif d -> 'closed' <> 'null'::jsonb then
      if not private.has_right(place, fn, case when d -> 'closed' ->> 'how' = 'accepted' then 'approve' else 'edit' end::public.access_right) then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
      d := old.data || jsonb_build_object('seen', seen, 'closed', (d -> 'closed') || stamp);
    else d := old.data || jsonb_build_object('seen', seen); end if;
  else
    if not private.has_right(place, fn, 'edit') then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
    if record_kind = 'off' and old.data -> 'back' = 'null'::jsonb then d := old.data || jsonb_build_object('back', stamp -> 'at');
    elsif record_kind <> 'plan' then raise exception 'What was saved cannot change.' using errcode = 'PT422'; end if;
  end if;

  insert into public.report_records as r (kind, id, scope_id, data, version, created_by, updated_by) values (record_kind, record_id, place, d, seen_version + 1, who, who)
    on conflict (kind, id) do update set data = excluded.data, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by returning * into saved;
  -- A new report or list never changes again, so the history only says that it was made.
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (who, place, 'report-' || record_kind, record_id, case when old.id is not null then to_jsonb(old) end,
    case when record_kind in ('report', 'scans') then to_jsonb(saved) - 'data' else to_jsonb(saved) end);
  return saved.version;
end $$;

revoke all on all functions in schema private from public;
revoke all on function public.my_reports(), public.save_report(text, text, text, jsonb, integer) from public, anon;
grant execute on function public.my_reports(), public.save_report(text, text, text, jsonb, integer) to authenticated;
