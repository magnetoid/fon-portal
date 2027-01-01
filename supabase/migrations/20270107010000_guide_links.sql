-- A link that opens one issued guide for somebody without an account. It works like the links of the Media Library: whoever has the address opens it,
-- the database keeps only its hash, and every opening and every file asks again. So a link that ends or is switched off closes at once.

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
    'idea', 'pick', 'remark', 'question', 'deliverable', 'lesson', 'piece', 'guide', 'guidelink'));
create or replace function private.is_creative_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('idea', 'pick', 'remark', 'question', 'deliverable', 'lesson', 'piece', 'guide', 'guidelink')
$$;
create or replace function private.shown_creative(kind text, data jsonb, r jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when case kind when 'guide' then r ?| array['Hosted guide|read', 'Episode DNA|read'] when 'guidelink' then r ? 'Hosted guide|read' when 'lesson' then r ?| array['Creative learning|read', 'Creative production|read']
    else r ?| array['Episode DNA|read', 'Creative production|read', 'Creative direction|read', 'Moodboard|read'] end then data end
$$;
create or replace function private.merged_creative(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  confirms boolean := kind = 'lesson' and old -> 'verified' is distinct from new -> 'verified' and jsonb_typeof(new -> 'verified') = 'object';
  fixed constant text := 'What was already sent or written down cannot change.';
  other constant text := 'This was written under another name.';
begin
  if old is not null and old = new then return new; end if;
  if not (case kind when 'idea' then private.may_do(r, 'Episode DNA', 'edit') when 'remark' then private.may_do(r, 'Episode DNA', 'edit') when 'pick' then private.may_do(r, 'Episode DNA', 'approve')
    when 'question' then private.may_do(r, 'Creative direction', 'edit') when 'deliverable' then private.may_do(r, 'Creative production', 'edit') or private.may_do(r, 'Episode DNA', 'edit')
    when 'piece' then private.may_do(r, 'Creative production', 'edit') when 'guide' then private.may_do(r, 'Hosted guide', 'share') when 'guidelink' then private.may_do(r, 'Hosted guide', 'share')
    -- Whoever confirms a lesson changes only the confirmation and its sentence.
    else private.may_do(r, 'Creative learning', case when confirms and old is not null and (old - array['verified', 'lesson']) = (new - array['verified', 'lesson']) then 'approve' else 'edit' end) and (not confirms or private.may_do(r, 'Creative learning', 'approve')) end) then
    raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
  if kind = 'guidelink' and jsonb_typeof(old -> 'revoked') = 'object' then raise exception 'This link was switched off. Make a new one.' using errcode = 'PT422'; end if;
  if old is null then
    if new ? 'by' and new ->> 'by' is distinct from who::text then raise exception '%', other using errcode = 'PT422'; end if;
  elsif kind in ('pick', 'remark', 'guide') or (old -> 'by', old -> 'at', old -> 'scope') is distinct from (new -> 'by', new -> 'at', new -> 'scope')
    or (kind = 'question' and (jsonb_typeof(old -> 'answer') = 'object' or (old - 'answer') <> (new - 'answer'))) or (kind = 'lesson' and jsonb_typeof(old -> 'verified') = 'object')
    or (kind = 'piece' and old -> 'outputId' <> new -> 'outputId') or (kind = 'guidelink' and old -> 'guideId' <> new -> 'guideId') or (kind = 'idea' and old -> 'stepId' <> new -> 'stepId') then
    raise exception '%', fixed using errcode = 'PT422';
  end if;
  if (kind = 'guidelink' and jsonb_typeof(new -> 'revoked') = 'object' and new -> 'revoked' ->> 'by' is distinct from who::text) or (confirms and new -> 'verified' ->> 'by' is distinct from who::text) or (kind = 'question' and jsonb_typeof(new -> 'answer') = 'object' and new -> 'answer' ->> 'by' is distinct from who::text) then raise exception '%', other using errcode = 'PT422'; end if;
  return new;
end $$;
create or replace function private.check_creative(kind text, key text, place text, old jsonb, saved jsonb, everything jsonb, anywhere jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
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
  elsif kind = 'guidelink' then
    if not exists (select 1 from private.site_records('guide') g where g.id = saved ->> 'guideId' and g.scope_id = place) then raise exception 'Its guide is not saved yet.' using errcode = 'PT424'; end if;
  elsif kind = 'lesson' then
    if (old -> 'assetId', old -> 'pin') is distinct from (saved -> 'assetId', saved -> 'pin') then perform private.check_media_ref(saved ->> 'assetId', saved -> 'pin', place, everything, anywhere); end if;
    if jsonb_typeof(saved -> 'verified') = 'object' and (saved -> 'verified' ->> 'againstId' = key or not exists (select 1 from private.site_records('lesson') y where y.id = saved -> 'verified' ->> 'againstId')) then
      raise exception 'What it is compared with is not saved yet.' using errcode = 'PT424'; end if;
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
    'idea', 'pick', 'remark', 'question', 'deliverable', 'lesson', 'piece', 'guide', 'guidelink'], x.kind), x.record ? 'replaces', coalesce(x.record ->> 'parentId', '') <> '', x.record ->> 'id'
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

/* ---------- The address ---------- */

alter table public.media_links drop constraint media_links_kind_check;
alter table public.media_links add constraint media_links_kind_check check (kind in ('mediashare', 'mediaintake', 'guidelink'));
create or replace function public.make_media_link(about text, record text, hash text) returns void language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  b public.business_records;
  r jsonb;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if about not in ('mediashare', 'mediaintake', 'guidelink') or hash !~ '^[0-9a-f]{64}$' then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  select * into b from public.business_records x where x.kind = about and x.id = record;
  if b.id is null then raise exception 'This is not saved yet. Try again in a moment.' using errcode = 'PT424'; end if;
  r := case when private.can_open(b.scope_id) then private.business_rights(b.scope_id) end;
  if not (case about when 'guidelink' then private.may_do(r, 'Hosted guide', 'share') when 'mediashare' then private.may_do(r, 'Media Library', 'share') else private.may_do(r, 'Media Library', 'edit') end) then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
  if about in ('mediashare', 'guidelink') and not private.link_is_open(b.data) then raise exception 'This link has ended. Make a new one.' using errcode = 'PT422'; end if;
  if about = 'mediaintake' and b.data -> 'closed' = 'true'::jsonb then raise exception 'This request is closed. Open it again first.' using errcode = 'PT422'; end if;
  insert into public.media_links as l (key_hash, kind, record_id, made_by) values (hash, about, record, who)
    on conflict (kind, record_id) do update set key_hash = excluded.key_hash, made_by = excluded.made_by, made_at = now();
end $$;
create or replace function private.linked(hash text, wanted text default null) returns public.business_records language plpgsql stable security definer set search_path = '' as $$
declare b public.business_records;
begin
  select x.* into b from public.media_links l join public.business_records x on x.kind = l.kind and x.id = l.record_id where l.key_hash = hash and not x.data ? 'removed' and (wanted is null or l.kind = wanted);
  if b.id is null or (b.kind in ('mediashare', 'guidelink') and not private.link_is_open(b.data)) then raise exception 'This link is not open. It ended, or it is not complete. Ask the person who sent it.' using errcode = 'PT404'; end if;
  return b;
end $$;
-- The files of an issued guide that may not leave now, with the reason. As key "asset n".
create function private.guide_held(guide public.business_records) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(q.key, q.why), '{}'::jsonb) from (
    select f ->> 'assetId' || ' ' || (f ->> 'n') as key, private.file_problem(f ->> 'assetId', (f ->> 'n')::integer, guide.scope_id, '') as why from jsonb_array_elements(guide.data -> 'files') f) q where q.why <> ''
$$;
create or replace function public.outside_link(hash text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.business_records := private.linked(hash);
  g public.business_records;
begin
  if b.kind = 'guidelink' then
    select * into g from public.business_records x where x.kind = 'guide' and x.id = b.data ->> 'guideId';
    return jsonb_build_object('kind', b.kind, 'version', b.version, 'record', b.data, 'guide', g.data, 'held', private.guide_held(g), 'files', '[]'::jsonb, 'names', '[]'::jsonb,
      'episode', (select s.name from public.scopes s where s.id = g.scope_id),
      'newer', (select jsonb_build_object('n', x.data -> 'n', 'at', x.data -> 'at') from private.site_records('guide') x where x.data ->> 'pageId' = g.data ->> 'pageId' and (x.data ->> 'n')::integer > (g.data ->> 'n')::integer order by (x.data ->> 'n')::integer desc limit 1));
  end if;
  return jsonb_build_object('kind', b.kind, 'version', b.version, 'record', b.data,
    'files', case when b.kind = 'mediashare' then (select coalesce(jsonb_agg(f.data), '[]'::jsonb) from private.site_records('mediafile') f where f.id in (select q ->> 'assetId' from jsonb_array_elements(b.data -> 'refs') q)) else '[]'::jsonb end,
    'names', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)), '[]'::jsonb) from public.people p where p.id::text = b.data ->> 'ownerId'));
end $$;
-- The server also looks whether the page shows this file.
create or replace function public.outside_link_file(hash text, file uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  b public.business_records := private.linked(hash);
  g public.business_records;
  f public.files;
  part text := '/files/' || file;
begin
  select * into f from public.files x where x.id = file and x.ready_at is not null;
  if f.id is null or b.kind not in ('mediashare', 'guidelink') then perform private.no_file(); end if;
  if b.kind = 'guidelink' then
    select * into g from public.business_records x where x.kind = 'guide' and x.id = b.data ->> 'guideId';
    -- Without the right to download, the small picture only. An original that is its own picture stays closed too.
    if not exists (select 1 from jsonb_array_elements(g.data -> 'files') x where not private.guide_held(g) ? (x ->> 'assetId' || ' ' || (x ->> 'n'))
      and ((b.data -> 'download' = 'true'::jsonb and position(part in x ->> 'link') > 0) or (position(part in x ->> 'preview') > 0 and (b.data -> 'download' = 'true'::jsonb or position(part in x ->> 'link') = 0)))) then perform private.no_file(); end if;
  elsif not exists (select 1 from private.site_records('mediafile') a where a.id in (select q ->> 'assetId' from jsonb_array_elements(b.data -> 'refs') q) and position(part in (a.data -> 'versions')::text) > 0) then perform private.no_file(); end if;
  return jsonb_build_object('name', f.name, 'type', f.type, 'size', f.size);
end $$;

revoke all on all functions in schema private from public;
