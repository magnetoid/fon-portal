-- Creative work, pictures of the library on the website, and files that leave together in one package.
-- Ideas, decisions, notes, questions, what an episode needs, the work for it, issued guides and lessons. Titles, owners and dates of the work stay with its task.
-- src/data/shared-creative.ts says what a record looks like and what may change in it. Here is who may do it, and what has to be true between two records.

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
    'mediafolder', 'mediafile', 'shelfitem', 'taskfile', 'mediashare', 'mediaintake', 'favourite', 'mediasearch',
    'idea', 'pick', 'remark', 'question', 'deliverable', 'lesson', 'piece', 'guide'));

create function private.is_creative_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('idea', 'pick', 'remark', 'question', 'deliverable', 'lesson', 'piece', 'guide')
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
    'Media Library', 'Asset Library', 'Moodboard', 'Reference bank',
    'Creative production', 'Episode DNA', 'Creative direction', 'Hosted guide', 'Creative learning']) f cross join unnest(array['read', 'edit', 'approve', 'share', 'finance']) r
$$;

/* ---------- Who sees what, and who may change it ---------- */

create function private.may_do(r jsonb, f text, what text) returns boolean language sql immutable set search_path = '' as $$ select coalesce(r ? (f || '|read') and r ? (f || '|' || what), false) $$;
-- The screens of Creative show each other's records: the notebook counts the work, and the work follows the decisions. Guides and lessons are also read without the rest.
create function private.shown_creative(kind text, data jsonb, r jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when case kind when 'guide' then r ?| array['Hosted guide|read', 'Episode DNA|read'] when 'lesson' then r ?| array['Creative learning|read', 'Creative production|read']
    else r ?| array['Episode DNA|read', 'Creative production|read', 'Creative direction|read', 'Moodboard|read'] end then data end
$$;
create or replace function private.shown_record(kind text, data jsonb, r jsonb) returns jsonb language sql stable set search_path = '' as $$
  select case when private.is_creative_kind(kind) then private.shown_creative(kind, data, r) when private.is_media_kind(kind) then private.shown_media(kind, data, r) when private.is_portal_kind(kind) then private.shown_portal(kind, data, r)
    when private.is_web_kind(kind) then case when r ? 'Website CMS|read' then data end when private.is_money_kind(kind) then private.shown_money(kind, data, r) when private.is_growth_kind(kind) then private.shown_growth(kind, data, r)
    when private.is_site_kind(kind) then private.shown_site(kind, data, r) else private.shown_business(kind, data, r) end
$$;

create function private.merged_creative(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  confirms boolean := kind = 'lesson' and old -> 'verified' is distinct from new -> 'verified' and jsonb_typeof(new -> 'verified') = 'object';
  fixed constant text := 'What was already sent or written down cannot change.';
  other constant text := 'This was written under another name.';
begin
  if old is not null and old = new then return new; end if;
  if not (case kind when 'idea' then private.may_do(r, 'Episode DNA', 'edit') when 'remark' then private.may_do(r, 'Episode DNA', 'edit') when 'pick' then private.may_do(r, 'Episode DNA', 'approve')
    when 'question' then private.may_do(r, 'Creative direction', 'edit') when 'deliverable' then private.may_do(r, 'Creative production', 'edit') or private.may_do(r, 'Episode DNA', 'edit')
    when 'piece' then private.may_do(r, 'Creative production', 'edit') when 'guide' then private.may_do(r, 'Hosted guide', 'share')
    -- Whoever confirms a lesson changes only the confirmation and its sentence.
    else private.may_do(r, 'Creative learning', case when confirms and old is not null and (old - array['verified', 'lesson']) = (new - array['verified', 'lesson']) then 'approve' else 'edit' end) and (not confirms or private.may_do(r, 'Creative learning', 'approve')) end) then
    raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
  if old is null then
    if new ? 'by' and new ->> 'by' is distinct from who::text then raise exception '%', other using errcode = 'PT422'; end if;
  elsif kind in ('pick', 'remark', 'guide') or (old -> 'by', old -> 'at', old -> 'scope') is distinct from (new -> 'by', new -> 'at', new -> 'scope')
    or (kind = 'question' and (jsonb_typeof(old -> 'answer') = 'object' or (old - 'answer') <> (new - 'answer'))) or (kind = 'lesson' and jsonb_typeof(old -> 'verified') = 'object')
    or (kind = 'piece' and old -> 'outputId' <> new -> 'outputId') or (kind = 'idea' and old -> 'stepId' <> new -> 'stepId') then
    raise exception '%', fixed using errcode = 'PT422';
  end if;
  if (confirms and new -> 'verified' ->> 'by' is distinct from who::text) or (kind = 'question' and jsonb_typeof(new -> 'answer') = 'object' and new -> 'answer' ->> 'by' is distinct from who::text) then raise exception '%', other using errcode = 'PT422'; end if;
  return new;
end $$;

/* ---------- What has to be true between two records ---------- */

-- Why a version cannot be used today, or nothing. As problemWith() in src/data/media.ts.
create function private.file_problem(asset text, pin integer, place text, channel text) returns text language plpgsql stable security definer set search_path = '' as $$
declare
  f public.business_records;
  v jsonb;
  today text := private.today()::text;
begin
  select * into f from public.business_records b where b.kind = 'mediafile' and b.id = asset;
  if f.id is null then return 'This file is not in the library.'; end if;
  if f.scope_id not in ('company', place) then return 'It belongs to another event.'; end if;
  if jsonb_typeof(f.data -> 'blocked') = 'object' then return case f.data -> 'blocked' ->> 'kind' when 'missing' then 'The original is not available.' else 'It was withdrawn.' end; end if;
  v := f.data -> 'versions' -> (pin - 1);
  if v is null or pin < 1 or v -> 'review' ->> 'answer' is distinct from 'approved' then return 'This version is not approved.'; end if;
  if channel <> '' and not v -> 'use' -> 'channels' ? channel then return format('It is not permitted for %s.', channel); end if;
  if coalesce(v -> 'use' ->> 'from', '') > today then return 'Its permission starts later.'; end if;
  return case when coalesce(v -> 'use' ->> 'until', '9999') < today then 'Its permission ended.' else '' end;
end $$;

create function private.check_creative(kind text, key text, place text, old jsonb, saved jsonb, everything jsonb, anywhere jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  x record;
  found jsonb;
  bad text;
  nth integer;
begin
  if kind = 'idea' then
    if saved ->> 'assetId' <> '' and old -> 'assetId' is distinct from saved -> 'assetId' then perform private.check_media_ref(saved ->> 'assetId', null, place, everything, anywhere); end if;
  elsif kind = 'pick' then
    if not exists (select 1 from private.site_records('idea') i where i.id = saved ->> 'ideaId' and i.scope_id = place and i.data ->> 'stepId' = saved ->> 'stepId') then raise exception 'Its idea is not saved yet.' using errcode = 'PT424'; end if;
    nth := (saved ->> 'n')::integer;
    if nth > 1 and not exists (select 1 from private.site_records('pick') p where p.id = 'v-' || place || '-' || (saved ->> 'stepId') || '-' || (nth - 1)) then raise exception 'The choice before it is not saved yet.' using errcode = 'PT424'; end if;
  elsif kind = 'deliverable' then
    if (select count(*) from private.site_records('piece') p where p.data ->> 'outputId' = key) > (saved ->> 'quantity')::integer then raise exception 'More of these are already in Projects & Tasks.' using errcode = 'PT422'; end if;
  elsif kind = 'piece' then
    select d.data into found from private.site_records('deliverable') d where d.id = saved ->> 'outputId' and d.scope_id = place;
    if found is null then raise exception 'What it is for is not saved yet.' using errcode = 'PT424'; end if;
    nth := substring(key from '-(\d+)$')::integer;
    if key <> 'cr-' || (saved ->> 'outputId') || '-' || nth or (old is null and nth not between 1 and (found ->> 'quantity')::integer) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    if old is null and not exists (select 1 from public.work t where t.id = key and t.scope_id = place) then raise exception 'Its task is not saved yet.' using errcode = 'PT424'; end if;
    if jsonb_typeof(saved -> 'result') = 'object' and old -> 'result' is distinct from saved -> 'result' then perform private.check_media_ref(saved -> 'result' ->> 'assetId', saved -> 'result' -> 'pin', place, everything, anywhere); end if;
    for x in select q ->> 'assetId' as asset, q -> 'pin' as pin from jsonb_array_elements(coalesce(saved -> 'refs', '[]'::jsonb)) q where not coalesce(old -> 'refs', '[]'::jsonb) @> jsonb_build_array(q) loop
      perform private.check_media_ref(x.asset, x.pin, place, everything, anywhere); end loop;
    if exists (select 1 from jsonb_array_elements_text(coalesce(saved -> 'lessons', '[]'::jsonb)) l where not coalesce(old -> 'lessons', '[]'::jsonb) ? l and not exists (select 1 from private.site_records('lesson') y where y.id = l and jsonb_typeof(y.data -> 'verified') = 'object')) then
      raise exception 'One of the lessons is not confirmed any more.' using errcode = 'PT422'; end if;
  elsif kind = 'guide' and old is null then
    if not exists (select 1 from public.pages p where p.id = saved ->> 'pageId' and p.scope_id = place) then raise exception 'Its page is not saved yet.' using errcode = 'PT424'; end if;
    nth := (saved ->> 'n')::integer;
    if nth > 1 and not exists (select 1 from private.site_records('guide') g where g.id = 'g-' || (saved ->> 'pageId') || '-' || (nth - 1)) then raise exception 'The version before it is not saved yet.' using errcode = 'PT424'; end if;
    -- Exactly the approved versions, with the addresses that the library has for them.
    for x in select f ->> 'assetId' as asset, f -> 'n' as pin, f as file from jsonb_array_elements(saved -> 'files') f loop
      perform private.check_media_ref(x.asset, x.pin, place, everything, anywhere);
      bad := private.file_problem(x.asset, x.pin::integer, place, '');
      if bad <> '' then raise exception '%: %', x.file ->> 'name', bad using errcode = 'PT422'; end if;
      select b.data -> 'versions' -> (x.pin::integer - 1) into found from public.business_records b where b.kind = 'mediafile' and b.id = x.asset;
      if (found -> 'link', found -> 'filename') is distinct from (x.file -> 'link', x.file -> 'filename') or x.file ->> 'preview' not in ('', found ->> 'preview', found ->> 'link') then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    end loop;
  elsif kind = 'lesson' then
    if (old -> 'assetId', old -> 'pin') is distinct from (saved -> 'assetId', saved -> 'pin') then perform private.check_media_ref(saved ->> 'assetId', saved -> 'pin', place, everything, anywhere); end if;
    if jsonb_typeof(saved -> 'verified') = 'object' and (saved -> 'verified' ->> 'againstId' = key or not exists (select 1 from private.site_records('lesson') y where y.id = saved -> 'verified' ->> 'againstId')) then
      raise exception 'What it is compared with is not saved yet.' using errcode = 'PT424'; end if;
  end if;
end $$;
create or replace function private.check_media(kind text, key text, place text, old jsonb, saved jsonb, everything jsonb, anywhere jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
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
      or exists (select 1 from private.site_records('mediashare') l, jsonb_array_elements(l.data -> 'refs') q where q ->> 'assetId' = key and l.scope_id <> place and jsonb_typeof(l.data -> 'revoked') = 'null')
      or exists (select 1 from public.business_records u where u.kind in ('idea', 'piece', 'siteevent', 'sitepost') and u.scope_id <> place and position('"' || key || '"' in u.data::text) > 0)) then
      raise exception 'Another event uses this file. Take it away there first.' using errcode = 'PT422'; end if;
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

/* ---------- Pictures and films of the website ---------- */

-- A draft points only at files that its writer sees. What becomes public is an approved version with a permission for the website today.
create function private.check_web_files(place text, old jsonb, saved jsonb, everything jsonb, anywhere jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  x record;
  bad text;
  content jsonb := saved -> 'releases' -> -1 -> 'content';
begin
  for x in select v.ref from (values (saved -> 'draft' -> 'picture', old -> 'draft' -> 'picture'), (saved -> 'draft' -> 'film', old -> 'draft' -> 'film')) v(ref, was) where jsonb_typeof(v.ref) = 'object' and v.ref is distinct from v.was loop
    perform private.check_media_ref(x.ref ->> 'assetId', x.ref -> 'pin', place, everything, anywhere); end loop;
  if jsonb_array_length(saved -> 'releases') = coalesce(jsonb_array_length(old -> 'releases'), 0) then return; end if;
  for x in select v.ref, v.label from (values (content -> 'picture', 'The picture'), (content -> 'film', 'The film')) v(ref, label) where jsonb_typeof(v.ref) = 'object' loop
    bad := case when jsonb_typeof(x.ref -> 'pin') = 'number' then private.file_problem(x.ref ->> 'assetId', (x.ref ->> 'pin')::integer, place, 'Website') else 'This version is not approved.' end;
    if bad <> '' then raise exception '%: %', x.label, bad using errcode = 'PT422'; end if;
  end loop;
  if jsonb_typeof(content -> 'picture') = 'object' and btrim(content ->> 'alt') = '' then raise exception 'Describe the picture for people who cannot see it.' using errcode = 'PT422'; end if;
end $$;
create function private.file_at(link text) returns public.files language sql stable security definer set search_path = '' as $$
  select f.* from public.files f where f.ready_at is not null and f.id = (regexp_match(link, '/files/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})'))[1]::uuid
$$;
-- A photo straight from a camera is too heavy for a phone, so above 3 MB visitors get the small picture.
create function private.picture_of(v jsonb) returns text language plpgsql stable security definer set search_path = '' as $$
declare f public.files := private.file_at(v ->> 'link');
begin
  if f.id is not null then return case when f.type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif') and f.size <= 3145728 then v ->> 'link' else v ->> 'preview' end; end if;
  return case when v ->> 'preview' <> '' then v ->> 'preview' when v ->> 'link' ~* '^[^?#]+\.(png|jpe?g|webp|gif|avif)([?#].*)?$' then v ->> 'link' else '' end;
end $$;
create function private.film_of(v jsonb) returns text language plpgsql stable security definer set search_path = '' as $$
declare f public.files := private.file_at(v ->> 'link');
begin
  return case when case when f.id is not null then f.type like 'video/%' else v ->> 'link' ~* '^[^?#]+\.(mp4|webm)([?#].*)?$' end then v ->> 'link' else '' end;
end $$;
-- Only what a public page shows, and only while its permission holds. A file that is withdrawn is gone at the next visit, and the page stays.
create function private.site_files() returns table (asset text, n integer, picture text, film text) language sql stable security definer set search_path = '' as $$
  select distinct on (q.asset, q.n) q.asset, q.n, private.picture_of(f.data -> 'versions' -> (q.n - 1)), private.film_of(f.data -> 'versions' -> (q.n - 1))
  from (select x.scope_id as place, v.ref ->> 'assetId' as asset, (v.ref ->> 'pin')::integer as n
    from public.business_records x cross join lateral (select private.released(x.data) as c) r cross join lateral (values (r.c -> 'picture'), (r.c -> 'film')) v(ref)
    where x.kind in ('sitepage', 'siteevent', 'sitepost') and not x.data ? 'removed' and jsonb_typeof(x.data -> 'live') = 'number' and jsonb_typeof(v.ref) = 'object') q
  join public.business_records f on f.kind = 'mediafile' and f.id = q.asset where private.file_problem(q.asset, q.n, q.place, 'Website') = ''
$$;
create or replace function public.public_site() returns jsonb language sql stable security definer set search_path = '' as $$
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
    'files', (select coalesce(jsonb_agg(jsonb_build_object('assetId', f.asset, 'n', f.n, 'picture', f.picture, 'film', f.film)), '[]'::jsonb) from private.site_files() f),
    'hours', (select jsonb_build_object('from', x.data -> 'from', 'to', x.data -> 'to') from private.site_records('desk') x limit 1))
$$;
create function public.site_file(file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f public.files;
begin
  select * into f from public.files x where x.id = file and x.ready_at is not null;
  if f.id is null or not exists (select 1 from private.site_files() s where position('/files/' || f.id in s.picture || ' ' || s.film) > 0) then perform private.no_file(); end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size);
end $$;

/* ---------- Files that leave together ---------- */

-- For a package: the name, type and size of every file that this person may open. What is not in the answer is not there, or not for them.
create function public.open_files(files uuid[]) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.staff();
  if cardinality(files) > 1000 then raise exception 'Choose at most 1000 files.' using errcode = 'PT422'; end if;
  return (select coalesce(jsonb_object_agg(f.id, jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size)), '{}'::jsonb) from public.files f where f.id = any (files) and private.may_open_file(f));
end $$;
-- An issued guide keeps its list for ever. What was withdrawn since then does not go into a new package.
create function public.held_files(assets text[]) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.staff();
  return (select coalesce(jsonb_object_agg(b.id, b.data -> 'blocked' -> 'kind'), '{}'::jsonb) from public.business_records b where b.kind = 'mediafile' and b.id = any (assets) and jsonb_typeof(b.data -> 'blocked') = 'object');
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
  creative boolean;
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
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote', 'mediafolder', 'mediafile', 'shelfitem', 'taskfile', 'mediashare', 'mediaintake', 'favourite', 'mediasearch',
    'season', 'sitepage', 'siteevent', 'sitepost', 'recording', 'outsider', 'access', 'arrival', 'reading',
    'idea', 'pick', 'remark', 'question', 'deliverable', 'lesson', 'piece', 'guide'], x.kind), x.record ? 'replaces', coalesce(x.record ->> 'parentId', '') <> '', x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    growth := private.is_growth_kind(e.kind);
    cash := private.is_money_kind(e.kind);
    web := private.is_web_kind(e.kind);
    outside := private.is_portal_kind(e.kind);
    media := private.is_media_kind(e.kind);
    creative := private.is_creative_kind(e.kind);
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
      or (e.kind = 'season' and e.id <> 'n-' || (e.record ->> 'n')) or (e.kind = 'sitepage' and e.id not in ('home', 'about', 'relive', 'site')) or (e.kind = 'arrival' and e.id <> 'i-' || place || '-' || (e.record ->> 'n'))
      or (e.kind = 'pick' and e.id <> 'v-' || place || '-' || (e.record ->> 'stepId') || '-' || (e.record ->> 'n')) or (e.kind = 'guide' and e.id <> 'g-' || (e.record ->> 'pageId') || '-' || (e.record ->> 'n')) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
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
      saved := case when creative then private.merged_creative(e.kind, old.data, e.record, rights, who) when media then private.merged_media(e.kind, old.data, e.record, rights, who) when outside then private.merged_portal(e.kind, old.data, e.record, rights, who) when web then private.merged_web(e.kind, old.data, e.record, rights, who) when cash then private.merged_money(e.kind, old.data, e.record, rights, who) when growth then private.merged_growth(e.kind, old.data, e.record, rights, who) when private.is_site_kind(e.kind) then private.merged_site(e.kind, old.data, e.record, rights, who) else private.merged_business(e.kind, old.data, e.record, rights, who) end;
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
    if web then
      perform private.check_web(e.kind, e.id, place, old.data, saved, who);
      if e.kind in ('sitepage', 'siteevent', 'sitepost') then perform private.check_web_files(place, old.data, saved, everything, anywhere); end if;
    end if;
    if creative then perform private.check_creative(e.kind, e.id, place, old.data, saved, everything, anywhere); end if;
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

/* ---------- Who may use the API ---------- */

revoke all on all functions in schema private from public;
revoke all on function public.site_file(uuid), public.open_files(uuid[]), public.held_files(text[]) from public, anon, authenticated;
grant execute on function public.site_file(uuid) to anon, authenticated;
grant execute on function public.open_files(uuid[]), public.held_files(text[]) to authenticated;
