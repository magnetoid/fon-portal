-- Suppliers are approved by somebody who may approve purchases, and a wrong invoice can be entered again on the right order.
-- Both functions are the newest ones of 20261230120000_business.sql and 20261231120000_swap_sets.sql with these changes only.

-- Why a supplier was refused, and what was wrong with a document, is for people who may see purchases.
create or replace function private.shown_business(kind text, data jsonb, r jsonb) returns jsonb language plpgsql immutable set search_path = '' as $$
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
      d := (d - 'decisions') || jsonb_build_object('contact', '', 'email', '', 'documents', (select coalesce(jsonb_agg((x.v - 'review') || '{"link": ""}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(d -> 'documents') with ordinality x(v, n)));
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

create or replace function public.save_business(entries jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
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
  moved text[] := '{}';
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

    if old.id is not null and old.data = saved then versions := versions || jsonb_build_object(e.kind || ':' || e.id, old.version); continue; end if;
    insert into public.business_records as b (kind, id, scope_id, data, version, created_by, updated_by) values (e.kind, e.id, place, saved, e.version + 1, who, who)
      on conflict (kind, id) do update set data = excluded.data, version = excluded.version, updated_at = now(), updated_by = excluded.updated_by;
    insert into public.record_changes (person_id, scope_id, kind, record_id, before, after) values (who, place, e.kind, e.id, old.data, saved);
    versions := versions || jsonb_build_object(e.kind || ':' || e.id, e.version + 1);
  end loop;
  -- Only when everything is in its new place, so that two agreed sets can change places in one step.
  for e in select b.id, b.scope_id, b.data from public.business_records b where b.kind = 'booking' and b.id = any (moved) loop
    select b.data ->> 'artist' into twin from public.business_records b where b.kind = 'booking' and b.scope_id = e.scope_id and b.id <> e.id and b.data ->> 'dealN' is not null and b.data ->> 'ended' is null
      and lower(btrim(b.data -> 'slot' ->> 'stage')) = lower(btrim(e.data -> 'slot' ->> 'stage')) and private.slot_range(b.data -> 'slot') && private.slot_range(e.data -> 'slot') limit 1;
    if twin is not null then raise exception '% already has this time on %.', twin, e.data -> 'slot' ->> 'stage' using errcode = 'PT422'; end if;
  end loop;
  return versions;
end $$;
