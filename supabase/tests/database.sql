begin;

select plan(38);

select has_table('public', 'import_batches', 'import_batches exists');
select has_table('public', 'revenue_import_rows', 'revenue_import_rows exists');
select has_table('public', 'active_datasets', 'active_datasets exists');
select has_table('public', 'organization_groups', 'organization_groups exists');
select has_table('public', 'organization_group_units', 'organization_group_units exists');
select has_table('public', 'revenue_targets', 'revenue_targets exists');
select has_table('public', 'expense_import_batches', 'expense_import_batches exists');
select has_table('public', 'expense_import_rows', 'expense_import_rows exists');
select has_table('public', 'active_expense_datasets', 'active expense pointer exists');
select has_table('public', 'op_organization_nodes', 'expense organization nodes exist');
select has_view('public', 'current_revenue_rows', 'current revenue view exists');
select ok(
  (select c.relrowsecurity
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_groups'),
  'organization groups has RLS enabled'
);
select policies_are(
  'public',
  'organization_groups',
  array['organization_groups_select_authenticated'],
  'organization groups is read-only to authenticated clients'
);
select ok(
  (select c.relrowsecurity
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_group_units'),
  'organization group units has RLS enabled'
);
select policies_are(
  'public',
  'organization_group_units',
  array['organization_group_units_select_authenticated'],
  'organization group units is read-only to authenticated clients'
);
select policies_are('public', 'import_batches', array[
  'import_batches_select_permitted',
  'import_batches_insert_own',
  'import_batches_update_own',
  'import_batches_delete_unpublished'
], 'import batch policies are explicit');
select policies_are('public', 'active_datasets', array['active_datasets_select_permitted'], 'active pointer is read-only to clients');
select policies_are('public', 'revenue_targets', array['revenue_targets_select_permitted'], 'revenue targets are read-only to clients');
select policies_are('public', 'expense_import_batches', array[
  'expense_batches_select_permitted',
  'expense_batches_insert_own',
  'expense_batches_update_own',
  'expense_batches_delete_unpublished'
], 'expense batch policies are explicit');
select policies_are('public', 'expense_import_rows', array[
  'expense_rows_select_permitted',
  'expense_rows_insert_uploading',
  'expense_rows_delete_unpublished'
], 'expense row policies are explicit');
select policies_are('public', 'active_expense_datasets', array['active_expense_datasets_select_permitted'], 'active expense pointer is read-only to clients');
select policies_are('public', 'op_organization_nodes', array['op_organization_nodes_select_authenticated'], 'expense organization nodes are authenticated read-only');
select has_function('public', 'publish_import_batch', array['uuid'], 'publish RPC exists');
select has_function('public', 'get_dashboard_kpis', array['integer', 'integer', 'jsonb'], 'dashboard KPI RPC exists');
select has_function('public', 'get_organization_overview_report', array['integer'], 'organization overview RPC exists');
select has_function('public', 'get_op_service_overview_report', array['integer'], 'OP service overview RPC exists');
select has_function('public', 'get_op_area_overview_report', array['integer'], 'OP area overview RPC exists');
select has_function('public', 'delete_unpublished_import', array['uuid'], 'delete unpublished RPC exists');
select has_function('public', 'get_revenue_target_setup', array['integer'], 'revenue target setup RPC exists');
select has_function(
  'public',
  'save_revenue_target',
  array['uuid', 'integer', 'text', 'text', 'text', 'text', 'text', 'text', 'text', 'text'],
  'save revenue target RPC exists'
);
select has_function('public', 'delete_revenue_target', array['uuid'], 'delete revenue target RPC exists');
select has_function('public', 'publish_expense_import_batch', array['uuid'], 'publish expense RPC exists');
select has_function('public', 'delete_unpublished_expense_import', array['uuid'], 'delete expense RPC exists');
select has_function('public', 'get_expense_available_years', array[]::text[], 'expense years RPC exists');
select has_function('public', 'get_income_expense_available_years', array[]::text[], 'income expense years RPC exists');
select has_function('public', 'get_income_expense_report', array['integer', 'integer', 'text[]', 'text'], 'income expense report RPC exists');
select has_function('public', 'get_income_expense_report_with_ebitda', array['integer', 'integer', 'text[]', 'text'], 'EBITDA report RPC exists');
select has_function('public', 'get_income_expense_report_with_filters', array['integer', 'integer', 'text[]', 'text', 'boolean'], 'filtered income expense report RPC exists');

select * from finish();
rollback;
