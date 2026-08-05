create or replace function public.get_income_expense_report_with_filters(
  p_year integer,
  p_through_month integer default null,
  p_expense_categories text[] default array[]::text[],
  p_mode text default 'combined',
  p_exclude_msp boolean default true
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid := (select public.current_data_owner_id());
  v_exclude_msp boolean := coalesce(p_exclude_msp, true);
  v_expense_batch uuid;
  v_selected_end date;
  v_base jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_monthly jsonb := '[]'::jsonb;
  v_row jsonb;
  v_month jsonb;
  v_total jsonb;
  v_msp_total numeric := 0;
  v_msp_by_department jsonb := '{}'::jsonb;
  v_msp_by_cost_center jsonb := '{}'::jsonb;
  v_msp_by_month jsonb := '{}'::jsonb;
  v_addback_total numeric := 0;
  v_addback_by_department jsonb := '{}'::jsonb;
  v_addback_by_cost_center jsonb := '{}'::jsonb;
  v_msp numeric := 0;
  v_addback numeric := 0;
  v_revenue numeric;
  v_expense numeric;
  v_net numeric;
  v_expense_ratio numeric;
  v_ebitda numeric;
  v_ebitda_margin numeric;
begin
  if v_owner is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_mode not in ('combined', 'expense') then raise exception 'INVALID_REPORT_MODE'; end if;

  v_base := public.get_income_expense_report(
    p_year,
    p_through_month,
    p_expense_categories,
    p_mode
  );
  v_selected_end := (v_base -> 'periods' ->> 'selectedEndMonth')::date;

  select a.active_batch_id
  into v_expense_batch
  from public.active_expense_datasets a
  where a.owner_id = v_owner and a.report_year = p_year;

  with scoped_expense as materialized (
    select
      e.source_department,
      e.cost_center,
      e.period_month,
      e.account_category_code,
      e.component_name,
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
  msp_rows as materialized (
    select *
    from scoped_expense
    where component_name ~* 'ค่าใช้จ่ายตอบแทนแรงงาน[[:space:]]*-[[:space:]]*msp'
  ),
  addback_rows as materialized (
    select *
    from scoped_expense
    where account_category_code = any(array['11', '12', '18']::text[])
  )
  select
    coalesce((select sum(amount) from msp_rows), 0),
    coalesce((
      select jsonb_object_agg(source_department, amount)
      from (
        select source_department, sum(amount) amount
        from msp_rows
        group by source_department
      ) values_by_department
    ), '{}'::jsonb),
    coalesce((
      select jsonb_object_agg(cost_center, amount)
      from (
        select cost_center, sum(amount) amount
        from msp_rows
        group by cost_center
      ) values_by_cost_center
    ), '{}'::jsonb),
    coalesce((
      select jsonb_object_agg(period_month::text, amount)
      from (
        select period_month, sum(amount) amount
        from msp_rows
        group by period_month
      ) values_by_month
    ), '{}'::jsonb),
    coalesce((select sum(amount) from addback_rows), 0),
    coalesce((
      select jsonb_object_agg(source_department, amount)
      from (
        select source_department, sum(amount) amount
        from addback_rows
        group by source_department
      ) values_by_department
    ), '{}'::jsonb),
    coalesce((
      select jsonb_object_agg(cost_center, amount)
      from (
        select cost_center, sum(amount) amount
        from addback_rows
        group by cost_center
      ) values_by_cost_center
    ), '{}'::jsonb)
  into
    v_msp_total,
    v_msp_by_department,
    v_msp_by_cost_center,
    v_msp_by_month,
    v_addback_total,
    v_addback_by_department,
    v_addback_by_cost_center;

  for v_row in select value from jsonb_array_elements(v_base -> 'rows') loop
    v_msp := case
      when not v_exclude_msp then 0
      when v_row ->> 'level' = 'group' then v_msp_total
      when v_row ->> 'level' = 'department' then
        coalesce((v_msp_by_department ->> (v_row ->> 'unitName'))::numeric, 0)
      else coalesce((v_msp_by_cost_center ->> (v_row ->> 'costCenter'))::numeric, 0)
    end;
    v_addback := case
      when v_row ->> 'level' = 'group' then v_addback_total
      when v_row ->> 'level' = 'department' then
        coalesce((v_addback_by_department ->> (v_row ->> 'unitName'))::numeric, 0)
      else coalesce((v_addback_by_cost_center ->> (v_row ->> 'costCenter'))::numeric, 0)
    end;

    v_revenue := case
      when v_row ->> 'revenueBaht' is null then null
      else (v_row ->> 'revenueBaht')::numeric
    end;
    v_expense := (v_row ->> 'expenseBaht')::numeric - v_msp;
    v_net := case when v_revenue is null then null else v_revenue - v_expense end;
    v_expense_ratio := case
      when v_revenue is null or v_revenue = 0 then null
      else round(v_expense / abs(v_revenue) * 100, 2)
    end;
    v_ebitda := case
      when v_revenue is null then null
      else round(v_revenue - v_expense + v_addback, 2)
    end;
    v_ebitda_margin := case
      when v_revenue is null or v_revenue = 0 then null
      else round(v_ebitda / abs(v_revenue) * 100, 2)
    end;

    v_row := v_row || jsonb_build_object(
      'expenseBaht', v_expense::numeric(20,2)::text,
      'netBaht', case when v_net is null then null else v_net::numeric(20,2)::text end,
      'expenseToRevenuePercent', case
        when v_expense_ratio is null then null
        else v_expense_ratio::numeric(20,2)::text
      end,
      'ebitdaBaht', case when v_ebitda is null then null else v_ebitda::numeric(20,2)::text end,
      'ebitdaMarginPercent', case
        when v_ebitda_margin is null then null
        else v_ebitda_margin::numeric(20,2)::text
      end
    );
    v_rows := v_rows || jsonb_build_array(v_row);
  end loop;

  for v_month in select value from jsonb_array_elements(v_base -> 'monthly') loop
    v_msp := case
      when v_exclude_msp then
        coalesce((v_msp_by_month ->> (v_month ->> 'periodMonth'))::numeric, 0)
      else 0
    end;
    v_revenue := case
      when v_month ->> 'revenueBaht' is null then null
      else (v_month ->> 'revenueBaht')::numeric
    end;
    v_expense := (v_month ->> 'expenseBaht')::numeric - v_msp;
    v_net := case when v_revenue is null then null else v_revenue - v_expense end;

    v_month := v_month || jsonb_build_object(
      'expenseBaht', v_expense::numeric(20,2)::text,
      'netBaht', case when v_net is null then null else v_net::numeric(20,2)::text end
    );
    v_monthly := v_monthly || jsonb_build_array(v_month);
  end loop;

  v_total := v_base -> 'totals';
  v_msp := case when v_exclude_msp then v_msp_total else 0 end;
  v_revenue := case
    when v_total ->> 'revenueBaht' is null then null
    else (v_total ->> 'revenueBaht')::numeric
  end;
  v_expense := (v_total ->> 'expenseBaht')::numeric - v_msp;
  v_net := case when v_revenue is null then null else v_revenue - v_expense end;
  v_expense_ratio := case
    when v_revenue is null or v_revenue = 0 then null
    else round(v_expense / abs(v_revenue) * 100, 2)
  end;
  v_ebitda := case
    when v_revenue is null then null
    else round(v_revenue - v_expense + v_addback_total, 2)
  end;
  v_ebitda_margin := case
    when v_revenue is null or v_revenue = 0 then null
    else round(v_ebitda / abs(v_revenue) * 100, 2)
  end;

  v_total := v_total || jsonb_build_object(
    'expenseBaht', v_expense::numeric(20,2)::text,
    'netBaht', case when v_net is null then null else v_net::numeric(20,2)::text end,
    'expenseToRevenuePercent', case
      when v_expense_ratio is null then null
      else v_expense_ratio::numeric(20,2)::text
    end,
    'ebitdaBaht', case when v_ebitda is null then null else v_ebitda::numeric(20,2)::text end,
    'ebitdaMarginPercent', case
      when v_ebitda_margin is null then null
      else v_ebitda_margin::numeric(20,2)::text
    end
  );

  return jsonb_set(
    jsonb_set(
      jsonb_set(
        v_base || jsonb_build_object('excludeMspLaborExpense', v_exclude_msp),
        '{rows}',
        v_rows
      ),
      '{monthly}',
      v_monthly
    ),
    '{totals}',
    v_total
  );
end;
$$;

revoke all on function public.get_income_expense_report_with_filters(integer, integer, text[], text, boolean)
  from public;
grant execute on function public.get_income_expense_report_with_filters(integer, integer, text[], text, boolean)
  to authenticated;
