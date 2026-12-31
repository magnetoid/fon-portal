-- Production, show day, hiring and crew join the records of 20261230120000_business.sql: one table, one way in, one way out.
-- People's own cards and the chart have their own table at the end.

alter table public.business_records drop constraint business_records_kind_check, drop constraint business_records_id_check;
alter table public.business_records add constraint business_records_kind_check check (kind in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order',
    'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map', 'deal',
    'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours')),
  -- One map for an event and one day for a decision: their ids are made of what they are about.
  add constraint business_records_id_check check (id ~ '^[a-z][a-z0-9-]{1,119}$');
create index business_records_by_case on public.business_records ((data ->> 'caseId')) where kind in ('application', 'shift');

create or replace function private.business_rights(scope text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(f || '|' || r, true) filter (where private.has_right(scope, f, r::public.access_right)), '{}'::jsonb)
    || case when private.is_staff_in(scope) then '{"staff": true}'::jsonb else '{}'::jsonb end
  from unnest(array['Bookings', 'Offers', 'Advancing', 'Artist approvals', 'Visual production / LIVUALS', 'Purchases', 'Vendors & venue', 'Contracts & onboarding', 'Crew & freelancers',
    'Partners & Local Heroes', 'Forms, consent & access', 'Sponsorship fulfilment', 'Sponsor pipeline', 'Sponsorship proposals',
    'Production overview', 'Stage scheduling', 'Show day', 'Readiness & documents', 'Accreditation planning']) f cross join unnest(array['read', 'edit', 'approve', 'share', 'finance']) r
$$;

/* ---------- What somebody sees ---------- */

create function private.is_site_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind not in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order')
$$;

-- As private.shown_business: null when the person may not see it, and "hidden" names what was left out.
create function private.shown_site(kind text, data jsonb, r jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  d jsonb := data;
  gap text;
begin
  if not coalesce(case
    -- The plan in progress is for staff. Everybody else reads what was released.
    when kind in ('block', 'plan') then r ? 'Stage scheduling|edit' or (r ? 'Stage scheduling|read' and r ? 'staff')
    when kind = 'release' then private.any_right(r, array['Stage scheduling', 'Show day', 'Production overview'], 'read')
    when kind in ('incident', 'handover', 'offline') then r ? 'Show day|read'
    when kind in ('requirement', 'deadline', 'decision') then r ? 'Readiness & documents|read'
    when kind in ('plot', 'deal', 'map') then r ? 'Vendors & venue|read'
    when kind in ('zone', 'category', 'organisation') then private.any_right(r, array['Accreditation planning', 'Vendors & venue'], 'read')
    when kind in ('nomination', 'batch') then r ? 'Accreditation planning|read'
    when kind in ('vacancy', 'shift', 'hours') then r ? 'Crew & freelancers|read'
    -- Who applied, how to reach them and what was said about them stays with the hiring team.
    when kind in ('candidate', 'application', 'slot') then r ? 'Crew & freelancers|edit' end, false) then return null; end if;
  if kind = 'deal' and not r ? 'Vendors & venue|finance' then
    gap := 'money'; d := d || '{"rent": 0, "share": 0, "minimum": 0, "basis": "", "sales": null, "expenses": 0}'::jsonb;
  elsif kind = 'vacancy' and not r ? 'Crew & freelancers|finance' then
    gap := 'money'; d := d || '{"fee": null}'::jsonb;
  elsif kind = 'application' and not r ? 'Crew & freelancers|finance' then
    gap := 'money';
    d := d || jsonb_build_object('offers', (select coalesce(jsonb_agg(o || '{"fee": 0, "terms": "", "note": ""}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'offers') with ordinality x(o, n)));
  elsif kind = 'nomination' and not (r ? 'Accreditation planning|edit' or r ? 'Accreditation planning|approve') then
    -- Why a pass ended can be about somebody's health.
    gap := 'note'; d := d || '{"note": ""}'::jsonb;
  end if;
  return case when gap is null then d else d || jsonb_build_object('hidden', gap) end;
end $$;
create function private.shown_record(kind text, data jsonb, r jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select case when private.is_site_kind(kind) then private.shown_site(kind, data, r) else private.shown_business(kind, data, r) end
$$;

create or replace function public.my_business(only_these text[] default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rights jsonb;
  anywhere jsonb;
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select coalesce(jsonb_object_agg(s.id, private.business_rights(s.id)), '{}'::jsonb) into rights from public.scopes s where private.can_open(s.id);
  select coalesce(jsonb_object_agg(k, true), '{}'::jsonb) into anywhere from jsonb_each(rights) e, jsonb_object_keys(e.value) k;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.kind || ':' || x.id, 'kind', x.kind, 'version', x.version, 'record', x.shown) order by x.created_at, x.id), '[]'::jsonb) from (
    -- Suppliers and people who applied are known to every event, so a right in any of them counts.
    select b.kind, b.id, b.version, b.created_at, private.shown_record(b.kind, b.data, case when b.kind in ('vendor', 'candidate') then anywhere else rights -> b.scope_id end) as shown
    from public.business_records b where not b.data ? 'removed' and (only_these is null or b.kind || ':' || b.id = any (only_these))) x where x.shown is not null);
end $$;

/* ---------- What somebody may change ---------- */

create function private.site_right(kind text) returns text language sql immutable set search_path = '' as $$
  select case when kind in ('block', 'plan', 'release') then 'Stage scheduling|edit' when kind in ('incident', 'handover', 'offline') then 'Show day|edit'
    when kind in ('requirement', 'deadline') then 'Readiness & documents|edit' when kind = 'decision' then 'Readiness & documents|approve'
    when kind in ('plot', 'map', 'deal') then 'Vendors & venue|edit' when kind = 'batch' then 'Accreditation planning|share'
    when kind in ('zone', 'category', 'organisation', 'nomination') then 'Accreditation planning|edit' else 'Crew & freelancers|edit' end
$$;

-- As private.merged_business: what came back, against what this person was shown, one part at a time.
create function private.merged_site(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  base jsonb := old;
  seen jsonb;
  result jsonb;
  k text;
  part jsonb;
  n integer;
  fine boolean;
  edits boolean := r ? private.site_right(kind);
  approves boolean := r ? 'Accreditation planning|approve';
  money boolean := r ? 'Crew & freelancers|finance';
  no constant text := 'Your role cannot change this here.';
begin
  if old is null then
    base := new || case kind when 'release' then '{"acks": []}'::jsonb when 'requirement' then '{"evidence": [], "waived": null}'::jsonb
      when 'deal' then '{"rent": 0, "share": 0, "minimum": 0, "basis": "", "agreed": false, "sales": null, "expenses": 0}'::jsonb
      when 'nomination' then '{"state": "submitted", "zoneIds": []}'::jsonb when 'vacancy' then '{"fee": null}'::jsonb
      when 'application' then '{"offers": []}'::jsonb when 'hours' then '{"state": "submitted"}'::jsonb else '{}'::jsonb end;
    seen := base;
    -- Whoever may end a pass may name the person who comes instead.
    if not (edits or (kind = 'nomination' and approves and new ? 'replaces')) then raise exception '%', no using errcode = 'PT403'; end if;
  else
    seen := private.shown_site(kind, old, r);
    if seen is null then raise exception '%', no using errcode = 'PT403'; end if;
    if coalesce(seen ->> 'hidden', '') <> coalesce(new ->> 'hidden', '') then raise exception 'Your rights changed.' using errcode = 'PT409'; end if;
    seen := seen - 'hidden';
  end if;
  new := new - 'hidden';
  result := base - 'hidden';
  for k in select x.key from (select jsonb_object_keys(seen) as key union select jsonb_object_keys(new)) x where (seen -> x.key) is distinct from (new -> x.key) loop
    part := new -> k;
    if old is not null and k = any (array['id', 'code', 'scope', 'bookingId', 'organisationId', 'vacancyId', 'candidateId', 'shiftId', 'gate', 'replaces']) and not (kind = 'requirement' and k = 'gate') then
      raise exception 'This cannot change any more.' using errcode = 'PT422';
    end if;
    fine := edits;
    if kind = 'requirement' and k = 'waived' then fine := r ? 'Readiness & documents|approve';
    elsif kind = 'requirement' and k = 'evidence' then
      n := jsonb_array_length(seen -> k);
      -- Sending needs one right, reviewing the other.
      fine := (edits or jsonb_array_length(part) = n)
        and (r ? 'Readiness & documents|approve' or not exists (select 1 from generate_series(0, jsonb_array_length(part) - 1) i where coalesce(part -> i -> 'review', 'null'::jsonb) is distinct from coalesce(seen -> k -> i -> 'review', 'null'::jsonb)));
    elsif kind = 'deal' and k = any (array['rent', 'share', 'minimum', 'basis', 'agreed', 'sales', 'expenses', 'currency', 'vendorId']) then fine := edits and r ? 'Vendors & venue|finance';
    elsif kind = 'nomination' then
      fine := case when k in ('state', 'zoneIds') and new ->> 'state' <> 'submitted' then approves when k = 'note' then edits or approves else edits end;
    elsif kind = 'vacancy' and k = 'fee' then fine := edits and money;
    elsif kind = 'hours' and k in ('state', 'reason') and new ->> 'state' <> 'submitted' then fine := r ? 'Crew & freelancers|approve';
    elsif kind = 'application' and k = 'offers' then
      n := jsonb_array_length(seen -> k);
      if jsonb_array_length(part) < n or exists (select 1 from generate_series(0, n - 1) i where (part -> i) - 'answer' - 'note' is distinct from (seen -> k -> i) - 'answer' - 'note') then
        raise exception 'An offer that was made cannot change.' using errcode = 'PT422';
      end if;
      -- Without the financial right somebody can only take an offer out of use, by moving the application.
      fine := edits and (money or (jsonb_array_length(part) = n and not exists (select 1 from generate_series(0, n - 1) i where (part -> i -> 'answer') is distinct from (seen -> k -> i -> 'answer') and part -> i ->> 'answer' <> 'replaced')));
      if not money then part := (select coalesce(jsonb_agg((base -> k -> i) || jsonb_build_object('answer', part -> i -> 'answer') order by i), '[]'::jsonb) from generate_series(0, n - 1) i); end if;
    end if;
    if not coalesce(fine, false) then raise exception '%', no using errcode = 'PT403'; end if;
    result := case when part is null then result - k else result || jsonb_build_object(k, part) end;
  end loop;
  return result;
end $$;

/* ---------- What has to be true between records ---------- */

create function private.site_records(wanted text) returns table (id text, scope_id text, data jsonb, created_at timestamptz) language sql stable security definer set search_path = '' as $$
  select b.id, b.scope_id, b.data, b.created_at from public.business_records b where b.kind = wanted and not b.data ? 'removed'
$$;
create function private.holder(scope text) returns text language sql stable security definer set search_path = '' as $$
  select h.data ->> 'to' from private.site_records('handover') h where h.scope_id = scope and h.data ->> 'taken' is not null order by h.data ->> 'taken' desc, h.created_at desc limit 1
$$;
-- The same person may work in two roles, so two agreements can be one person.
create function private.crew_person(case_id text) returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select 'p:' || (a.data ->> 'candidateId') from private.site_records('application') a where a.data ->> 'caseId' = case_id and a.data ->> 'stage' = 'hired' limit 1),
    (select 'n:' || lower(btrim(c.data ->> 'party')) from private.site_records('case') c where c.id = case_id))
$$;

create function private.check_site(kind text, key text, place text, old jsonb, saved jsonb, who uuid) returns void language plpgsql stable security definer set search_path = '' as $$
declare
  found text;
  other jsonb;
  item jsonb;
  held text[] := array['selected', 'hired'];
  used integer;
begin
  if kind = 'release' then
    select coalesce(max((x.data ->> 'n')::integer), 0) into used from private.site_records('release') x where x.scope_id = place;
    if (saved ->> 'n')::integer <> used + 1 then raise exception 'Version % was already released. Read it first.', used using errcode = 'PT422'; end if;

  elsif kind = 'handover' then
    found := private.holder(place);
    if old is null then
      if exists (select 1 from private.site_records('handover') h where h.scope_id = place and h.data ->> 'taken' is null) then raise exception 'A handover is already waiting.' using errcode = 'PT422'; end if;
      if found is distinct from (saved ->> 'from') or (found is not null and found <> who::text) then raise exception 'Somebody else has control now.' using errcode = 'PT422'; end if;
      if saved ->> 'taken' is not null and (found is not null or saved ->> 'to' <> who::text) then raise exception 'This handover is for somebody else.' using errcode = 'PT422'; end if;
    elsif saved ? 'removed' and (saved ->> 'from' is distinct from who::text or old ->> 'taken' is not null) then raise exception 'Only the person who sent it can take it back, before the next one has control.' using errcode = 'PT422';
    elsif old ->> 'taken' is null and saved ->> 'taken' is not null and saved ->> 'to' <> who::text then raise exception 'This handover is for somebody else.' using errcode = 'PT422';
    end if;

  elsif kind = 'offline' and old is null then
    -- It can arrive hours later, when somebody else already has control.
    if not exists (select 1 from private.site_records('handover') h where h.scope_id = place and h.data ->> 'to' = who::text and h.data ->> 'taken' is not null) then
      raise exception 'Only the person in control logs changes without a network.' using errcode = 'PT422'; end if;

  elsif kind = 'decision' and (saved ->> 'go')::boolean then
    select coalesce(string_agg(q.data ->> 'title', ', ') filter (where jsonb_typeof(q.data -> 'waived') <> 'object' and not coalesce((
        -- Only the last accepted document counts.
        select e.v ->> 'until' is null or ((e.v ->> 'until')::date >= current_date and (q.data ->> 'needed' is null or e.v ->> 'until' >= q.data ->> 'needed'))
        from jsonb_array_elements(q.data -> 'evidence') with ordinality e(v, n) where e.v -> 'review' ->> 'ok' = 'true' order by e.n desc limit 1), false)), ''), count(*)
      into found, used from private.site_records('requirement') q where q.scope_id = place and q.data ->> 'gate' = saved ->> 'gate';
    if used = 0 then raise exception 'Add what has to be proven first.' using errcode = 'PT422'; end if;
    if found <> '' then raise exception 'Still open: %.', found using errcode = 'PT422'; end if;

  elsif kind in ('plot', 'zone', 'category', 'organisation', 'requirement') then
    if exists (select 1 from private.site_records(kind) x where x.scope_id = place and x.id <> key
        and lower(btrim(coalesce(x.data ->> 'label', x.data ->> 'name', x.data ->> 'title'))) = lower(btrim(coalesce(saved ->> 'label', saved ->> 'name', saved ->> 'title')))
        and (kind <> 'zone' or x.data ->> 'date' = saved ->> 'date') and (kind <> 'requirement' or (x.data ->> 'gate' = saved ->> 'gate' and lower(btrim(x.data ->> 'place')) = lower(btrim(saved ->> 'place'))))) then
      raise exception 'This is already on the list.' using errcode = 'PT422';
    end if;
    if kind = 'category' and exists (select 1 from jsonb_array_elements_text(saved -> 'zoneIds') z where not exists (select 1 from private.site_records('zone') x where x.id = z and x.scope_id = place)) then raise exception 'One of its zones is not saved yet.' using errcode = 'PT424'; end if;
    if kind = 'organisation' then
      if not exists (select 1 from private.site_records('category') x where x.id = saved ->> 'categoryId' and x.scope_id = place) then raise exception 'Its category is not saved yet.' using errcode = 'PT424'; end if;
      select count(*) into used from private.site_records('nomination') x where x.data ->> 'organisationId' = key and x.data ->> 'state' = 'approved';
      if (saved ->> 'quota')::integer < used then raise exception '% passes are already approved.', used using errcode = 'PT422'; end if;
    end if;

  elsif kind = 'nomination' and saved ->> 'state' = 'approved' and (old is null or old ->> 'state' <> 'approved') then
    select x.data into other from private.site_records('organisation') x where x.id = saved ->> 'organisationId';
    select count(*) into used from private.site_records('nomination') x where x.data ->> 'organisationId' = saved ->> 'organisationId' and x.id <> key and x.data ->> 'state' = 'approved';
    if used >= (other ->> 'quota')::integer then raise exception '% already uses every pass it has (%).', other ->> 'name', other ->> 'quota' using errcode = 'PT422'; end if;
    if jsonb_array_length(saved -> 'zoneIds') = 0 or exists (select 1 from jsonb_array_elements_text(saved -> 'zoneIds') z
        where not exists (select 1 from private.site_records('category') c where c.id = other ->> 'categoryId' and c.data -> 'zoneIds' ? z)) then raise exception 'The category changed in the meantime. Read it again.' using errcode = 'PT422'; end if;

  elsif kind = 'batch' and old is null then
    for item in select x from jsonb_array_elements(saved -> 'rows') x loop
      select x.data into other from private.site_records('nomination') x where x.id = item ->> 'nominationId' and x.scope_id = place;
      if other is null then raise exception 'One of the passes is not saved yet.' using errcode = 'PT424'; end if;
      if item ->> 'action' = 'issue' and (other ->> 'state' <> 'approved' or other -> 'version' <> item -> 'version') then raise exception 'The pass of % changed in the meantime. Export again.', item ->> 'name' using errcode = 'PT422'; end if;
      -- What the provider has, or is still looking at, is never sent twice.
      select y into other from private.site_records('batch') b, jsonb_array_elements(b.data -> 'rows') y where b.scope_id = place and y ->> 'key' = item ->> 'key' order by b.created_at desc, b.id desc limit 1;
      if other ->> 'answer' = 'waiting' or (other ->> 'answer' = 'accepted' and (other - 'version' - 'answer' - 'reason') = (item - 'version' - 'answer' - 'reason')) then
        raise exception 'The pass of % is already in another file.', item ->> 'name' using errcode = 'PT422'; end if;
    end loop;

  elsif kind = 'deal' then
    if not exists (select 1 from private.site_records('vendor') x where x.id = saved ->> 'vendorId') then raise exception 'The supplier is not saved yet.' using errcode = 'PT424'; end if;
    if jsonb_typeof(saved -> 'hold') = 'object' and (old is null or old -> 'hold' is distinct from saved -> 'hold') then
      if not (saved ->> 'agreed')::boolean then raise exception 'Agree the terms before you hold a plot.' using errcode = 'PT422'; end if;
      if not exists (select 1 from private.site_records('plot') x where x.id = saved -> 'hold' ->> 'plotId' and x.scope_id = place) then raise exception 'The plot is not saved yet.' using errcode = 'PT424'; end if;
      select v.data ->> 'name' into found from private.site_records('deal') x join private.site_records('vendor') v on v.id = x.data ->> 'vendorId'
        where x.scope_id = place and x.id <> key and coalesce(x.data ->> 'ended', '') = '' and x.data -> 'hold' ->> 'plotId' = saved -> 'hold' ->> 'plotId'
          and x.data -> 'hold' ->> 'from' <= saved -> 'hold' ->> 'to' and saved -> 'hold' ->> 'from' <= x.data -> 'hold' ->> 'to' limit 1;
      if found is not null then raise exception '% has this plot in these days.', found using errcode = 'PT422'; end if;
    end if;
    if jsonb_typeof(saved -> 'signed') = 'object' and (old is null or old -> 'signed' is distinct from saved -> 'signed') and not ((saved ->> 'agreed')::boolean and jsonb_typeof(saved -> 'hold') = 'object' and btrim(coalesce(saved ->> 'contact', '')) <> ''
        and exists (select 1 from private.site_records('nomination') x where x.data ->> 'organisationId' = saved ->> 'organisationId' and x.data ->> 'state' = 'approved')) then
      raise exception 'Something is still missing before this trader may open.' using errcode = 'PT422'; end if;

  elsif kind = 'vacancy' and old is not null then
    select count(*) filter (where x.data ->> 'stage' = any (held)), count(*)::text into used, found from private.site_records('application') x where x.data ->> 'vacancyId' = key;
    if (saved ->> 'places')::integer < used then raise exception '% places are already taken.', used using errcode = 'PT422'; end if;
    if found <> '0' and old -> 'questions' is distinct from saved -> 'questions' then raise exception 'People have already answered these questions, so they cannot change.' using errcode = 'PT422'; end if;

  elsif kind = 'candidate' then
    if exists (select 1 from private.site_records('candidate') x where x.id <> key and lower(x.data ->> 'email') = lower(saved ->> 'email')) then raise exception 'Somebody just added this person. Try again.' using errcode = 'PT422'; end if;

  elsif kind = 'application' then
    if not exists (select 1 from private.site_records('candidate') x where x.id = saved ->> 'candidateId') then raise exception 'The person is not saved yet.' using errcode = 'PT424'; end if;
    if saved ->> 'stage' not in ('declined', 'withdrawn') and (old is null or old ->> 'stage' in ('declined', 'withdrawn')) and exists (select 1 from private.site_records('application') x where x.id <> key and x.data ->> 'vacancyId' = saved ->> 'vacancyId'
        and x.data ->> 'candidateId' = saved ->> 'candidateId' and x.data ->> 'stage' not in ('declined', 'withdrawn')) then raise exception 'This person already applied for this role.' using errcode = 'PT422'; end if;
    if old is not null and old ->> 'stage' <> saved ->> 'stage' and (old ->> 'stage' = 'withdrawn' or (old ->> 'stage' = 'hired' and saved ->> 'stage' <> 'withdrawn')) then raise exception 'This application cannot move any more.' using errcode = 'PT422'; end if;
    if saved ->> 'stage' = any (held) and (old is null or not old ->> 'stage' = any (held)) then
      select count(*) into used from private.site_records('application') x where x.id <> key and x.data ->> 'vacancyId' = saved ->> 'vacancyId' and x.data ->> 'stage' = any (held);
      if used >= (select (x.data ->> 'places')::integer from private.site_records('vacancy') x where x.id = saved ->> 'vacancyId') then raise exception 'All places of this role are taken.' using errcode = 'PT422'; end if;
    end if;
    if saved ->> 'stage' = 'hired' then
      if coalesce(saved -> 'offers' -> -1 ->> 'answer', '') <> 'accepted' then raise exception 'This happens when the person accepts an offer.' using errcode = 'PT422'; end if;
      if not exists (select 1 from private.site_records('case') x where x.id = saved ->> 'caseId' and x.scope_id = place and x.data ->> 'typeId' = 'crew') then raise exception 'Its case is not saved yet.' using errcode = 'PT424'; end if;
    end if;

  elsif kind = 'slot' then
    if saved ? 'removed' and saved ->> 'applicationId' is not null then raise exception 'Somebody booked this time. Move the interview first.' using errcode = 'PT422'; end if;
    if saved ->> 'applicationId' is not null and not exists (select 1 from private.site_records('application') x where x.id = saved ->> 'applicationId' and x.data ->> 'vacancyId' = saved ->> 'vacancyId') then raise exception 'Its application is not saved yet.' using errcode = 'PT424'; end if;
    if exists (select 1 from private.site_records('slot') x where x.id <> key and x.data ->> 'vacancyId' = saved ->> 'vacancyId' and x.data ->> 'at' = saved ->> 'at') then raise exception 'This time is already on the list.' using errcode = 'PT422'; end if;

  elsif kind = 'shift' then
    if exists (select 1 from private.site_records('hours') x where x.id = key) then raise exception 'Hours were already entered for this shift.' using errcode = 'PT422'; end if;
    if saved ->> 'caseId' is not null and not saved ? 'removed' then
      select x.data into other from private.site_records('case') x where x.id = saved ->> 'caseId' and x.scope_id = place and x.data ->> 'typeId' = 'crew';
      if other is null then raise exception 'The agreement is not saved yet.' using errcode = 'PT424'; end if;
      if other -> 'outcome' ->> 'kind' = 'cancelled' then raise exception 'This person has no active agreement in this event.' using errcode = 'PT422'; end if;
      -- Also across events, where the planner may not see the other shift.
      if exists (select 1 from private.site_records('shift') x join private.site_records('case') c on c.id = x.data ->> 'caseId' where x.id <> key and coalesce(c.data -> 'outcome' ->> 'kind', '') <> 'cancelled'
          and private.crew_person(x.data ->> 'caseId') = private.crew_person(saved ->> 'caseId') and private.slot_range(x.data) && private.slot_range(saved)) then raise exception '% already works then.', other ->> 'party' using errcode = 'PT422'; end if;
    end if;

  elsif kind = 'hours' then
    select x.data into other from private.site_records('shift') x where x.id = key;
    if old is null and other ->> 'caseId' is distinct from saved ->> 'caseId' then raise exception 'Somebody else is on this shift now.' using errcode = 'PT422'; end if;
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
  next_version integer;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if jsonb_typeof(entries) <> 'array' or jsonb_array_length(entries) not between 1 and 50 then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  -- One at a time, so that two people cannot agree the same hour or enter the same invoice in the same moment.
  perform pg_advisory_xact_lock(hashtext('fon business'));
  for e in select x.kind, x.version, x.record, x.record ->> 'id' as id from jsonb_to_recordset(entries) x(kind text, version integer, record jsonb)
    order by array_position(array['vendor', 'case', 'booking', 'approval', 'output', 'cue', 'purchase', 'order', 'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision',
      'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map', 'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours'], x.kind), x.record ? 'replaces', x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    above := case when e.kind in ('approval', 'cue', 'plan') then array['booking', e.record ->> 'bookingId'] when e.kind = 'order' then array['purchase', e.record ->> 'purchaseId']
      when e.kind = 'nomination' then array['organisation', e.record ->> 'organisationId'] when e.kind in ('application', 'slot') then array['vacancy', e.record ->> 'vacancyId'] when e.kind = 'hours' then array['shift', e.record ->> 'shiftId'] end;
    if e.kind in ('vendor', 'candidate') then place := 'company';
    elsif above is not null then
      select * into parent from public.business_records b where b.kind = above[1] and b.id = above[2] and not b.data ? 'removed';
      if parent.id is null then raise exception 'What it belongs to is not saved yet.' using errcode = 'PT424'; end if;
      if e.kind = 'order' and place is distinct from parent.scope_id then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
      place := parent.scope_id;
    end if;
    if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
    -- The id says what these are about, so it cannot say something else.
    if (e.kind = 'map' and e.id <> 'm-' || place) or (e.kind = 'deadline' and e.id <> 'd-' || (e.record ->> 'gate') || '-' || place) or (e.kind in ('plan', 'hours') and e.id <> above[2]) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    rights := case when e.kind in ('vendor', 'candidate') then private.rights_anywhere() else private.business_rights(coalesce(old.scope_id, place)) end;
    -- The rights first, so that nobody learns from the answer what exists elsewhere.
    if old.id is not null and private.shown_record(e.kind, old.data, rights) is null then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
    if old.id is null and e.version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
    next_version := coalesce(old.version, 0) + 1;
    if old.data ? 'removed' then
      if e.record ? 'removed' then versions := versions || jsonb_build_object(e.kind || ':' || e.id, old.version); continue; end if;
      -- A day for a decision can be set again after it was taken away.
      if e.kind <> 'deadline' or e.version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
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
      saved := case when private.is_site_kind(e.kind) then private.merged_site(e.kind, old.data, e.record, rights, who) else private.merged_business(e.kind, old.data, e.record, rights, who) end;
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
    if e.kind in ('slot', 'nomination') then touched := touched || e.id; end if;
    insert into public.business_records as b (kind, id, scope_id, data, version, created_by, updated_by) values (e.kind, e.id, place, saved, next_version, who, who)
      on conflict (kind, id) do update set data = excluded.data, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by;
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
  return versions;
end $$;

/* ---------- People: cards and the chart ---------- */

-- Accounts are in public.people and only administrators open them. A card says how colleagues see somebody and whom they report to.
-- It gives nobody access, and a new manager changes no right. A card without an account is an open position or somebody outside.
create table public.profiles (
  id uuid primary key,
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 300000),
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null
);

create function private.org_right(scope text, wanted public.access_right) returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_right(scope, 'People & organisation', wanted)
$$;
-- The name, title and team of somebody with an account are the ones in their account. `version` counts changes in both.
create function private.cards() returns table (id uuid, account boolean, data jsonb, version integer) language sql stable security definer set search_path = '' as $$
  select coalesce(p.id, c.id), p.id is not null,
    '{"places": [], "vacant": false, "zone": "", "email": "", "whatsapp": "", "shareEmail": false, "shareWhatsapp": false, "away": ""}'::jsonb || coalesce(c.data, '{}'::jsonb)
      || case when p.id is null then '{}'::jsonb else jsonb_build_object('name', p.name, 'title', p.title, 'teamId', p.team) end || jsonb_build_object('id', coalesce(p.id, c.id)),
    coalesce(c.version, 0) + coalesce(p.version, 1) - 1
  from public.people p full join public.profiles c on c.id = p.id
  where c.id is not null and jsonb_array_length(c.data -> 'places') > 0 or coalesce(p.active, true)
$$;

create function public.my_profiles() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  who uuid := private.me();
  charts text[];
  staff boolean;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select coalesce(array_agg(s.id), '{}') into charts from public.scopes s where private.org_right(s.id, 'read');
  staff := charts <> '{}' or private.is_staff_in('company');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'version', c.version, 'record', case when c.id = who then c.data else
      c.data || jsonb_build_object('places', (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(c.data -> 'places') x where x ->> 'scope' = any (charts)))
        -- What somebody did not share never leaves the database.
        || case when staff and (c.data ->> 'shareEmail')::boolean then '{}'::jsonb else '{"email": "", "shareEmail": false}'::jsonb end
        || case when staff and (c.data ->> 'shareWhatsapp')::boolean then '{}'::jsonb else '{"whatsapp": "", "shareWhatsapp": false}'::jsonb end
        || case when staff then '{}'::jsonb else '{"title": "", "teamId": "", "zone": "", "away": ""}'::jsonb end end) order by c.data ->> 'name', c.id), '[]'::jsonb)
    from private.cards() c where c.account or staff);
end $$;

create function public.save_profile(record jsonb, seen_version integer) returns integer language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  target uuid := (record ->> 'id')::uuid;
  old record;
  leads boolean;
  saved jsonb;
  k text;
  s text;
  above jsonb;
  place jsonb;
  steps integer;
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  -- The same line as for accounts, so that two moves cannot close a circle together.
  perform pg_advisory_xact_lock(hashtext('fon people'));
  select * into old from private.cards() c where c.id = target;
  if old.id is null and seen_version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
  if coalesce(old.version, 0) <> seen_version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
  saved := coalesce(old.data, record || '{"places": []}'::jsonb);
  -- Whoever edits the company chart, or one where this person already has a place.
  leads := private.org_right('company', 'edit') or exists (select 1 from jsonb_array_elements(saved -> 'places') x where private.org_right(x ->> 'scope', 'edit'))
    or (old.id is null and exists (select 1 from jsonb_array_elements(record -> 'places') x where private.org_right(x ->> 'scope', 'edit')));
  if old.id is null and not leads then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
  foreach k in array array['name', 'title', 'teamId', 'vacant', 'zone', 'away', 'photo', 'email', 'whatsapp', 'shareEmail', 'shareWhatsapp'] loop
    continue when (saved -> k) is not distinct from (record -> k);
    if target <> who and k in ('email', 'whatsapp', 'shareEmail', 'shareWhatsapp') then
      -- Nobody decides for somebody else what is shared. What this person could not see stays as it is.
      continue when not (saved ->> case when k in ('email', 'shareEmail') then 'shareEmail' else 'shareWhatsapp' end)::boolean and record ->> k in ('', 'false');
      if old.account then raise exception 'Only this person can change that.' using errcode = 'PT403'; end if;
    end if;
    if not (case when k in ('title', 'teamId', 'vacant') then leads when k = 'name' then leads or target = who when coalesce(old.account, false) then target = who else leads end) then
      raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
    saved := case when record ? k then saved || jsonb_build_object(k, record -> k) else saved - k end;
  end loop;
  if btrim(saved ->> 'name') = '' then raise exception 'Enter a name.' using errcode = 'PT422'; end if;

  -- One chart at a time. A chart this person cannot open stays as it is.
  for s in select distinct x ->> 'scope' from jsonb_array_elements((saved -> 'places') || (record -> 'places')) x loop
    select x into above from jsonb_array_elements(saved -> 'places') x where x ->> 'scope' = s;
    select x into place from jsonb_array_elements(record -> 'places') x where x ->> 'scope' = s;
    if above is not distinct from place or (place is null and target <> who and not private.org_right(s, 'read')) then continue; end if;
    if not exists (select 1 from public.scopes x where x.id = s) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
    if not private.org_right(s, 'edit') then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
    if (place is null or (place ->> 'assistant')::boolean) and exists (select 1 from private.cards() c, jsonb_array_elements(c.data -> 'places') x where x ->> 'scope' = s and x ->> 'managerId' = target::text) then
      raise exception 'This person leads other people here. Move them first.' using errcode = 'PT422'; end if;
    saved := jsonb_set(saved, '{places}', (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(saved -> 'places') x where x ->> 'scope' <> s) || case when place is null then '[]'::jsonb else jsonb_build_array(place) end);
    above := place; steps := 0;
    while above ->> 'managerId' is not null loop
      if above ->> 'managerId' = target::text or steps > 500 then raise exception 'This would go in a circle.' using errcode = 'PT422'; end if;
      select x into above from private.cards() c, jsonb_array_elements(c.data -> 'places') x where c.id::text = above ->> 'managerId' and x ->> 'scope' = s;
      if above is null then raise exception 'The manager is not in this chart.' using errcode = 'PT424'; end if;
      if steps = 0 and (above ->> 'assistant')::boolean then raise exception 'An assistant cannot lead people.' using errcode = 'PT422'; end if;
      steps := steps + 1;
    end loop;
  end loop;

  if old.id is not null and old.data = saved then return old.version; end if;
  if old.account then
    update public.people p set name = btrim(saved ->> 'name'), title = btrim(saved ->> 'title'), team = saved ->> 'teamId', version = p.version + 1
      where p.id = target and (p.name, p.title, p.team) is distinct from (btrim(saved ->> 'name'), btrim(saved ->> 'title'), saved ->> 'teamId');
  end if;
  insert into public.profiles as c (id, data, updated_by) values (target, case when old.account then saved - 'id' - 'name' - 'title' - 'teamId' else saved - 'id' end, who)
    on conflict (id) do update set data = excluded.data, version = c.version + 1, updated_at = now(), updated_by = excluded.updated_by;
  -- Addresses, numbers and photos are left out of the history, so that they are gone when somebody takes them back.
  insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (who, 'company', 'profile', target::text, old.data - 'photo' - 'email' - 'whatsapp', saved - 'photo' - 'email' - 'whatsapp');
  return (select c.version from private.cards() c where c.id = target);
end $$;

/* ---------- Who may use the API ---------- */

alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.my_profiles(), public.save_profile(jsonb, integer) from public, anon;
grant execute on function public.my_profiles(), public.save_profile(jsonb, integer) to authenticated;
