-- Cases, bookings, artist approvals, screens and cues, suppliers, purchases and orders.
-- Nobody reads or writes the table itself. my_business() leaves out what a person may not see, and
-- save_business() puts it back, so that somebody without the financial right can record a delivery and lose nothing.
create table public.business_records (
  kind text not null check (kind in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order')),
  id text not null check (id ~ '^[a-z][a-z0-9]{6}$'),
  scope_id text not null references public.scopes (id),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 600000),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  created_by uuid references public.people (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.people (id) on delete set null,
  primary key (kind, id)
);
create index business_records_by_scope on public.business_records (scope_id);

/* ---------- Which rights count ---------- */

create function private.case_function(type_id text) returns text language sql immutable set search_path = '' as $$
  select case type_id when 'crew' then 'Contracts & onboarding' when 'vendor' then 'Vendors & venue' when 'artist' then 'Advancing'
    when 'partner' then 'Partners & Local Heroes' when 'local-hero' then 'Partners & Local Heroes' when 'sponsor' then 'Sponsorship fulfilment' end
$$;
-- Whoever works here may open a case with an accepted offer or a won deal, and stop it, without reading what is inside.
create function private.case_neighbours(type_id text) returns text[] language sql immutable set search_path = '' as $$
  select case type_id when 'crew' then array['Crew & freelancers'] when 'artist' then array['Bookings', 'Offers']
    when 'sponsor' then array['Sponsor pipeline', 'Sponsorship proposals'] when 'partner' then array['Forms, consent & access'] when 'local-hero' then array['Forms, consent & access'] else '{}' end
$$;
-- Contracts, identity and travel: only for those who may edit the case.
create function private.is_private_item(type_id text, title text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(case type_id when 'crew' then title in ('Signed contract', 'Badge photo')
    when 'artist' then title in ('Signed contract', 'Travel and transfers', 'Touring party and rooms', 'Hospitality', 'Final invoice') end, false)
$$;

-- What the person may do in one place, as keys like "Bookings|read". "staff" is there for staff.
create function private.business_rights(scope text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(f || '|' || r, true) filter (where private.has_right(scope, f, r::public.access_right)), '{}'::jsonb)
    || case when private.is_staff_in(scope) then '{"staff": true}'::jsonb else '{}'::jsonb end
  from unnest(array['Bookings', 'Offers', 'Advancing', 'Artist approvals', 'Visual production / LIVUALS', 'Purchases', 'Vendors & venue', 'Contracts & onboarding', 'Crew & freelancers',
    'Partners & Local Heroes', 'Forms, consent & access', 'Sponsorship fulfilment', 'Sponsor pipeline', 'Sponsorship proposals']) f cross join unnest(array['read', 'edit', 'approve', 'finance']) r
$$;
-- A supplier belongs to every event, so a right in any of them counts.
create function private.rights_anywhere() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, true), '{}'::jsonb) from public.scopes s, jsonb_object_keys(private.business_rights(s.id)) k where private.can_open(s.id)
$$;

/* ---------- What somebody sees ---------- */

create function private.any_right(r jsonb, functions text[], wanted text) returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from unnest(functions) f where r ? (f || '|' || wanted))
$$;
create function private.without_prices(lines jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(l || '{"price": 0}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(lines) with ordinality x(l, n)
$$;

-- Null when the person may not see the record at all. "hidden" names what was left out. It comes back with a change,
-- so that somebody whose rights just changed cannot save the gaps over the real values.
create function private.shown_business(kind text, data jsonb, r jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  d jsonb := data;
  type_id text := data ->> 'typeId';
  gaps text[] := '{}';
  sees boolean;
  helps boolean;
  artists text[] := array['Bookings', 'Offers', 'Advancing', 'Artist approvals', 'Visual production / LIVUALS'];
begin
  if r is null then return null; end if;
  if kind = 'case' then
    sees := r ? (private.case_function(type_id) || '|read');
    helps := private.any_right(r, private.case_neighbours(type_id), 'edit');
    -- Whether an artist is confirmed depends on the contract, so everybody who sees bookings sees the state of each item.
    if not sees and not helps and not (type_id = 'artist' and private.any_right(r, artists, 'read')) then return null; end if;
    if not sees then
      gaps := gaps || case when helps then 'inside' else 'outline' end;
      d := d || '{"notes": [], "messages": [], "documents": []}'::jsonb || case when helps then '{}'::jsonb else '{"history": []}'::jsonb end;
    elsif not r ? 'staff' then
      gaps := gaps || 'notes'::text;
      d := d || '{"notes": []}'::jsonb;
    end if;
    if not sees or not r ? (private.case_function(type_id) || '|edit') then
      gaps := gaps || 'private'::text;
      d := jsonb_set(d, '{items}', (select coalesce(jsonb_agg(case when (sees and not private.is_private_item(type_id, i ->> 'title')) or i ->> 'title' = 'Day sheet' then i
        else (case when sees then i else i - 'stuck' end) || jsonb_build_object('revisions', (select coalesce(jsonb_agg(v || jsonb_build_object('text', '', 'link', '', 'decisions',
          (select coalesce(jsonb_agg(c || '{"note": ""}'::jsonb order by cn), '[]'::jsonb) from jsonb_array_elements(v -> 'decisions') with ordinality z(c, cn))) order by vn), '[]'::jsonb)
          from jsonb_array_elements(i -> 'revisions') with ordinality y(v, vn))) end order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'items') with ordinality x(i, n)));
    end if;
  elsif kind = 'booking' then
    if not private.any_right(r, artists, 'read') then return null; end if;
    if not r ? 'Bookings|edit' then gaps := gaps || 'contact'::text; d := d || '{"contact": "", "email": ""}'::jsonb; end if;
    if not (r ? 'Bookings|read' and r ? 'staff') then gaps := gaps || 'notes'::text; d := d || '{"notes": []}'::jsonb; end if;
    if not (r ? 'Bookings|read' or private.any_right(r, array['Offers', 'Advancing'], 'edit')) then gaps := gaps || 'history'::text; d := d || '{"history": []}'::jsonb; end if;
    if not private.any_right(r, array['Bookings', 'Advancing'], 'read') then gaps := gaps || 'day'::text; d := d || '{"day": {"pickup": "", "loadIn": "", "soundcheck": "", "contact": ""}}'::jsonb; end if;
    if not r ? 'Offers|finance' then
      gaps := gaps || case when r ? 'Offers|read' then 'money' else 'offers' end;
      -- The last day for an answer gives the status, and the first day to announce is there to be known.
      d := d || jsonb_build_object('draft', null, 'offers', (select coalesce(jsonb_agg(o || jsonb_build_object('letter', '', 'comment', '', 'terms', (o -> 'terms')
        || '{"fee": null, "currency": "EUR", "deposit": 0, "depositDue": null, "balanceDue": null, "tax": ""}'::jsonb
        || case when r ? 'Offers|read' then '{}'::jsonb else '{"billing": "", "travel": "", "inclusions": "", "exclusivity": "", "capture": ""}'::jsonb end) order by n), '[]'::jsonb)
        from jsonb_array_elements(d -> 'offers') with ordinality x(o, n)));
    end if;
  elsif kind = 'approval' then
    if not r ? 'Artist approvals|read' then return null; end if;
  elsif kind in ('output', 'cue') then
    if not r ? 'Visual production / LIVUALS|read' then return null; end if;
  elsif kind = 'vendor' then
    if not private.any_right(r, array['Purchases', 'Vendors & venue'], 'read') then return null; end if;
    if not r ? 'Purchases|read' then
      gaps := gaps || 'contact'::text;
      d := d || jsonb_build_object('contact', '', 'email', '', 'documents', (select coalesce(jsonb_agg(x.v || '{"link": ""}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'documents') with ordinality x(v, n)));
    end if;
  elsif not r ? 'Purchases|read' then return null;
  elsif not r ? 'Purchases|finance' then
    gaps := gaps || 'money'::text;
    if kind = 'purchase' then
      d := d || jsonb_build_object('budget', null, 'rates', '{}'::jsonb, 'approved', case when jsonb_typeof(d -> 'approved') = 'object' then (d -> 'approved') || '{"budget": 0}'::jsonb else 'null'::jsonb end,
        'invites', (select coalesce(jsonb_agg(i || jsonb_build_object('quotes', (select coalesce(jsonb_agg(q || '{"terms": "", "note": "", "link": ""}'::jsonb
          || jsonb_build_object('freight', case when q -> 'freight' = '"included"'::jsonb then q -> 'freight' else '0'::jsonb end, 'lines', private.without_prices(q -> 'lines')) order by qn), '[]'::jsonb)
          from jsonb_array_elements(i -> 'quotes') with ordinality y(q, qn))) order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'invites') with ordinality x(i, n)));
    else
      d := d || jsonb_build_object(
        'versions', (select coalesce(jsonb_agg(v || jsonb_build_object('freight', 0, 'terms', '', 'lines', private.without_prices(v -> 'lines')) order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'versions') with ordinality x(v, n)),
        'invoices', (select coalesce(jsonb_agg(i || jsonb_build_object('freight', 0, 'link', '', 'lines', private.without_prices(i -> 'lines'),
          'credits', (select coalesce(jsonb_agg(c || '{"amount": 0}'::jsonb order by cn), '[]'::jsonb) from jsonb_array_elements(i -> 'credits') with ordinality y(c, cn))) order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'invoices') with ordinality x(i, n)));
    end if;
  end if;
  return case when gaps = '{}' then d else d || jsonb_build_object('hidden', array_to_string(gaps, ' ')) end;
end $$;

-- One answer with everything the person may see, or only the records that are asked for, like "case:c7k2m4q".
create function public.my_business(only_these text[] default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rights jsonb;
  anywhere jsonb;
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select coalesce(jsonb_object_agg(s.id, private.business_rights(s.id)), '{}'::jsonb) into rights from public.scopes s where private.can_open(s.id);
  select coalesce(jsonb_object_agg(k, true), '{}'::jsonb) into anywhere from jsonb_each(rights) e, jsonb_object_keys(e.value) k;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.kind || ':' || x.id, 'kind', x.kind, 'version', x.version, 'record', x.shown) order by x.created_at, x.id), '[]'::jsonb) from (
    select b.kind, b.id, b.version, b.created_at, private.shown_business(b.kind, b.data, case when b.kind = 'vendor' then anywhere else rights -> b.scope_id end) as shown
    from public.business_records b where only_these is null or b.kind || ':' || b.id = any (only_these)) x where x.shown is not null);
end $$;

/* ---------- What somebody may change ---------- */

-- Compares what came back with what this person was shown. What they left alone stays as it is saved, also when they could not see it.
create function private.merged_business(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  base jsonb := old;
  seen jsonb;
  result jsonb;
  k text;
  changed text[];
  part jsonb;
  n integer;
  fine boolean := true;
  books boolean := r ? 'Bookings|edit';
  offers boolean := r ? 'Offers|edit' and r ? 'Offers|finance';
  buys boolean := r ? 'Purchases|edit';
  money boolean := r ? 'Purchases|finance';
  no constant text := 'Your role cannot change this here.';
begin
  if old is null then
    -- Everything beyond the plain record needs its own right, also in a new one.
    base := new || case kind when 'booking' then '{"offers": [], "draft": null, "dealN": null, "caseId": null, "day": {"pickup": "", "loadIn": "", "soundcheck": "", "contact": ""}}'::jsonb
      when 'purchase' then '{"budget": null, "rates": {}, "approved": null, "state": "draft", "invites": []}'::jsonb else '{}'::jsonb end;
    seen := base;
  else
    seen := private.shown_business(kind, old, r);
    if seen is null then raise exception '%', no using errcode = 'PT403'; end if;
    if coalesce(seen ->> 'hidden', '') <> coalesce(new ->> 'hidden', '') then raise exception 'Your rights changed.' using errcode = 'PT409'; end if;
    seen := seen - 'hidden';
  end if;
  new := new - 'hidden';
  result := base - 'hidden';
  select coalesce(array_agg(x.key), '{}') into changed from (select jsonb_object_keys(seen) as key union select jsonb_object_keys(new)) x where (seen -> x.key) is distinct from (new -> x.key);
  if changed && array['id', 'code', 'scope', 'typeId', 'bookingId', 'purchaseId', 'vendorId', 'currency'] and old is not null then raise exception 'This cannot change any more.' using errcode = 'PT422'; end if;

  if kind = 'case' then
    fine := r ? (private.case_function(new ->> 'typeId') || '|edit')
      or (private.any_right(r, private.case_neighbours(new ->> 'typeId'), 'edit') and (old is null or changed <@ array['outcome', 'history']));
    if not fine or ('notes' = any (changed) and not r ? 'staff') then raise exception '%', no using errcode = 'PT403'; end if;
  elsif kind = 'approval' then
    if not (r ? 'Artist approvals|edit' or (books and old is not null and changed <@ array['versions'])) then raise exception '%', no using errcode = 'PT403'; end if;
  elsif kind in ('output', 'cue') then
    if not r ? 'Visual production / LIVUALS|edit' then raise exception '%', no using errcode = 'PT403'; end if;
  elsif kind = 'vendor' then
    if not buys then raise exception '%', no using errcode = 'PT403'; end if;
  elsif old is null and not (case kind when 'booking' then books when 'purchase' then buys else buys and money end) then raise exception '%', no using errcode = 'PT403';
  end if;

  foreach k in array changed loop
    part := new -> k;
    if kind = 'booking' then
      fine := case when k = 'day' then r ? 'Advancing|edit'
        when k = 'history' then books or offers or r ? 'Advancing|edit'
        when k in ('dealN', 'caseId') then offers
        when k = 'draft' then offers or (books and part = 'null'::jsonb)
        when k = 'hold' then books or (offers and part = 'null'::jsonb)
        when k = 'offers' then books or offers
        else books end;
      if fine and k = 'offers' then
        n := jsonb_array_length(seen -> k);
        if jsonb_array_length(part) < n or exists (select 1 from generate_series(0, n - 1) i where (part -> i) - 'answer' is distinct from (seen -> k -> i) - 'answer') then
          raise exception 'An offer that was sent cannot change.' using errcode = 'PT422';
        end if;
        -- Staff may write down what the artist sends, when they may see the money in it.
        fine := jsonb_array_length(part) = n or offers or r ? 'Offers|finance';
        part := (select coalesce(jsonb_agg(case when i < n then (base -> k -> i) || jsonb_build_object('answer', part -> i -> 'answer') else part -> i end order by i), '[]'::jsonb) from generate_series(0, jsonb_array_length(part) - 1) i);
      end if;
    elsif kind = 'purchase' then
      fine := case when k = 'history' then buys or r ? 'Purchases|approve'
        when k in ('budget', 'rates') then buys and money
        when k = 'approved' then r ? 'Purchases|approve' and money and part ->> 'by' = who::text
        when k = 'state' and part in ('"approved"'::jsonb, '"returned"'::jsonb) then r ? 'Purchases|approve' and money
        when k = 'note' then buys or r ? 'Purchases|approve'
        else buys end;
      if fine and k = 'invites' and not money then
        fine := not exists (select 1 from generate_series(0, jsonb_array_length(part) - 1) i where coalesce(part -> i -> 'quotes', '[]'::jsonb) is distinct from coalesce(seen -> k -> i -> 'quotes', '[]'::jsonb));
        part := (select coalesce(jsonb_agg((part -> i) || jsonb_build_object('quotes', coalesce(base -> k -> i -> 'quotes', '[]'::jsonb)) order by i), '[]'::jsonb) from generate_series(0, jsonb_array_length(part) - 1) i);
      end if;
    elsif kind = 'order' then
      fine := buys and (money or k not in ('versions', 'invoices'));
    end if;
    if not coalesce(fine, false) then raise exception '%', no using errcode = 'PT403'; end if;
    result := case when part is null then result - k else result || jsonb_build_object(k, part) end;
  end loop;

  if kind = 'booking' and jsonb_typeof(result -> 'ended') = 'object' then result := result || '{"draft": null}'::jsonb; end if;
  if kind = 'purchase' then
    if result ->> 'state' in ('submitted', 'approved') and (result ->> 'budget' is null or result ->> 'needBy' is null) then raise exception 'Enter the budget and the day it is needed first.' using errcode = 'PT422'; end if;
    -- The approval is for one specification and one amount.
    if result ->> 'state' = 'approved' and ((result -> 'approved' -> 'spec') is distinct from (result -> 'spec') or (result -> 'approved' -> 'budget') is distinct from (result -> 'budget')) then
      raise exception 'This needs a new approval.' using errcode = 'PT422';
    end if;
  end if;
  return result;
end $$;

create function private.slot_range(slot jsonb) returns tstzrange language sql stable set search_path = '' as $$
  select case when slot ->> 'start' <> '' and slot ->> 'end' <> '' then
    tstzrange((slot ->> 'start')::timestamp at time zone (slot ->> 'zone'), (slot ->> 'end')::timestamp at time zone (slot ->> 'zone')) end
$$;

-- Saves all of them or none: an agreed offer with its case, a chosen quote with its order.
create function public.save_business(entries jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  who uuid := private.me();
  e record;
  old public.business_records;
  parent public.business_records;
  place text;
  rights jsonb;
  saved jsonb;
  twin text;
  versions jsonb := '{}';
begin
  if who is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  if jsonb_typeof(entries) <> 'array' or jsonb_array_length(entries) not between 1 and 50 then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  -- One at a time, so that two people cannot agree the same hour or enter the same invoice in the same moment.
  perform pg_advisory_xact_lock(hashtext('fon business'));
  for e in select x.kind, x.version, x.record, x.record ->> 'id' as id from jsonb_to_recordset(entries) x(kind text, version integer, record jsonb)
    order by array_position(array['vendor', 'case', 'booking', 'approval', 'output', 'cue', 'purchase', 'order'], x.kind), x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    if e.kind = 'vendor' then place := 'company';
    elsif e.kind in ('approval', 'cue', 'order') then
      select * into parent from public.business_records b where (b.kind, b.id) = (case when e.kind = 'order' then 'purchase' else 'booking' end, e.record ->> case when e.kind = 'order' then 'purchaseId' else 'bookingId' end);
      if parent.id is null then raise exception 'What it belongs to is not saved yet.' using errcode = 'PT424'; end if;
      if e.kind = 'order' and place is distinct from parent.scope_id then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
      place := parent.scope_id;
    end if;
    if not exists (select 1 from public.scopes s where s.id = place) then raise exception 'Its event is not saved yet.' using errcode = 'PT424'; end if;
    rights := case when e.kind = 'vendor' then private.rights_anywhere() else private.business_rights(coalesce(old.scope_id, place)) end;
    -- The rights first, so that nobody learns from the answer what exists elsewhere.
    if old.id is not null and private.shown_business(e.kind, old.data, rights) is null then raise exception 'Your role cannot change this here.' using errcode = 'PT403'; end if;
    if old.id is null and e.version > 0 then raise exception 'Somebody deleted it.' using errcode = 'PT410'; end if;
    if coalesce(old.version, 0) <> e.version then raise exception 'Somebody else changed this.' using errcode = 'PT409'; end if;
    saved := private.merged_business(e.kind, old.data, e.record, rights, who);

    if e.kind = 'booking' then
      if saved ->> 'caseId' is not null and not exists (select 1 from public.business_records b where b.kind = 'case' and b.id = saved ->> 'caseId' and b.scope_id = place) then raise exception 'Its case is not saved yet.' using errcode = 'PT424'; end if;
      if saved ->> 'dealN' is not null and saved ->> 'ended' is null and (old.id is null or (old.data -> 'dealN', old.data -> 'slot') is distinct from (saved -> 'dealN', saved -> 'slot')) then
        select b.data ->> 'artist' into twin from public.business_records b where b.kind = 'booking' and b.scope_id = place and b.id <> e.id and b.data ->> 'dealN' is not null and b.data ->> 'ended' is null
          and lower(btrim(b.data -> 'slot' ->> 'stage')) = lower(btrim(saved -> 'slot' ->> 'stage')) and private.slot_range(b.data -> 'slot') && private.slot_range(saved -> 'slot') limit 1;
        if twin is not null then raise exception '% already has this time on %.', twin, saved -> 'slot' ->> 'stage' using errcode = 'PT422'; end if;
      end if;
    elsif e.kind = 'order' then
      -- Also across events, where the buyer may not see the other order.
      select i ->> 'number' into twin from jsonb_array_elements(saved -> 'invoices') i where exists (select 1 from public.business_records b, jsonb_array_elements(b.data -> 'invoices') j
        where b.kind = 'order' and b.id <> e.id and b.data ->> 'vendorId' = saved ->> 'vendorId' and lower(btrim(j ->> 'number')) = lower(btrim(i ->> 'number'))) limit 1;
      if twin is not null then raise exception 'Invoice % from this supplier is already on another order. Nothing was added twice.', twin using errcode = 'PT422'; end if;
    end if;

    if old.id is not null and old.data = saved then versions := versions || jsonb_build_object(e.kind || ':' || e.id, old.version); continue; end if;
    insert into public.business_records as b (kind, id, scope_id, data, version, created_by, updated_by) values (e.kind, e.id, place, saved, e.version + 1, who, who)
      on conflict (kind, id) do update set data = excluded.data, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by;
    insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (who, place, e.kind, e.id, old.data, saved);
    versions := versions || jsonb_build_object(e.kind || ':' || e.id, e.version + 1);
  end loop;
  return versions;
end $$;

/* ---------- Who may use the API ---------- */

alter table public.business_records enable row level security;
revoke all on public.business_records from anon, authenticated;
revoke all on all functions in schema private from public;
revoke all on function public.my_business(text[]), public.save_business(jsonb) from public, anon;
grant execute on function public.my_business(text[]), public.save_business(jsonb) to authenticated;
