create table public.expense_import_batches (
  id uuid primary key default extensions.gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  pair_hash text not null,
  op1_filename text not null,
  op1_file_hash text not null,
  op1_file_size_bytes bigint not null check (op1_file_size_bytes >= 0),
  op1_storage_path text,
  op2_filename text not null,
  op2_file_hash text not null,
  op2_file_size_bytes bigint not null check (op2_file_size_bytes >= 0),
  op2_storage_path text,
  report_year integer not null check (report_year between 2000 and 2200),
  report_end_month date not null,
  status text not null check (status in ('uploading', 'validated', 'published', 'superseded', 'failed')),
  generated_expense_row_count integer not null default 0 check (generated_expense_row_count >= 0),
  blank_expense_cell_count integer not null default 0 check (blank_expense_cell_count >= 0),
  negative_expense_cell_count integer not null default 0 check (negative_expense_cell_count >= 0),
  negative_expense_amount numeric(20,2) not null default 0,
  current_month_expense numeric(20,2) not null default 0,
  ytd_expense numeric(20,2) not null default 0,
  monthly_totals jsonb not null default '[]'::jsonb,
  validation_summary jsonb not null default '{}'::jsonb,
  failure_message text,
  created_at timestamptz not null default now(),
  validated_at timestamptz,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint expense_report_end_month_matches_year
    check (extract(year from report_end_month)::integer = report_year)
);

create table public.expense_import_rows (
  id bigint generated always as identity primary key,
  batch_id uuid not null references public.expense_import_batches(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  source_department text not null check (source_department in ('อป.1', 'อป.2')),
  source_sheet_name text not null,
  source_row_number integer not null check (source_row_number > 0),
  source_column_number integer not null check (source_column_number > 0),
  record_key text not null,
  period_month date not null check (extract(day from period_month) = 1),
  cost_center text not null,
  section_name text,
  bucket_kind text not null check (bucket_kind in ('department_direct', 'section')),
  account_category_code text not null,
  account_category_name text not null,
  component_name text not null,
  expense_amount numeric(20,2),
  source_is_blank boolean not null default false,
  created_at timestamptz not null default now(),
  constraint expense_blank_amount_consistency check (
    (source_is_blank = true and expense_amount is null)
    or (source_is_blank = false and expense_amount is not null)
  ),
  constraint expense_unique_batch_period_record unique(batch_id, period_month, record_key)
);

create table public.active_expense_datasets (
  owner_id uuid not null references auth.users(id) on delete cascade,
  report_year integer not null check (report_year between 2000 and 2200),
  active_batch_id uuid not null references public.expense_import_batches(id) on delete restrict,
  updated_at timestamptz not null default now(),
  primary key(owner_id, report_year)
);

create table public.op_organization_nodes (
  node_key text primary key,
  parent_key text references public.op_organization_nodes(node_key) on update cascade,
  node_level text not null check (node_level in ('group', 'department', 'section', 'overhead')),
  group_code text not null default 'อป.',
  unit_name text,
  section_name text,
  cost_center text unique,
  display_label text not null,
  sort_order integer not null,
  constraint op_organization_node_shape check (
    (node_level = 'group' and unit_name is null and section_name is null and cost_center is null)
    or (node_level = 'department' and unit_name is not null and section_name is null and cost_center is null)
    or (node_level = 'section' and unit_name is not null and section_name is not null and cost_center is not null)
    or (node_level = 'overhead' and unit_name is not null and section_name is null and cost_center is not null)
  )
);

insert into public.op_organization_nodes(
  node_key, parent_key, node_level, group_code, unit_name, section_name, cost_center,
  display_label, sort_order
)
values
  ('group:op', null, 'group', 'อป.', null, null, null, 'อป.', 100),
  ('department:op1', 'group:op', 'department', 'อป.', 'อป.1', null, null, 'อป.1', 40),
  ('overhead:op1', 'department:op1', 'overhead', 'อป.', 'อป.1', null, '2R30100',
    'ค่าใช้จ่ายตรงฝ่าย อป.1', 38),
  ('section:op1-support', 'department:op1', 'section', 'อป.', 'อป.1',
    'ส่วนสนับสนุนและบริการฝ่าย', '2R30101', 'ส่วนสนับสนุนและบริการฝ่าย', 10),
  ('section:prachinburi', 'department:op1', 'section', 'อป.', 'อป.1',
    'ส่วนขายและบริการลูกค้า ปราจีนบุรี', '2R30102', 'ปราจีนบุรี', 11),
  ('section:nakhon-nayok', 'department:op1', 'section', 'อป.', 'อป.1',
    'ส่วนขายและบริการลูกค้า นครนายก', '2R30103', 'นครนายก', 12),
  ('section:sa-kaeo', 'department:op1', 'section', 'อป.', 'อป.1',
    'ส่วนขายและบริการลูกค้า สระแก้ว', '2R30104', 'สระแก้ว', 13),
  ('section:chanthaburi', 'department:op1', 'section', 'อป.', 'อป.1',
    'ส่วนขายและบริการลูกค้า จันทบุรี', '2R30106', 'จันทบุรี', 14),
  ('section:trat', 'department:op1', 'section', 'อป.', 'อป.1',
    'ส่วนขายและบริการลูกค้า ตราด', '2R30107', 'ตราด', 15),
  ('department:op2', 'group:op', 'department', 'อป.', 'อป.2', null, null, 'อป.2', 90),
  ('overhead:op2', 'department:op2', 'overhead', 'อป.', 'อป.2', null, '2R30200',
    'ค่าใช้จ่ายตรงฝ่าย อป.2', 88),
  ('section:op2-support', 'department:op2', 'section', 'อป.', 'อป.2',
    'ส่วนสนับสนุนและบริการฝ่าย', '2R30201', 'ส่วนสนับสนุนและบริการฝ่าย', 50),
  ('section:chonburi', 'department:op2', 'section', 'อป.', 'อป.2',
    'ส่วนขายและบริการลูกค้า ชลบุรี', '2R30202', 'ชลบุรี', 51),
  ('section:rayong', 'department:op2', 'section', 'อป.', 'อป.2',
    'ส่วนขายและบริการลูกค้า ระยอง', '2R30203', 'ระยอง', 52),
  ('section:map-ta-phut', 'department:op2', 'section', 'อป.', 'อป.2',
    'ส่วนขายและบริการลูกค้า มาบตาพุด', '2R30204', 'มาบตาพุด', 53),
  ('section:laem-chabang', 'department:op2', 'section', 'อป.', 'อป.2',
    'ส่วนขายและบริการลูกค้า แหลมฉบัง', '2R30205', 'แหลมฉบัง', 54),
  ('section:pattaya', 'department:op2', 'section', 'อป.', 'อป.2',
    'ส่วนขายและบริการลูกค้า เมืองพัทยา', '2R30206', 'พัทยา', 55),
  ('section:chachoengsao', 'department:op2', 'section', 'อป.', 'อป.2',
    'ส่วนขายและบริการลูกค้า ฉะเชิงเทรา', '2R30207', 'ฉะเชิงเทรา', 56);

create index expense_batches_owner_created_idx
on public.expense_import_batches(owner_id, created_at desc);
create index expense_batches_owner_year_idx
on public.expense_import_batches(owner_id, report_year, report_end_month desc);
create unique index expense_batches_owner_pair_hash_unique_idx
on public.expense_import_batches(owner_id, pair_hash);
create index expense_rows_batch_period_idx
on public.expense_import_rows(batch_id, period_month);
create index expense_rows_owner_period_idx
on public.expense_import_rows(owner_id, period_month);
create index expense_rows_batch_cost_center_idx
on public.expense_import_rows(batch_id, cost_center, period_month);
create index expense_rows_batch_category_idx
on public.expense_import_rows(batch_id, account_category_code, period_month);
create index active_expense_datasets_batch_idx
on public.active_expense_datasets(active_batch_id);
create index op_organization_nodes_parent_idx
on public.op_organization_nodes(parent_key, sort_order);

create trigger expense_import_batches_set_updated_at
before update on public.expense_import_batches
for each row execute function public.set_updated_at();

alter table public.expense_import_batches enable row level security;
alter table public.expense_import_rows enable row level security;
alter table public.active_expense_datasets enable row level security;
alter table public.op_organization_nodes enable row level security;

create policy op_organization_nodes_select_authenticated on public.op_organization_nodes
for select to authenticated
using ((select public.current_data_owner_id()) is not null);

create policy expense_batches_select_permitted on public.expense_import_batches
for select to authenticated
using (owner_id = (select public.current_data_owner_id()));

create policy expense_batches_insert_own on public.expense_import_batches
for insert to authenticated
with check ((select public.current_user_can_write()) and owner_id = (select auth.uid()));

create policy expense_batches_update_own on public.expense_import_batches
for update to authenticated
using ((select public.current_user_can_write()) and owner_id = (select auth.uid()))
with check ((select public.current_user_can_write()) and owner_id = (select auth.uid()));

create policy expense_batches_delete_unpublished on public.expense_import_batches
for delete to authenticated
using (
  (select public.current_user_can_write())
  and owner_id = (select auth.uid())
  and status in ('uploading', 'validated', 'failed')
);

create policy expense_rows_select_permitted on public.expense_import_rows
for select to authenticated
using (owner_id = (select public.current_data_owner_id()));

create policy expense_rows_insert_uploading on public.expense_import_rows
for insert to authenticated
with check (
  (select public.current_user_can_write())
  and owner_id = (select auth.uid())
  and exists (
    select 1 from public.expense_import_batches b
    where b.id = batch_id
      and b.owner_id = (select auth.uid())
      and b.status = 'uploading'
  )
);

create policy expense_rows_delete_unpublished on public.expense_import_rows
for delete to authenticated
using (
  (select public.current_user_can_write())
  and owner_id = (select auth.uid())
  and exists (
    select 1 from public.expense_import_batches b
    where b.id = batch_id
      and b.owner_id = (select auth.uid())
      and b.status in ('uploading', 'validated', 'failed')
  )
);

create policy active_expense_datasets_select_permitted on public.active_expense_datasets
for select to authenticated
using (owner_id = (select public.current_data_owner_id()));

create policy expense_source_files_delete_unpublished on storage.objects
for delete to authenticated
using (
  (select public.current_user_can_write())
  and bucket_id = 'source-files'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (
    select 1 from public.expense_import_batches b
    where b.id::text = (storage.foldername(name))[3]
      and b.owner_id = (select auth.uid())
      and b.status in ('uploading', 'validated', 'failed')
  )
);

revoke all on public.expense_import_batches, public.expense_import_rows,
  public.active_expense_datasets, public.op_organization_nodes from anon;
grant select, insert, update, delete on public.expense_import_batches to authenticated;
grant select, insert, delete on public.expense_import_rows to authenticated;
grant select on public.active_expense_datasets, public.op_organization_nodes to authenticated;
grant usage, select on sequence public.expense_import_rows_id_seq to authenticated;

create or replace function public.publish_expense_import_batch(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := case
    when (select public.current_user_can_write()) then (select auth.uid()) else null end;
  v_batch public.expense_import_batches%rowtype;
  v_previous_batch_id uuid;
  v_inserted_count bigint;
  v_published_at timestamptz := now();
begin
  if v_owner is null then raise exception 'WRITE_ACCESS_REQUIRED' using errcode = '42501'; end if;

  select * into v_batch
  from public.expense_import_batches
  where id = p_batch_id
  for update;

  if not found or v_batch.owner_id <> v_owner then
    raise exception 'BATCH_NOT_OWNED' using errcode = '42501';
  end if;
  if v_batch.status not in ('validated', 'published', 'superseded') then
    raise exception 'BATCH_NOT_PUBLISHABLE';
  end if;
  if coalesce((v_batch.validation_summary ->> 'valid')::boolean, false) is not true then
    raise exception 'BATCH_HAS_VALIDATION_ERRORS';
  end if;

  select count(*) into v_inserted_count
  from public.expense_import_rows
  where batch_id = p_batch_id and owner_id = v_owner;

  if v_inserted_count <> v_batch.generated_expense_row_count then
    raise exception 'BATCH_ROW_COUNT_MISMATCH expected %, actual %',
      v_batch.generated_expense_row_count, v_inserted_count;
  end if;

  select active_batch_id into v_previous_batch_id
  from public.active_expense_datasets
  where owner_id = v_owner and report_year = v_batch.report_year
  for update;

  if v_previous_batch_id is not null and v_previous_batch_id <> p_batch_id then
    update public.expense_import_batches
    set status = 'superseded'
    where id = v_previous_batch_id and owner_id = v_owner;
  end if;

  insert into public.active_expense_datasets(owner_id, report_year, active_batch_id, updated_at)
  values (v_owner, v_batch.report_year, p_batch_id, v_published_at)
  on conflict (owner_id, report_year)
  do update set active_batch_id = excluded.active_batch_id, updated_at = excluded.updated_at;

  update public.expense_import_batches
  set status = 'published', published_at = v_published_at
  where id = p_batch_id;

  return jsonb_build_object(
    'reportYear', v_batch.report_year,
    'previousBatchId', v_previous_batch_id,
    'activeBatchId', p_batch_id,
    'reportEndMonth', v_batch.report_end_month,
    'publishedAt', v_published_at
  );
end;
$$;

create or replace function public.delete_unpublished_expense_import(p_batch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid := case
    when (select public.current_user_can_write()) then (select auth.uid()) else null end;
  v_deleted uuid;
begin
  if v_owner is null then raise exception 'WRITE_ACCESS_REQUIRED' using errcode = '42501'; end if;

  delete from public.expense_import_batches
  where id = p_batch_id
    and owner_id = v_owner
    and status in ('uploading', 'validated', 'failed')
  returning id into v_deleted;

  if v_deleted is null then raise exception 'BATCH_NOT_DELETABLE'; end if;
  return jsonb_build_object('deletedBatchId', v_deleted);
end;
$$;

create or replace function public.get_expense_available_years()
returns table (
  report_year integer,
  active_batch_id uuid,
  report_end_month date,
  current_month_expense numeric,
  ytd_expense numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.report_year, a.active_batch_id, b.report_end_month,
    b.current_month_expense, b.ytd_expense
  from public.active_expense_datasets a
  join public.expense_import_batches b
    on b.id = a.active_batch_id and b.owner_id = a.owner_id
  where a.owner_id = (select public.current_data_owner_id())
  order by a.report_year desc;
$$;

create or replace function public.get_income_expense_available_years()
returns table (
  report_year integer,
  revenue_batch_id uuid,
  expense_batch_id uuid,
  revenue_end_month date,
  expense_end_month date,
  common_end_month date,
  has_revenue boolean,
  has_expense boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with revenue as (
    select a.report_year, a.active_batch_id, b.report_end_month
    from public.active_datasets a
    join public.import_batches b on b.id = a.active_batch_id and b.owner_id = a.owner_id
    where a.owner_id = (select public.current_data_owner_id())
  ), expense as (
    select a.report_year, a.active_batch_id, b.report_end_month
    from public.active_expense_datasets a
    join public.expense_import_batches b
      on b.id = a.active_batch_id and b.owner_id = a.owner_id
    where a.owner_id = (select public.current_data_owner_id())
  )
  select
    coalesce(r.report_year, e.report_year),
    r.active_batch_id,
    e.active_batch_id,
    r.report_end_month,
    e.report_end_month,
    case when r.report_end_month is not null and e.report_end_month is not null
      then least(r.report_end_month, e.report_end_month) else null end,
    r.active_batch_id is not null,
    e.active_batch_id is not null
  from revenue r
  full join expense e on e.report_year = r.report_year
  order by coalesce(r.report_year, e.report_year) desc;
$$;

create or replace function public.get_income_expense_report(
  p_year integer,
  p_through_month integer default null,
  p_expense_categories text[] default array[]::text[],
  p_mode text default 'combined'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select public.current_data_owner_id());
  v_revenue_batch uuid;
  v_expense_batch uuid;
  v_revenue_end date;
  v_expense_end date;
  v_common_end date;
  v_selected_end date;
  v_result jsonb;
begin
  if v_owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_year is null or p_year not between 2000 and 2200 then raise exception 'INVALID_REPORT_YEAR'; end if;
  if p_mode not in ('combined', 'expense') then raise exception 'INVALID_REPORT_MODE'; end if;
  if p_through_month is not null and p_through_month not between 1 and 12 then
    raise exception 'INVALID_MONTH';
  end if;

  select a.active_batch_id, b.report_end_month
  into v_revenue_batch, v_revenue_end
  from public.active_datasets a
  join public.import_batches b on b.id = a.active_batch_id and b.owner_id = a.owner_id
  where a.owner_id = v_owner and a.report_year = p_year;

  select a.active_batch_id, b.report_end_month
  into v_expense_batch, v_expense_end
  from public.active_expense_datasets a
  join public.expense_import_batches b on b.id = a.active_batch_id and b.owner_id = a.owner_id
  where a.owner_id = v_owner and a.report_year = p_year;

  if v_expense_batch is null then raise exception 'ACTIVE_EXPENSE_DATASET_NOT_FOUND'; end if;
  if p_mode = 'combined' and v_revenue_batch is null then
    raise exception 'ACTIVE_REVENUE_DATASET_NOT_FOUND';
  end if;

  v_common_end := case when v_revenue_end is null then null else least(v_revenue_end, v_expense_end) end;
  v_selected_end := case
    when p_through_month is not null then make_date(p_year, p_through_month, 1)
    when p_mode = 'expense' then v_expense_end
    else v_common_end
  end;

  if p_mode = 'combined' and v_selected_end > v_common_end then
    raise exception 'MONTH_AFTER_COMMON_DATASET';
  end if;
  if p_mode = 'expense' and v_selected_end > v_expense_end then
    raise exception 'MONTH_AFTER_EXPENSE_DATASET';
  end if;

  with
  months as materialized (
    select generate_series(make_date(p_year, 1, 1), v_selected_end, interval '1 month')::date period_month
  ),
  revenue_rows as materialized (
    select r.unit_name, r.section_name, r.period_month, coalesce(r.revenue_amount, 0) amount
    from public.revenue_import_rows r
    join public.organization_group_units gu
      on gu.unit_name = r.unit_name and gu.group_code = 'อป.'
    where p_mode = 'combined'
      and r.owner_id = v_owner
      and r.batch_id = v_revenue_batch
      and r.period_month between make_date(p_year, 1, 1) and v_selected_end
  ),
  expense_rows as materialized (
    select e.source_department unit_name, e.cost_center, e.period_month,
      coalesce(e.expense_amount, 0) amount
    from public.expense_import_rows e
    where e.owner_id = v_owner
      and e.batch_id = v_expense_batch
      and e.period_month between make_date(p_year, 1, 1) and v_selected_end
      and (
        coalesce(cardinality(p_expense_categories), 0) = 0
        or e.account_category_code = any(p_expense_categories)
      )
  ),
  revenue_department as (
    select unit_name, sum(amount) amount from revenue_rows group by unit_name
  ),
  revenue_section as (
    select unit_name, section_name, sum(amount) amount
    from revenue_rows group by unit_name, section_name
  ),
  revenue_group as (
    select coalesce(sum(amount), 0) amount from revenue_rows
  ),
  expense_department as (
    select unit_name, sum(amount) amount from expense_rows group by unit_name
  ),
  expense_cost_center as (
    select cost_center, sum(amount) amount from expense_rows group by cost_center
  ),
  expense_group as (
    select coalesce(sum(amount), 0) amount from expense_rows
  ),
  row_values as (
    select
      n.node_key,
      n.parent_key,
      n.node_level,
      n.unit_name,
      n.section_name,
      n.cost_center,
      n.display_label,
      n.sort_order,
      case
        when p_mode = 'expense' or n.node_level = 'overhead' then null
        when n.node_level = 'group' then rg.amount
        when n.node_level = 'department' then coalesce(rd.amount, 0)
        else coalesce(rs.amount, 0)
      end revenue_amount,
      case
        when n.node_level = 'group' then eg.amount
        when n.node_level = 'department' then coalesce(ed.amount, 0)
        else coalesce(ec.amount, 0)
      end expense_amount
    from public.op_organization_nodes n
    left join revenue_group rg on n.node_level = 'group'
    left join revenue_department rd
      on n.node_level = 'department' and rd.unit_name = n.unit_name
    left join revenue_section rs
      on n.node_level = 'section'
      and rs.unit_name = n.unit_name and rs.section_name = n.section_name
    left join expense_group eg on n.node_level = 'group'
    left join expense_department ed
      on n.node_level = 'department' and ed.unit_name = n.unit_name
    left join expense_cost_center ec
      on n.node_level in ('section', 'overhead') and ec.cost_center = n.cost_center
    where n.group_code = 'อป.'
  ),
  monthly_revenue as (
    select period_month, sum(amount) amount from revenue_rows group by period_month
  ),
  monthly_expense as (
    select period_month, sum(amount) amount from expense_rows group by period_month
  ),
  monthly as (
    select m.period_month,
      case when p_mode = 'combined' then coalesce(r.amount, 0) else null end revenue_amount,
      coalesce(e.amount, 0) expense_amount
    from months m
    left join monthly_revenue r on r.period_month = m.period_month
    left join monthly_expense e on e.period_month = m.period_month
  ),
  categories as (
    select distinct e.account_category_code code, e.account_category_name label
    from public.expense_import_rows e
    where e.owner_id = v_owner and e.batch_id = v_expense_batch
  )
  select jsonb_build_object(
    'mode', p_mode,
    'reportYear', p_year,
    'throughMonth', extract(month from v_selected_end)::integer,
    'periods', jsonb_build_object(
      'revenueEndMonth', v_revenue_end,
      'expenseEndMonth', v_expense_end,
      'commonEndMonth', v_common_end,
      'selectedEndMonth', v_selected_end,
      'hasMismatch', v_revenue_end is not null and v_revenue_end <> v_expense_end
    ),
    'organization', jsonb_build_object(
      'groupCode', 'อป.', 'groupName', 'ภาคตะวันออก', 'label', 'อป. — ภาคตะวันออก'
    ),
    'selectedExpenseCategories', to_jsonb(coalesce(p_expense_categories, array[]::text[])),
    'expenseBasis', 'before_allocation',
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('code', code, 'label', label) order by code::integer)
      from categories
    ), '[]'::jsonb),
    'monthly', coalesce((
      select jsonb_agg(jsonb_build_object(
        'periodMonth', period_month,
        'revenueBaht', case when revenue_amount is null then null else revenue_amount::numeric(20,2)::text end,
        'expenseBaht', expense_amount::numeric(20,2)::text,
        'netBaht', case when revenue_amount is null then null
          else (revenue_amount - expense_amount)::numeric(20,2)::text end
      ) order by period_month)
      from monthly
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'key', node_key,
        'parentKey', parent_key,
        'level', node_level,
        'unitName', unit_name,
        'sectionName', section_name,
        'costCenter', cost_center,
        'label', display_label,
        'sortOrder', sort_order,
        'revenueBaht', case when revenue_amount is null then null
          else revenue_amount::numeric(20,2)::text end,
        'expenseBaht', expense_amount::numeric(20,2)::text,
        'netBaht', case when revenue_amount is null then null
          else (revenue_amount - expense_amount)::numeric(20,2)::text end,
        'expenseToRevenuePercent', case
          when revenue_amount is null or revenue_amount = 0 then null
          else round(expense_amount / abs(revenue_amount) * 100, 2)::text end
      ) order by sort_order)
      from row_values
    ), '[]'::jsonb),
    'totals', (
      select jsonb_build_object(
        'revenueBaht', case when revenue_amount is null then null
          else revenue_amount::numeric(20,2)::text end,
        'expenseBaht', expense_amount::numeric(20,2)::text,
        'netBaht', case when revenue_amount is null then null
          else (revenue_amount - expense_amount)::numeric(20,2)::text end,
        'expenseToRevenuePercent', case
          when revenue_amount is null or revenue_amount = 0 then null
          else round(expense_amount / abs(revenue_amount) * 100, 2)::text end
      )
      from row_values where node_level = 'group'
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.publish_expense_import_batch(uuid) from public;
revoke all on function public.delete_unpublished_expense_import(uuid) from public;
revoke all on function public.get_expense_available_years() from public;
revoke all on function public.get_income_expense_available_years() from public;
revoke all on function public.get_income_expense_report(integer, integer, text[], text) from public;

grant execute on function public.publish_expense_import_batch(uuid) to authenticated;
grant execute on function public.delete_unpublished_expense_import(uuid) to authenticated;
grant execute on function public.get_expense_available_years() to authenticated;
grant execute on function public.get_income_expense_available_years() to authenticated;
grant execute on function public.get_income_expense_report(integer, integer, text[], text)
  to authenticated;
