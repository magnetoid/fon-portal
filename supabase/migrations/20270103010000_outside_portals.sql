-- People outside FoN join the records of 20261230120000_business.sql: who may open which work, how to arrive, and who has read it.
-- They sign in like everybody else, but never as staff. What they read and send goes only through the server of the portal, as fon_outside.

-- Only the functions at the end. Its key is on the server of the portal, and no browser ever has it.
do $$ begin if not exists (select 1 from pg_roles where rolname = 'fon_outside') then create role fon_outside nologin noinherit; end if; end $$;
grant fon_outside to authenticator;
grant usage on schema public to fon_outside;

alter table public.business_records drop constraint business_records_kind_check;
alter table public.business_records add constraint business_records_kind_check check (kind in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order',
    'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map',
    'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours',
    'company', 'join', 'place', 'opportunity', 'agreement', 'sheet', 'intake', 'guest', 'wording', 'contact', 'profile', 'merge', 'bounce', 'buyer', 'pause', 'segment',
    'campaign', 'page', 'tier', 'promoter', 'placement', 'report', 'import', 'choice', 'touch', 'model', 'ruling', 'count', 'channel', 'message', 'run', 'journey',
    'stage', 'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk',
    'product', 'location', 'price', 'match', 'transfer', 'till', 'stockcount', 'posting', 'hold', 'level', 'cashcount', 'stockclose', 'expense', 'coding', 'rate', 'budget',
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote',
    'season', 'sitepage', 'siteevent', 'sitepost', 'recording', 'outsider', 'access', 'arrival', 'reading'));
-- Something that a person outside did. Then person_id is empty, and here is their number.
alter table public.record_changes add column outsider text;

create function private.is_portal_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('outsider', 'access', 'arrival', 'reading')
$$;
create function private.outside_function(role text) returns text language sql immutable set search_path = '' as $$
  select private.case_function(case role when 'candidate' then 'crew' else role end)
$$;

/* ---------- Whose rights count ---------- */

-- Somebody outside is seen by those who may see one of their accesses. It is one person in every event.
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

create function private.shown_portal(kind text, data jsonb, r jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when case kind when 'access' then r ? (private.outside_function(data ->> 'role') || '|read') when 'arrival' then r ? 'Readiness & documents|read' else r ? (kind || '|read') end then data end
$$;
create or replace function private.shown_record(kind text, data jsonb, r jsonb) returns jsonb language sql stable set search_path = '' as $$
  select case when private.is_portal_kind(kind) then private.shown_portal(kind, data, r)
    when private.is_web_kind(kind) then case when r ? 'Website CMS|read' then data end when private.is_money_kind(kind) then private.shown_money(kind, data, r) when private.is_growth_kind(kind) then private.shown_growth(kind, data, r)
    when private.is_site_kind(kind) then private.shown_site(kind, data, r) else private.shown_business(kind, data, r) end
$$;

/* ---------- What staff may change ---------- */

-- Staff invite, limit and end. Only the person outside starts their access and confirms what they read.
create function private.merged_portal(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  edits boolean := case kind when 'access' then r ? (private.outside_function(new ->> 'role') || '|read') and r ? (private.outside_function(new ->> 'role') || '|edit')
    when 'arrival' then r ? 'Readiness & documents|read' and r ? 'Readiness & documents|edit' when 'outsider' then r ? 'outsider|edit' else false end;
  was integer := case when old is null then 0 else coalesce(jsonb_array_length(old -> 'invitations'), 0) end;
  fixed constant text := 'What was already sent or written down cannot change.';
  no constant text := 'Your role cannot change this here.';
begin
  if not coalesce(edits, false) then raise exception '%', no using errcode = 'PT403'; end if;
  if kind = 'outsider' or kind = 'arrival' then
    if old is not null and old <> new then raise exception '%', fixed using errcode = 'PT422'; end if;
    if old is null and kind = 'arrival' and new ->> 'by' is distinct from who::text then raise exception 'This was written under another name.' using errcode = 'PT422'; end if;
    return new;
  end if;
  if (coalesce(old, new) - 'sections' - 'invitations' - 'ended') <> (new - 'sections' - 'invitations' - 'ended') or (old is null and (jsonb_typeof(new -> 'activated') <> 'null' or jsonb_typeof(new -> 'ended') <> 'null' or jsonb_array_length(new -> 'invitations') <> 1)) then
    raise exception '%', fixed using errcode = 'PT422'; end if;
  if jsonb_typeof(old -> 'ended') = 'object' and old <> new then raise exception 'This access has ended. Invite the person again.' using errcode = 'PT422'; end if;
  if jsonb_typeof(new -> 'ended') = 'object' and old -> 'ended' is distinct from new -> 'ended' and new -> 'ended' ->> 'by' is distinct from who::text then raise exception 'This was written under another name.' using errcode = 'PT422'; end if;
  if jsonb_array_length(new -> 'invitations') < was or exists (select 1 from generate_series(0, was - 1) i where new -> 'invitations' -> i is distinct from old -> 'invitations' -> i) then raise exception '%', fixed using errcode = 'PT422'; end if;
  if jsonb_array_length(new -> 'invitations') > was then
    if jsonb_typeof(old -> 'activated') = 'string' then raise exception 'This person is already in. No new invitation is needed.' using errcode = 'PT422'; end if;
    if exists (select 1 from generate_series(was, jsonb_array_length(new -> 'invitations') - 1) i where new -> 'invitations' -> i ->> 'by' is distinct from who::text or new -> 'invitations' -> i -> 'n' is distinct from to_jsonb(i + 1)
      or new -> 'invitations' -> i ->> 'until' > (private.today() + 8)::text) then raise exception 'An invitation works for 7 days.' using errcode = 'PT422'; end if;
  end if;
  return new;
end $$;

-- What somebody opens has to be there, in that event.
create function private.check_portal(kind text, key text, place text, old jsonb, saved jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  about text := case saved ->> 'role' when 'candidate' then 'application' when 'vendor' then 'vendor' when 'artist' then 'booking' when 'sponsor' then 'opportunity' else 'case' end;
  thing public.business_records;
  mail text;
begin
  if old is not null then return; end if;
  if kind = 'outsider' then
    if saved ->> 'email' <> lower(btrim(saved ->> 'email')) or saved ->> 'email' !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'Enter a full email address.' using errcode = 'PT422'; end if;
    if exists (select 1 from public.people p where p.email = saved ->> 'email') then raise exception 'This person works at FoN. Give them a role in Users and roles instead.' using errcode = 'PT422'; end if;
  elsif kind = 'arrival' then
    if (saved ->> 'n')::integer <> 1 + (select coalesce(max((x.data ->> 'n')::integer), 0) from private.site_records('arrival') x where x.scope_id = place) then raise exception 'A newer version was written in the meantime. Read that one first.' using errcode = 'PT422'; end if;
  elsif kind = 'access' then
    select x.data ->> 'email' into mail from private.site_records('outsider') x where x.id = saved ->> 'contactId';
    if mail is null then raise exception 'This person is not saved yet.' using errcode = 'PT424'; end if;
    select * into thing from public.business_records b where b.kind = about and b.id = saved ->> 'ref' and not b.data ? 'removed';
    if thing.id is null then raise exception 'What this person may see is not saved yet.' using errcode = 'PT424'; end if;
    if about <> 'vendor' and thing.scope_id <> place or (about = 'case' and thing.data ->> 'typeId' <> saved ->> 'role') then raise exception 'This belongs to another event.' using errcode = 'PT422'; end if;
    if about = 'application' and not exists (select 1 from private.site_records('candidate') c where c.id = thing.data ->> 'candidateId' and lower(c.data ->> 'email') = mail) then raise exception 'Use the email from the application. Nobody else may see it.' using errcode = 'PT422'; end if;
    if exists (select 1 from private.site_records('access') a join private.site_records('outsider') o on o.id = a.data ->> 'contactId'
      where a.id <> key and a.scope_id = place and a.data ->> 'role' = saved ->> 'role' and a.data ->> 'ref' = saved ->> 'ref' and jsonb_typeof(a.data -> 'ended') = 'null' and o.data ->> 'email' = mail) then
      raise exception 'This person already has this access. Send a new invitation from the list.' using errcode = 'PT422'; end if;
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
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote', 'season', 'sitepage', 'siteevent', 'sitepost', 'recording', 'outsider', 'access', 'arrival', 'reading'], x.kind), x.record ? 'replaces', x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    growth := private.is_growth_kind(e.kind);
    cash := private.is_money_kind(e.kind);
    web := private.is_web_kind(e.kind);
    outside := private.is_portal_kind(e.kind);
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
    if private.is_company_wide(e.kind) or e.kind in ('season', 'sitepage', 'recording', 'outsider') then place := 'company'; end if;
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
      saved := case when outside then private.merged_portal(e.kind, old.data, e.record, rights, who) when web then private.merged_web(e.kind, old.data, e.record, rights, who) when cash then private.merged_money(e.kind, old.data, e.record, rights, who) when growth then private.merged_growth(e.kind, old.data, e.record, rights, who) when private.is_site_kind(e.kind) then private.merged_site(e.kind, old.data, e.record, rights, who) else private.merged_business(e.kind, old.data, e.record, rights, who) end;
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


/* ---------- Signing in from outside ---------- */

-- A person outside is a sign-in with this mark. Nobody can give it to themselves, and it never becomes staff.
create function private.is_guest(app_data jsonb) returns boolean language sql immutable set search_path = '' as $$ select coalesce(app_data ->> 'guest', '') = 'true' $$;
create or replace function private.join_sign_in() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null and not private.is_guest(new.raw_app_meta_data) then
    update public.people p set user_id = new.id where p.email = lower(new.email) and p.user_id is null
      and not exists (select 1 from public.people q where q.user_id = new.id);
  end if;
  return new;
end $$;
create or replace function private.join_person() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is null then
    select u.id into new.user_id from auth.users u
      where lower(u.email) = new.email and u.email_confirmed_at is not null and not private.is_guest(u.raw_app_meta_data)
        and not exists (select 1 from public.people p where p.user_id = u.id);
  end if;
  return new;
end $$;
-- Somebody from outside who starts to work at FoN gets a new invitation, as staff. The old password opens nothing any more.
create function private.end_guest() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.users u where lower(u.email) = new.email and private.is_guest(u.raw_app_meta_data);
  return null;
end $$;
create trigger end_guest after insert or update of email on public.people for each row execute function private.end_guest();

-- A link is made by staff and works once. Here is only its hash, so nobody who reads this table can open one.
create table public.portal_keys (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  access_id text not null unique,
  -- An invitation opens one access. The other kind only sets a new password.
  purpose text not null check (purpose in ('invitation', 'password')),
  n integer not null,
  until timestamptz not null,
  made_by uuid references public.people (id) on delete set null,
  made_at timestamptz not null default now()
);
-- Half-written applications. Staff never see them.
create table public.portal_drafts (
  user_id uuid not null references auth.users (id) on delete cascade,
  vacancy_id text not null,
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and length(draft::text) < 60000),
  updated_at timestamptz not null default now(),
  primary key (user_id, vacancy_id)
);

create function private.mail_of(contact text) returns text language sql stable security definer set search_path = '' as $$
  select x.data ->> 'email' from private.site_records('outsider') x where x.id = contact
$$;
create function private.is_open(access jsonb) returns boolean language sql immutable set search_path = '' as $$
  select jsonb_typeof(access -> 'ended') = 'null' and jsonb_typeof(access -> 'activated') = 'string'
$$;

-- For staff who may edit this access. Answers with how long it works. The link itself is made on the server of the portal.
create function public.make_portal_link(access text, hash text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a public.business_records;
  mail text;
  last jsonb;
  ends timestamptz;
  what text := 'invitation';
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  perform pg_advisory_xact_lock(hashtext('fon business'));
  select * into a from public.business_records b where b.kind = 'access' and b.id = access;
  if a.id is null then raise exception 'This is not saved yet. Try again in a moment.' using errcode = 'PT424'; end if;
  if not private.has_right(a.scope_id, private.outside_function(a.data ->> 'role'), 'edit') then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
  mail := private.mail_of(a.data ->> 'contactId');
  if jsonb_typeof(a.data -> 'ended') = 'object' then raise exception 'This access has ended. Invite the person again.' using errcode = 'PT422'; end if;
  if exists (select 1 from public.people p where p.email = mail) or exists (select 1 from auth.users u where lower(u.email) = mail and not private.is_guest(u.raw_app_meta_data)) then
    raise exception 'This email already signs in as staff, so it cannot open a portal from outside.' using errcode = 'PT422'; end if;
  last := a.data -> 'invitations' -> -1;
  if jsonb_typeof(a.data -> 'activated') = 'string' then
    what := 'password'; ends := now() + interval '1 day';
    -- One password opens everything this person has, so whoever gives a new one has to look after all of it.
    if exists (select 1 from private.site_records('access') x where private.is_open(x.data) and private.mail_of(x.data ->> 'contactId') = mail and not private.has_right(x.scope_id, private.outside_function(x.data ->> 'role'), 'edit')) then
      raise exception 'This person also has access that you do not look after. Ask an administrator for the link.' using errcode = 'PT403'; end if;
  else
    ends := ((last ->> 'until')::date + 1)::timestamp at time zone 'Europe/Lisbon';
    if ends <= now() then raise exception 'This invitation is too old. Make a new invitation first.' using errcode = 'PT422'; end if;
  end if;
  insert into public.portal_keys (key_hash, access_id, purpose, n, until, made_by) values (hash, a.id, what, (last ->> 'n')::integer, ends, private.me())
    on conflict (access_id) do update set key_hash = excluded.key_hash, purpose = excluded.purpose, n = excluded.n, until = excluded.until, made_by = excluded.made_by, made_at = now();
  return jsonb_build_object('purpose', what, 'until', to_char(ends at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
end $$;

/* ---------- What the server of the portal reads for one person ---------- */

-- Whole records, also with what this person never sees. The server draws portalView from them and sends nothing else.
create function private.outside_sources(mail text, only_access text default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  a record;
  own jsonb;
  want text[] := '{}';
  scopes text[] := '{}';
  case_id text;
begin
  for a in select x.id, x.scope_id, x.data, x.data ->> 'role' as role, x.data ->> 'ref' as ref from private.site_records('access') x
    where private.mail_of(x.data ->> 'contactId') = mail and jsonb_typeof(x.data -> 'ended') = 'null' and (only_access is null or x.id = only_access) loop
    want := want || ('access:' || a.id) || ('outsider:' || (a.data ->> 'contactId')); scopes := scopes || a.scope_id; case_id := null;
    if a.role = 'candidate' then
      select x.data into own from private.site_records('application') x where x.id = a.ref;
      case_id := own ->> 'caseId';
      want := want || ('candidate:' || (own ->> 'candidateId')) || array(select 'application:' || x.id from private.site_records('application') x where x.data ->> 'candidateId' = own ->> 'candidateId')
        || array(select 'vacancy:' || (x.data ->> 'vacancyId') from private.site_records('application') x where x.data ->> 'candidateId' = own ->> 'candidateId')
        || array(select 'vacancy:' || x.id from private.site_records('vacancy') x where x.data ->> 'state' = 'open')
        || array(select 'slot:' || x.id from private.site_records('slot') x where x.data ->> 'vacancyId' = own ->> 'vacancyId')
        || array(select k || ':' || x.id from private.site_records('shift') x, unnest(array['shift', 'hours']) k where x.data ->> 'caseId' = case_id)
        -- An accepted offer opens a case, and there is one for each name in an event.
        || array(select 'case:' || x.id from private.site_records('case') x where x.scope_id = a.scope_id and x.data ->> 'typeId' = 'crew' and jsonb_typeof(x.data -> 'outcome') = 'null')
        || array(select 'payment:' || x.id from private.site_records('payment') x where x.data ->> 'key' = 'crew:' || a.ref);
    elsif a.role = 'vendor' then
      select x.data into own from private.site_records('vendor') x where x.id = a.ref;
      want := want || ('vendor:' || a.ref) || array(select 'case:' || x.id from private.site_records('case') x where x.scope_id = a.scope_id and x.data ->> 'typeId' = 'vendor' and lower(btrim(x.data ->> 'party')) = lower(btrim(own ->> 'name')))
        || array(select 'purchase:' || x.id from private.site_records('purchase') x where x.scope_id = a.scope_id and x.data -> 'invites' @> jsonb_build_array(jsonb_build_object('vendorId', a.ref)))
        || array(select 'order:' || o.id from private.site_records('order') o join private.site_records('purchase') x on x.id = o.data ->> 'purchaseId' where x.scope_id = a.scope_id and x.data -> 'invites' @> jsonb_build_array(jsonb_build_object('vendorId', a.ref)))
        || array(select 'payment:' || x.id from private.site_records('payment') x join private.site_records('order') o on x.data ->> 'key' = 'order:' || o.id where o.scope_id = a.scope_id and o.data ->> 'vendorId' = a.ref);
    elsif a.role = 'artist' then
      select x.data into own from private.site_records('booking') x where x.id = a.ref;
      case_id := own ->> 'caseId';
      want := want || ('booking:' || a.ref) || array(select 'approval:' || x.id from private.site_records('approval') x where x.data ->> 'bookingId' = a.ref) || array(select 'payment:' || x.id from private.site_records('payment') x where x.data ->> 'key' = 'artist:' || a.ref);
    elsif a.role = 'sponsor' then
      select x.data into own from private.site_records('opportunity') x where x.id = a.ref;
      case_id := own -> 'deal' ->> 'caseId';
      want := want || ('opportunity:' || a.ref) || ('company:' || (own ->> 'accountId'));
    else
      case_id := a.ref;
      want := want || array(select 'agreement:' || x.id from private.site_records('agreement') x where x.data ->> 'caseId' = a.ref) || ('sheet:s-' || a.scope_id);
      if a.role = 'local-hero' then want := want || array(select 'release:' || x.id from private.site_records('release') x where x.scope_id = a.scope_id order by (x.data ->> 'n')::integer desc limit 1); end if;
    end if;
    if case_id is not null then want := want || ('case:' || case_id); end if;
    want := want || array(select 'case:' || x.id from private.site_records('case') x where x.scope_id = a.scope_id and x.data ->> 'typeId' = 'local-hero')
      || array(select 'arrival:' || x.id from private.site_records('arrival') x where x.scope_id = a.scope_id) || array(select 'reading:' || x.id from private.site_records('reading') x where x.data ->> 'accessId' = a.id);
  end loop;
  return jsonb_build_object('email', mail,
    'records', (select coalesce(jsonb_agg(jsonb_build_object('id', b.kind || ':' || b.id, 'kind', b.kind, 'version', b.version, 'record', b.data) order by b.created_at, b.id), '[]'::jsonb) from public.business_records b where not b.data ? 'removed' and b.kind || ':' || b.id = any (want)),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', coalesce(v.code, ''), 'name', s.name, 'archived', s.archived, 'version', coalesce(v.version, 0), 'details', coalesce(v.details, '{}'::jsonb), 'plan', null)), '[]'::jsonb)
      from public.scopes s left join public.events v on v.scope_id = s.id where s.id = any (scopes)),
    -- To say who the FoN contact is.
    'names', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)), '[]'::jsonb) from public.people p));
end $$;
create function private.guest_mail(guest uuid) returns text language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u where u.id = guest and private.is_guest(u.raw_app_meta_data) and not exists (select 1 from public.people p where p.email = lower(u.email))
$$;
create function public.outside_load(guest uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare mail text := private.guest_mail(guest);
begin
  if mail is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  return private.outside_sources(mail) || jsonb_build_object('drafts', (select coalesce(jsonb_agg(d.draft || jsonb_build_object('vacancyId', d.vacancy_id)), '[]'::jsonb) from public.portal_drafts d where d.user_id = guest));
end $$;

/* ---------- Opening a link ---------- */

-- The same words for a wrong, a used, a replaced and an old link, and for another email. So nobody learns whether one ever existed, or who was invited.
create function private.no_link() returns void language plpgsql immutable set search_path = '' as $$
begin raise exception 'This link does not work with this email address. Check the address, or ask your FoN contact for a new link.' using errcode = 'PT404'; end $$;
create function private.opened(hash text, mail text) returns public.portal_keys language plpgsql stable security definer set search_path = '' as $$
declare k public.portal_keys; a jsonb;
begin
  select * into k from public.portal_keys x where x.key_hash = hash and x.until > now();
  select x.data into a from private.site_records('access') x where x.id = k.access_id;
  if a is null or private.mail_of(a ->> 'contactId') is distinct from lower(btrim(mail)) or jsonb_typeof(a -> 'ended') = 'object' or (k.purpose = 'invitation') = (jsonb_typeof(a -> 'activated') = 'string')
    or (k.purpose = 'invitation' and (a -> 'invitations' -> -1 ->> 'n')::integer <> k.n) or exists (select 1 from public.people p where p.email = private.mail_of(a ->> 'contactId')) then perform private.no_link(); end if;
  return k;
end $$;
create function private.guest_of(mail text) returns uuid language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where lower(u.email) = lower(btrim(mail)) and private.is_guest(u.raw_app_meta_data)
$$;
create function public.outside_look(hash text, mail text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k public.portal_keys := private.opened(hash, mail);
begin
  return private.outside_sources(lower(btrim(mail)), k.access_id) || jsonb_build_object('purpose', k.purpose, 'access', k.access_id, 'known', private.guest_of(mail) is not null);
end $$;

-- As private.keep, with the number of the person outside.
create function private.keep_outside(k text, key text, place text, new_data jsonb, contact text) returns integer language plpgsql security definer set search_path = '' as $$
declare before jsonb; made integer;
begin
  select b.data into before from public.business_records b where b.kind = k and b.id = key for update;
  insert into public.business_records as b (kind, id, scope_id, data) values (k, key, place, new_data)
    on conflict (kind, id) do update set data = excluded.data, version = b.version + 1, updated_at = now(), updated_by = null returning b.version into made;
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after, outsider) values (null, place, k, key, before, new_data, contact);
  return made;
end $$;
create function private.activate(k public.portal_keys) returns void language plpgsql security definer set search_path = '' as $$
declare a public.business_records;
begin
  select * into a from public.business_records b where b.kind = 'access' and b.id = k.access_id;
  perform private.keep_outside('access', a.id, a.scope_id, a.data || jsonb_build_object('activated', private.stamp_now()), a.data ->> 'contactId');
  delete from public.portal_keys x where x.key_hash = k.key_hash;
end $$;
-- The first password of somebody, or a new one. Whoever is known already signs in and accepts, so that no invitation can take over a sign-in.
create function public.outside_enter(hash text, mail text, secret text) returns void language plpgsql security definer set search_path = '' as $$
declare
  k public.portal_keys;
  address text := lower(btrim(mail));
  guest uuid := private.guest_of(mail);
begin
  perform pg_advisory_xact_lock(hashtext('fon business'));
  k := private.opened(hash, address);
  if length(coalesce(secret, '')) < 12 then raise exception 'Use at least 12 characters.' using errcode = 'PT422'; end if;
  if octet_length(secret) > 72 then raise exception 'This password is too long. Use at most 72 characters.' using errcode = 'PT422'; end if;
  if guest is not null then
    if k.purpose = 'invitation' then raise exception 'You already have a password. Sign in with it.' using errcode = 'PT409'; end if;
    update auth.users u set encrypted_password = extensions.crypt(secret, extensions.gen_salt('bf', 10)), updated_at = now() where u.id = guest;
    -- Whoever was signed in with the old password is out.
    delete from auth.sessions s where s.user_id = guest;
  else
    if exists (select 1 from auth.users u where lower(u.email) = address) then perform private.no_link(); end if;
    guest := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, confirmation_token, recovery_token, email_change_token_new, email_change, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values ('00000000-0000-0000-0000-000000000000', guest, 'authenticated', 'authenticated', address, extensions.crypt(secret, extensions.gen_salt('bf', 10)), now(), '', '', '', '', '{"provider": "email", "providers": ["email"], "guest": true}', '{}', now(), now());
    insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at) values (guest::text, guest, jsonb_build_object('sub', guest, 'email', address, 'email_verified', true), 'email', now(), now());
  end if;
  if k.purpose = 'invitation' then perform private.activate(k); else delete from public.portal_keys x where x.key_hash = k.key_hash; end if;
end $$;
create function public.outside_accept(guest uuid, hash text) returns void language plpgsql security definer set search_path = '' as $$
declare k public.portal_keys;
begin
  perform pg_advisory_xact_lock(hashtext('fon business'));
  k := private.opened(hash, private.guest_mail(guest));
  if k.purpose <> 'invitation' then perform private.no_link(); end if;
  perform private.activate(k);
end $$;

/* ---------- What somebody outside sends ---------- */

create function private.differs_only(old jsonb, new jsonb, variadic parts text[]) returns boolean language sql immutable set search_path = '' as $$ select (old - parts) = (new - parts) $$;
-- The server has already run the rules of the portal. This makes sure that a mistake there never reaches a record of somebody else.
create function private.outside_may(a jsonb, k text, key text, old jsonb, new jsonb, entries jsonb) returns boolean language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  role text := a ->> 'role';
  ref text := a ->> 'ref';
  app jsonb;
  mine text;
begin
  if role = 'candidate' then select x.data into app from private.site_records('application') x where x.id = ref; end if;
  if k = 'case' then
    if old is null then return role = 'candidate' and app ->> 'caseId' is null and new ->> 'typeId' = 'crew' and new ->> 'scope' = a ->> 'scope'
      and exists (select 1 from jsonb_array_elements(entries) e where e ->> 'kind' = 'application' and e -> 'record' ->> 'id' = ref and e -> 'record' ->> 'caseId' = key); end if;
    mine := case role when 'candidate' then app ->> 'caseId' when 'artist' then (select x.data ->> 'caseId' from private.site_records('booking') x where x.id = ref) when 'sponsor' then (select x.data -> 'deal' ->> 'caseId' from private.site_records('opportunity') x where x.id = ref)
      when 'vendor' then (select c.id from private.site_records('case') c join private.site_records('vendor') v on lower(btrim(v.data ->> 'name')) = lower(btrim(c.data ->> 'party')) where c.id = key and v.id = ref and c.scope_id = a ->> 'scope' and c.data ->> 'typeId' = 'vendor') else ref end;
    return key = mine and private.differs_only(old, new, 'items', 'messages', 'history');
  end if;
  return coalesce(case k
    when 'application' then role = 'candidate' and case when old is null then new ->> 'candidateId' = app ->> 'candidateId' and exists (select 1 from private.site_records('vacancy') v where v.id = new ->> 'vacancyId' and v.data ->> 'state' = 'open' and coalesce(v.data ->> 'closes', '9999') >= private.today()::text)
      and not exists (select 1 from private.site_records('application') x where x.data ->> 'candidateId' = app ->> 'candidateId' and x.data ->> 'vacancyId' = new ->> 'vacancyId' and x.data ->> 'stage' not in ('declined', 'withdrawn')) and new ->> 'stage' = 'received'
      else key = ref and private.differs_only(old, new, 'stage', 'offers', 'history', 'messages', 'caseId') and (new ->> 'stage' = old ->> 'stage' or new ->> 'stage' in ('hired', 'declined', 'withdrawn')) end
    when 'slot' then role = 'candidate' and private.differs_only(old, new, 'applicationId') and old ->> 'vacancyId' = app ->> 'vacancyId' and coalesce(old ->> 'applicationId', ref) = ref and coalesce(new ->> 'applicationId', ref) = ref
    when 'hours' then role = 'candidate' and exists (select 1 from private.site_records('shift') x where x.id = key and x.data ->> 'caseId' = app ->> 'caseId' and new ->> 'caseId' = app ->> 'caseId') and new ->> 'state' = 'submitted' and coalesce(old ->> 'state', '') <> 'approved'
    when 'access' then role = 'candidate' and old is null and new ->> 'role' = 'candidate' and new ->> 'contactId' = a ->> 'contactId' and exists (select 1 from jsonb_array_elements(entries) e where e ->> 'kind' = 'application' and e -> 'version' = '0'::jsonb and e -> 'record' ->> 'id' = new ->> 'ref')
    when 'vendor' then role = 'vendor' and key = ref and private.differs_only(old, new, 'documents')
    when 'purchase' then role = 'vendor' and private.differs_only(old, new, 'invites', 'history') and (select jsonb_agg(i order by n) from jsonb_array_elements(old -> 'invites') with ordinality x(i, n) where i ->> 'vendorId' <> ref) is not distinct from (select jsonb_agg(i order by n) from jsonb_array_elements(new -> 'invites') with ordinality x(i, n) where i ->> 'vendorId' <> ref)
      and old -> 'invites' @> jsonb_build_array(jsonb_build_object('vendorId', ref)) and old ->> 'scope' = a ->> 'scope'
    when 'order' then role = 'vendor' and old ->> 'vendorId' = ref and old ->> 'scope' = a ->> 'scope' and private.differs_only(old, new, 'versions', 'problems', 'history')
    when 'booking' then role = 'artist' and key = ref and private.differs_only(old, new, 'offers', 'hold', 'ended', 'history')
    when 'approval' then role = 'artist' and old ->> 'bookingId' = ref and private.differs_only(old, new, 'versions')
    when 'opportunity' then role = 'sponsor' and key = ref and private.differs_only(old, new, 'deal', 'notes') and private.differs_only(old -> 'deal', new -> 'deal', 'benefits')
    when 'reading' then old is null and new ->> 'accessId' = a ->> 'id' end, false);
end $$;

-- All or nothing. When a record changed in the meantime, the server reads again and tries once more.
create function public.outside_save(guest uuid, access text, entries jsonb) returns void language plpgsql security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  mail text := private.guest_mail(guest);
  a jsonb;
  e record;
  old public.business_records;
  place text;
begin
  if mail is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 20 then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  perform pg_advisory_xact_lock(hashtext('fon business'));
  select x.data into a from private.site_records('access') x where x.id = access and private.mail_of(x.data ->> 'contactId') = mail and private.is_open(x.data);
  if a is null then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
  -- Decided before anything is written, on what was there.
  for e in select x.kind, x.version, x.record, x.record ->> 'id' as id from jsonb_to_recordset(entries) x(kind text, version integer, record jsonb) loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id;
    if coalesce(old.version, 0) <> e.version or old.data ? 'removed' then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
    if not coalesce(private.outside_may(a, e.kind, e.id, old.data, e.record, entries), false) then raise exception 'You do not have access to this.' using errcode = 'PT403'; end if;
  end loop;
  for e in select x.kind, x.record, x.record ->> 'id' as id from jsonb_to_recordset(entries) x(kind text, record jsonb) order by array_position(array['case', 'application'], x.kind) loop
    select b.scope_id into place from public.business_records b where b.kind = e.kind and b.id = e.id;
    if place is null then place := case when e.kind in ('case', 'reading', 'hours') then a ->> 'scope' when e.kind = 'application' then (select v.scope_id from private.site_records('vacancy') v where v.id = e.record ->> 'vacancyId')
      else (select x.scope_id from private.site_records('application') x where x.id = e.record ->> 'ref') end; end if;
    if e.kind = 'access' and place is distinct from e.record ->> 'scope' then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    perform private.keep_outside(e.kind, e.id, place, e.record, a ->> 'contactId');
    if e.kind = 'application' then delete from public.portal_drafts d where d.user_id = guest and d.vacancy_id = e.record ->> 'vacancyId'; end if;
  end loop;
end $$;
create function public.outside_draft(guest uuid, vacancy text, words jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.guest_mail(guest) is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if not exists (select 1 from private.site_records('vacancy') v where v.id = vacancy and v.data ->> 'state' = 'open') then raise exception 'This role does not take applications now.' using errcode = 'PT422'; end if;
  insert into public.portal_drafts as d (user_id, vacancy_id, draft) values (guest, vacancy, words) on conflict (user_id, vacancy_id) do update set draft = excluded.draft, updated_at = now();
end $$;

/* ---------- Who may use the API ---------- */

alter table public.portal_keys enable row level security;
alter table public.portal_drafts enable row level security;
revoke all on public.portal_keys, public.portal_drafts from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.make_portal_link(text, text), public.outside_load(uuid), public.outside_look(text, text), public.outside_enter(text, text, text), public.outside_accept(uuid, text), public.outside_save(uuid, text, jsonb), public.outside_draft(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.make_portal_link(text, text) to authenticated;
grant execute on function public.outside_load(uuid), public.outside_look(text, text), public.outside_enter(text, text, text), public.outside_accept(uuid, text), public.outside_save(uuid, text, jsonb), public.outside_draft(uuid, text, jsonb) to fon_outside;
