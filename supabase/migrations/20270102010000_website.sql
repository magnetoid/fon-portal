-- The website joins the records of 20261230120000_business.sql: shared pages, event pages, articles, seasons and recordings.
-- Visitors reach nothing but what is public now, through the functions at the end. They can send an application and a question.

alter table public.business_records drop constraint business_records_kind_check, drop constraint business_records_data_check;
alter table public.business_records add constraint business_records_kind_check check (kind in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order',
    'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map',
    'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours',
    'company', 'join', 'place', 'opportunity', 'agreement', 'sheet', 'intake', 'guest', 'wording', 'contact', 'profile', 'merge', 'bounce', 'buyer', 'pause', 'segment',
    'campaign', 'page', 'tier', 'promoter', 'placement', 'report', 'import', 'choice', 'touch', 'model', 'ruling', 'count', 'channel', 'message', 'run', 'journey',
    'stage', 'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk',
    'product', 'location', 'price', 'match', 'transfer', 'till', 'stockcount', 'posting', 'hold', 'level', 'cashcount', 'stockclose', 'expense', 'coding', 'rate', 'budget',
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote',
    'season', 'sitepage', 'siteevent', 'sitepost', 'recording'));
-- Every version of a page stays, so a page needs more room than other records.
alter table public.business_records add constraint business_records_data_check check (jsonb_typeof(data) = 'object' and length(data::text) < case when kind in ('sitepage', 'siteevent', 'sitepost') then 5000000 else 600000 end);

create function private.is_web_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('season', 'sitepage', 'siteevent', 'sitepost', 'recording')
$$;

/* ---------- Whose rights count ---------- */

-- Shared pages, seasons and recordings belong to the company. Whoever works on one event's page still reads them.
create or replace function private.rights_for(kind text, place text, data jsonb, rights jsonb, anywhere jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  person jsonb := data;
  about text := case kind when 'profile' then data ->> 'id' when 'merge' then data ->> 'keep' when 'bounce' then data ->> 'contactId' when 'pause' then data ->> 'contactId' end;
begin
  if private.is_web_kind(kind) and kind <> 'sitepost' and place = 'company' and anywhere ? 'Website CMS|read' then return coalesce(rights -> place, '{}'::jsonb) || '{"Website CMS|read": true}'::jsonb; end if;
  if about is not null then select b.data into person from public.business_records b where b.kind = 'contact' and b.id = about; end if;
  if kind = 'contact' or about is not null then
    -- A visitor belongs to the events they asked about or agreed for. Whoever wants all our news belongs to all of them.
    if exists (select 1 from jsonb_array_elements((person -> 'interests') || (person -> 'records')) x where x ->> 'scope' = 'company') then return anywhere; end if;
    return (select coalesce(jsonb_object_agg(k, true), '{}'::jsonb) from jsonb_array_elements((person -> 'interests') || (person -> 'records')) x, jsonb_object_keys(coalesce(rights -> (x ->> 'scope'), '{}'::jsonb)) k);
  end if;
  -- The warehouse and the name of an item are the same in every event.
  return case when private.is_company_wide(kind) or (kind in ('segment', 'location') and place = 'company') or (kind = 'match' and data ->> 'kind' = 'item') then anywhere else rights -> place end;
end $$;

create or replace function private.shown_record(kind text, data jsonb, r jsonb) returns jsonb language sql stable set search_path = '' as $$
  select case when private.is_web_kind(kind) then case when r ? 'Website CMS|read' then data end when private.is_money_kind(kind) then private.shown_money(kind, data, r) when private.is_growth_kind(kind) then private.shown_growth(kind, data, r)
    when private.is_site_kind(kind) then private.shown_site(kind, data, r) else private.shown_business(kind, data, r) end
$$;

/* ---------- What somebody may change ---------- */

-- One right to write, another to make it public. What was public stays in the history.
create function private.merged_web(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  edits boolean := r ? 'Website CMS|read' and r ? 'Website CMS|edit';
  approves boolean := r ? 'Website CMS|read' and r ? 'Website CMS|approve';
  was jsonb := coalesce(old, '{"releases": [], "log": [], "live": null, "verified": null}'::jsonb);
  k text;
  n integer;
  fine boolean;
  no constant text := 'Your role cannot change this here.';
  fixed constant text := 'What was already sent or written down cannot change.';
begin
  if old is null and not coalesce(case when kind = 'season' then approves else edits end, false) then raise exception '%', no using errcode = 'PT403'; end if;
  for k in select x.key from (select jsonb_object_keys(was) as key union select jsonb_object_keys(new)) x where (was -> x.key) is distinct from (new -> x.key) loop
    if old is null and not new ? k then continue; end if;
    if old is not null and not (case kind when 'season' then k in ('title', 'by', 'at') when 'recording' then k in ('eventId', 'artist', 'link', 'ownerId', 'verified', 'removed') else k in ('draft', 'ownerId', 'plannedAt', 'releases', 'live', 'log') end) then
      raise exception '%', fixed using errcode = 'PT422'; end if;
    if k in ('releases', 'log') then
      n := jsonb_array_length(was -> k);
      if jsonb_array_length(new -> k) < n or exists (select 1 from generate_series(0, n - 1) i where new -> k -> i is distinct from was -> k -> i) then raise exception '%', fixed using errcode = 'PT422'; end if;
      if exists (select 1 from generate_series(n, jsonb_array_length(new -> k) - 1) i where new -> k -> i ->> 'by' is distinct from who::text or (k = 'releases' and new -> k -> i -> 'n' is distinct from to_jsonb(i + 1))) then raise exception 'This was written under another name.' using errcode = 'PT422'; end if;
    end if;
    fine := case when kind = 'season' then approves when k in ('releases', 'live') then approves when k = 'log' then edits or approves
      when k = 'verified' and jsonb_typeof(new -> k) = 'object' then approves and new -> k ->> 'by' = who::text else edits end;
    if not coalesce(fine, false) then raise exception '%', no using errcode = 'PT403'; end if;
  end loop;
  if kind = 'season' and new ->> 'by' is distinct from who::text and old is distinct from new then raise exception 'This was written under another name.' using errcode = 'PT422'; end if;
  if kind = 'recording' and jsonb_typeof(new -> 'verified') = 'object' and new -> 'verified' = old -> 'verified' and (old -> 'eventId', old -> 'artist', old -> 'link') is distinct from (new -> 'eventId', new -> 'artist', new -> 'link') then
    raise exception 'Another film, artist or event has to be checked again.' using errcode = 'PT422'; end if;
  if new ? 'releases' and jsonb_typeof(new -> 'live') = 'number' and ((new ->> 'live')::integer <> jsonb_array_length(new -> 'releases') or (new -> 'live' is distinct from was -> 'live' and jsonb_array_length(new -> 'releases') = jsonb_array_length(was -> 'releases'))) then
    raise exception '%', fixed using errcode = 'PT422'; end if;
  return new;
end $$;

/* ---------- What has to be true before something is public ---------- */

create function private.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Lisbon')::date $$;
-- An artist may be named after the signed contract is accepted, from the agreed day. As announcement() in src/data/artists.ts.
create function private.may_be_named(booking jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_typeof(coalesce(booking -> 'ended', 'null'::jsonb)) = 'null'
    and exists (select 1 from jsonb_array_elements(booking -> 'offers') o where o -> 'n' = booking -> 'dealN' and o -> 'terms' ->> 'announceFrom' <= private.today()::text)
    and exists (select 1 from public.business_records c, jsonb_array_elements(c.data -> 'items') i where c.kind = 'case' and c.id = booking ->> 'caseId' and i ->> 'title' = 'Signed contract' and coalesce(i ->> 'waived', '') = ''
      and i -> 'revisions' -> -1 -> 'decisions' -> -1 ->> 'kind' = 'accepted' and coalesce(c.data -> 'outcome' ->> 'kind', '') <> 'cancelled'), false)
$$;
-- The first artist in these words who is not public yet. One who is announced elsewhere may still be a secret in this event.
create function private.secret_in(content jsonb, scope text) returns text language sql stable security definer set search_path = '' as $$
  with words as (select lower(string_agg(x #>> '{}', ' ')) as said from jsonb_path_query(content, 'strict $.** ? (@.type() == "string")') x),
    named as materialized (select b.data ->> 'artist' as artist, b.scope_id, private.may_be_named(b.data) as open from public.business_records b, words w where b.kind = 'booking' and btrim(b.data ->> 'artist') <> '' and strpos(w.said, lower(btrim(b.data ->> 'artist'))) > 0)
  select n.artist from named n where not n.open and (n.scope_id = secret_in.scope or not exists (select 1 from named o where o.open and lower(btrim(o.artist)) = lower(btrim(n.artist)))) order by 1 limit 1
$$;
create function private.check_web(kind text, key text, place text, old jsonb, saved jsonb, who uuid) returns void language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  content jsonb := saved -> 'releases' -> -1 -> 'content';
  other jsonb;
  found text;
begin
  if kind = 'recording' then
    if saved ? 'removed' then return; end if;
    select x.id into found from private.site_records('recording') x where x.id <> key and x.data ->> 'link' = saved ->> 'link' limit 1;
    if found is not null then raise exception 'This recording is already in the list.' using errcode = 'PT422'; end if;
    return;
  end if;
  if kind = 'season' then return; end if;
  if kind = 'siteevent' and old is null and saved ->> 'scope' <> '' and exists (select 1 from private.site_records('siteevent') x where x.id <> key and x.data ->> 'scope' = saved ->> 'scope') then raise exception 'This event already has a page.' using errcode = 'PT422'; end if;
  if kind = 'sitepost' and old is null then
    if exists (select 1 from private.site_records('sitepost') x where x.id <> key and x.data ->> 'pressId' = saved ->> 'pressId') then raise exception 'This article is already on the website.' using errcode = 'PT422'; end if;
    if not exists (select 1 from private.site_records('story') x where x.id = saved ->> 'pressId' and x.scope_id = place) then raise exception 'The text is not saved yet.' using errcode = 'PT424'; end if;
  end if;
  if kind = 'sitepage' and jsonb_typeof(old -> 'live') = 'number' and jsonb_typeof(saved -> 'live') = 'null' then raise exception 'The website always needs this page.' using errcode = 'PT422'; end if;
  if kind <> 'sitepage' and jsonb_array_length(saved -> 'releases') > 0 and saved -> 'draft' ->> 'slug' is distinct from saved -> 'releases' -> 0 -> 'content' ->> 'slug' then raise exception 'People may already use this address, so it cannot change.' using errcode = 'PT422'; end if;

  -- Only a new release has to pass everything. A page that no longer fits is shown to the team as a step.
  if jsonb_array_length(saved -> 'releases') = coalesce(jsonb_array_length(old -> 'releases'), 0) then return; end if;
  if kind <> 'sitepage' then
    if content ->> 'slug' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or content ->> 'slug' is distinct from saved -> 'releases' -> 0 -> 'content' ->> 'slug' then raise exception 'The address may have small letters, numbers and single hyphens.' using errcode = 'PT422'; end if;
    if exists (select 1 from private.site_records(kind) x where x.id <> key and jsonb_array_length(x.data -> 'releases') > 0 and x.data -> 'releases' -> 0 -> 'content' ->> 'slug' = content ->> 'slug') then
      raise exception 'Another page already has the address %.', content ->> 'slug' using errcode = 'PT422'; end if;
  end if;
  if kind = 'siteevent' and not exists (select 1 from private.site_records('season') x where x.data -> 'n' = content -> 'season') then raise exception 'Its season is not saved yet.' using errcode = 'PT424'; end if;
  if kind = 'sitepost' then
    -- The words are the ones that were approved, and they are not back in work.
    select x.data into other from private.site_records('story') x where x.id = saved ->> 'pressId';
    if other is null then raise exception 'The text is no longer in the PR workspace.' using errcode = 'PT422'; end if;
    if coalesce(other ->> 'correction', '') <> '' then raise exception 'Issue a corrected version in the PR workspace first.' using errcode = 'PT422'; end if;
    if other ->> 'embargo' > private.today()::text then raise exception 'Not before %.', other ->> 'embargo' using errcode = 'PT422'; end if;
    if not exists (select 1 from jsonb_array_elements(other -> 'issues') i where i -> 'n' = content -> 'issue' and btrim(i ->> 'title') = btrim(content ->> 'title') and btrim(i ->> 'text') = btrim(content ->> 'text')) then
      raise exception 'This is not the text that was approved in the PR workspace.' using errcode = 'PT422'; end if;
  end if;
  found := private.secret_in(content, place);
  if found is not null then raise exception '% may not be named yet.', found using errcode = 'PT422'; end if;
end $$;

create or replace function public.save_business(entries jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  e record;
  old public.business_records;
  parent public.business_records;
  above text[];
  place text;
  rights jsonb;
  saved jsonb;
  twin text;
  versions jsonb := '{}';
  moved text[] := '{}';
  touched text[] := '{}';
  everything jsonb;
  anywhere jsonb;
  growth boolean;
  cash boolean;
  web boolean;
  together text[] := '{}';
  next_version integer;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if jsonb_typeof(entries) <> 'array' or jsonb_array_length(entries) not between 1 and 50 then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  -- One at a time, so that two people cannot agree the same hour or enter the same invoice in the same moment.
  perform pg_advisory_xact_lock(hashtext('fon business'));
  select coalesce(jsonb_object_agg(s.id, private.business_rights(s.id)), '{}'::jsonb) into everything from public.scopes s where private.can_open(s.id);
  select coalesce(jsonb_object_agg(k, true), '{}'::jsonb) into anywhere from jsonb_each(everything) x, jsonb_object_keys(x.value) k;
  for e in select x.kind, x.version, x.record, x.record ->> 'id' as id from jsonb_to_recordset(entries) x(kind text, version integer, record jsonb)
    order by array_position(array['vendor', 'case', 'booking', 'approval', 'output', 'cue', 'purchase', 'order', 'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline',
    'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map', 'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours', 'company',
    'join', 'place', 'opportunity', 'agreement', 'sheet', 'intake', 'guest', 'wording', 'contact', 'profile', 'merge', 'bounce', 'buyer', 'pause', 'segment', 'campaign',
    'page', 'tier', 'promoter', 'placement', 'report', 'import', 'choice', 'touch', 'model', 'ruling', 'count', 'channel', 'message', 'run', 'journey', 'stage',
    'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk',
    'product', 'location', 'price', 'match', 'transfer', 'till', 'stockcount', 'posting', 'hold', 'level', 'cashcount', 'stockclose', 'expense', 'coding', 'rate', 'budget',
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote', 'season', 'sitepage', 'siteevent', 'sitepost', 'recording'], x.kind), x.record ? 'replaces', x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    growth := private.is_growth_kind(e.kind);
    cash := private.is_money_kind(e.kind);
    web := private.is_web_kind(e.kind);
    above := case when e.kind in ('approval', 'cue', 'plan') then array['booking', e.record ->> 'bookingId'] when e.kind = 'order' then array['purchase', e.record ->> 'purchaseId']
      when e.kind = 'nomination' then array['organisation', e.record ->> 'organisationId'] when e.kind in ('application', 'slot') then array['vacancy', e.record ->> 'vacancyId'] when e.kind = 'hours' then array['shift', e.record ->> 'shiftId']
      when growth then private.growth_parent(e.kind, e.record) when e.kind = 'level' then array['location', e.record ->> 'placeId'] when e.kind = 'recording' then array['siteevent', e.record ->> 'eventId'] end;
    if e.kind in ('conversation', 'siteevent', 'sitepage') then place := coalesce(nullif(place, ''), 'company'); end if;
    if above is not null then
      select * into parent from public.business_records b where b.kind = above[1] and b.id = above[2] and not b.data ? 'removed';
      if parent.id is null then raise exception 'What it belongs to is not saved yet.' using errcode = 'PT424'; end if;
      if e.kind in ('order', 'report', 'choice', 'touch', 'ruling', 'placement', 'message', 'run') and place is distinct from parent.scope_id then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
      -- A pause or an order of somebody has its own event.
      if e.kind not in ('pause', 'buyer') then place := parent.scope_id; end if;
    end if;
    if private.is_company_wide(e.kind) or e.kind in ('season', 'sitepage', 'recording') then place := 'company'; end if;
    if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
    -- The id says what these are about, so it cannot say something else.
    if (e.kind = 'map' and e.id <> 'm-' || place) or (e.kind = 'deadline' and e.id <> 'd-' || (e.record ->> 'gate') || '-' || place) or (e.kind in ('plan', 'hours', 'profile') and e.id <> above[2])
      or (e.kind = 'sheet' and e.id <> 's-' || place) or (e.kind = 'report' and e.id <> 'r-' || above[2]) or (e.kind = 'model' and e.id <> 'm-' || place || '-' || (e.record ->> 'n'))
      or (e.kind = 'wording' and e.id <> 'w-' || (e.record ->> 'channel') || '-' || (e.record ->> 'n')) or (e.kind = 'desk' and e.id <> 'desk')
      or (e.kind = 'coding' and e.id <> 'k-' || lower(replace(e.record ->> 'key', ':', '-'))) or (e.kind = 'budget' and e.id <> 'b-' || place || '-' || (e.record ->> 'n')) or (e.kind in ('books', 'stockclose') and e.id <> 'x-' || place || '-' || (e.record ->> 'n'))
      or (e.kind = 'level' and e.id <> 'y-' || (e.record ->> 'placeId') || '-' || (e.record ->> 'variantId'))
      or (e.kind = 'season' and e.id <> 'n-' || (e.record ->> 'n')) or (e.kind = 'sitepage' and e.id not in ('home', 'about', 'relive', 'site')) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    rights := coalesce(private.rights_for(e.kind, coalesce(old.scope_id, place), case when old.data ? 'removed' then e.record else coalesce(old.data, e.record) end, everything, anywhere), '{}'::jsonb);
    -- The rights first, so that nobody learns from the answer what exists elsewhere.
    if old.id is not null and private.shown_record(e.kind, old.data, rights) is null then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
    if old.id is null and e.version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
    next_version := coalesce(old.version, 0) + 1;
    if old.data ? 'removed' then
      if e.record ? 'removed' then versions := versions || jsonb_build_object(e.kind || ':' || e.id, old.version); continue; end if;
      -- A day for a decision can be set again after it was taken away.
      -- A company comes back when it was joined with another one by mistake.
      if e.kind not in ('deadline', 'company') or e.version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
      old.data := null;
    elsif e.kind = 'release' and old.id is not null then
      -- Many people confirm the same version in the same minute, so each one only adds their own name.
      if (e.record - 'acks') <> (old.data - 'acks') then raise exception 'A released timetable cannot change.' using errcode = 'PT422'; end if;
      saved := old.data;
      if exists (select 1 from jsonb_array_elements(e.record -> 'acks') a where a ->> 'by' = who::text) and not exists (select 1 from jsonb_array_elements(old.data -> 'acks') a where a ->> 'by' = who::text) then
        saved := jsonb_set(saved, '{acks}', (old.data -> 'acks') || jsonb_build_array(jsonb_build_object('by', who, 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))));
      end if;
    elsif coalesce(old.version, 0) <> e.version then raise exception 'Somebody else changed this.' using errcode = 'PT409';
    end if;
    if e.kind <> 'release' or old.id is null then
      saved := case when web then private.merged_web(e.kind, old.data, e.record, rights, who) when cash then private.merged_money(e.kind, old.data, e.record, rights, who) when growth then private.merged_growth(e.kind, old.data, e.record, rights, who) when private.is_site_kind(e.kind) then private.merged_site(e.kind, old.data, e.record, rights, who) else private.merged_business(e.kind, old.data, e.record, rights, who) end;
    end if;

    -- Whoever buys cannot also decide on the supplier, unless their role may approve.
    if e.kind = 'vendor' and (old.data -> 'decisions') is distinct from (saved -> 'decisions') and not rights ? 'Purchases|approve' then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;

    if e.kind = 'booking' then
      if saved ->> 'caseId' is not null and not exists (select 1 from public.business_records b where b.kind = 'case' and b.id = saved ->> 'caseId' and b.scope_id = place) then raise exception 'Its case is not saved yet.' using errcode = 'PT424'; end if;
      if saved ->> 'dealN' is not null and saved ->> 'ended' is null and (old.id is null or (old.data -> 'dealN', old.data -> 'slot') is distinct from (saved -> 'dealN', saved -> 'slot')) then
        moved := moved || e.id;
      end if;
    elsif e.kind = 'order' then
      -- Also across events, where the buyer may not see the other order.
      select i ->> 'number' into twin from jsonb_array_elements(saved -> 'invoices') i where not i ? 'cancelled' and exists (select 1 from public.business_records b, jsonb_array_elements(b.data -> 'invoices') j
        where b.kind = 'order' and b.id <> e.id and not j ? 'cancelled' and b.data ->> 'vendorId' = saved ->> 'vendorId' and lower(btrim(j ->> 'number')) = lower(btrim(i ->> 'number'))) limit 1;
      if twin is not null then raise exception 'Invoice % from this supplier is already on another order. Nothing was added twice.', twin using errcode = 'PT422'; end if;
    end if;

    if old.data is not null and old.data = saved then versions := versions || jsonb_build_object(e.kind || ':' || e.id, old.version); continue; end if;
    if private.is_site_kind(e.kind) and (e.kind <> 'release' or old.id is null) then perform private.check_site(e.kind, e.id, place, old.data, saved, who); end if;
    if growth then
      -- An article, a guest or a question can turn out to belong to another event. Then both have to be open to this person.
      if old.data is not null and old.scope_id <> place and not coalesce(private.rights_for(e.kind, place, saved, everything, anywhere), '{}'::jsonb) ? private.growth_right(e.kind, saved) then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
      perform private.check_growth(e.kind, e.id, place, old.data, saved, who, everything -> 'company');
    end if;
    if cash then
      -- A stand that belongs to another event now. Then both have to be open to this person.
      if old.data is not null and old.scope_id <> place and not coalesce(private.rights_for(e.kind, place, saved, everything, anywhere), '{}'::jsonb) ? 'Catalog, stock & orders|edit' then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
      perform private.check_money(e.kind, e.id, place, old.data, saved, who);
      together := together || (e.kind || ':' || e.id);
    end if;
    if web then perform private.check_web(e.kind, e.id, place, old.data, saved, who); end if;
    if e.kind in ('slot', 'nomination', 'company') then touched := touched || e.id; end if;
    insert into public.business_records as b (kind, id, scope_id, data, version, created_by, updated_by) values (e.kind, e.id, place, saved, next_version, who, who)
      on conflict (kind, id) do update set data = excluded.data, scope_id = excluded.scope_id, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by;
    insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (who, place, e.kind, e.id, old.data, saved);
    versions := versions || jsonb_build_object(e.kind || ':' || e.id, next_version);
  end loop;
  -- Only when everything is in its new place, so that two agreed sets can change places in one step.
  for e in select b.id, b.scope_id, b.data from public.business_records b where b.kind = 'booking' and b.id = any (moved) loop
    select b.data ->> 'artist' into twin from public.business_records b where b.kind = 'booking' and b.scope_id = e.scope_id and b.id <> e.id and b.data ->> 'dealN' is not null and b.data ->> 'ended' is null
      and lower(btrim(b.data -> 'slot' ->> 'stage')) = lower(btrim(e.data -> 'slot' ->> 'stage')) and private.slot_range(b.data -> 'slot') && private.slot_range(e.data -> 'slot') limit 1;
    if twin is not null then raise exception '% already has this time on %.', twin, e.data -> 'slot' ->> 'stage' using errcode = 'PT422'; end if;
  end loop;
  -- One interview for each application, and one place for the person who left and the one who comes instead.
  if exists (select 1 from private.site_records('slot') x join private.site_records('slot') y on x.data ->> 'applicationId' = y.data ->> 'applicationId' and x.id <> y.id where x.id = any (touched)) then
    raise exception 'This application already has another time.' using errcode = 'PT422'; end if;
  if exists (select 1 from private.site_records('nomination') x left join private.site_records('nomination') y on y.id = x.data ->> 'replaces' where x.id = any (touched) and x.data ? 'replaces' and y.data ->> 'state' is distinct from 'revoked') then
    raise exception 'The earlier pass has to end in the same step.' using errcode = 'PT422'; end if;
  perform private.check_companies(touched);
  perform private.check_money_together(together);
  return versions;
end $$;

/* ---------- What visitors see ---------- */

create function private.released(data jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select r -> 'content' from jsonb_array_elements(data -> 'releases') r where r -> 'n' = data -> 'live'
$$;
-- Releases that are public now, and nothing about who wrote them. Drafts, plans, owners and earlier versions stay inside.
create function public.public_site() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'started', exists (select 1 from public.business_records x where x.kind in ('sitepage', 'siteevent', 'sitepost') and jsonb_array_length(x.data -> 'releases') > 0),
    'hiring', exists (select 1 from private.site_records('vacancy') x where x.data ->> 'state' <> 'draft'),
    'pages', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'n', x.data -> 'live', 'content', private.released(x.data))), '[]'::jsonb) from private.site_records('sitepage') x where jsonb_typeof(x.data -> 'live') = 'number'),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'scope', x.data -> 'scope', 'n', x.data -> 'live', 'at', x.data -> 'releases' -> 0 -> 'at', 'content', private.released(x.data)) order by x.created_at), '[]'::jsonb) from private.site_records('siteevent') x where jsonb_typeof(x.data -> 'live') = 'number'),
    'posts', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'scope', x.data -> 'scope', 'n', x.data -> 'live', 'at', x.data -> 'releases' -> 0 -> 'at', 'content', private.released(x.data)) order by x.created_at), '[]'::jsonb) from private.site_records('sitepost') x where jsonb_typeof(x.data -> 'live') = 'number'),
    'seasons', (select coalesce(jsonb_agg(jsonb_build_object('n', x.data -> 'n', 'title', x.data -> 'title') order by (x.data ->> 'n')::integer desc), '[]'::jsonb) from private.site_records('season') x
      where exists (select 1 from private.site_records('siteevent') e where jsonb_typeof(e.data -> 'live') = 'number' and private.released(e.data) -> 'season' = x.data -> 'n')),
    'recordings', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'eventId', x.data -> 'eventId', 'artist', x.data -> 'artist', 'link', x.data -> 'link') order by x.created_at), '[]'::jsonb) from private.site_records('recording') x
      where jsonb_typeof(x.data -> 'verified') = 'object' and exists (select 1 from private.site_records('siteevent') e where e.id = x.data ->> 'eventId' and jsonb_typeof(e.data -> 'live') = 'number')),
    'jobs', (select coalesce(jsonb_agg((select jsonb_object_agg(k, x.data -> k) from unnest(array['code', 'title', 'description', 'requirements', 'location', 'contract', 'start', 'end', 'closes', 'fee', 'per', 'questions', 'contact']) k where x.data ? k) order by x.created_at), '[]'::jsonb)
      from private.site_records('vacancy') x where x.data ->> 'state' = 'open' and coalesce(x.data ->> 'closes', '9999') >= private.today()::text),
    'hours', (select jsonb_build_object('from', x.data -> 'from', 'to', x.data -> 'to') from private.site_records('desk') x limit 1))
$$;
-- What the assistant may answer visitors from: released text for the public. One that was replaced is not in it.
create function public.public_facts() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'scope', r.scope_id, 'access', 'public', 'rights', r.data -> 'rights', 'owner', '', 'source', '', 'reviewBy', null, 'title', r.data -> 'released' -> 'title', 'text', r.data -> 'released' -> 'text', 'version', r.data -> 'released' -> 'version',
    'released', r.data -> 'released', 'from', r.data -> 'from', 'until', r.data -> 'until') order by r.created_at), '[]'::jsonb)
  from public.records r where r.kind = 'knowledge' and r.data ->> 'access' = 'public' and r.data ->> 'rights' = 'cleared' and jsonb_typeof(r.data -> 'released') = 'object'
    and not exists (select 1 from public.records x where x.kind = 'knowledge' and x.id <> r.id and x.data ->> 'replaces' = r.id and jsonb_typeof(x.data -> 'released') = 'object'
      and coalesce(x.data ->> 'from', '') <= private.today()::text and coalesce(nullif(x.data ->> 'until', ''), '9999') >= private.today()::text)
$$;

/* ---------- What visitors send ---------- */

-- As nextId() in src/data/numbering.ts, without letters and digits that look alike.
create function private.new_id(letter text) returns text language plpgsql volatile security definer set search_path = '' as $$
declare made text;
begin
  loop
    made := letter || substr('abcdefghjkmnpqrstuvwxyz', 1 + floor(random() * 23)::integer, 1) || (select string_agg(substr('abcdefghjkmnpqrstuvwxyz23456789', 1 + floor(random() * 31)::integer, 1), '') from generate_series(1, 5));
    exit when not exists (select 1 from public.business_records b where b.id = made);
  end loop;
  return made;
end $$;
create function private.stamp_now() returns text language sql stable set search_path = '' as $$ select to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') $$;
-- A record that nobody of the team wrote. The history has no name for it.
create function private.keep(k text, key text, place text, new_data jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare before jsonb;
begin
  select b.data into before from public.business_records b where b.kind = k and b.id = key for update;
  insert into public.business_records as b (kind, id, scope_id, data) values (k, key, place, new_data)
    on conflict (kind, id) do update set data = excluded.data, version = b.version + 1, updated_at = now(), updated_by = null;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (null, place, k, key, before, new_data);
end $$;

-- An application from the website. Sending it twice changes nothing and gives the same answer, so nobody learns from it who applied.
create function public.apply_for_job(job text, form jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare
  v public.business_records;
  person text;
  app public.business_records;
  mail text := lower(btrim(coalesce(form ->> 'email', '')));
  key text;
  stamp text := private.stamp_now();
begin
  if jsonb_typeof(form) is distinct from 'object' or length(form::text) > 60000 or coalesce(jsonb_typeof(form -> 'answers'), '') <> 'array' then raise exception 'This is not complete, or it is too long.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon business'));
  select * into v from public.business_records b where b.kind = 'vacancy' and not b.data ? 'removed' and lower(b.data ->> 'code') = lower(job);
  if v.id is null or v.data ->> 'state' <> 'open' or coalesce(v.data ->> 'closes', '9999') < private.today()::text then raise exception 'This role does not take applications now.' using errcode = 'PT422'; end if;
  if btrim(coalesce(form ->> 'name', '')) = '' then raise exception 'Enter a name.' using errcode = 'PT422'; end if;
  if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(mail) > 320 or length(form ->> 'name') > 500 or length(coalesce(form ->> 'phone', '')) > 500 then raise exception 'Enter a full email address.' using errcode = 'PT422'; end if;
  if btrim(coalesce(form ->> 'availability', '')) = '' then raise exception 'Say when you can work.' using errcode = 'PT422'; end if;
  if jsonb_array_length(form -> 'answers') <> jsonb_array_length(v.data -> 'questions') or exists (select 1 from jsonb_array_elements(form -> 'answers') a where jsonb_typeof(a) <> 'string' or btrim(a #>> '{}') = '') then raise exception 'Answer every question.' using errcode = 'PT422'; end if;
  if coalesce(form ->> 'portfolio', '') <> '' and (form ->> 'portfolio' !~* '^https?://[^\s]+$' or length(form ->> 'portfolio') > 2000) then raise exception 'Paste a full link that starts with https://' using errcode = 'PT422'; end if;

  select x.id into person from private.site_records('candidate') x where lower(x.data ->> 'email') = mail;
  if person is null then
    person := private.new_id('p');
    perform private.keep('candidate', person, 'company', jsonb_build_object('id', person, 'name', btrim(form ->> 'name'), 'email', mail, 'phone', btrim(coalesce(form ->> 'phone', ''))));
  end if;
  select * into app from public.business_records b where b.kind = 'application' and not b.data ? 'removed' and b.data ->> 'candidateId' = person and b.data ->> 'vacancyId' = v.id and b.data ->> 'stage' not in ('declined', 'withdrawn') limit 1;
  if app.id is not null then return app.data ->> 'code'; end if;
  key := private.new_id('a');
  perform private.keep('application', key, v.scope_id, jsonb_build_object('id', key, 'code', 'A-' || upper(substr(key, 2)), 'vacancyId', v.id, 'candidateId', person, 'at', stamp, 'stage', 'received', 'availability', btrim(form ->> 'availability'),
    'experience', btrim(coalesce(form ->> 'experience', '')), 'portfolio', coalesce(form ->> 'portfolio', ''), 'answers', (select coalesce(jsonb_agg(btrim(a #>> '{}') order by n), '[]'::jsonb) from jsonb_array_elements(form -> 'answers') with ordinality x(a, n)),
    'reviews', '[]'::jsonb, 'offers', '[]'::jsonb, 'caseId', null, 'history', jsonb_build_array(jsonb_build_object('id', 'h1', 'by', 'party', 'at', stamp, 'text', 'Applied for ' || (v.data ->> 'title') || ' on the website', 'notify', 'fon'))));
  return 'A-' || upper(substr(key, 2));
end $$;

-- The browser of a visitor keeps the key of their conversation. Here is only its hash, so nobody who reads this table can open one.
create table public.visitor_talks (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  conversation_id text not null unique,
  created_at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
create function private.talk_of(key text) returns text language sql stable security definer set search_path = '' as $$
  select t.conversation_id from public.visitor_talks t where t.key_hash = encode(sha256(convert_to(key, 'UTF8')), 'hex') and t.used_at > now() - interval '30 days'
$$;
-- Only what the visitor may read again: their words and ours. No names, checks or notes of the team.
create function public.visitor_talk(key text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('scope', x.data -> 'scope', 'people', x.data -> 'people', 'lines', (select jsonb_agg(jsonb_build_object('from', l -> 'from', 'text', l -> 'text', 'at', l -> 'at') order by n) from jsonb_array_elements(x.data -> 'lines') with ordinality y(l, n)))
  from private.site_records('conversation') x where x.id = private.talk_of(key)
$$;
-- `answer` is what the assistant found: text, source and topic. When a person took over in the meantime, it is left out.
create function public.visitor_writes(key text, place text, page text, said text, answer jsonb) returns void language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  id text := private.talk_of(key);
  c jsonb;
  stamp text := private.stamp_now();
  urgent boolean := coalesce(answer ->> 'topic', '') = 'Safety';
  mine jsonb := jsonb_build_object('from', 'guest', 'text', btrim(said), 'source', null, 'by', 'party', 'at', stamp);
begin
  if length(key) <> 43 or btrim(coalesce(said, '')) = '' or length(said) > 2000 or length(coalesce(page, '')) > 500 or jsonb_typeof(answer -> 'text') is distinct from 'string' then raise exception 'Write a question of at most 2,000 characters.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon business'));
  if id is null then
    -- A whole site full of questions in one hour is not a crowd of visitors.
    if (select count(*) from public.visitor_talks t where t.created_at > now() - interval '1 hour') >= 500 then raise exception 'We get too many questions right now. Try again later.' using errcode = 'PT429'; end if;
    if place <> '' and not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Choose the event first, so the answer is the right one.' using errcode = 'PT422'; end if;
    id := private.new_id('v');
    c := jsonb_build_object('id', id, 'scope', place, 'inbox', 'Website live chat', 'guest', 'Website visitor', 'topic', '', 'urgent', false, 'ownerId', '', 'due', '', 'lines', '[]'::jsonb, 'checked', null, 'closed', null, 'people', false, 'page', page, 'by', 'party', 'at', stamp);
    insert into public.visitor_talks (key_hash, conversation_id) values (encode(sha256(convert_to(key, 'UTF8')), 'hex'), id);
  else
    select x.data into c from private.site_records('conversation') x where x.id = id;
    if c is null then raise exception 'This conversation is gone. Start again.' using errcode = 'PT410'; end if;
    if jsonb_array_length(c -> 'lines') >= 200 then raise exception 'This conversation is very long. Start a new one.' using errcode = 'PT422'; end if;
    update public.visitor_talks t set used_at = now() where t.conversation_id = id;
  end if;
  if (c ->> 'people')::boolean then
    c := c || jsonb_build_object('closed', null, 'lines', (c -> 'lines') || jsonb_build_array(mine), 'due', to_char((now() + case when (c ->> 'urgent')::boolean then interval '1 hour' else interval '24 hours' end) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  else
    c := c || jsonb_build_object('closed', null, 'lines', (c -> 'lines') || jsonb_build_array(mine, jsonb_build_object('from', 'assistant', 'text', answer -> 'text', 'source', coalesce(answer -> 'source', 'null'::jsonb), 'by', 'assistant', 'at', stamp)));
    if coalesce(answer ->> 'topic', '') <> '' then
      c := c || jsonb_build_object('people', true, 'topic', left(answer ->> 'topic', 200), 'urgent', urgent, 'due', to_char((now() + case when urgent then interval '1 hour' else interval '24 hours' end) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
    end if;
  end if;
  perform private.keep('conversation', id, coalesce(nullif(c ->> 'scope', ''), 'company'), c);
end $$;

/* ---------- Who may use the API ---------- */

alter table public.visitor_talks enable row level security;
revoke all on public.visitor_talks from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.public_site(), public.public_facts(), public.apply_for_job(text, jsonb), public.visitor_talk(text), public.visitor_writes(text, text, text, text, jsonb) from public;
grant execute on function public.public_site(), public.public_facts(), public.apply_for_job(text, jsonb), public.visitor_talk(text), public.visitor_writes(text, text, text, text, jsonb) to anon, authenticated;
