-- Partners, sponsors and marketing join the records of 20261230120000_business.sql: one table, one way in, one way out.
-- What a person agreed to receive, and the list of people for one message, are checked here at the moment of saving.

alter table public.business_records drop constraint business_records_kind_check;
alter table public.business_records add constraint business_records_kind_check check (kind in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order',
    'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map',
    'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours',
    'company', 'join', 'place', 'opportunity', 'agreement', 'sheet', 'intake', 'guest', 'wording', 'contact', 'profile', 'merge', 'bounce', 'buyer', 'pause', 'segment',
    'campaign', 'page', 'tier', 'promoter', 'placement', 'report', 'import', 'choice', 'touch', 'model', 'ruling', 'count', 'channel', 'message', 'run', 'journey',
    'stage', 'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk'));
create index business_records_by_company on public.business_records ((data ->> 'accountId')) where kind = 'opportunity';

create or replace function private.is_site_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map',
    'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours')
$$;
create function private.is_growth_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('company', 'join', 'place', 'opportunity', 'agreement', 'sheet', 'intake', 'guest', 'wording', 'contact', 'profile', 'merge', 'bounce', 'buyer', 'pause', 'segment',
    'campaign', 'page', 'tier', 'promoter', 'placement', 'report', 'import', 'choice', 'touch', 'model', 'ruling', 'count', 'channel', 'message', 'run', 'journey',
    'stage', 'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk')
$$;

create or replace function private.business_rights(scope text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(f || '|' || r, true) filter (where private.has_right(scope, f, r::public.access_right)), '{}'::jsonb)
    || case when private.is_staff_in(scope) then '{"staff": true}'::jsonb else '{}'::jsonb end
  from unnest(array['Bookings', 'Offers', 'Advancing', 'Artist approvals', 'Visual production / LIVUALS', 'Purchases', 'Vendors & venue', 'Contracts & onboarding', 'Crew & freelancers',
    'Partners & Local Heroes', 'Forms, consent & access', 'Sponsorship fulfilment', 'Sponsor pipeline', 'Sponsorship proposals',
    'Production overview', 'Stage scheduling', 'Show day', 'Readiness & documents', 'Accreditation planning',
    'Performance', 'Customer journey', 'Campaign drafts', 'Audience CRM', 'Automated journeys', 'Posts & calendar', 'Promoter & creator links', 'Customer service', 'PR workspace', 'Website CMS',
    'Ads & decisions', 'Attribution', 'Ticket sales']) f cross join unnest(array['read', 'edit', 'approve', 'share', 'finance']) r
$$;

/* ---------- Whose rights count ---------- */

create function private.is_company_wide(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('vendor', 'candidate', 'company', 'join', 'wording', 'contact', 'profile', 'merge', 'bounce', 'channel', 'outlet', 'journalist', 'voice', 'example', 'desk')
$$;
-- The rights that count for one record. `rights` has those of every event this person may open, and `anywhere` all of them together.
create function private.rights_for(kind text, place text, data jsonb, rights jsonb, anywhere jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  person jsonb := data;
  about text := case kind when 'profile' then data ->> 'id' when 'merge' then data ->> 'keep' when 'bounce' then data ->> 'contactId' when 'pause' then data ->> 'contactId' end;
begin
  if about is not null then select b.data into person from public.business_records b where b.kind = 'contact' and b.id = about; end if;
  if kind = 'contact' or about is not null then
    -- A visitor belongs to the events they asked about or agreed for. Whoever wants all our news belongs to all of them.
    if exists (select 1 from jsonb_array_elements((person -> 'interests') || (person -> 'records')) x where x ->> 'scope' = 'company') then return anywhere; end if;
    return (select coalesce(jsonb_object_agg(k, true), '{}'::jsonb) from jsonb_array_elements((person -> 'interests') || (person -> 'records')) x, jsonb_object_keys(coalesce(rights -> (x ->> 'scope'), '{}'::jsonb)) k);
  end if;
  return case when private.is_company_wide(kind) or (kind = 'segment' and place = 'company') then anywhere else rights -> place end;
end $$;

/* ---------- What somebody sees ---------- */

-- Somebody outside the staff reads the side of the Local Heroes only.
create function private.is_hero_case(case_id text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_records b where b.kind = 'case' and b.id = case_id and b.data ->> 'typeId' = 'local-hero')
$$;
-- As private.shown_business: null when the person may not see it, and "hidden" names what was left out.
create function private.shown_growth(kind text, data jsonb, r jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  d jsonb := data;
  gaps text[] := '{}';
  sales boolean := private.any_right(r, array['Sponsor pipeline', 'Sponsorship proposals'], 'read');
  money boolean := private.any_right(r, array['Sponsor pipeline', 'Sponsorship proposals', 'Sponsorship fulfilment'], 'finance');
  market boolean := private.any_right(r, array['Performance', 'Campaign drafts', 'Posts & calendar', 'Promoter & creator links', 'Ads & decisions', 'Attribution', 'Ticket sales'], 'read');
begin
  if not coalesce(case
    when kind in ('company', 'place') then sales or r ? 'Sponsorship fulfilment|read'
    when kind = 'opportunity' then sales or (r ? 'Sponsorship fulfilment|read' and jsonb_typeof(d -> 'deal') = 'object')
    when kind = 'join' then r ? 'Sponsor pipeline|read'
    when kind = 'agreement' then r ? 'Partners & Local Heroes|read' and (r ? 'staff' or private.is_hero_case(d ->> 'caseId'))
    when kind = 'sheet' then r ? 'Partners & Local Heroes|read'
    when kind in ('intake', 'guest') then r ? 'Forms, consent & access|read'
    -- Only people who may download a send list see its addresses.
    when kind = 'contact' then private.any_right(r, array['Forms, consent & access', 'Audience CRM'], 'read') or r ? 'Campaign drafts|share'
    when kind = 'wording' then private.any_right(r, array['Forms, consent & access', 'Audience CRM', 'Campaign drafts'], 'read')
    when kind in ('profile', 'merge', 'bounce', 'pause', 'buyer') then r ? 'Audience CRM|read' or r ? 'Campaign drafts|share'
    when kind = 'segment' then private.any_right(r, array['Audience CRM', 'Campaign drafts', 'Automated journeys'], 'read')
    when kind in ('message', 'run') then private.any_right(r, array['Audience CRM', 'Campaign drafts'], 'read')
    when kind = 'journey' then private.any_right(r, array['Automated journeys', 'Customer journey', 'Audience CRM'], 'read')
    when kind in ('stage', 'touchpoint') then r ? 'Customer journey|read'
    when kind = 'choice' then r ? 'Ads & decisions|read'
    when kind = 'ruling' then private.any_right(r, array['Promoter & creator links', 'Attribution'], 'read')
    when kind in ('campaign', 'page', 'placement', 'report', 'import', 'touch', 'model', 'promoter', 'tier', 'count', 'channel') then market
    when kind in ('outlet', 'journalist', 'pitch') then r ? 'PR workspace|read'
    when kind in ('story', 'coverage', 'voice') then private.any_right(r, array['PR workspace', 'Website CMS'], 'read')
    when kind in ('conversation', 'example', 'desk') then r ? 'Customer service|read' end, false) then return null; end if;

  if kind = 'company' and not sales then gaps := gaps || 'contact'::text; d := d || '{"contact": "", "email": ""}'::jsonb;
  elsif kind = 'opportunity' then
    if not sales then
      -- Whoever delivers the benefits reads what was promised, and not how it was sold.
      gaps := gaps || 'sales'::text;
      d := d || jsonb_build_object('notes', '[]'::jsonb, 'next', '', 'reason', '', 'hold', null, 'decks', '[]'::jsonb, 'proposals', (select coalesce(jsonb_agg(p || '{"link": "", "validUntil": null, "review": null, "sent": []}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'proposals') with ordinality x(p, n)));
    end if;
    if not money then
      gaps := gaps || 'money'::text;
      d := d || jsonb_build_object('value', 0, 'proposals', (select coalesce(jsonb_agg(p || '{"cash": 0, "contra": 0, "inKind": 0}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'proposals') with ordinality x(p, n)));
      if jsonb_typeof(d -> 'deal') = 'object' then d := jsonb_set(d, '{deal,payments}', '[]'); end if;
    end if;
  elsif kind = 'agreement' and r ? 'staff' and not r ? 'Partners & Local Heroes|finance' then
    gaps := gaps || 'money'::text;
    d := jsonb_set(d, '{versions}', (select coalesce(jsonb_agg(v || '{"share": null}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'versions') with ordinality x(v, n)));
  elsif kind = 'sheet' and not r ? 'staff' then
    gaps := gaps || 'others'::text;
    d := d || jsonb_build_object('parties', '[]'::jsonb, 'rows', '[]'::jsonb, 'annexes', (select coalesce(jsonb_agg(a order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'annexes') with ordinality x(a, n) where private.is_hero_case(a ->> 'caseId')));
  elsif kind = 'campaign' and not private.any_right(r, array['Campaign drafts', 'Ads & decisions', 'Performance'], 'finance') then gaps := gaps || 'money'::text; d := d || '{"ceiling": null, "fee": null}'::jsonb;
  elsif kind = 'report' and not private.any_right(r, array['Campaign drafts', 'Ads & decisions', 'Performance'], 'finance') then
    gaps := gaps || 'money'::text;
    d := jsonb_set(d, '{days}', (select coalesce(jsonb_agg(v || '{"spend": null}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'days') with ordinality x(v, n)));
  elsif kind = 'choice' and not r ? 'Ads & decisions|finance' then gaps := gaps || 'money'::text; d := d || '{"figures": ""}'::jsonb;
  elsif kind = 'promoter' then
    if not r ? 'Promoter & creator links|read' then gaps := gaps || 'contact'::text; d := d || '{"email": ""}'::jsonb; end if;
    if not r ? 'Promoter & creator links|finance' then
      gaps := gaps || 'money'::text;
      d := d || jsonb_build_object('approved', '[]'::jsonb, 'deals', (select coalesce(jsonb_agg((v - 'rules') || '{"rate": 0}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'deals') with ordinality x(v, n)));
    end if;
  end if;
  return case when gaps = '{}' then d else d || jsonb_build_object('hidden', array_to_string(gaps, ' ')) end;
end $$;
drop function private.shown_record(text, jsonb, jsonb);
create function private.shown_record(kind text, data jsonb, r jsonb) returns jsonb language sql stable set search_path = '' as $$
  select case when private.is_growth_kind(kind) then private.shown_growth(kind, data, r) when private.is_site_kind(kind) then private.shown_site(kind, data, r) else private.shown_business(kind, data, r) end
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
    select b.kind, b.id, b.version, b.created_at, private.shown_record(b.kind, b.data, private.rights_for(b.kind, b.scope_id, b.data, rights, anywhere)) as shown
    from public.business_records b where not b.data ? 'removed' and (only_these is null or b.kind || ':' || b.id = any (only_these))) x where x.shown is not null);
end $$;

/* ---------- What somebody may change ---------- */

-- The record that has to be there first.
create function private.growth_parent(kind text, data jsonb) returns text[] language sql immutable set search_path = '' as $$
  select case when kind = 'opportunity' then null when kind = 'agreement' then array['case', data ->> 'caseId'] when kind = 'profile' then array['contact', data ->> 'id'] when kind = 'merge' then array['contact', data ->> 'keep']
    when kind in ('bounce', 'pause', 'buyer') then array['contact', data ->> 'contactId'] when kind = 'touchpoint' then array['stage', data ->> 'stageId'] when kind in ('placement', 'message') then array['campaign', data ->> 'campaignId']
    when kind in ('report', 'choice', 'touch') then array['placement', data ->> 'placementId'] when kind = 'ruling' then array['promoter', data ->> 'promoterId'] when kind = 'run' then array['message', data ->> 'messageId']
    when kind = 'journalist' then array['outlet', data ->> 'outletId'] end
$$;
-- The right to add a record, and to change what has no rule of its own.
create function private.growth_right(kind text, data jsonb) returns text language sql immutable set search_path = '' as $$
  select case when kind in ('company', 'join', 'opportunity') then 'Sponsor pipeline|edit' when kind in ('agreement', 'sheet') then 'Partners & Local Heroes|edit' when kind in ('intake', 'guest', 'wording', 'contact') then 'Forms, consent & access|edit'
    when kind = 'place' then 'Sponsorship fulfilment|edit' when kind in ('profile', 'merge', 'bounce', 'pause', 'buyer', 'segment') then 'Audience CRM|edit' when kind in ('stage', 'touchpoint') then 'Customer journey|edit'
    when kind in ('campaign', 'page', 'message') then 'Campaign drafts|edit' when kind = 'run' then 'Campaign drafts|share' when kind = 'journey' then 'Automated journeys|edit' when kind = 'channel' then 'Performance|edit'
    when kind = 'placement' then case data ->> 'kind' when 'post' then 'Posts & calendar|edit' when 'ad' then 'Ads & decisions|edit' else 'Promoter & creator links|edit' end
    when kind in ('report', 'choice') then 'Ads & decisions|edit' when kind in ('touch', 'model') then 'Attribution|edit' when kind in ('tier', 'count') then 'Ticket sales|edit'
    when kind = 'import' then case data ->> 'what' when 'ads' then 'Ads & decisions|edit' when 'touches' then 'Attribution|edit' else 'Ticket sales|edit' end
    when kind = 'promoter' then 'Promoter & creator links|edit' when kind = 'ruling' then 'Promoter & creator links|approve'
    when kind in ('outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice') then 'PR workspace|edit' else 'Customer service|edit' end
$$;

-- As private.merged_business: what came back, against what this person was shown, one part at a time.
create function private.merged_growth(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  base jsonb := old;
  seen jsonb;
  result jsonb;
  k text;
  part jsonb;
  n integer;
  fine boolean;
  edits boolean := r ? private.growth_right(kind, new);
  proposes boolean := r ? 'Sponsorship proposals|edit';
  approves boolean := r ? 'Sponsorship proposals|approve';
  accepts boolean := r ? 'Sponsorship fulfilment|approve';
  money boolean := private.any_right(r, array['Sponsor pipeline', 'Sponsorship proposals'], 'finance');
  no constant text := 'Your role cannot change this here.';
begin
  if kind = 'place' then edits := edits or r ? 'Sponsor pipeline|edit'; elsif kind = 'contact' then edits := edits or r ? 'Audience CRM|edit'; elsif kind = 'sheet' then edits := edits and r ? 'staff';
  elsif kind in ('report', 'choice') then edits := edits and r ? 'Ads & decisions|finance'; elsif kind = 'ruling' then edits := edits and r ? 'Promoter & creator links|finance'; end if;
  if old is null then
    -- Everything beyond the plain record needs its own right, also in a new one.
    base := new || case kind when 'opportunity' then '{"stage": "backlog", "value": 0, "proposals": [], "hold": null, "deal": null}'::jsonb when 'sheet' then '{"annexes": []}'::jsonb when 'intake' then '{"caseId": null}'::jsonb
      when 'campaign' then '{"ceiling": null, "fee": null}'::jsonb when 'promoter' then '{"deals": [], "approved": []}'::jsonb when 'message' then '{"review": "", "reviewed": null, "note": ""}'::jsonb
      when 'story' then '{"review": "", "issues": [], "note": ""}'::jsonb when 'voice' then '{"approved": null}'::jsonb
      when 'journey' then jsonb_build_object('versions', (select coalesce(jsonb_agg(v || '{"approved": null}'::jsonb order by i), '[]'::jsonb) from jsonb_array_elements(new -> 'versions') with ordinality x(v, i))) else '{}'::jsonb end;
    if kind = 'run' then base := base - 'results'; end if;
    seen := base;
    if not coalesce(edits, false) or (kind = 'choice' and new ->> 'choice' = 'more' and not r ? 'Ads & decisions|approve') then raise exception '%', no using errcode = 'PT403'; end if;
  else
    seen := private.shown_growth(kind, old, r);
    if seen is null then raise exception '%', no using errcode = 'PT403'; end if;
    if coalesce(seen ->> 'hidden', '') <> coalesce(new ->> 'hidden', '') then raise exception 'Your rights changed.' using errcode = 'PT409'; end if;
    seen := seen - 'hidden';
  end if;
  -- An approved text is approved word for word.
  if kind = 'story' and old is not null and new ->> 'review' = 'approved' and (old -> 'title', old -> 'text', old -> 'facts') is distinct from (new -> 'title', new -> 'text', new -> 'facts') and not r ? 'PR workspace|approve' then
    raise exception 'A new text needs a new review.' using errcode = 'PT422'; end if;
  new := new - 'hidden';
  result := base - 'hidden';
  for k in select x.key from (select jsonb_object_keys(seen) as key union select jsonb_object_keys(new)) x where (seen -> x.key) is distinct from (new -> x.key) loop
    part := new -> k;
    if old is not null and (k in ('id', 'code', 'caseId', 'contactId', 'messageId', 'releaseId', 'journalistId', 'tag') or (k = 'scope' and kind not in ('conversation', 'coverage', 'guest', 'segment', 'story'))) and not (kind = 'intake' and k = 'caseId') then
      raise exception 'This cannot change any more.' using errcode = 'PT422';
    end if;
    fine := edits;
    if kind = 'opportunity' then
      if k = 'notes' then
        fine := edits or proposes or approves or accepts or r ? 'Sponsorship fulfilment|edit';
        n := jsonb_array_length(seen -> k);
        if n < jsonb_array_length(base -> k) then
          part := (base -> k) || (select coalesce(jsonb_agg((part -> i) || jsonb_build_object('id', 'n' || (jsonb_array_length(base -> k) + i - n + 1)) order by i), '[]'::jsonb) from generate_series(n, jsonb_array_length(part) - 1) i);
        end if;
      elsif k = 'stage' then fine := edits or proposes or approves or accepts;
      elsif k in ('next', 'due', 'hold') then fine := edits or proposes or approves;
      elsif k = 'reason' then fine := edits or accepts;
      elsif k = 'value' then fine := money and (edits or proposes or approves);
      elsif k = 'currency' then fine := edits and money;
      elsif k = 'proposals' then
        n := jsonb_array_length(seen -> k);
        if jsonb_array_length(part) < n or exists (select 1 from generate_series(0, n - 1) i where (part -> i) - 'review' - 'sent' is distinct from (seen -> k -> i) - 'review' - 'sent') then raise exception 'A proposal version cannot change.' using errcode = 'PT422'; end if;
        fine := (jsonb_array_length(part) = n or (proposes and money))
          and (approves or not exists (select 1 from generate_series(0, jsonb_array_length(part) - 1) i where coalesce(part -> i -> 'review', 'null'::jsonb) is distinct from coalesce(seen -> k -> i -> 'review', 'null'::jsonb)))
          and (proposes or not exists (select 1 from generate_series(0, jsonb_array_length(part) - 1) i where coalesce(part -> i -> 'sent', '[]'::jsonb) is distinct from coalesce(seen -> k -> i -> 'sent', '[]'::jsonb)));
        part := (select coalesce(jsonb_agg(case when i < n then (base -> k -> i) || jsonb_build_object('review', part -> i -> 'review', 'sent', part -> i -> 'sent') else part -> i end order by i), '[]'::jsonb) from generate_series(0, jsonb_array_length(part) - 1) i);
      elsif k = 'deal' then
        if jsonb_typeof(base -> k) <> 'object' then fine := approves and money;
        elsif jsonb_typeof(part) <> 'object' or part - 'benefits' - 'ended' is distinct from (seen -> k) - 'benefits' - 'ended' then raise exception 'What was agreed cannot change.' using errcode = 'PT422';
        else
          -- One right to deliver, another to show a proof to the sponsor, to agree something else and to end it.
          fine := (r ? 'Sponsorship fulfilment|edit' or accepts) and (accepts or (part -> 'ended' = seen -> k -> 'ended'
            and jsonb_path_query_array(part, '$.benefits[*].waived') = jsonb_path_query_array(seen -> k, '$.benefits[*].waived') and jsonb_path_query_array(part, '$.benefits[*].proofs[*].checked.by') = jsonb_path_query_array(seen -> k, '$.benefits[*].proofs[*].checked.by')));
          part := (base -> k) || jsonb_build_object('benefits', part -> 'benefits', 'ended', part -> 'ended');
        end if;
      end if;
    elsif kind = 'agreement' and k = 'versions' and not r ? 'Partners & Local Heroes|finance' then
      -- The share was not on the screen, so a new version keeps the one that was agreed.
      n := jsonb_array_length(seen -> k);
      part := (select coalesce(jsonb_agg(case when i < n then base -> k -> i else (part -> i) || jsonb_build_object('share', base -> k -> (n - 1) -> 'share') end order by i), '[]'::jsonb) from generate_series(0, jsonb_array_length(part) - 1) i);
    elsif kind = 'sheet' and k = 'annexes' then fine := edits and r ? 'Partners & Local Heroes|approve';
    elsif kind = 'intake' and k = 'caseId' then fine := edits and r ? 'Partners & Local Heroes|edit';
    elsif kind = 'campaign' and k in ('ceiling', 'fee') then fine := edits and r ? 'Campaign drafts|finance';
    elsif kind = 'promoter' and k = 'deals' then fine := edits and r ? 'Promoter & creator links|finance';
    elsif kind = 'promoter' and k = 'approved' then fine := r ? 'Promoter & creator links|approve' and r ? 'Promoter & creator links|finance';
    elsif kind = 'message' and k in ('review', 'reviewed', 'note') and new ->> 'review' in ('approved', 'changes') then fine := r ? 'Campaign drafts|approve';
    elsif kind = 'run' then fine := k = 'results' and r ? 'Campaign drafts|edit';
    elsif kind = 'journey' and k = 'versions' then
      n := jsonb_array_length(seen -> k);
      fine := (edits or jsonb_array_length(part) = n) and (r ? 'Automated journeys|approve' or jsonb_path_query_array(part, '$[*].approved.by') = jsonb_path_query_array(seen -> k, '$[*].approved.by'));
    elsif kind = 'journey' and k = 'off' then fine := edits or r ? 'Automated journeys|approve';
    elsif kind = 'story' and ((k in ('review', 'note') and new ->> 'review' in ('approved', 'changes')) or k = 'issues') then fine := r ? 'PR workspace|approve';
    elsif kind = 'story' and k = 'correction' then fine := edits or r ? 'PR workspace|approve';
    elsif kind = 'voice' and k = 'approved' and jsonb_typeof(part) = 'object' then fine := r ? 'PR workspace|approve';
    end if;
    if not coalesce(fine, false) then raise exception '%', no using errcode = 'PT403'; end if;
    result := case when part is null then result - k else result || jsonb_build_object(k, part) end;
  end loop;
  return result;
end $$;

/* ---------- What has to be true between records ---------- */

-- "Sunny Drinks, Lda." and "sunny-drinks" are the same company. As plainName and plainDomain in src/data/commercial.ts.
create function private.plain_name(name text) returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(regexp_replace(regexp_replace(t, '\m(ltd|limited|llc|inc|gmbh|ag|sa|srl|sl|bv|lda|plc|doo|co|company|group|the)\M', ' ', 'g'), '\s+', '', 'g'), ''), regexp_replace(t, '\s+', '', 'g'))
  from (select regexp_replace(regexp_replace(lower(normalize(coalesce(name, ''), NFD)), E'[\u0300-\u036f.]', '', 'g'), '[^[:alnum:]]+', ' ', 'g')) x(t)
$$;
create function private.plain_site(link text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(regexp_replace(lower(btrim(coalesce(link, ''))), '^https?://', ''), '^www\.', ''), '[/?#].*$', '')
$$;
-- The address of a page without what follows a question mark.
create function private.plain_page(link text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(regexp_replace(lower(btrim(coalesce(link, ''))), '^https?://(www\.)?', ''), '[?#].*$', ''), '/$', '')
$$;
create function private.is_under(link text, page text) returns boolean language sql immutable set search_path = '' as $$
  select private.plain_page(link) = private.plain_page(page) or starts_with(private.plain_page(link), private.plain_page(page) || '/')
$$;
create function private.company_names(data jsonb) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(p) filter (where p <> ''), '{}') from (select private.plain_name(x) from unnest(array_append(string_to_array(data ->> 'aliases', ','), data ->> 'name')) x) y(p)
$$;
create function private.is_live_hold(o jsonb) returns boolean language sql stable set search_path = '' as $$
  select coalesce(jsonb_typeof(o -> 'hold') = 'object' and o ->> 'stage' not in ('won', 'lost') and o -> 'hold' ->> 'until' >= current_date::text, false)
$$;
-- What other sponsors hold or bought of one place.
create function private.places_taken(place_id text, except_id text) returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum((l.v ->> 'quantity')::integer), 0)::integer from private.site_records('opportunity') o,
    jsonb_array_elements(case when private.is_live_hold(o.data) then o.data -> 'hold' -> 'lines' when jsonb_typeof(o.data -> 'deal') = 'object' and o.data -> 'deal' ->> 'ended' = '' then o.data -> 'deal' -> 'benefits' else '[]'::jsonb end) l(v)
  where o.id <> except_id and l.v ->> 'placementId' = place_id and coalesce(l.v ->> 'waived', '') = ''
$$;
-- The first of the records that one visitor has, when somebody joined them.
create function private.person_of(contact_id text) returns text language sql stable security definer set search_path = '' as $$
  with recursive up(id, depth) as (select contact_id, 0 union all select m.data ->> 'keep', up.depth + 1 from up join private.site_records('merge') m on m.data ->> 'other' = up.id and jsonb_typeof(m.data -> 'undone') = 'null' where up.depth < 50)
  select id from up order by depth desc limit 1
$$;

create function private.check_companies(ids text[]) returns void language plpgsql stable security definer set search_path = '' as $$
declare
  found record;
begin
  select x.data ->> 'name' as name, coalesce(p.name, 'Somebody else') as owner into found from private.site_records('company') c join private.site_records('company') x on x.id <> c.id
    left join public.people p on p.id::text = x.data ->> 'ownerId'
    where c.id = any (ids) and (private.company_names(c.data) && private.company_names(x.data) or (private.plain_site(c.data ->> 'domain') <> '' and (private.plain_site(c.data ->> 'domain') = private.plain_site(x.data ->> 'domain')
      or exists (select 1 from private.site_records('join') j where j.data ->> 'keep' = x.id and jsonb_typeof(j.data -> 'undone') = 'null' and private.plain_site(j.data -> 'other' ->> 'domain') = private.plain_site(c.data ->> 'domain'))))) limit 1;
  if found.name is not null then raise exception '% is already here. % owns the relationship.', found.name, found.owner using errcode = 'PT422'; end if;
  if exists (select 1 from public.business_records c join private.site_records('opportunity') o on o.data ->> 'accountId' = c.id where c.kind = 'company' and c.id = any (ids) and c.data ? 'removed') then
    raise exception 'This company also has opportunities in an event that you cannot open. Ask somebody who sees all of them.' using errcode = 'PT422'; end if;
end $$;

create function private.check_growth(kind text, key text, place text, old jsonb, saved jsonb, who uuid, at_company jsonb) returns void language plpgsql stable security definer set search_path = '' as $$
declare
  found text;
  other jsonb;
  item record;
  used integer;
  won boolean;
begin
  if saved ? 'removed' then
    if kind = 'stage' and exists (select 1 from private.site_records('touchpoint') x where x.data ->> 'stageId' = key) then raise exception 'Move or remove its touchpoints first.' using errcode = 'PT422';
    elsif kind = 'segment' and (exists (select 1 from private.site_records('message') x where x.data ->> 'segmentId' = key) or exists (select 1 from private.site_records('journey') x, jsonb_array_elements(x.data -> 'versions') v where v ->> 'segmentId' = key)) then
      raise exception 'A message or a journey uses this group.' using errcode = 'PT422';
    elsif kind = 'channel' and exists (select 1 from private.site_records('placement') x where x.data ->> 'channel' = saved ->> 'channel' and lower(btrim(x.data ->> 'account')) = lower(btrim(saved ->> 'name'))) then raise exception 'Posts or ads use this account, so it stays on the list.' using errcode = 'PT422';
    elsif kind = 'page' and exists (select 1 from private.site_records('placement') x where x.scope_id = place and jsonb_typeof(x.data -> 'tags') = 'object' and private.is_under(x.data ->> 'landing', saved ->> 'url')) then raise exception 'Issued links lead to this page.' using errcode = 'PT422';
    end if;
    return;
  end if;

  if kind = 'opportunity' then
    if not exists (select 1 from private.site_records('company') x where x.id = saved ->> 'accountId') then raise exception 'The company is not saved yet.' using errcode = 'PT424'; end if;
    if old is null then
      select x.data ->> 'code' into found from private.site_records('opportunity') x where x.scope_id = place and x.id <> key and x.data ->> 'accountId' = saved ->> 'accountId' and x.data ->> 'stage' not in ('won', 'lost') and lower(x.data ->> 'title') = lower(saved ->> 'title') limit 1;
      if found is not null then raise exception 'This opportunity is already open: %.', found using errcode = 'PT422'; end if;
    end if;
    if exists (select 1 from jsonb_array_elements(coalesce(saved -> 'proposals' -> -1 -> 'lines', '[]'::jsonb)) l where not exists (select 1 from private.site_records('place') x where x.id = l ->> 'placementId' and x.scope_id = place)) then
      raise exception 'One of the places is not saved yet.' using errcode = 'PT424'; end if;
    won := jsonb_typeof(saved -> 'deal') = 'object' and (old is null or jsonb_typeof(old -> 'deal') <> 'object');
    if won then
      if not exists (select 1 from private.site_records('case') x where x.id = saved -> 'deal' ->> 'caseId' and x.scope_id = place and x.data ->> 'typeId' = 'sponsor') then raise exception 'Its case is not saved yet.' using errcode = 'PT424'; end if;
      if exists (select 1 from private.site_records('opportunity') x where x.id <> key and x.data -> 'deal' ->> 'caseId' = saved -> 'deal' ->> 'caseId') then raise exception 'This case belongs to another deal.' using errcode = 'PT422'; end if;
      other := saved -> 'proposals' -> -1;
      if other -> 'n' is distinct from saved -> 'deal' -> 'n' or not coalesce((other -> 'review' ->> 'ok')::boolean, false) or jsonb_array_length(other -> 'sent') = 0 then raise exception 'The sponsor has not received this version yet.' using errcode = 'PT422'; end if;
    end if;
    if won or (private.is_live_hold(saved) and (old is null or (old -> 'hold', old -> 'category', old -> 'exclusive') is distinct from (saved -> 'hold', saved -> 'category', saved -> 'exclusive'))) then
      select c.data ->> 'name' into found from private.site_records('opportunity') x join private.site_records('company') c on c.id = x.data ->> 'accountId'
        where x.scope_id = place and x.id <> key and btrim(saved ->> 'category') <> '' and x.data ->> 'accountId' <> saved ->> 'accountId' and lower(btrim(x.data ->> 'category')) = lower(btrim(saved ->> 'category'))
          and ((x.data ->> 'exclusive')::boolean or (saved ->> 'exclusive')::boolean) and (x.data ->> 'stage' = 'won' or private.is_live_hold(x.data)) limit 1;
      if found is not null then raise exception '% already has a place for % in this episode, and one of you was promised exclusivity.', found, lower(saved ->> 'category') using errcode = 'PT422'; end if;
      -- Two sellers never get the last place both.
      for item in select p.data ->> 'name' as name, (p.data ->> 'total')::integer - private.places_taken(p.id, key) as free, l.wanted from (
          select v ->> 'placementId' as id, sum((v ->> 'quantity')::integer) as wanted from jsonb_array_elements(case when won then saved -> 'deal' -> 'benefits' else saved -> 'hold' -> 'lines' end) v group by 1) l join private.site_records('place') p on p.id = l.id loop
        if item.free < item.wanted then raise exception '%: only % left.', item.name, greatest(item.free, 0) using errcode = 'PT422'; end if;
      end loop;
    end if;

  elsif kind = 'place' then
    if exists (select 1 from private.site_records('place') x where x.scope_id = place and x.id <> key and lower(btrim(x.data ->> 'name')) = lower(btrim(saved ->> 'name')) and lower(btrim(x.data ->> 'site')) = lower(btrim(saved ->> 'site'))) then raise exception 'This place is already on the list.' using errcode = 'PT422'; end if;
    used := private.places_taken(key, '');
    if (saved ->> 'total')::integer < used then raise exception '% are already held or sold.', used using errcode = 'PT422'; end if;

  elsif kind = 'agreement' then
    if not exists (select 1 from private.site_records('case') x where x.id = saved ->> 'caseId' and x.data ->> 'typeId' in ('partner', 'local-hero')) then raise exception 'Its case is not saved yet.' using errcode = 'PT424'; end if;
    if exists (select 1 from private.site_records('agreement') x where x.id <> key and x.data ->> 'caseId' = saved ->> 'caseId') then raise exception 'Somebody just wrote down this scope. Read it first.' using errcode = 'PT422'; end if;

  elsif kind = 'sheet' then
    if exists (select 1 from (select x ->> 'caseId' from jsonb_array_elements(saved -> 'parties') x union select x ->> 'caseId' from jsonb_array_elements(saved -> 'annexes') x) y(id) where y.id <> ''
        and not exists (select 1 from private.site_records('case') c where c.id = y.id and c.scope_id = place and c.data ->> 'typeId' in ('partner', 'local-hero'))) then raise exception 'The case of a partner is not saved yet.' using errcode = 'PT424'; end if;

  elsif kind = 'intake' and saved ->> 'caseId' is not null then
    if not exists (select 1 from private.site_records('case') x where x.id = saved ->> 'caseId' and x.scope_id = place and x.data ->> 'typeId' in ('partner', 'local-hero')) then raise exception 'Its case is not saved yet.' using errcode = 'PT424'; end if;

  elsif kind = 'wording' then
    -- The first sentence is saved together with the first person who agreed to it. Every later one is for the whole company.
    select max((x.data ->> 'n')::integer) into used from private.site_records('wording') x where x.data ->> 'channel' = saved ->> 'channel';
    if used is not null and (saved ->> 'n')::integer <> used + 1 then raise exception 'Version % of this sentence is newer. Read it first.', used using errcode = 'PT422'; end if;
    if (saved ->> 'n')::integer > 1 and not coalesce(at_company ? 'Forms, consent & access|edit', false) then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;

  elsif kind = 'contact' then
    if exists (select 1 from private.site_records('contact') x where x.id <> key and x.data ->> 'email' = saved ->> 'email') then raise exception 'This address is already here. If you cannot see it, it belongs to another event.' using errcode = 'PT422'; end if;
    if exists (select 1 from jsonb_array_elements(saved -> 'records') x where (x ->> 'granted')::boolean and not exists (select 1 from private.site_records('wording') w where w.id = 'w-' || (x ->> 'channel') || '-' || (x ->> 'wording'))) then
      raise exception 'The sentence this person agreed to is not saved yet.' using errcode = 'PT424'; end if;

  elsif kind = 'merge' then
    if not exists (select 1 from private.site_records('contact') x where x.id = saved ->> 'other') then raise exception 'The other person is not saved yet.' using errcode = 'PT424'; end if;
    if old is null and (private.person_of(saved ->> 'other') <> saved ->> 'other' or private.person_of(saved ->> 'keep') <> saved ->> 'keep' or saved ->> 'other' = saved ->> 'keep') then raise exception 'Somebody already joined one of them. Look again.' using errcode = 'PT422'; end if;

  elsif kind = 'bounce' and old is null then
    if exists (select 1 from private.site_records('bounce') x where x.id <> key and x.data ->> 'contactId' = saved ->> 'contactId' and x.data ->> 'channel' = saved ->> 'channel' and jsonb_typeof(x.data -> 'lifted') = 'null') then raise exception 'This address is already marked.' using errcode = 'PT422'; end if;

  elsif kind = 'buyer' then
    if saved ->> 'ended' = '' and exists (select 1 from private.site_records('buyer') x where x.id <> key and x.scope_id = place and x.data ->> 'order' = saved ->> 'order' and x.data ->> 'ended' = '') then raise exception 'This order already has a buyer.' using errcode = 'PT422'; end if;

  elsif kind in ('segment', 'tier', 'promoter', 'outlet', 'channel') then
    if exists (select 1 from private.site_records(kind) x where x.id <> key and x.scope_id = place and lower(btrim(x.data ->> (case kind when 'tier' then 'type' else 'name' end))) = lower(btrim(saved ->> (case kind when 'tier' then 'type' else 'name' end)))
        and (kind <> 'channel' or x.data ->> 'channel' = saved ->> 'channel')) then raise exception '% is already on the list.', saved ->> (case kind when 'tier' then 'type' else 'name' end) using errcode = 'PT422'; end if;

  elsif kind = 'page' then
    if exists (select 1 from private.site_records('page') x where x.id <> key and (private.is_under(x.data ->> 'url', saved ->> 'url') or private.is_under(saved ->> 'url', x.data ->> 'url'))) then raise exception 'This address already belongs to an event.' using errcode = 'PT422'; end if;

  elsif kind = 'placement' then
    if saved ->> 'promoterId' <> '' and not exists (select 1 from private.site_records('promoter') x where x.id = saved ->> 'promoterId' and x.scope_id = place) then raise exception 'The promoter is not saved yet.' using errcode = 'PT424'; end if;
    if saved ->> 'code' <> '' and exists (select 1 from private.site_records('placement') x where x.id <> key and x.scope_id = place and x.data ->> 'code' = saved ->> 'code') then raise exception 'The code % is already used.', saved ->> 'code' using errcode = 'PT422'; end if;
    if jsonb_typeof(saved -> 'result') = 'object' and exists (select 1 from private.site_records('placement') x where x.id <> key and private.plain_page(x.data -> 'result' ->> 'link') = private.plain_page(saved -> 'result' ->> 'link')) then raise exception 'Another post already has this address.' using errcode = 'PT422'; end if;

  elsif kind = 'touch' and old is null then
    if exists (select 1 from private.site_records('touch') x where x.id <> key and x.scope_id = place and x.data ->> 'order' = saved ->> 'order' and x.data ->> 'at' = saved ->> 'at' and x.data ->> 'via' = saved ->> 'via'
        and coalesce(x.data -> 'fixes' -> 0 ->> 'from', x.data ->> 'placementId') = saved ->> 'placementId') then raise exception 'Somebody added some of these steps in the meantime. Add the list again, and only the missing ones come in.' using errcode = 'PT422'; end if;

  elsif kind = 'model' then
    select coalesce(max((x.data ->> 'n')::integer), 0) into used from private.site_records('model') x where x.scope_id = place;
    if (saved ->> 'n')::integer <> used + 1 then raise exception 'Somebody changed the rule in the meantime.' using errcode = 'PT422'; end if;

  elsif kind = 'ruling' then
    if exists (select 1 from private.site_records('ruling') x where x.id <> key and x.scope_id = place and x.data ->> 'order' = saved ->> 'order') then raise exception 'Somebody already decided about this order.' using errcode = 'PT422'; end if;

  elsif kind = 'count' then
    if exists (select 1 from jsonb_array_elements(saved -> 'counts') c where not exists (select 1 from private.site_records('tier') x where x.id = c ->> 'tierId' and x.scope_id = place)) then raise exception 'One of the ticket types is not saved yet.' using errcode = 'PT424'; end if;

  elsif kind = 'message' then
    if old is not null and exists (select 1 from private.site_records('run') x where x.data ->> 'messageId' = key) then raise exception 'This message is finished. Write a new one.' using errcode = 'PT422'; end if;

  elsif kind = 'run' and old is null then
    select x.data into other from private.site_records('message') x where x.id = saved ->> 'messageId';
    if other ->> 'review' <> 'approved' or other -> 'n' <> saved -> 'n' or other ->> 'stopped' <> '' or other ->> 'channel' <> saved ->> 'channel' or other ->> 'purpose' <> saved ->> 'purpose' then raise exception 'This version of the message is not approved.' using errcode = 'PT422'; end if;
    if (select count(*) <> count(distinct private.person_of(g ->> 'contactId')) from jsonb_array_elements(saved -> 'given') g)
      or exists (select 1 from private.site_records('run') x, jsonb_array_elements(x.data -> 'given') g join jsonb_array_elements(saved -> 'given') h on private.person_of(g ->> 'contactId') = private.person_of(h ->> 'contactId') where x.data ->> 'messageId' = saved ->> 'messageId') then
      raise exception 'Somebody is already on a list of this message.' using errcode = 'PT422'; end if;
    -- Every permission is asked again now. The newest answer of a person counts for all their addresses.
    with people as materialized (select c.id, private.person_of(c.id) as person, c.data from private.site_records('contact') c),
      answers as (select p.id, p.person, (a.v ->> 'granted')::boolean as granted, a.v ->> 'at' as at, a.n from people p, jsonb_array_elements(p.data -> 'records') with ordinality a(v, n) where a.v ->> 'channel' = saved ->> 'channel'),
      own as (select distinct on (id) id, granted from answers order by id, n desc),
      newest as (select distinct on (person) person, granted from answers order by person, at desc, n desc)
    select count(*) into used from jsonb_array_elements(saved -> 'given') g left join people p on p.id = g ->> 'contactId' left join own o on o.id = p.id left join newest n on n.person = p.person
      where p.id is null or exists (select 1 from private.site_records('bounce') b where b.data ->> 'contactId' = p.id and b.data ->> 'channel' = saved ->> 'channel' and jsonb_typeof(b.data -> 'lifted') = 'null')
        or (saved ->> 'purpose' = 'promo' and (not coalesce(o.granted, false) or not coalesce(n.granted, false)
          or exists (select 1 from private.site_records('pause') b where private.person_of(b.data ->> 'contactId') = p.person and b.data ->> 'scope' in ('company', place) and coalesce(b.data ->> 'until', '9999') >= current_date::text)));
    if used > 0 then raise exception '% on this list may not receive it any more. Make the list again.', case when used = 1 then 'One person' else used || ' people' end using errcode = 'PT422'; end if;

  elsif kind = 'journalist' then
    select x.data ->> 'name' into found from private.site_records('journalist') x where x.id <> key and (lower(btrim(x.data ->> 'route')) = lower(btrim(saved ->> 'route')) or (lower(btrim(x.data ->> 'name')) = lower(btrim(saved ->> 'name')) and x.data ->> 'outletId' = saved ->> 'outletId')) limit 1;
    if found is not null then raise exception '% is already here.', found using errcode = 'PT422'; end if;

  elsif kind = 'pitch' and old is null then
    select x.data into other from private.site_records('story') x where x.id = saved ->> 'releaseId' and x.scope_id = place;
    if other is null then raise exception 'The release is not saved yet.' using errcode = 'PT424'; end if;
    if other -> 'issues' -> -1 -> 'n' is distinct from saved -> 'n' or other ->> 'correction' <> '' then raise exception 'Something in this release changed. Read it again.' using errcode = 'PT422'; end if;
    select x.data into other from private.site_records('journalist') x where x.id = saved ->> 'journalistId';
    if other is null then raise exception 'The journalist is not saved yet.' using errcode = 'PT424'; end if;
    if other -> 'declined' ->> 'scope' in ('company', place) then raise exception '% asked not to be contacted: %', other ->> 'name', other -> 'declined' ->> 'reason' using errcode = 'PT422'; end if;
    -- The same person twice on purpose is allowed, but not from two desks in one hour.
    if exists (select 1 from private.site_records('pitch') x where x.data ->> 'journalistId' = saved ->> 'journalistId' and x.data ->> 'releaseId' = saved ->> 'releaseId' and x.data -> 'n' = saved -> 'n' and x.data ->> 'by' <> who::text and x.created_at > now() - interval '1 hour') then
      raise exception 'Somebody just wrote to % about this story.', other ->> 'name' using errcode = 'PT422'; end if;

  elsif kind = 'coverage' then
    select x.data ->> 'title' into found from private.site_records('coverage') x where x.id <> key and x.data ->> 'url' = saved ->> 'url' limit 1;
    if found is not null then raise exception 'This article is already here: %.', found using errcode = 'PT422'; end if;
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
    'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk'], x.kind), x.record ? 'replaces', x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    growth := private.is_growth_kind(e.kind);
    above := case when e.kind in ('approval', 'cue', 'plan') then array['booking', e.record ->> 'bookingId'] when e.kind = 'order' then array['purchase', e.record ->> 'purchaseId']
      when e.kind = 'nomination' then array['organisation', e.record ->> 'organisationId'] when e.kind in ('application', 'slot') then array['vacancy', e.record ->> 'vacancyId'] when e.kind = 'hours' then array['shift', e.record ->> 'shiftId']
      when growth then private.growth_parent(e.kind, e.record) end;
    if e.kind = 'conversation' then place := coalesce(nullif(place, ''), 'company'); end if;
    if above is not null then
      select * into parent from public.business_records b where b.kind = above[1] and b.id = above[2] and not b.data ? 'removed';
      if parent.id is null then raise exception 'What it belongs to is not saved yet.' using errcode = 'PT424'; end if;
      if e.kind in ('order', 'report', 'choice', 'touch', 'ruling', 'placement', 'message', 'run') and place is distinct from parent.scope_id then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
      -- A pause or an order of somebody has its own event.
      if e.kind not in ('pause', 'buyer') then place := parent.scope_id; end if;
    end if;
    if private.is_company_wide(e.kind) then place := 'company'; end if;
    if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
    -- The id says what these are about, so it cannot say something else.
    if (e.kind = 'map' and e.id <> 'm-' || place) or (e.kind = 'deadline' and e.id <> 'd-' || (e.record ->> 'gate') || '-' || place) or (e.kind in ('plan', 'hours', 'profile') and e.id <> above[2])
      or (e.kind = 'sheet' and e.id <> 's-' || place) or (e.kind = 'report' and e.id <> 'r-' || above[2]) or (e.kind = 'model' and e.id <> 'm-' || place || '-' || (e.record ->> 'n'))
      or (e.kind = 'wording' and e.id <> 'w-' || (e.record ->> 'channel') || '-' || (e.record ->> 'n')) or (e.kind = 'desk' and e.id <> 'desk') then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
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
      saved := case when growth then private.merged_growth(e.kind, old.data, e.record, rights, who) when private.is_site_kind(e.kind) then private.merged_site(e.kind, old.data, e.record, rights, who) else private.merged_business(e.kind, old.data, e.record, rights, who) end;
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
  return versions;
end $$;
