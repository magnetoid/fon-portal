-- Finance and merchandise join the records of 20261230120000_business.sql: one table, one way in, one way out.
-- Amounts are for people with the right "Financial details". Money and goods are counted once, also when two people save in the same moment.

alter table public.business_records drop constraint business_records_kind_check;
alter table public.business_records add constraint business_records_kind_check check (kind in ('case', 'booking', 'approval', 'output', 'cue', 'vendor', 'purchase', 'order',
    'block', 'plan', 'release', 'handover', 'incident', 'offline', 'requirement', 'deadline', 'decision', 'zone', 'category', 'organisation', 'nomination', 'batch', 'plot', 'map',
    'deal', 'vacancy', 'candidate', 'application', 'slot', 'shift', 'hours',
    'company', 'join', 'place', 'opportunity', 'agreement', 'sheet', 'intake', 'guest', 'wording', 'contact', 'profile', 'merge', 'bounce', 'buyer', 'pause', 'segment',
    'campaign', 'page', 'tier', 'promoter', 'placement', 'report', 'import', 'choice', 'touch', 'model', 'ruling', 'count', 'channel', 'message', 'run', 'journey',
    'stage', 'touchpoint', 'outlet', 'journalist', 'story', 'pitch', 'coverage', 'voice', 'conversation', 'example', 'desk',
    'product', 'location', 'price', 'match', 'transfer', 'till', 'stockcount', 'posting', 'hold', 'level', 'cashcount', 'stockclose', 'expense', 'coding', 'rate', 'budget',
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote'));
create index business_records_by_key on public.business_records ((data ->> 'key')) where kind = 'payment';

create function private.is_money_kind(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('product', 'location', 'price', 'match', 'transfer', 'till', 'stockcount', 'posting', 'hold', 'level', 'cashcount', 'stockclose', 'expense', 'coding', 'rate', 'budget',
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote')
$$;

/* ---------- Whose rights count ---------- */

create or replace function private.is_company_wide(kind text) returns boolean language sql immutable set search_path = '' as $$
  select kind in ('vendor', 'candidate', 'company', 'join', 'wording', 'contact', 'profile', 'merge', 'bounce', 'channel', 'outlet', 'journalist', 'voice', 'example', 'desk', 'product')
$$;
-- The ledger has to be complete, so whoever reads it with its amounts sees the agreed amounts of the other sections too.
create or replace function private.business_rights(scope text) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(f || '|' || r, true) filter (where private.has_right(scope, f, r::public.access_right)), '{}'::jsonb)
    || case when private.is_staff_in(scope) then '{"staff": true}'::jsonb else '{}'::jsonb end
    || case when private.has_right(scope, 'Budgets, cash & settlements', 'read') and private.has_right(scope, 'Budgets, cash & settlements', 'finance') then '{"Offers|finance": true, "Purchases|finance": true, "Crew & freelancers|finance": true,
      "Vendors & venue|finance": true, "Sponsor pipeline|finance": true, "Partners & Local Heroes|finance": true, "Promoter & creator links|finance": true, "Catalog, stock & orders|finance": true}'::jsonb else '{}'::jsonb end
  from unnest(array['Bookings', 'Offers', 'Advancing', 'Artist approvals', 'Visual production / LIVUALS', 'Purchases', 'Vendors & venue', 'Contracts & onboarding', 'Crew & freelancers',
    'Partners & Local Heroes', 'Forms, consent & access', 'Sponsorship fulfilment', 'Sponsor pipeline', 'Sponsorship proposals',
    'Production overview', 'Stage scheduling', 'Show day', 'Readiness & documents', 'Accreditation planning',
    'Performance', 'Customer journey', 'Campaign drafts', 'Audience CRM', 'Automated journeys', 'Posts & calendar', 'Promoter & creator links', 'Customer service', 'PR workspace', 'Website CMS',
    'Ads & decisions', 'Attribution', 'Ticket sales', 'Budgets, cash & settlements', 'Catalog, stock & orders']) f cross join unnest(array['read', 'edit', 'approve', 'share', 'finance']) r
$$;

/* ---------- Rows inside the records ---------- */

create function private.moves() returns table (posting text, scope text, source text, id text, kind text, variant text, quantity integer, from_place text, from_state text, to_place text, to_state text, ref text, reverses text)
  language sql stable security definer set search_path = '' as $$
  select p.id, p.scope_id, coalesce(p.data ->> 'source', ''), m ->> 'id', m ->> 'kind', m ->> 'variantId', (m ->> 'quantity')::integer, m -> 'from' ->> 'placeId', m -> 'from' ->> 'condition', m -> 'to' ->> 'placeId', m -> 'to' ->> 'condition', m ->> 'ref', m ->> 'reverses'
  from public.business_records p, jsonb_array_elements(p.data -> 'moves') m where p.kind = 'posting'
$$;
create function private.till_lines() returns table (batch text, scope text, provider text, ref text, kind text, of_ref text, item text, variant text, place text, state text, quantity integer, paid numeric, currency text, method text, happened text)
  language sql stable security definer set search_path = '' as $$
  select t.id, t.scope_id, lower(btrim(t.data ->> 'provider')), (l ->> 'order') || '/' || (l ->> 'line'), l ->> 'kind', l ->> 'of', lower(btrim(l ->> 'item')), l ->> 'variantId', l ->> 'placeId', l ->> 'condition', (l ->> 'quantity')::integer,
    round((l ->> 'quantity')::numeric * (l ->> 'price')::numeric - (l ->> 'discount')::numeric, 2), l ->> 'currency', lower(btrim(l ->> 'method')), l ->> 'when'
  from public.business_records t, jsonb_array_elements(t.data -> 'lines') l where t.kind = 'till'
$$;
create function private.sale_rows() returns table (batch text, scope text, provider text, ref text, kind text, of_ref text, stream text, gross numeric, currency text) language sql stable security definer set search_path = '' as $$
  select s.id, s.scope_id, lower(btrim(s.data ->> 'provider')), r ->> 'ref', r ->> 'kind', r ->> 'of', r ->> 'stream', (r ->> 'gross')::numeric, r ->> 'currency' from public.business_records s, jsonb_array_elements(s.data -> 'rows') r where s.kind = 'sales'
$$;
create function private.in_stock(place_id text, state text, variant_id text) returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when m.to_place = place_id and m.to_state = state then m.quantity else 0 end - case when m.from_place = place_id and m.from_state = state then m.quantity else 0 end), 0)::integer from private.moves() m where m.variant = variant_id
$$;
-- Good items without what is kept for somebody or planned to leave.
create function private.free_stock(place_id text, variant_id text) returns integer language sql stable security definer set search_path = '' as $$
  select private.in_stock(place_id, 'good', variant_id)
    - coalesce((select sum((h.data ->> 'quantity')::integer) from private.site_records('hold') h where h.data ->> 'placeId' = place_id and h.data ->> 'variantId' = variant_id and not (h.data ->> 'released')::boolean and h.data ->> 'until' >= current_date::text), 0)::integer
    - coalesce((select sum((l ->> 'quantity')::integer) from private.site_records('transfer') t, jsonb_array_elements(t.data -> 'lines') l where t.data ->> 'state' = 'planned' and t.data ->> 'from' = place_id and l ->> 'variantId' = variant_id), 0)::integer
$$;
create function private.item_name(variant_id text) returns text language sql stable security definer set search_path = '' as $$
  select concat_ws(', ', p.data ->> 'name', nullif(v ->> 'colour', ''), nullif(v ->> 'size', '')) from private.site_records('product') p, jsonb_array_elements(p.data -> 'variants') v where v ->> 'id' = variant_id limit 1
$$;
-- The money at a stand against the till, since the count before. As shiftResult in src/data/merchandise.ts.
create function private.shift_result(x jsonb) returns table (cash numeric, card numeric) language sql stable security definer set search_path = '' as $$
  with before as (select coalesce(max(y.data ->> 'at'), '') as at from private.site_records('cashcount') y where y.scope_id = x ->> 'scope' and y.data ->> 'placeId' = x ->> 'placeId' and y.data ->> 'currency' = x ->> 'currency' and y.data ->> 'at' < x ->> 'at'),
    lines as (select t.method = 'cash' as in_cash, case t.kind when 'sale' then t.paid else -t.paid end as worth from private.till_lines() t, before b
      where t.scope = x ->> 'scope' and t.place = x ->> 'placeId' and t.currency = x ->> 'currency' and t.method <> 'online' and t.happened > b.at and t.happened <= x ->> 'at')
  select round((x ->> 'cash')::numeric - (x ->> 'float')::numeric - coalesce(sum(worth) filter (where in_cash), 0), 2), round((x ->> 'card')::numeric - coalesce(sum(worth) filter (where not in_cash), 0), 2) from lines
$$;
-- The last report counts, until somebody opens it again.
create function private.is_closed(scope text, report text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_typeof(c.data -> 'reopened') = 'null' from private.site_records(report) c where c.scope_id = scope order by (c.data ->> 'n')::integer desc limit 1), false)
$$;

/* ---------- What somebody sees ---------- */

create function private.shown_money(kind text, data jsonb, r jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  ledger boolean := coalesce(r ? 'Budgets, cash & settlements|read' and r ? 'Budgets, cash & settlements|finance', false);
  stock boolean := coalesce(r ? 'Catalog, stock & orders|read', false);
  money boolean := coalesce(r ? 'Catalog, stock & orders|finance', false);
  sellers constant text[] := array['Performance', 'Ads & decisions', 'Attribution', 'Ticket sales', 'Promoter & creator links', 'Customer service'];
  off boolean;
begin
  if kind in ('expense', 'coding', 'rate', 'budget', 'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote') then
    if ledger then return data; end if;
    -- Marketing counts tickets. What was paid for them is a financial detail.
    if kind = 'sales' and private.any_right(r, sellers, 'read') then
      if exists (select 1 from unnest(sellers) f where r ? (f || '|read') and r ? (f || '|finance')) then return data; end if;
      return data || jsonb_build_object('hidden', 'money', 'rows', (select coalesce(jsonb_agg((x || '{"gross": 0, "discount": 0, "tax": 0, "fee": 0}'::jsonb)
        || case when x ? 'types' then jsonb_build_object('types', (select coalesce(jsonb_agg(t || '{"gross": 0}'::jsonb order by tn), '[]'::jsonb) from jsonb_array_elements(x -> 'types') with ordinality y(t, tn))) else '{}'::jsonb end order by n), '[]'::jsonb)
        from jsonb_array_elements(data -> 'rows') with ordinality z(x, n)));
    end if;
    -- The closing report of the stands compares each till with its payouts.
    if kind = 'payout' and stock and money and exists (select 1 from private.site_records('till') t where t.scope_id = data ->> 'scope' and lower(btrim(data ->> 'provider')) in (lower(btrim(t.data ->> 'provider')), lower(btrim(t.data ->> 'provider')) || ', cash')) then return data; end if;
    return null;
  end if;
  if not stock then return null; end if;
  if money then return data; end if;
  if kind = 'product' then return data || '{"cost": null, "hidden": "money"}'::jsonb;
  elsif kind = 'till' then
    return data || jsonb_build_object('hidden', 'money', 'lines', (select coalesce(jsonb_agg(x || '{"price": 0, "discount": 0, "tax": 0, "fee": 0}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(data -> 'lines') with ordinality z(x, n)));
  elsif kind = 'cashcount' then
    select (s.cash <> 0 or s.card <> 0) and not coalesce((data -> 'review' ->> 'cash')::numeric = s.cash and (data -> 'review' ->> 'card')::numeric = s.card, false) into off from private.shift_result(data) s;
    return data || '{"float": 0, "cash": 0, "card": 0}'::jsonb || jsonb_build_object('hidden', case when off then 'money off' else 'money' end, 'review', case when jsonb_typeof(data -> 'review') = 'object' then (data -> 'review') || '{"cash": 0, "card": 0}'::jsonb else 'null'::jsonb end);
  elsif kind = 'stockclose' then return data || jsonb_build_object('hidden', 'money', 'accepted', '[]'::jsonb, 'report', (data -> 'report') || '{"money": []}'::jsonb);
  end if;
  return data;
end $$;

-- The ledger names every agreement, also of a section that this person does not work in. They get the amounts and the days, and nothing about contacts, talks or documents.
create function private.shown_to_ledger(kind text, data jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  d jsonb;
begin
  d := case kind
    when 'order' then data || '{"reason": "", "history": []}'::jsonb || jsonb_build_object('invoices', (select coalesce(jsonb_agg(i || '{"link": ""}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(data -> 'invoices') with ordinality x(i, n)),
      'receipts', (select coalesce(jsonb_agg(i || '{"link": "", "remark": "", "carrier": ""}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(data -> 'receipts') with ordinality x(i, n)))
    when 'purchase' then data || '{"invites": [], "note": "", "history": [], "rates": {}, "approved": null, "link": "", "site": ""}'::jsonb
    when 'vendor' then private.shown_business(kind, data, '{"Vendors & venue|read": true}') || '{"documents": []}'::jsonb
    when 'booking' then private.shown_business(kind, data || jsonb_build_object('draft', null, 'offers', (select coalesce(jsonb_agg(o || jsonb_build_object('letter', '', 'comment', '', 'terms', (o -> 'terms')
      || '{"billing": "", "travel": "", "inclusions": "", "exclusivity": "", "capture": ""}'::jsonb) order by n), '[]'::jsonb) from jsonb_array_elements(data -> 'offers') with ordinality x(o, n))), '{"Artist approvals|read": true, "Offers|finance": true}')
    when 'case' then private.shown_business(kind, data || '{"typeId": "artist"}'::jsonb, '{"Bookings|read": true}') || jsonb_build_object('typeId', data -> 'typeId', 'contact', '')
    when 'vacancy' then data
    when 'candidate' then data || '{"email": "", "phone": ""}'::jsonb
    when 'application' then case when data ->> 'stage' = 'hired' then (data - 'messages') || '{"availability": "", "experience": "", "portfolio": "", "answers": [], "reviews": [], "history": []}'::jsonb
      || jsonb_build_object('offers', (select coalesce(jsonb_agg(o || '{"terms": "", "note": ""}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(data -> 'offers') with ordinality x(o, n))) end
    when 'shift' then case when data ->> 'caseId' is not null then data end
    when 'hours' then data || '{"note": "", "receipt": "", "reason": ""}'::jsonb
    when 'company' then data || '{"contact": "", "email": ""}'::jsonb
    when 'opportunity' then case when jsonb_typeof(data -> 'deal') = 'object' then data || '{"notes": [], "next": "", "reason": "", "hold": null, "decks": [], "proposals": []}'::jsonb end
    when 'agreement' then data || jsonb_build_object('versions', (select coalesce(jsonb_agg(v || '{"extra": [], "decides": ""}'::jsonb order by n), '[]'::jsonb) from jsonb_array_elements(data -> 'versions') with ordinality x(v, n)))
    when 'deal' then data
    when 'promoter' then data || '{"email": ""}'::jsonb
    when 'placement' then case when data ->> 'promoterId' <> '' then data || '{"log": []}'::jsonb end
    when 'tier' then data when 'touch' then data || '{"fixes": []}'::jsonb when 'ruling' then data || '{"reason": ""}'::jsonb when 'till' then data end;
  return d || '{"hidden": "ledger"}'::jsonb;
end $$;

create or replace function private.rights_for(kind text, place text, data jsonb, rights jsonb, anywhere jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
  -- The warehouse and the name of an item are the same in every event.
  return case when private.is_company_wide(kind) or (kind in ('segment', 'location') and place = 'company') or (kind = 'match' and data ->> 'kind' = 'item') then anywhere else rights -> place end;
end $$;

create or replace function private.shown_record(kind text, data jsonb, r jsonb) returns jsonb language sql stable set search_path = '' as $$
  select case when private.is_money_kind(kind) then private.shown_money(kind, data, r) when private.is_growth_kind(kind) then private.shown_growth(kind, data, r) when private.is_site_kind(kind) then private.shown_site(kind, data, r) else private.shown_business(kind, data, r) end
$$;
-- Stock in the warehouse is the same for everybody, so every movement there is visible to whoever works with stock.
create function private.touches_warehouse(kind text, data jsonb) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.business_records l where l.kind = 'location' and l.scope_id = 'company' and l.id in (
    select touches_warehouse.data ->> 'placeId' union all select touches_warehouse.data ->> 'from' union all select touches_warehouse.data ->> 'to' union all select x from jsonb_array_elements(coalesce(touches_warehouse.data -> 'moves', '[]'::jsonb)) m, unnest(array[m -> 'from' ->> 'placeId', m -> 'to' ->> 'placeId']) x))
$$;
create or replace function public.my_business(only_these text[] default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rights jsonb;
  anywhere jsonb;
  ledger constant text[] := array['Budgets, cash & settlements|read', 'Budgets, cash & settlements|finance'];
begin
  if private.me() is null then raise exception 'Sign in first.' using errcode = 'PT401'; end if;
  select coalesce(jsonb_object_agg(s.id, private.business_rights(s.id)), '{}'::jsonb) into rights from public.scopes s where private.can_open(s.id);
  select coalesce(jsonb_object_agg(k, true), '{}'::jsonb) into anywhere from jsonb_each(rights) e, jsonb_object_keys(e.value) k;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.kind || ':' || x.id, 'kind', x.kind, 'version', x.version, 'record', x.shown) order by x.created_at, x.id), '[]'::jsonb) from (
    select b.kind, b.id, b.version, b.created_at, coalesce(private.shown_record(b.kind, b.data, private.rights_for(b.kind, b.scope_id, b.data, rights, anywhere)),
      -- Only to read. private.save_business does not know these two.
      case when b.kind in ('posting', 'transfer', 'hold') and anywhere ? 'Catalog, stock & orders|read' and private.touches_warehouse(b.kind, b.data) then b.data end,
      case when case when private.is_company_wide(b.kind) then anywhere else rights -> b.scope_id end ?& ledger then private.shown_to_ledger(b.kind, b.data) end) as shown
    from public.business_records b where not b.data ? 'removed' and (only_these is null or b.kind || ':' || b.id = any (only_these))) x where x.shown is not null);
end $$;

/* ---------- What somebody may change ---------- */

create function private.money_right(kind text) returns text language sql immutable set search_path = '' as $$
  select case when kind in ('expense', 'coding', 'rate', 'budget', 'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote') then 'Budgets, cash & settlements' else 'Catalog, stock & orders' end
$$;
-- As private.merged_growth: what came back, against what this person was shown, one part at a time.
create function private.merged_money(kind text, old jsonb, new jsonb, r jsonb, who uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  fn text := private.money_right(kind);
  ledger boolean := fn = 'Budgets, cash & settlements';
  money boolean := r ? (fn || '|finance');
  edits boolean := r ? (fn || '|edit') and r ? (fn || '|read') and (money or not ledger);
  approves boolean := r ? (fn || '|approve') and r ? (fn || '|read') and (money or not ledger);
  base jsonb := old;
  seen jsonb;
  result jsonb;
  k text;
  part jsonb;
  n integer;
  fine boolean;
  no constant text := 'Your role cannot change this here.';
  fixed constant text := 'What was already sent or written down cannot change.';
begin
  if old is null then
    if not coalesce(case when kind = 'budget' or kind = 'books' then approves when kind = 'stockclose' then approves and money when kind in ('ledgernote', 'stockcount') then edits or approves
      -- Goods that leave the books need somebody who may approve.
      when kind = 'posting' then not exists (select 1 from jsonb_array_elements(new -> 'moves') m where not case when m ->> 'kind' in ('write-off', 'lost', 'count') then approves else edits end) else edits end, false) then
      raise exception '%', no using errcode = 'PT403'; end if;
    if new ? 'by' and new ->> 'by' is distinct from who::text then raise exception 'This was written under another name.' using errcode = 'PT422'; end if;
    base := new || case kind when 'expense' then '{"approved": null, "cancelled": ""}'::jsonb when 'settlement' then '{"versions": []}'::jsonb when 'product' then '{"cost": null}'::jsonb when 'stockcount' then '{"fixes": []}'::jsonb
      when 'cashcount' then '{"answer": null, "review": null}'::jsonb when 'books' then '{"reopened": null}'::jsonb when 'stockclose' then '{"reopened": null}'::jsonb else '{}'::jsonb end;
    seen := base;
  else
    seen := private.shown_money(kind, old, r);
    if seen is null then raise exception '%', no using errcode = 'PT403'; end if;
    if coalesce(seen ->> 'hidden', '') <> coalesce(new ->> 'hidden', '') then raise exception 'Your rights changed.' using errcode = 'PT409'; end if;
    seen := seen - 'hidden';
  end if;
  new := new - 'hidden';
  result := base - 'hidden';
  for k in select x.key from (select jsonb_object_keys(seen) as key union select jsonb_object_keys(new)) x where (seen -> x.key) is distinct from (new -> x.key) loop
    part := new -> k;
    if old is not null and not (case kind when 'product' then k <> 'id' when 'location' then k <> 'id' when 'expense' then k not in ('id', 'scope', 'by', 'at') when 'settlement' then k not in ('id', 'scope', 'caseId') when 'coding' then k in ('lines', 'due')
      when 'sales' then k = 'rows' when 'till' then k = 'lines' when 'payment' then k = 'link' and not seen ? 'link' when 'books' then k = 'reopened' when 'stockclose' then k = 'reopened' when 'transfer' then k in ('state', 'receipts')
      when 'stockcount' then k in ('sheet', 'lines', 'fixes') when 'cashcount' then k in ('answer', 'review') when 'hold' then k = 'released' and part = 'true'::jsonb when 'level' then k = 'quantity' else false end) then
      raise exception '%', fixed using errcode = 'PT422';
    end if;
    fine := edits;
    if kind = 'product' and k in ('cost', 'currency') then fine := edits and money;
    elsif kind = 'expense' and k = 'approved' and jsonb_typeof(part) = 'object' then fine := approves and part ->> 'by' = who::text;
    elsif kind in ('books', 'stockclose') then
      if jsonb_typeof(seen -> k) <> 'null' then raise exception '%', fixed using errcode = 'PT422'; end if;
      fine := approves and part ->> 'by' = who::text;
    elsif kind = 'settlement' and k = 'versions' then
      n := jsonb_array_length(seen -> k);
      if jsonb_array_length(part) < n or exists (select 1 from generate_series(0, n - 1) i where part -> i is distinct from seen -> k -> i) then raise exception '%', fixed using errcode = 'PT422'; end if;
      fine := approves and not exists (select 1 from generate_series(n, jsonb_array_length(part) - 1) i where part -> i ->> 'by' is distinct from who::text);
    elsif kind = 'sales' then
      if jsonb_array_length(part) <> jsonb_array_length(seen -> k) or exists (select 1 from generate_series(0, jsonb_array_length(part) - 1) i
        where (part -> i) - 'types' is distinct from (seen -> k -> i) - 'types' or (seen -> k -> i ? 'types' and part -> i -> 'types' is distinct from seen -> k -> i -> 'types')) then raise exception '%', fixed using errcode = 'PT422'; end if;
    elsif kind = 'till' then
      if jsonb_array_length(part) <> jsonb_array_length(seen -> k) or exists (select 1 from generate_series(0, jsonb_array_length(part) - 1) i where (part -> i) - 'variantId' - 'placeId' is distinct from (seen -> k -> i) - 'variantId' - 'placeId'
        or (seen -> k -> i ->> 'variantId' <> '' and part -> i -> 'variantId' is distinct from seen -> k -> i -> 'variantId') or (seen -> k -> i ->> 'placeId' <> '' and part -> i -> 'placeId' is distinct from seen -> k -> i -> 'placeId')) then
        raise exception '%', fixed using errcode = 'PT422'; end if;
      -- The amounts may be hidden, so only the item and the place are taken.
      part := (select jsonb_agg((b -> 'lines' -> i::integer) || jsonb_build_object('variantId', part -> i::integer -> 'variantId', 'placeId', part -> i::integer -> 'placeId') order by i) from (select base as b) y, generate_series(0, jsonb_array_length(part) - 1) i);
    elsif kind = 'transfer' and k = 'state' and seen ->> k <> 'planned' then raise exception '%', fixed using errcode = 'PT422';
    elsif kind = 'transfer' and k = 'receipts' then
      n := jsonb_array_length(seen -> k);
      if jsonb_array_length(part) < n or exists (select 1 from generate_series(0, n - 1) i where part -> i is distinct from seen -> k -> i) then raise exception '%', fixed using errcode = 'PT422'; end if;
    elsif kind = 'stockcount' and k = 'lines' and jsonb_typeof(seen -> k) = 'array' then raise exception 'This count is finished. Count again to correct it.' using errcode = 'PT422';
    elsif kind = 'stockcount' and k = 'fixes' then
      if exists (select 1 from jsonb_array_elements(seen -> k) f where jsonb_typeof(f -> 'approved') = 'object' and not part @> jsonb_build_array(f)) then raise exception '%', fixed using errcode = 'PT422'; end if;
      fine := not exists (select 1 from jsonb_array_elements(part) f where not exists (select 1 from jsonb_array_elements(seen -> k) g where g = f) and not coalesce(case
        when jsonb_typeof(f -> 'approved') <> 'object' then edits
        when f -> 'approved' ->> 'by' is distinct from who::text then false
        when exists (select 1 from jsonb_array_elements(seen -> k) g where g = f || '{"approved": null}'::jsonb) then approves else approves and edits end, false)) and (edits or approves);
    elsif kind = 'cashcount' and k = 'review' and jsonb_typeof(part) = 'object' then fine := approves and money and part ->> 'by' = who::text;
    end if;
    if not coalesce(fine, false) then raise exception '%', no using errcode = 'PT403'; end if;
    result := case when part is null then result - k else result || jsonb_build_object(k, part) end;
  end loop;
  return result;
end $$;

/* ---------- What has to be true between records ---------- */

-- For one record, before it is saved.
create function private.check_money(kind text, key text, place text, old jsonb, saved jsonb, who uuid) returns void language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare
  ledger boolean := private.money_right(kind) = 'Budgets, cash & settlements';
  what text := split_part(saved ->> 'key', ':', 1);
  about text := split_part(saved ->> 'key', ':', 2);
  target public.business_records;
  other jsonb;
  found text;
  n integer;
  used numeric;
  due numeric;
  result record;
begin
  -- A closed report keeps its figures. Only the way back is open.
  if kind not in ('books', 'stockclose', 'ledgernote', 'product', 'location') and not (kind = 'payment' and old is not null) and not (kind = 'hold' and old is not null) and not (kind = 'transfer' and saved ->> 'state' = 'cancelled') then
    if ledger and private.is_closed(place, 'books') then raise exception 'This episode is closed. Reopen it first.' using errcode = 'PT422'; end if;
    if not ledger and private.is_closed(place, 'stockclose') then raise exception 'Merchandise is closed for this episode. Reopen it first.' using errcode = 'PT422'; end if;
    if kind = 'till' and old is null and private.is_closed(place, 'books') then raise exception 'Finance is closed for this episode. Reopen it there first.' using errcode = 'PT422'; end if;
  end if;

  if kind in ('payment', 'coding') then
    select b.* into target from public.business_records b where b.id = about and not b.data ? 'removed' and b.kind = case what when 'expense' then 'expense' when 'settlement' then 'settlement' when 'order' then 'order' when 'artist' then 'booking'
      when 'crew' then 'application' when 'sponsor' then 'opportunity' when 'plot' then 'deal' when 'commission' then 'promoter' end;
    if target.id is null then raise exception 'What it belongs to is not saved yet.' using errcode = 'PT424'; end if;
    if target.scope_id <> place then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
  end if;

  if kind = 'expense' then
    if (select sum((p ->> 'amount')::numeric) from jsonb_array_elements(saved -> 'parts') p) is distinct from (saved ->> 'amount')::numeric then raise exception 'The payments have to add up to the amount.' using errcode = 'PT422'; end if;
    if jsonb_typeof(saved -> 'approved') = 'object' and old -> 'approved' = saved -> 'approved' and (old -> 'party', old -> 'amount', old -> 'currency', old -> 'dir') is distinct from (saved -> 'party', saved -> 'amount', saved -> 'currency', saved -> 'dir') then
      raise exception 'Another amount or party needs a new approval.' using errcode = 'PT422'; end if;
    if old ->> 'cancelled' <> '' then raise exception 'This entry was cancelled.' using errcode = 'PT422'; end if;
    if saved ->> 'cancelled' = '' and btrim(saved ->> 'ref') <> '' then
      select x.data ->> 'party' into found from private.site_records('expense') x where x.id <> key and x.data ->> 'cancelled' = '' and x.data ->> 'dir' = saved ->> 'dir' and lower(btrim(x.data ->> 'party')) = lower(btrim(saved ->> 'party')) and lower(btrim(x.data ->> 'ref')) = lower(btrim(saved ->> 'ref')) limit 1;
      if found is not null then raise exception 'Invoice % from % is already in the ledger. Nothing was added twice.', saved ->> 'ref', found using errcode = 'PT422'; end if;
    end if;
    if old ->> 'currency' <> saved ->> 'currency' and exists (select 1 from private.site_records('payment') x where x.data ->> 'key' = 'expense:' || key) then raise exception 'A payment was already made in the old currency.' using errcode = 'PT422'; end if;

  elsif kind = 'payment' and old is null then
    select count(*) into n from private.site_records('payment') x where x.data ->> 'key' = saved ->> 'key';
    if n < (saved ->> 'nth')::integer then raise exception 'An earlier payment is not saved yet.' using errcode = 'PT424'; end if;
    if n > (saved ->> 'nth')::integer then raise exception 'Somebody else recorded a payment here in the meantime. Look at it again.' using errcode = 'PT422'; end if;
    if saved ->> 'date' > (current_date + 1)::text then raise exception 'This day has not come yet. Record only money that has moved.' using errcode = 'PT422'; end if;
    if saved ->> 'corrects' <> '' then
      select x.data into other from private.site_records('payment') x where x.id = saved ->> 'corrects';
      if other is null or other ->> 'corrects' <> '' or other ->> 'failed' <> '' or (other -> 'key', other -> 'dir', other -> 'currency', other -> 'party') is distinct from (saved -> 'key', saved -> 'dir', saved -> 'currency', saved -> 'party') then
        raise exception 'Only a completed payment can be corrected.' using errcode = 'PT422'; end if;
      select coalesce(sum((x.data ->> 'amount')::numeric), 0) into used from private.site_records('payment') x where x.data ->> 'corrects' = saved ->> 'corrects';
      if (saved ->> 'amount')::numeric >= 0 or (other ->> 'amount')::numeric + used + (saved ->> 'amount')::numeric < 0 then raise exception 'More would be taken back than was paid.' using errcode = 'PT422'; end if;
    else
      if (saved ->> 'amount')::numeric <= 0 then raise exception 'Enter the amount.' using errcode = 'PT422'; end if;
      if exists (select 1 from private.site_records('payment') x where x.data ->> 'corrects' = '' and x.data ->> 'dir' = saved ->> 'dir' and lower(btrim(x.data ->> 'ref')) = lower(btrim(saved ->> 'ref')) and lower(btrim(x.data ->> 'party')) = lower(btrim(saved ->> 'party'))) then
        raise exception 'Reference % was already recorded for %. Nothing was added twice.', saved ->> 'ref', saved ->> 'party' using errcode = 'PT422'; end if;
      if what in ('expense', 'settlement') then
        if target.data ->> 'currency' <> saved ->> 'currency' or saved ->> 'dir' <> (case what when 'expense' then target.data ->> 'dir' else 'out' end) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
        if saved ->> 'failed' = '' then
          if what = 'expense' then
            if jsonb_typeof(target.data -> 'approved') <> 'object' and saved ->> 'dir' = 'out' then raise exception 'This waits for approval.' using errcode = 'PT422'; end if;
            due := case when target.data ->> 'cancelled' = '' then (target.data ->> 'amount')::numeric else 0 end;
          else
            select coalesce((target.data -> 'versions' -> -1 ->> 'due')::numeric, 0) - coalesce(sum((d ->> 'amount')::numeric), 0) into due from jsonb_array_elements(coalesce(target.data -> 'disputes', '[]'::jsonb)) d where jsonb_typeof(d -> 'closed') = 'null';
          end if;
          select coalesce(sum((x.data ->> 'amount')::numeric), 0) into used from private.site_records('payment') x where x.data ->> 'key' = saved ->> 'key' and x.data ->> 'failed' = '';
          if used + (saved ->> 'amount')::numeric > due then raise exception 'Only % % is still open here.', greatest(due - used, 0), saved ->> 'currency' using errcode = 'PT422'; end if;
        end if;
      end if;
    end if;

  elsif kind = 'budget' then
    select coalesce(max((x.data ->> 'n')::integer), 0) into n from private.site_records('budget') x where x.scope_id = place;
    if (saved ->> 'n')::integer <> n + 1 then raise exception 'Another version was accepted in the meantime. Read it first.' using errcode = 'PT422'; end if;

  elsif kind = 'payout' then
    if exists (select 1 from private.site_records('payout') x where lower(btrim(x.data ->> 'provider')) = lower(btrim(saved ->> 'provider')) and lower(btrim(x.data ->> 'ref')) = lower(btrim(saved ->> 'ref'))) then
      raise exception 'Payout % was already recorded. Nothing was added twice.', saved ->> 'ref' using errcode = 'PT422'; end if;

  elsif kind = 'settlement' then
    if not exists (select 1 from private.site_records('case') x where x.id = saved ->> 'caseId' and x.scope_id = place) then raise exception 'Its case is not saved yet.' using errcode = 'PT424'; end if;
    if exists (select 1 from private.site_records('settlement') x where x.id <> key and x.scope_id = place and x.data ->> 'caseId' = saved ->> 'caseId' and x.data ->> 'currency' = saved ->> 'currency') then
      raise exception 'This partner already has a settlement in this currency.' using errcode = 'PT422'; end if;
    if jsonb_array_length(old -> 'versions') > 0 and old ->> 'currency' <> saved ->> 'currency' then raise exception 'An approved settlement keeps its currency.' using errcode = 'PT422'; end if;
    if old is null or (old - 'disputes') is distinct from (saved - 'disputes') then
      select x.data -> 'versions' -> -1 into other from private.site_records('agreement') x where x.data ->> 'caseId' = saved ->> 'caseId';
      if other is null then raise exception 'The agreement with this partner is not saved yet.' using errcode = 'PT424'; end if;
      if (other -> 'n', other -> 'share') is distinct from (saved -> 'agreementN', saved -> 'share') then raise exception 'The agreement changed. Look at it again.' using errcode = 'PT422'; end if;
    end if;
    if old -> 'versions' is distinct from saved -> 'versions' and jsonb_array_length(saved -> 'versions') > 0 then
      other := saved -> 'versions' -> -1;
      select (select count(*) from private.sale_rows() s where s.scope = place and s.currency = saved ->> 'currency' and saved -> 'streams' ? s.stream)
        + case when saved -> 'streams' ? 'merchandise' then (select count(*) from private.till_lines() t where t.scope = place and t.currency = saved ->> 'currency') else 0 end into n;
      if n <> (other ->> 'sales')::integer then raise exception 'The sales changed in the meantime. Read the figures again.' using errcode = 'PT422'; end if;
      if (other -> 'streams', other -> 'share', other -> 'deductions', other -> 'feesOff', other -> 'agreementN') is distinct from (saved -> 'streams', saved -> 'share', saved -> 'deductions', saved -> 'feesOff', saved -> 'agreementN')
        or abs((other ->> 'due')::numeric - (other ->> 'base')::numeric * (other ->> 'share')::numeric / 100) > 0.011 then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    end if;
    select coalesce(sum((d ->> 'amount')::numeric), 0) into used from jsonb_array_elements(coalesce(saved -> 'disputes', '[]'::jsonb)) d where jsonb_typeof(d -> 'closed') = 'null';
    if used > 0 and old -> 'disputes' is distinct from saved -> 'disputes' and used > coalesce((saved -> 'versions' -> -1 ->> 'due')::numeric, 0) then raise exception 'More would be in dispute than the share.' using errcode = 'PT422'; end if;

  elsif kind in ('books', 'stockclose') and old is null then
    if private.is_closed(place, kind) then raise exception 'This episode is already closed.' using errcode = 'PT422'; end if;
    select coalesce(max((x.data ->> 'n')::integer), 0) into n from private.site_records(kind) x where x.scope_id = place;
    if (saved ->> 'n')::integer <> n + 1 then raise exception 'Somebody else closed this in the meantime. Look at it again.' using errcode = 'PT422'; end if;
    -- The report was made from what was on the screen, and that is up to half a minute old.
    if exists (select 1 from public.record_changes c where c.scope_id = place and c.person_id is distinct from who and c.at > now() - interval '40 seconds' and (private.is_money_kind(c.kind) or (kind = 'books' and c.kind in ('order', 'booking', 'case', 'application', 'hours', 'opportunity', 'deal', 'promoter', 'touch', 'ruling')))) then
      raise exception 'Somebody else changed something here just now. Look at it again, and close it then.' using errcode = 'PT422'; end if;

  elsif kind = 'product' then
    if exists (select 1 from private.site_records('product') x where x.id <> key and lower(btrim(x.data ->> 'name')) = lower(btrim(saved ->> 'name'))) then raise exception '% already exists.', saved ->> 'name' using errcode = 'PT422'; end if;
    select v ->> 'sku' into found from jsonb_array_elements(saved -> 'variants') with ordinality a(v, i) where exists (
      select 1 from (select w, null::bigint as j from private.site_records('product') x, jsonb_array_elements(x.data -> 'variants') w where x.id <> key union all select w, j from jsonb_array_elements(saved -> 'variants') with ordinality b(w, j)) o
      where (o.j is null or o.j < a.i) and (o.w ->> 'id' = v ->> 'id' or lower(btrim(o.w ->> 'sku')) = lower(btrim(v ->> 'sku')) or (btrim(v ->> 'barcode') <> '' and lower(btrim(o.w ->> 'barcode')) = lower(btrim(v ->> 'barcode'))))) limit 1;
    if found is not null then raise exception 'The code or barcode of % is already used.', found using errcode = 'PT422'; end if;
    select v ->> 'sku' into found from jsonb_array_elements(coalesce(old -> 'variants', '[]'::jsonb)) v where not exists (select 1 from jsonb_array_elements(saved -> 'variants') w where w ->> 'id' = v ->> 'id')
      and (exists (select 1 from private.moves() m where m.variant = v ->> 'id') or exists (select 1 from private.till_lines() t where t.variant = v ->> 'id') or exists (select 1 from private.site_records('match') m where m.data ->> 'target' = v ->> 'id')
        or exists (select 1 from private.site_records('transfer') t, jsonb_array_elements(t.data -> 'lines') l where l ->> 'variantId' = v ->> 'id')) limit 1;
    if found is not null then raise exception '% already has stock or sales, so it cannot be removed.', found using errcode = 'PT422'; end if;
    if saved ->> 'status' = 'archived' and old ->> 'status' <> 'archived' then
      select coalesce(sum(case when m.to_place is null then 0 else m.quantity end - case when m.from_place is null then 0 else m.quantity end), 0) into n from private.moves() m where m.variant in (select v ->> 'id' from jsonb_array_elements(saved -> 'variants') v);
      if n <> 0 then raise exception '% of these are still in stock.', n using errcode = 'PT422'; end if;
    end if;

  elsif kind = 'location' then
    if (saved ->> 'kind' = 'stand') = (place = 'company') then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    if exists (select 1 from private.site_records('location') x where x.id <> key and x.scope_id = place and lower(btrim(x.data ->> 'name')) = lower(btrim(saved ->> 'name'))) then raise exception '% already exists.', saved ->> 'name' using errcode = 'PT422'; end if;
    if (old -> 'kind', old -> 'scope') is distinct from (saved -> 'kind', saved -> 'scope') and exists (select 1 from private.moves() m where key in (m.from_place, m.to_place)) then raise exception 'This place already has movements, so its kind stays.' using errcode = 'PT422'; end if;

  elsif kind = 'price' then
    if not exists (select 1 from private.site_records('product') x where x.id = saved ->> 'productId') then raise exception 'The product is not saved yet.' using errcode = 'PT424'; end if;

  elsif kind = 'match' then
    if saved ->> 'kind' = 'item' then if private.item_name(saved ->> 'target') is null then raise exception 'The item is not saved yet.' using errcode = 'PT424'; end if;
    elsif not exists (select 1 from private.site_records('location') x where x.id = saved ->> 'target' and x.scope_id in (place, 'company')) then raise exception 'The place is not saved yet.' using errcode = 'PT424'; end if;
    if exists (select 1 from private.site_records('match') x where x.id <> key and x.data ->> 'kind' = saved ->> 'kind' and lower(btrim(x.data ->> 'provider')) = lower(btrim(saved ->> 'provider')) and lower(btrim(x.data ->> 'code')) = lower(btrim(saved ->> 'code'))
      and (saved ->> 'kind' = 'item' or x.scope_id = place)) then raise exception '% is already matched.', saved ->> 'code' using errcode = 'PT422'; end if;

  elsif kind in ('transfer', 'hold', 'level', 'stockcount', 'cashcount') then
    select string_agg(p, ', ') into found from unnest(case when kind = 'transfer' then array[saved ->> 'from', saved ->> 'to'] else array[saved ->> 'placeId'] end) p
      where not exists (select 1 from private.site_records('location') x where x.id = p and (kind not in ('level', 'cashcount') or (x.data ->> 'kind' = 'stand' and x.scope_id = place)));
    if found is not null or (kind in ('hold', 'level') and private.item_name(saved ->> 'variantId') is null) or (kind = 'transfer' and exists (select 1 from jsonb_array_elements(saved -> 'lines') l where private.item_name(l ->> 'variantId') is null)) then
      raise exception 'The place or the item is not saved yet.' using errcode = 'PT424'; end if;
    if kind = 'transfer' and (saved ->> 'from' = saved ->> 'to' or jsonb_array_length(saved -> 'lines') = 0 or (select count(distinct l ->> 'variantId') <> count(*) from jsonb_array_elements(saved -> 'lines') l)
      or (saved ->> 'state' <> 'sent' and jsonb_array_length(saved -> 'receipts') > 0)) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    if kind = 'transfer' and (select count(distinct lower(btrim(x ->> 'note'))) <> count(*) from jsonb_array_elements(saved -> 'receipts') x) then raise exception 'This delivery note was already recorded. Nothing was counted twice.' using errcode = 'PT422'; end if;
    if kind = 'transfer' and old is null and exists (select 1 from private.site_records('location') x where x.id = saved ->> 'to' and x.scope_id <> 'company' and private.is_closed(x.scope_id, 'stockclose')) then
      raise exception 'Merchandise is closed for this episode. Reopen it first.' using errcode = 'PT422'; end if;
    if kind = 'stockcount' and old is null and exists (select 1 from private.site_records('stockcount') x where x.id <> key and x.data ->> 'placeId' = saved ->> 'placeId' and jsonb_typeof(x.data -> 'lines') = 'null') then
      raise exception 'A count of this place is already open.' using errcode = 'PT422'; end if;
    if kind = 'cashcount' and jsonb_typeof(saved -> 'review') = 'object' and old -> 'review' is distinct from saved -> 'review' then
      select * into result from private.shift_result(saved);
      if jsonb_typeof(saved -> 'answer') <> 'object' then raise exception 'Somebody has to explain the difference first.' using errcode = 'PT422'; end if;
      if ((saved -> 'review' ->> 'cash')::numeric, (saved -> 'review' ->> 'card')::numeric) is distinct from (result.cash, result.card) then raise exception 'The difference changed in the meantime. Look at it again.' using errcode = 'PT422'; end if;
    end if;
  end if;
end $$;

-- For everything that was saved in one step, when all of it is in its place: lists of sales, and goods with what moved them.
create function private.check_money_together(ids text[]) returns void language plpgsql stable security definer set search_path = '' as $$
declare
  found record;
  sales text[] := array(select substr(x, 7) from unnest(ids) x where x like 'sales:%');
  tills text[] := array(select substr(x, 6) from unnest(ids) x where x like 'till:%');
  postings text[] := array(select substr(x, 9) from unnest(ids) x where x like 'posting:%');
  transfers text[] := array(select substr(x, 10) from unnest(ids) x where x like 'transfer:%');
  counts text[] := array(select substr(x, 12) from unnest(ids) x where x like 'stockcount:%');
  notes text[] := array(select substr(x, 12) from unnest(ids) x where x like 'ledgernote:%');
begin
  if ids = '{}' then return; end if;
  -- What the history says was done is there.
  if exists (select 1 from public.business_records b, jsonb_array_elements_text(coalesce(b.data -> 'of', '[]'::jsonb)) o where b.kind = 'ledgernote' and b.id = any (notes) and not exists (select 1 from public.business_records x where x.kind = split_part(o, ':', 1) and x.id = split_part(o, ':', 2))) then
    raise exception 'What it belongs to is not saved yet.' using errcode = 'PT424'; end if;

  if sales <> '{}' then
    select r.ref, r.provider into found from private.sale_rows() r where r.provider in (select x.provider from private.sale_rows() x where x.batch = any (sales)) group by r.provider, r.ref having count(*) > 1 and bool_or(r.batch = any (sales)) limit 1;
    if found.ref is not null then raise exception '% is already here. Nothing was added twice.', found.ref using errcode = 'PT422'; end if;
    select r.of_ref as ref, s.gross, sum(r.gross) as back, bool_and(s.scope = r.scope and s.currency = r.currency and s.stream = r.stream) as fits into found
      from private.sale_rows() r left join private.sale_rows() s on s.provider = r.provider and s.ref = r.of_ref and s.kind = 'sale'
      where r.kind = 'refund' and (r.provider, r.of_ref) in (select x.provider, x.of_ref from private.sale_rows() x where x.batch = any (sales) and x.kind = 'refund') group by r.provider, r.of_ref, s.gross
      having s.gross is null or sum(r.gross) > s.gross or not bool_and(s.scope = r.scope and s.currency = r.currency and s.stream = r.stream) limit 1;
    if found.ref is not null then
      if found.gross is null then raise exception 'The sale % is not saved yet.', found.ref using errcode = 'PT424'; end if;
      if not found.fits then raise exception '% belongs to another episode, currency or stream.', found.ref using errcode = 'PT422'; end if;
      raise exception 'The refunds are more than %.', found.ref using errcode = 'PT422';
    end if;
  end if;

  if tills <> '{}' then
    select r.ref into found from private.till_lines() r where r.provider in (select x.provider from private.till_lines() x where x.batch = any (tills)) group by r.provider, r.ref having count(*) > 1 and bool_or(r.batch = any (tills)) limit 1;
    if found.ref is not null then raise exception '% is already here. Nothing was added twice.', found.ref using errcode = 'PT422'; end if;
    select r.of_ref as ref, s.quantity as sold, sum(r.quantity) > s.quantity as many, not bool_and(s.scope = r.scope and s.currency = r.currency and s.item = r.item) as strange into found
      from private.till_lines() r left join private.till_lines() s on s.provider = r.provider and s.ref = r.of_ref and s.kind = 'sale'
      where r.kind = 'return' and (r.provider, r.of_ref) in (select x.provider, x.of_ref from private.till_lines() x where x.batch = any (tills) and x.kind = 'return') group by r.provider, r.of_ref, s.quantity, s.paid
      having s.quantity is null or sum(r.quantity) > s.quantity or sum(r.paid) > s.paid + 0.01 or not bool_and(s.scope = r.scope and s.currency = r.currency and s.item = r.item) limit 1;
    if found.ref is not null then
      if found.sold is null then raise exception 'The sale % is not saved yet.', found.ref using errcode = 'PT424'; end if;
      if found.strange then raise exception '% is another item, currency or episode.', found.ref using errcode = 'PT422'; end if;
      if found.many then raise exception 'More is returned than was sold in %.', found.ref using errcode = 'PT422'; end if;
      raise exception 'The refund is more than was paid in %.', found.ref using errcode = 'PT422';
    end if;
    if exists (select 1 from (select distinct t.variant from private.till_lines() t where t.batch = any (tills) and t.variant <> '') v where private.item_name(v.variant) is null)
      or exists (select 1 from private.till_lines() t where t.batch = any (tills) and t.place <> '' and not exists (select 1 from private.site_records('location') l where l.id = t.place and l.scope_id in (t.scope, 'company'))) then
      raise exception 'The place or the item is not saved yet.' using errcode = 'PT424'; end if;
  end if;

  if postings <> '{}' then
    if exists (select 1 from private.moves() m where m.posting = any (postings) and (private.item_name(m.variant) is null or exists (select 1 from unnest(array[m.from_place, m.to_place]) p where p not like 'transit:%' and not exists (select 1 from private.site_records('location') l where l.id = p)))) then
      raise exception 'The place or the item is not saved yet.' using errcode = 'PT424'; end if;
    -- Each kind goes one way, and only from the step it belongs to.
    if exists (select 1 from private.moves() m where m.posting = any (postings) and not coalesce(case m.kind
      when 'receipt' then m.source = '' and m.from_place is null and m.to_state = 'good' and btrim(m.ref) <> ''
      when 'damage' then m.source = '' and m.from_place = m.to_place and m.from_state = 'good' and m.to_state = 'damaged'
      when 'repair' then m.source = '' and m.from_place = m.to_place and m.from_state = 'damaged' and m.to_state = 'good'
      when 'write-off' then m.source = '' and m.from_state = 'damaged' and m.to_place is null
      when 'reversal' then m.source = ''
      when 'sale' then m.source like 'till:%' and m.from_state = 'good' and m.to_place is null when 'return' then m.source like 'till:%' and m.from_place is null and m.to_place is not null
      when 'count' then m.source like 'stockcount:%' and (m.from_place is null) <> (m.to_place is null) and coalesce(m.from_state, m.to_state) = 'good'
      else m.source like 'transfer:%' and exists (select 1 from private.site_records('transfer') t where 'transfer:' || t.id = m.source and case m.kind
        when 'sent' then m.from_place = t.data ->> 'from' and m.from_state = 'good' and m.to_place = 'transit:' || t.id and m.to_state = 'good'
        when 'arrived' then m.from_place = 'transit:' || t.id and m.from_state = 'good' and m.to_place = t.data ->> 'to' when 'returned-transfer' then m.from_place = 'transit:' || t.id and m.from_state = 'good' and m.to_place = t.data ->> 'from' and m.to_state = 'good'
        when 'lost' then m.from_place = 'transit:' || t.id and m.from_state = 'good' and m.to_place is null end) end, false) or (m.kind <> 'reversal' and m.reverses <> '')) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    if exists (select 1 from private.moves() a join private.moves() b on b.id = a.id and (b.posting, b.scope) is distinct from (a.posting, a.scope) where a.posting = any (postings)) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
    -- A delivery note counts once, unless it was taken back.
    select a.ref into found from private.moves() a join private.moves() b on b.kind = 'receipt' and b.posting <> a.posting and lower(btrim(b.ref)) = lower(btrim(a.ref))
      where a.posting = any (postings) and a.kind = 'receipt' and not exists (select 1 from private.moves() r where r.reverses = b.id) limit 1;
    if found.ref is not null then raise exception 'Delivery note % was already recorded. Nothing was counted twice.', found.ref using errcode = 'PT422'; end if;
    if exists (select 1 from private.moves() a where a.posting = any (postings) and a.kind = 'reversal' and ((select count(*) from private.moves() x where x.reverses = a.reverses) <> 1 or not exists (select 1 from private.moves() b where b.id = a.reverses and b.kind in ('receipt', 'damage', 'repair', 'write-off')
      and b.scope = a.scope and b.variant = a.variant and b.quantity = a.quantity and (b.from_place, b.from_state, b.to_place, b.to_state) is not distinct from (a.to_place, a.to_state, a.from_place, a.from_state)))) then
      raise exception 'This movement was already reversed.' using errcode = 'PT422'; end if;
    -- A till is never refused because of low stock: the goods are already gone. Nothing else takes what is not there.
    select m.variant, coalesce(l.data ->> 'name', 'on the way') as place, private.in_stock(m.from_place, m.from_state, m.variant) as left_there into found
      from (select distinct x.variant, x.from_place, x.from_state from private.moves() x where x.posting = any (postings) and x.from_place is not null and x.kind not in ('sale', 'count')) m
      left join public.business_records l on l.kind = 'location' and l.id = m.from_place where private.in_stock(m.from_place, m.from_state, m.variant) < 0 limit 1;
    if found.variant is not null then raise exception 'Somebody else already took some of these: % at %. Look at the stock again.', private.item_name(found.variant), found.place using errcode = 'PT422'; end if;
  end if;

  tills := array(select distinct x from unnest(tills || array(select substr(m.source, 6) from private.moves() m where m.posting = any (postings) and m.source like 'till:%')) x);
  if tills <> '{}' then
    -- Every line with a known item and place moved its goods exactly once.
    if exists (select 1 from (select t.batch, lower(btrim(t.provider || ' ' || t.ref)) as ref_key, t.kind, t.variant, t.place, t.quantity, case t.kind when 'sale' then 'good' else t.state end as state from private.till_lines() t where t.batch = any (tills) and t.variant <> '' and t.place <> '') l
      full join (select substr(m.source, 6) as batch, m.ref, m.kind, m.variant, coalesce(m.from_place, m.to_place) as place, m.quantity, coalesce(m.from_state, m.to_state) as state from private.moves() m where substr(m.source, 6) = any (tills) and m.source like 'till:%') g
      on g.batch = l.batch and lower(btrim(g.ref)) = l.ref_key and (g.kind, g.variant, g.place, g.quantity, g.state) = (l.kind, l.variant, l.place, l.quantity, l.state) where l.batch is null or g.batch is null) then
      raise exception 'The goods of this list are not saved yet.' using errcode = 'PT424'; end if;
  end if;

  transfers := array(select distinct x from unnest(transfers || array(select substr(m.source, 10) from private.moves() m where m.posting = any (postings) and m.source like 'transfer:%')) x);
  if transfers <> '{}' then
    if exists (select 1 from (select t.id, 'sent' as kind, l ->> 'variantId' as variant, 'good' as state, (l ->> 'quantity')::integer as quantity from private.site_records('transfer') t, jsonb_array_elements(t.data -> 'lines') l where t.id = any (transfers) and t.data ->> 'state' = 'sent'
        union all select t.id, 'arrived', l ->> 'variantId', s.state, sum((l ->> s.state)::integer)::integer from private.site_records('transfer') t, jsonb_array_elements(t.data -> 'receipts') r, jsonb_array_elements(r -> 'lines') l, (values ('good'), ('damaged')) s(state) where t.id = any (transfers)
          group by t.id, l ->> 'variantId', s.state having sum((l ->> s.state)::integer) > 0) w
      full join (select substr(m.source, 10) as id, m.kind, m.variant, m.to_state as state, sum(m.quantity)::integer as quantity from private.moves() m where m.source like 'transfer:%' and substr(m.source, 10) = any (transfers) and m.kind in ('sent', 'arrived') group by m.source, m.kind, m.variant, m.to_state) g
      on (g.id, g.kind, g.variant, g.state, g.quantity) = (w.id, w.kind, w.variant, w.state, w.quantity) where w.id is null or g.id is null) then
      raise exception 'The goods of this transfer are not saved yet.' using errcode = 'PT424'; end if;
  end if;

  counts := array(select distinct x from unnest(counts || array(select substr(m.source, 12) from private.moves() m where m.posting = any (postings) and m.source like 'stockcount:%')) x);
  if counts <> '{}' then
    if exists (select 1 from (select c.id, c.data ->> 'placeId' as place, f ->> 'variantId' as variant, sum((f ->> 'quantity')::integer) as quantity from private.site_records('stockcount') c, jsonb_array_elements(c.data -> 'fixes') f where c.id = any (counts) and jsonb_typeof(f -> 'approved') = 'object' group by 1, 2, 3) w
      full join (select substr(m.source, 12) as id, coalesce(m.from_place, m.to_place) as place, m.variant, sum(case when m.to_place is null then -m.quantity else m.quantity end) as quantity from private.moves() m where m.source like 'stockcount:%' and substr(m.source, 12) = any (counts) group by 1, 2, 3) g
      on (g.id, g.place, g.variant, g.quantity) = (w.id, w.place, w.variant, w.quantity) where w.id is null or g.id is null) then
      raise exception 'The correction of this count is not saved yet.' using errcode = 'PT424'; end if;
  end if;

  -- Nobody promises the same goods twice.
  select x.variant, private.free_stock(x.place, x.variant) as free into found from (
    select h.data ->> 'placeId' as place, h.data ->> 'variantId' as variant from private.site_records('hold') h where 'hold:' || h.id = any (ids) and not (h.data ->> 'released')::boolean
    union select t.data ->> 'from', l ->> 'variantId' from private.site_records('transfer') t, jsonb_array_elements(t.data -> 'lines') l where 'transfer:' || t.id = any (ids) and t.data ->> 'state' = 'planned') x where private.free_stock(x.place, x.variant) < 0 limit 1;
  if found.variant is not null then raise exception 'Somebody else already keeps some of these: %. Look at the stock again.', private.item_name(found.variant) using errcode = 'PT422'; end if;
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
    'sales', 'payout', 'settlement', 'payment', 'watch', 'books', 'ledgernote'], x.kind), x.record ? 'replaces', x.record ->> 'id'
  loop
    select * into old from public.business_records b where b.kind = e.kind and b.id = e.id for update;
    place := e.record ->> 'scope';
    growth := private.is_growth_kind(e.kind);
    cash := private.is_money_kind(e.kind);
    above := case when e.kind in ('approval', 'cue', 'plan') then array['booking', e.record ->> 'bookingId'] when e.kind = 'order' then array['purchase', e.record ->> 'purchaseId']
      when e.kind = 'nomination' then array['organisation', e.record ->> 'organisationId'] when e.kind in ('application', 'slot') then array['vacancy', e.record ->> 'vacancyId'] when e.kind = 'hours' then array['shift', e.record ->> 'shiftId']
      when growth then private.growth_parent(e.kind, e.record) when e.kind = 'level' then array['location', e.record ->> 'placeId'] end;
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
      or (e.kind = 'wording' and e.id <> 'w-' || (e.record ->> 'channel') || '-' || (e.record ->> 'n')) or (e.kind = 'desk' and e.id <> 'desk')
      or (e.kind = 'coding' and e.id <> 'k-' || lower(replace(e.record ->> 'key', ':', '-'))) or (e.kind = 'budget' and e.id <> 'b-' || place || '-' || (e.record ->> 'n')) or (e.kind in ('books', 'stockclose') and e.id <> 'x-' || place || '-' || (e.record ->> 'n'))
      or (e.kind = 'level' and e.id <> 'y-' || (e.record ->> 'placeId') || '-' || (e.record ->> 'variantId')) then raise exception 'This cannot be saved.' using errcode = 'PT422'; end if;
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
      saved := case when cash then private.merged_money(e.kind, old.data, e.record, rights, who) when growth then private.merged_growth(e.kind, old.data, e.record, rights, who) when private.is_site_kind(e.kind) then private.merged_site(e.kind, old.data, e.record, rights, who) else private.merged_business(e.kind, old.data, e.record, rights, who) end;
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
