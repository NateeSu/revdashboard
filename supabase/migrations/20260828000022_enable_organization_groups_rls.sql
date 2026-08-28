alter table public.organization_groups enable row level security;
alter table public.organization_group_units enable row level security;

drop policy if exists organization_groups_select_authenticated
on public.organization_groups;
create policy organization_groups_select_authenticated
on public.organization_groups
for select
to authenticated
using (true);

drop policy if exists organization_group_units_select_authenticated
on public.organization_group_units;
create policy organization_group_units_select_authenticated
on public.organization_group_units
for select
to authenticated
using (true);
