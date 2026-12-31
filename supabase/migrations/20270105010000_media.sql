-- The Media Library and the Asset Library, and the two kinds of links that lead out of them: files for somebody to look at, and a request that somebody answers with files.
-- One record for each file, with all its versions. Shelves, tasks and links only point at it, so taking a file back closes it everywhere at once.
-- src/data/shared-media.ts says what a record looks like and what may change in it. Here is who may do it, and what has to be true between two records.

alter table public.business_records drop constraint business_records_kind_check;
alter table public.business_records add constraint business_records_kind_check check (kind in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order',
    'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map',
    'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours',
    'company', 'join', 'place', 'opportunity', 'agreement', 'sheet', 'intake', 'guest', 'wording', 'contact', 'profile', 'merge', 'bounce', 'buyer', 'pause', 'segment',
    'campaign', 'page', 'tier', 'promoter', 'placement', 'report', 'import', 'choice', 'touch', 'model', 'ruling', 'count', 'channel', 'message', 'run', 'journey',
    'stage', 'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk',
    'product', 'location', 'price', 'match', 'transfer', 'till', 'stockcount', 'posting', 'hold', 'level', 'cashcount', 'stockclose', 'expense', 'coding', 'rate', 'budget',
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote',
    'season', 'sitepage', 'siteevent', 'sitepost', 'recording', 'outsider', 'access', 'arrival', 'reading',
    'mediafolder', 'mediafile', 'shelfitem', 'taskfile', 'mediashare', 'mediaintake', 'favourite', 'mediasearch'));

create function private.is_media_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('mediafolder', 'mediafile', 'shelfitem', 'taskfile', 'mediashare', 'mediaintake', 'favourite', 'mediasearch')
$$;
create or replace function private.business_rights(scope text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(f || '|' || r, true) filter (where private.has_right(scope, f, r::public.access_right)), '{}'::jsonb)
    || case when private.is_staff_in(scope) then '{"staff": true}'::jsonb else '{}'::jsonb end
    || case when private.has_right(scope, 'Budgets, cash & settlements', 'read') and private.has_right(scope, 'Budgets, cash & settlements', 'finance') then '{"Offers|finance": true, "Purchases|finance": true, "Crew & freelancers|finance": true,
      "Vendors & venue|finance": true, "Sponsor pipeline|finance": true, "Partners & Local Heroes|finance": true, "Promoter & creator links|finance": true, "Catalog, stock & orders|finance": true}'::jsonb else '{}'::jsonb end
  from unnest(array['Bookings', 'Offers', 'Advancing', 'Artist approvals', 'Visual production / LIVUALS', 'Purchases', 'Vendors & venue', 'Contracts & onboarding', 'Crew & freelancers',
    'Partners & Local Heroes', 'Forms, consent & access', 'Sponsorship fulfilment', 'Sponsor pipeline', 'Sponsorship proposals',
    'Production overview', 'Stage scheduling', 'Show day', 'Readiness & documents', 'Accreditation planning',
    'Performance', 'Customer journey', 'Campaign drafts', 'Audience CRM', 'Automated journeys', 'Posts & calendar', 'Promoter & creator links', 'Customer service', 'PR workspace', 'Website CMS',
    'Ads & decisions', 'Attribution', 'Ticket sales', 'Budgets, cash & settlements', 'Catalog, stock & orders',
    'Media Library', 'Asset Library', 'Moodboard', 'Reference bank']) f cross join unnest(array['read', 'edit', 'approve', 'share', 'finance']) r
$$;

/* ---------- Who sees what ---------- */

-- Files of the company are for everybody who works at FoN. A file of an event is for its Media Library, and for whoever has it on a shelf or on a task there.
-- Moodboard and Reference bank are two collections of the shelf with their own screens. Favourites and saved searches are private.
create function private.media_rights(kind text, place text, data jsonb, rights jsonb, anywhere jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  here jsonb := coalesce(rights -> place, '{}'::jsonb);
  asset text := data ->> 'id';
begin
  if kind in ('favourite', 'mediasearch') then return case when data ->> 'personId' = private.me()::text then '{"mine": true}'::jsonb else '{}'::jsonb end; end if;
  if kind = 'mediafolder' then return anywhere; end if;
  if kind = 'taskfile' then return case when rights ? place then '{"taskfile|read": true, "taskfile|edit": true}'::jsonb else '{}'::jsonb end; end if;
  if kind <> 'mediafile' or here ? 'Media Library|read' then return here; end if;
  return case when (place = 'company' and anywhere ? 'staff')
    or exists (select 1 from private.site_records('shelfitem') x where x.data ->> 'assetId' = asset and private.shown_media('shelfitem', x.data, rights -> x.scope_id) is not null)
    or exists (select 1 from private.site_records('taskfile') x where x.data ->> 'assetId' = asset and rights ? x.scope_id) then '{"Media Library|read": true}'::jsonb else '{}'::jsonb end;
end $$;
create function private.shelf_right(collection text, r jsonb, what text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce((r ? 'Asset Library|read' and r ? ('Asset Library|' || what)) or (collection = 'Moodboard' and r ? 'Moodboard|read' and r ? ('Moodboard|' || what)) or (collection = 'References' and r ? 'Reference bank|read' and r ? ('Reference bank|' || what)), false)
$$;
create function private.shown_media(kind text, data jsonb, r jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when case kind when 'favourite' then r ? 'mine' when 'mediasearch' then r ? 'mine' when 'taskfile' then r ? 'taskfile|read'
    when 'mediafolder' then r ? 'Media Library|read' or r ? 'Asset Library|read' when 'shelfitem' then r ? 'Media Library|read' or private.shelf_right(data ->> 'collection', r, 'read')
    else r ? 'Media Library|read' end then data end
$$;
create or replace function private.rights_for(kind text, place text, data jsonb, rights jsonb, anywhere jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  person jsonb := data;
  about text := case kind when 'profile' then data ->> 'id' when 'merge' then data ->> 'keep' when 'bounce' then data ->> 'contactId' when 'pause' then data ->> 'contactId' end;
  own jsonb;
begin
  if kind = 'outsider' then
    if not exists (select 1 from public.business_records a where a.kind = 'access' and a.data ->> 'contactId' = data ->> 'id') then
      return case when exists (select 1 from unnest(array['local-hero', 'candidate', 'vendor', 'artist', 'partner', 'sponsor']) o where anywhere ? (private.outside_function(o) || '|edit')) then '{"outsider|read": true, "outsider|edit": true}'::jsonb else '{}'::jsonb end;
    end if;
    select jsonb_object_agg('outsider|' || w, true) into own from public.business_records a, unnest(array['read', 'edit']) w
      where a.kind = 'access' and a.data ->> 'contactId' = data ->> 'id' and rights -> a.scope_id ? (private.outside_function(a.data ->> 'role') || '|' || w);
    return coalesce(own, '{}'::jsonb);
  elsif kind = 'reading' then
    return case when rights -> place ? 'Readiness & documents|read' or exists (select 1 from public.business_records a where a.kind = 'access' and a.id = data ->> 'accessId' and rights -> place ? (private.outside_function(a.data ->> 'role') || '|read')) then '{"reading|read": true}'::jsonb else '{}'::jsonb end;
  end if;
  if private.is_media_kind(kind) then return private.media_rights(kind, place, data, rights, anywhere); end if;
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
  select case when private.is_media_kind(kind) then private.shown_media(kind, data, r) when private.is_portal_kind(kind) then private.shown_portal(kind, data, r)
    when private.is_web_kind(kind) then case when r ? 'Website CMS|read' then data end when private.is_money_kind(kind) then private.shown_money(kind, data, r) when private.is_growth_kind(kind) then private.shown_growth(kind, data, r)
    when private.is_site_kind(kind) then private.shown_site(kind, data, r) else private.shown_business(kind, data, r) end
$$;

/* ---------- What somebody may change ---------- */

create function private.merged_media(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  reads boolean := coalesce(r ? 'Media Library|read', false);
  edits boolean := reads and r ? 'Media Library|edit';
  approves boolean := reads and r ? 'Media Library|approve';
  parts constant text[] := array['versions', 'blocked', 'log'];
  plain constant text[] := array['review', 'reviewerId', 'use'];
  v jsonb;
  w jsonb;
  i integer;
  no constant text := 'Your role cannot change this here.';
  fixed constant text := 'What was already sent or written down cannot change.';
begin
  if old is not null and old = new then return new; end if;
  if kind = 'mediafile' then
    -- Somebody may add a file and answer its review before the first save, so a new file is checked like any other.
    if old is null and not edits then raise exception '%', no using errcode = 'PT403'; end if;
    if not edits and (not approves or (old - parts) <> (new - parts) or jsonb_array_length(old -> 'versions') <> jsonb_array_length(new -> 'versions')) then raise exception '%', no using errcode = 'PT403'; end if;
    for i in 0 .. jsonb_array_length(new -> 'versions') - 1 loop
      v := old -> 'versions' -> i; w := new -> 'versions' -> i;
      -- An answer to a version is for whoever may approve. Everything else is for whoever may edit.
      if jsonb_typeof(w -> 'review') = 'object' and v -> 'review' is distinct from w -> 'review' and not approves then raise exception '%', no using errcode = 'PT403'; end if;
      if not edits and (v - 'review') <> (w - 'review') then raise exception '%', no using errcode = 'PT403'; end if;
    end loop;
    if old -> 'blocked' is distinct from new -> 'blocked' and (old -> 'blocked' ->> 'kind' = 'withdrawn' or new -> 'blocked' ->> 'kind' = 'withdrawn' or not edits) and not approves then raise exception '%', no using errcode = 'PT403'; end if;
    return new;
  end if;
  if not coalesce(case kind when 'favourite' then r ? 'mine' when 'mediasearch' then r ? 'mine' when 'taskfile' then r ? 'taskfile|edit'
    when 'shelfitem' then private.shelf_right(new ->> 'collection', r, 'edit') and (old is null or private.shelf_right(old ->> 'collection', r, 'edit'))
    when 'mediashare' then reads and r ? 'Media Library|share' else edits end, false) then raise exception '%', no using errcode = 'PT403'; end if;
  if kind in ('mediashare', 'mediaintake') and old is null and new ->> 'by' is distinct from who::text then raise exception 'This was written under another name.' using errcode = 'PT422'; end if;
  if kind = 'mediashare' and jsonb_typeof(old -> 'revoked') = 'object' then raise exception 'This link was switched off. Make a new one.' using errcode = 'PT422'; end if;
  -- Files come in only through the link of the request, so a receipt always says who really sent them.
  if kind = 'mediaintake' and jsonb_array_length(new -> 'receipts') <> coalesce(jsonb_array_length(old -> 'receipts'), 0) then raise exception '%', fixed using errcode = 'PT422'; end if;
  return new;
end $$;

-- A file that somebody points at has to be there, in the same event or in the company, and this person has to see it. Otherwise pointing at it would open it.
create function private.check_media_ref(asset text, pin jsonb, place text, everything jsonb, anywhere jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
declare f public.business_records;
begin
  select * into f from public.business_records b where b.kind = 'mediafile' and b.id = asset;
  if f.id is null then raise exception 'Its file is not saved yet.' using errcode = 'PT424'; end if;
  if private.shown_media('mediafile', f.data, private.media_rights('mediafile', f.scope_id, f.data, everything, anywhere)) is null then raise exception 'You cannot use this file here.' using errcode = 'PT403'; end if;
  if f.scope_id not in ('company', place) then raise exception '% belongs to another event.', f.data ->> 'name' using errcode = 'PT422'; end if;
  if jsonb_typeof(pin) = 'number' and pin::integer > jsonb_array_length(f.data -> 'versions') then raise exception 'This version does not exist.' using errcode = 'PT422'; end if;
end $$;
create function private.check_media(kind text, key text, place text, old jsonb, saved jsonb, everything jsonb, anywhere jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  x record;
  parent text := coalesce(saved ->> 'parentId', '');
begin
  if saved ? 'removed' then return; end if;
  if kind = 'mediafolder' then
    if parent <> '' and not exists (select 1 from private.site_records('mediafolder') f where f.id = parent) then raise exception 'The folder around it is not saved yet.' using errcode = 'PT424'; end if;
  elsif kind = 'mediafile' then
    if exists (select 1 from private.site_records('mediafile') f, jsonb_array_elements(f.data -> 'versions') a, jsonb_array_elements(saved -> 'versions') b where f.id <> key and a ->> 'link' = b ->> 'link') then
      raise exception 'This file is already in the library, under another name.' using errcode = 'PT422'; end if;
    if old is not null and place <> 'company' and old ->> 'scope' is distinct from place and (exists (select 1 from private.site_records('shelfitem') s where s.data ->> 'assetId' = key and s.scope_id <> place)
      or exists (select 1 from private.site_records('taskfile') t where t.data ->> 'assetId' = key and t.scope_id <> place)
      or exists (select 1 from private.site_records('mediashare') l, jsonb_array_elements(l.data -> 'refs') q where q ->> 'assetId' = key and l.scope_id <> place and jsonb_typeof(l.data -> 'revoked') = 'null')) then
      raise exception 'Another event uses this file. Take it off its shelf, its task or its link first.' using errcode = 'PT422'; end if;
  elsif kind = 'shelfitem' then
    if old is null or old -> 'pin' is distinct from saved -> 'pin' then perform private.check_media_ref(saved ->> 'assetId', saved -> 'pin', place, everything, anywhere); end if;
    if exists (select 1 from private.site_records('shelfitem') s where s.id <> key and s.scope_id = place and s.data ->> 'assetId' = saved ->> 'assetId' and s.data ->> 'channel' = saved ->> 'channel' and lower(btrim(s.data ->> 'collection')) = lower(btrim(saved ->> 'collection'))) then
      raise exception 'This file is already there for the same use.' using errcode = 'PT422'; end if;
  elsif kind = 'taskfile' then
    if old is null and not exists (select 1 from public.work t where t.id = saved ->> 'workId' and t.scope_id = place) then raise exception 'Its task is not saved yet.' using errcode = 'PT424'; end if;
    if old is null or old -> 'pin' is distinct from saved -> 'pin' then perform private.check_media_ref(saved ->> 'assetId', saved -> 'pin', place, everything, anywhere); end if;
    if exists (select 1 from private.site_records('taskfile') t where t.id <> key and t.data ->> 'workId' = saved ->> 'workId' and t.data ->> 'assetId' = saved ->> 'assetId') then raise exception 'This file is already on this task.' using errcode = 'PT422'; end if;
  elsif kind = 'mediashare' then
    if old -> 'refs' is distinct from saved -> 'refs' or old -> 'scope' is distinct from saved -> 'scope' then
      for x in select q ->> 'assetId' as asset, q -> 'pin' as pin from jsonb_array_elements(saved -> 'refs') q loop perform private.check_media_ref(x.asset, x.pin, place, everything, anywhere); end loop;
    end if;
  elsif kind = 'favourite' then
    if not exists (select 1 from private.site_records('mediafile') f where f.id = saved ->> 'assetId' and private.shown_media('mediafile', f.data, private.media_rights('mediafile', f.scope_id, f.data, everything, anywhere)) is not null) then
      raise exception 'You cannot use this file here.' using errcode = 'PT403'; end if;
  elsif kind = 'mediaintake' then
    for x in select a ->> 'assetId' as asset from jsonb_array_elements(saved -> 'receipts') c, jsonb_array_elements(c -> 'files') a where a ->> 'state' = 'accepted' loop
      if not exists (select 1 from private.site_records('mediafile') f where f.id = x.asset) then raise exception 'Its file is not saved yet.' using errcode = 'PT424'; end if;
    end loop;
  end if;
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
  outside boolean;
  media boolean;
  fresh text[] := '{}';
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
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote', 'season', 'sitepage', 'siteevent', 'sitepost', 'recording', 'outsider', 'access', 'arrival', 'reading',
    'mediafolder', 'mediafile', 'shelfitem', 'taskfile', 'mediashare', 'mediaintake', 'favourite', 'mediasearch'], x.kind), x.record ? 'replaces', coalesce(x.record ->> 'parentId', '') <> '', x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    growth := private.is_growth_kind(e.kind);
    cash := private.is_money_kind(e.kind);
    web := private.is_web_kind(e.kind);
    outside := private.is_portal_kind(e.kind);
    media := private.is_media_kind(e.kind);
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
    if private.is_company_wide(e.kind) or e.kind in ('season', 'sitepage', 'recording', 'outsider', 'mediafolder', 'favourite', 'mediasearch') then place := 'company'; end if;
    if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
    -- The id says what these are about, so it cannot say something else.
    if (e.kind = 'map' and e.id <> 'm-' || place) or (e.kind = 'deadline' and e.id <> 'd-' || (e.record ->> 'gate') || '-' || place) or (e.kind in ('plan', 'hours', 'profile') and e.id <> above[2])
      or (e.kind = 'sheet' and e.id <> 's-' || place) or (e.kind = 'report' and e.id <> 'r-' || above[2]) or (e.kind = 'model' and e.id <> 'm-' || place || '-' || (e.record ->> 'n'))
      or (e.kind = 'wording' and e.id <> 'w-' || (e.record ->> 'channel') || '-' || (e.record ->> 'n')) or (e.kind = 'desk' and e.id <> 'desk')
      or (e.kind = 'coding' and e.id <> 'k-' || lower(replace(e.record ->> 'key', ':', '-'))) or (e.kind = 'budget' and e.id <> 'b-' || place || '-' || (e.record ->> 'n')) or (e.kind in ('books', 'stockclose') and e.id <> 'x-' || place || '-' || (e.record ->> 'n'))
      or (e.kind = 'level' and e.id <> 'y-' || (e.record ->> 'placeId') || '-' || (e.record ->> 'variantId'))
      or (e.kind = 'season' and e.id <> 'n-' || (e.record ->> 'n')) or (e.kind = 'sitepage' and e.id not in ('home', 'about', 'relive', 'site')) or (e.kind = 'arrival' and e.id <> 'i-' || place || '-' || (e.record ->> 'n')) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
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
      saved := case when media then private.merged_media(e.kind, old.data, e.record, rights, who) when outside then private.merged_portal(e.kind, old.data, e.record, rights, who) when web then private.merged_web(e.kind, old.data, e.record, rights, who) when cash then private.merged_money(e.kind, old.data, e.record, rights, who) when growth then private.merged_growth(e.kind, old.data, e.record, rights, who) when private.is_site_kind(e.kind) then private.merged_site(e.kind, old.data, e.record, rights, who) else private.merged_business(e.kind, old.data, e.record, rights, who) end;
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
    if media then
      -- A file or a link that belongs to another event now. Then both have to be open to this person.
      if old.data is not null and old.scope_id <> place then perform private.merged_media(e.kind, null, case when e.kind = 'mediashare' then saved || jsonb_build_object('by', who) else saved end, private.rights_for(e.kind, place, saved, everything, anywhere), who); end if;
      perform private.check_media(e.kind, e.id, place, old.data, saved, everything, anywhere);
    end if;
    if outside then perform private.check_portal(e.kind, e.id, place, old.data, saved); end if;
    if e.kind = 'outsider' and old.id is null then fresh := fresh || e.id; end if;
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
  if exists (select 1 from unnest(fresh) x(id) where not exists (select 1 from private.site_records('access') a where a.data ->> 'contactId' = x.id)) then raise exception 'Choose what this person may see.' using errcode = 'PT422'; end if;
  return versions;
end $$;

/* ---------- Links for people without an account ---------- */

-- Whoever has the address opens it. Here is only its hash, so nobody who reads this table can open one. A new address ends the one before.
create table public.media_links (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('mediashare', 'mediaintake')),
  record_id text not null,
  made_by uuid references public.people (id) on delete set null,
  made_at timestamptz not null default now(),
  unique (kind, record_id)
);
create function public.make_media_link(about text, record text, hash text) returns void language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  b public.business_records;
  r jsonb;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if about not in ('mediashare', 'mediaintake') or hash !~ '^[0-9a-f]{64}$' then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  select * into b from public.business_records x where x.kind = about and x.id = record;
  if b.id is null then raise exception 'This is not saved yet. Try again in a moment.' using errcode = 'PT424'; end if;
  r := case when private.can_open(b.scope_id) then private.business_rights(b.scope_id) end;
  if not coalesce(r ? 'Media Library|read' and r ? case about when 'mediashare' then 'Media Library|share' else 'Media Library|edit' end, false) then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
  if about = 'mediashare' and not private.link_is_open(b.data) then raise exception 'This link has ended. Make a new one.' using errcode = 'PT422'; end if;
  if about = 'mediaintake' and b.data -> 'closed' = 'true'::jsonb then raise exception 'This request is closed. Open it again first.' using errcode = 'PT422'; end if;
  insert into public.media_links as l (key_hash, kind, record_id, made_by) values (hash, about, record, who)
    on conflict (kind, record_id) do update set key_hash = excluded.key_hash, made_by = excluded.made_by, made_at = now();
end $$;
create function private.link_is_open(share jsonb) returns boolean language sql stable set search_path = '' as $$
  select jsonb_typeof(share -> 'revoked') = 'null' and (jsonb_typeof(share -> 'until') = 'null' or share ->> 'until' >= private.today()::text)
$$;
-- What an address leads to right now. The same answer for everything that is not open, so nobody learns why.
create function private.linked(hash text, wanted text default null) returns public.business_records language plpgsql stable security definer set search_path = '' as $$
declare b public.business_records;
begin
  select x.* into b from public.media_links l join public.business_records x on x.kind = l.kind and x.id = l.record_id where l.key_hash = hash and not x.data ? 'removed' and (wanted is null or l.kind = wanted);
  if b.id is null or (b.kind = 'mediashare' and not private.link_is_open(b.data)) then raise exception 'This link is not open. It ended, or it is not complete. Ask the person who sent it.' using errcode = 'PT404'; end if;
  return b;
end $$;
-- Only for the server of the portal. It draws the page from this, and never sends it on.
create function public.outside_link(hash text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b public.business_records := private.linked(hash);
begin
  return jsonb_build_object('kind', b.kind, 'version', b.version, 'record', b.data,
    'files', case when b.kind = 'mediashare' then (select coalesce(jsonb_agg(f.data), '[]'::jsonb) from private.site_records('mediafile') f where f.id in (select q ->> 'assetId' from jsonb_array_elements(b.data -> 'refs') q)) else '[]'::jsonb end,
    'names', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)), '[]'::jsonb) from public.people p where p.id::text = b.data ->> 'ownerId'));
end $$;
-- The server also looks whether the page shows this file.
create function public.outside_link_file(hash text, file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.business_records := private.linked(hash, 'mediashare');
  f public.files;
begin
  select * into f from public.files x where x.id = file and x.ready_at is not null;
  if f.id is null or not exists (select 1 from private.site_records('mediafile') a where a.id in (select q ->> 'assetId' from jsonb_array_elements(b.data -> 'refs') q) and position('/files/' || f.id in (a.data -> 'versions')::text) > 0) then perform private.no_file(); end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size);
end $$;

/* ---------- Files that come in through a request ---------- */

alter table public.files add column intake_id text;
create index files_by_intake on public.files (intake_id);
drop function private.start_file(text, bigint, uuid, uuid);
drop function private.coming_file(uuid, uuid, uuid);
drop function private.finish_file(uuid, text, text, uuid, uuid);
create function private.start_file(name text, size bigint, person uuid, guest uuid, intake text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare made uuid; old uuid[];
begin
  if coalesce(btrim(name), '') = '' or length(name) > 200 then raise exception 'This file needs a shorter name.' using errcode = 'PT422'; end if;
  if size is null or size < 1 then raise exception 'This file is empty.' using errcode = 'PT422'; end if;
  if size > 209715200 then raise exception 'This file is larger than 200 MB. Put it in Google Drive and paste its link.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon files'));
  with gone as (delete from public.files f where f.ready_at is null and f.created_at < now() - interval '1 day' returning f.id) select coalesce(array_agg(g.id), '{}') into old from gone g;
  if (select count(*) from public.files f where f.ready_at is null and (f.made_by = person or f.guest_id = guest or f.intake_id = intake)) >= 20 then raise exception 'Too many uploads are not finished yet. Finish them, or try again tomorrow.' using errcode = 'PT429'; end if;
  if guest is not null and (select coalesce(sum(f.size), 0) from public.files f where f.guest_id = guest) + size > 1073741824 then raise exception 'You have sent 1 GB already. Ask your FoN contact how to send more.' using errcode = 'PT422'; end if;
  if intake is not null and (select coalesce(sum(f.size), 0) from public.files f where f.intake_id = intake) + size > 2147483648 then raise exception 'This request has 2 GB already. Ask your FoN contact how to send more.' using errcode = 'PT422'; end if;
  if (select coalesce(sum(f.size), 0) from public.files f) + size > 10737418240 then raise exception 'The file storage of the portal is full. Paste a link instead, and tell an administrator.' using errcode = 'PT422'; end if;
  insert into public.files (name, size, made_by, guest_id, intake_id) values (btrim(name), size, person, guest, intake) returning id into made;
  return jsonb_build_object('id', made, 'old', to_jsonb(old));
end $$;
create function private.coming_file(file uuid, person uuid, guest uuid, intake text default null) returns public.files language plpgsql stable security definer set search_path = '' as $$
declare f public.files;
begin
  select * into f from public.files x where x.id = file and x.ready_at is null and (x.made_by = person or x.guest_id = guest or x.intake_id = intake);
  if f.id is null then perform private.no_file(); end if;
  return f;
end $$;
create function private.finish_file(file uuid, kind text, hash text, person uuid, guest uuid, intake text default null) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.coming_file(file, person, guest, intake);
  update public.files f set type = kind, sha256 = hash, ready_at = now() where f.id = file;
end $$;
create or replace function private.note_files() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  what constant text := tg_argv[0];
  row_now jsonb := to_jsonb(new);
  row_was text := case when tg_op = 'UPDATE' then to_jsonb(old)::text end;
  key text := case when what in ('business', 'record') then (row_now ->> 'kind') || ':' || (row_now ->> 'id') else row_now ->> 'id' end;
  has uuid[] := array(select distinct m[1]::uuid from regexp_matches(row_now::text, '/files/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', 'g') m);
  contact text := nullif(current_setting('fon.contact', true), '');
  intake text := nullif(current_setting('fon.intake', true), '');
  who uuid := private.me();
  f public.files;
begin
  delete from public.file_uses u where u.place = what and u.record_id = key and not u.file_id = any (has);
  for f in select x.* from public.files x where x.id = any (has) and (regexp_count(row_now::text, '/files/' || x.id) > regexp_count(row_was, '/files/' || x.id)
    or not exists (select 1 from public.file_uses u where u.file_id = x.id and u.place = what and u.record_id = key)) loop
    if f.ready_at is null or not coalesce(case when who is not null then f.made_by = who or private.may_open_file(f)
      when contact is not null then f.guest_id = private.guest_of(private.mail_of(contact))
      when intake is not null then f.intake_id = intake end, false) then
      raise exception 'You cannot use the file “%” here. Upload it again, or paste another link.', f.name using errcode = 'PT403';
    end if;
    insert into public.file_uses (file_id, place, record_id) values (f.id, what, key) on conflict do nothing;
  end loop;
  return new;
end $$;

create function private.open_intake(hash text) returns public.business_records language plpgsql stable security definer set search_path = '' as $$
declare b public.business_records := private.linked(hash, 'mediaintake');
begin
  if b.data -> 'closed' = 'true'::jsonb then raise exception 'This request is closed.' using errcode = 'PT422'; end if;
  return b;
end $$;
create function public.outside_link_start(hash text, name text, size bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare b public.business_records := private.open_intake(hash);
begin return private.start_file(name, size, null, null, b.id); end $$;
create function public.outside_link_coming(hash text, file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare b public.business_records := private.open_intake(hash); f public.files;
begin f := private.coming_file(file, null, null, b.id); return jsonb_build_object('name', f.name, 'size', f.size); end $$;
create function public.outside_link_finish(hash text, file uuid, kind text, hash256 text) returns void language plpgsql security definer set search_path = '' as $$
declare b public.business_records := private.open_intake(hash);
begin perform private.finish_file(file, kind, hash256, null, null, b.id); end $$;
-- One more receipt, and nothing else changes. What came in before stays, also when it is replaced.
create function public.outside_link_send(hash text, seen_version integer, new_data jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  b public.business_records;
  was integer;
begin
  perform pg_advisory_xact_lock(hashtext('fon business'));
  b := private.open_intake(hash);
  if b.version <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  was := jsonb_array_length(b.data -> 'receipts');
  if not private.differs_only(b.data, new_data, 'receipts') or jsonb_array_length(new_data -> 'receipts') is distinct from was + 1
    or exists (select 1 from generate_series(0, was - 1) i where new_data -> 'receipts' -> i is distinct from b.data -> 'receipts' -> i)
    or exists (select 1 from jsonb_array_elements(new_data -> 'receipts' -> was -> 'files') f where f ->> 'state' <> 'waiting' or f ->> 'assetId' <> '' or f ->> 'note' <> '') then
    raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  perform set_config('fon.intake', b.id, true);
  update public.business_records x set data = new_data, version = x.version + 1, updated_at = now(), updated_by = null where x.kind = b.kind and x.id = b.id;
  perform set_config('fon.intake', '', true);
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after, outsider) values (null, b.scope_id, b.kind, b.id, b.data, new_data, b.data ->> 'party');
end $$;

/* ---------- Who may use the API ---------- */

alter table public.media_links enable row level security;
revoke all on public.media_links from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.make_media_link(text, text, text), public.outside_link(text), public.outside_link_file(text, uuid), public.outside_link_start(text, text, bigint), public.outside_link_coming(text, uuid),
  public.outside_link_finish(text, uuid, text, text), public.outside_link_send(text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.make_media_link(text, text, text) to authenticated;
grant execute on function public.outside_link(text), public.outside_link_file(text, uuid), public.outside_link_start(text, text, bigint), public.outside_link_coming(text, uuid),
  public.outside_link_finish(text, uuid, text, text), public.outside_link_send(text, integer, jsonb) to fon_outside;
