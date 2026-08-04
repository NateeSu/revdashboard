create or replace function public.get_income_expense_report_with_ebitda(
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
  v_expense_batch uuid;
  v_selected_end date;
  v_base jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_row jsonb;
  v_total jsonb;
  v_addback numeric := 0;
  v_revenue numeric;
  v_expense numeric;
  v_ebitda numeric;
  v_margin numeric;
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

  for v_row in select value from jsonb_array_elements(v_base -> 'rows') loop
    v_addback := 0;
    if p_mode = 'combined' and v_row ->> 'revenueBaht' is not null then
      select coalesce(sum(coalesce(e.expense_amount, 0)), 0)
      into v_addback
      from public.expense_import_rows e
      where e.owner_id = v_owner
        and e.batch_id = v_expense_batch
        and e.period_month between make_date(p_year, 1, 1) and v_selected_end
        and e.account_category_code = any(array['11', '12', '18']::text[])
        and (
          coalesce(cardinality(p_expense_categories), 0) = 0
          or e.account_category_code = any(p_expense_categories)
        )
        and (
          v_row ->> 'level' = 'group'
          or (
            v_row ->> 'level' = 'department'
            and e.source_department = v_row ->> 'unitName'
          )
          or (
            v_row ->> 'level' in ('section', 'overhead')
            and e.cost_center = v_row ->> 'costCenter'
          )
        );
    end if;

    v_revenue := case when v_row ->> 'revenueBaht' is null then null else (v_row ->> 'revenueBaht')::numeric end;
    v_expense := (v_row ->> 'expenseBaht')::numeric;
    if v_revenue is null then
      v_ebitda := null;
      v_margin := null;
    else
      v_ebitda := round(v_revenue - v_expense + v_addback, 2);
      v_margin := case
        when v_revenue = 0 then null
        else round(v_ebitda / abs(v_revenue) * 100, 2)
      end;
    end if;

    v_row := v_row || jsonb_build_object(
      'ebitdaBaht', case when v_ebitda is null then null else v_ebitda::numeric(20,2)::text end,
      'ebitdaMarginPercent', case when v_margin is null then null else v_margin::numeric(20,2)::text end
    );
    v_rows := v_rows || jsonb_build_array(v_row);
  end loop;

  v_total := v_base -> 'totals';
  v_addback := 0;
  if p_mode = 'combined' and v_total ->> 'revenueBaht' is not null then
    select coalesce(sum(coalesce(e.expense_amount, 0)), 0)
    into v_addback
    from public.expense_import_rows e
    where e.owner_id = v_owner
      and e.batch_id = v_expense_batch
      and e.period_month between make_date(p_year, 1, 1) and v_selected_end
      and e.account_category_code = any(array['11', '12', '18']::text[])
      and (
        coalesce(cardinality(p_expense_categories), 0) = 0
        or e.account_category_code = any(p_expense_categories)
      );
  end if;

  v_revenue := case when v_total ->> 'revenueBaht' is null then null else (v_total ->> 'revenueBaht')::numeric end;
  v_expense := (v_total ->> 'expenseBaht')::numeric;
  if v_revenue is null then
    v_ebitda := null;
    v_margin := null;
  else
    v_ebitda := round(v_revenue - v_expense + v_addback, 2);
    v_margin := case
      when v_revenue = 0 then null
      else round(v_ebitda / abs(v_revenue) * 100, 2)
    end;
  end if;

  v_total := v_total || jsonb_build_object(
    'ebitdaBaht', case when v_ebitda is null then null else v_ebitda::numeric(20,2)::text end,
    'ebitdaMarginPercent', case when v_margin is null then null else v_margin::numeric(20,2)::text end
  );

  return jsonb_set(
    jsonb_set(v_base, '{rows}', v_rows),
    '{totals}',
    v_total
  );
end;
$$;

revoke all on function public.get_income_expense_report_with_ebitda(integer, integer, text[], text) from public;
grant execute on function public.get_income_expense_report_with_ebitda(integer, integer, text[], text)
  to authenticated;
