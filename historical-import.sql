-- WorldLink Region 7 / NBU-6
-- Historical key financial figures transcribed from the supplied FY 2082-83 report.
-- Run once in Supabase SQL Editor AFTER checking the report labels.
-- The script avoids inserting a duplicate period_label + month_start combination.
do $$
declare r record; v_count integer;
begin
 for r in
  select * from (values
   ('2025-07-01'::date,'Shrawan 2082-83','monthly',
    jsonb_build_object('period_type','monthly','period_label','Shrawan 2082-83','arpu_target',111937,'arpu_actual',1585,
     'retail_operating_income_target',1176673,'retail_operating_income_actual',1190476,'retail_revenue_target',1175337,'retail_revenue_actual',1170502,'otc_revenue_target',1336,'otc_revenue_actual',15252,'equipment_sales_actual',4721,
     'enterprise_operating_income_target',687625,'enterprise_operating_income_actual',468804,'enterprise_revenue_target',687625,'enterprise_revenue_actual',468804,'total_revenue_target',1864298,'total_revenue_actual',1659280,
     'opex_target',40801421,'opex_actual',1136184,'staff_cost_target',683927,'staff_cost_actual',532897,
     'lease_rent_power_target',184095,'lease_rent_power_actual',87631,'onm_repair_maintenance_target',311665,'onm_repair_maintenance_actual',83875,
     'installation_expense_target',180246,'installation_expense_actual',30592,'marketing_target',10694,
     'other_operating_expense_target',100552,'other_operating_expense_actual',32784,
     'bandwidth_international_target',24992954,'bandwidth_international_actual',211494,'bandwidth_others_target',3959635,'bandwidth_others_actual',6232,
     'royalty_expense_target',9166230,'royalty_expense_actual',99273,'wallet_commission_target',1211397,'wallet_commission_actual',7127,
     'nitv_commission_target',3987071,'nitv_commission_actual',44279,
     'ebitda_target',-38937123,'ebitda_actual',523095,'ebitda_pct_target',-2089,'ebitda_pct_actual',32,
     'depreciation_interest_actual',4622,'depreciation_ou_assets_actual',4622,'pbbt_target',-38937123,'pbbt_actual',518474,'pbbt_pct_target',-2089,'pbbt_pct_actual',31,
     'cash_discount_actual',27393,'days_add_actual',87,'hr_efficiency_target',2,'hr_efficiency_actual',123,'hr_cost_revenue_pct_target',36.69,'hr_cost_revenue_pct_actual',32.12,
     'closing_headcount_target',14,'closing_headcount_actual',12,'installation_exp_mat_customer_target',6836,'installation_exp_mat_customer_actual',996)),
   ('2025-08-01'::date,'Bhadra 2082-83','monthly',
    jsonb_build_object('period_type','monthly','period_label','Bhadra 2082-83','opening_target',21,'opening_actual',1477,'new_addition_target',20,'new_addition_actual',29,'churn_target',4,'churn_actual',19,'closing_target',37,'closing_actual',1487,'growth_target',16,'growth_actual',10,'paid_sales_actual',25,'churn_pct_target',19.05,'churn_pct_actual',1.29,'arpu_target',42439,'arpu_actual',804,
     'retail_operating_income_target',1235125,'retail_operating_income_actual',1215586,'retail_revenue_target',1230731,'retail_revenue_actual',1192074,'otc_revenue_target',4394,'otc_revenue_actual',19942,'equipment_sales_actual',3571,
     'enterprise_operating_income_target',701312,'enterprise_operating_income_actual',198881,'enterprise_revenue_target',701312,'enterprise_revenue_actual',188881,'vas_actual',10000,'total_revenue_target',1936437,'total_revenue_actual',1414467,
     'opex_target',44696993,'opex_actual',1313698,'staff_cost_target',686904,'staff_cost_actual',570123,
     'lease_rent_power_target',184095,'lease_rent_power_actual',122450,'onm_repair_maintenance_target',341078,'onm_repair_maintenance_actual',137350,
     'installation_expense_target',163026,'installation_expense_actual',35006,'marketing_target',4753,
     'other_operating_expense_target',69179,'other_operating_expense_actual',52745,
     'bandwidth_international_target',24951759,'bandwidth_international_actual',220639,'bandwidth_others_target',3967212,'bandwidth_others_actual',35889,
     'royalty_expense_target',9132224,'royalty_expense_actual',84594,'wallet_commission_target',1163500,'wallet_commission_actual',9545,
     'nitv_commission_target',4033263,'nitv_commission_actual',45357,
     'ebitda_target',-42760556,'ebitda_actual',100769,'ebitda_pct_target',-2208,'ebitda_pct_actual',7,
     'depreciation_interest_actual',25613,'depreciation_ou_assets_actual',25613,'pbbt_target',-42760556,'pbbt_actual',75155,'pbbt_pct_target',-2208,'pbbt_pct_actual',5,
     'cash_discount_actual',45466,'days_add_actual',1011,'hr_efficiency_target',2,'hr_efficiency_actual',124,'hr_cost_revenue_pct_target',35.47,'hr_cost_revenue_pct_actual',40.31,
     'closing_headcount_target',16,'closing_headcount_actual',12,'installation_exp_mat_customer_target',8025,'installation_exp_mat_customer_actual',1207,'fatr_annualize_actual',4.38)),
   ('2025-09-01'::date,'Ashoj 2082-83','monthly',
    jsonb_build_object('period_type','monthly','period_label','Ashoj 2082-83','opening_target',37,'opening_actual',1487,'new_addition_target',30,'new_addition_actual',22,'churn_target',-1,'churn_actual',38,'closing_target',68,'closing_actual',1471,'growth_target',31,'growth_actual',-16,'paid_sales_actual',23,'churn_pct_target',-2.70,'churn_pct_actual',2.56,'arpu_target',25204,'arpu_actual',821,
     'retail_operating_income_target',1324139,'retail_operating_income_actual',1247574,'retail_revenue_target',1323190,'retail_revenue_actual',1214495,'otc_revenue_target',949,'otc_revenue_actual',31161,'equipment_sales_actual',1918,
     'enterprise_operating_income_target',706312,'enterprise_operating_income_actual',470482,'enterprise_revenue_target',706312,'enterprise_revenue_actual',470482,'total_revenue_target',2030451,'total_revenue_actual',1718056,
     'opex_target',45342166,'opex_actual',1333103,'staff_cost_target',713524,'staff_cost_actual',684524,
     'lease_rent_power_target',184095,'lease_rent_power_actual',97136,'onm_repair_maintenance_target',341926,'onm_repair_maintenance_actual',63125,
     'installation_expense_target',186693,'installation_expense_actual',22190,'marketing_target',4753,'marketing_actual',30012,
     'other_operating_expense_target',51292,'other_operating_expense_actual',14786,
     'bandwidth_international_target',25097326,'bandwidth_international_actual',222173,'bandwidth_others_target',3976043,'bandwidth_others_actual',40834,
     'royalty_expense_target',9331031,'royalty_expense_actual',102788,'wallet_commission_target',1371806,'wallet_commission_actual',9748,
     'nitv_commission_target',4083677,'nitv_commission_actual',45787,
     'ebitda_target',-43311715,'ebitda_actual',384953,'ebitda_pct_target',-2133,'ebitda_pct_actual',22,
     'depreciation_interest_actual',35914,'depreciation_ou_assets_actual',35914,'pbbt_target',-43311715,'pbbt_actual',349039,'pbbt_pct_target',-2133,'pbbt_pct_actual',20,
     'cash_discount_actual',49366,'days_add_actual',1000,'hr_efficiency_target',4,'hr_efficiency_actual',87,'hr_cost_revenue_pct_target',35.14,'hr_cost_revenue_pct_actual',39.84,
     'closing_headcount_target',16,'closing_headcount_actual',17,'installation_exp_mat_customer_target',6138,'installation_exp_mat_customer_actual',1009)),
   ('2025-07-01'::date,'Q1 · FY 2082-83','quarterly',
    jsonb_build_object('period_type','quarterly','period_label','Q1 · FY 2082-83',
     'retail_revenue_target',3729258,'retail_revenue_actual',3577071,'otc_revenue_target',6679,'otc_revenue_actual',66355,'equipment_sales_actual',10210,
     'enterprise_revenue_target',2095249,'enterprise_revenue_actual',1128167,'total_revenue_target',5831186,'total_revenue_actual',4791802,
     'opex_target',134827625,'opex_actual',3782986,'staff_cost_target',2084356,'staff_cost_actual',1787545,
     'lease_rent_power_target',552285,'lease_rent_power_actual',307218,'onm_repair_maintenance_target',994670,'onm_repair_maintenance_actual',284350,
     'installation_expense_target',529965,'installation_expense_actual',87788,'marketing_target',20199,'marketing_actual',30012,
     'other_operating_expense_target',221023,'other_operating_expense_actual',100315,
     'bandwidth_international_target',75042039,'bandwidth_international_actual',654307,'bandwidth_others_target',11902890,'bandwidth_others_actual',82955,
     'royalty_expense_target',27629484,'royalty_expense_actual',286655,'wallet_commission_target',3746703,'wallet_commission_actual',26420,
     'nitv_commission_target',12104012,'nitv_commission_actual',135422,
     'ebitda_target',-125009394,'ebitda_actual',1008817,'ebitda_pct_target',-2144,'ebitda_pct_actual',21,
     'depreciation_interest_actual',66149,'depreciation_ou_assets_actual',66149,'pbbt_target',-125009394,'pbbt_actual',942668,'pbbt_pct_target',-2144,'pbbt_pct_actual',20,
     'cash_discount_actual',122225,'days_add_actual',2098,'hr_efficiency_target',3,'hr_efficiency_actual',111,'hr_cost_revenue_pct_target',35.74,'hr_cost_revenue_pct_actual',37.30,
     'closing_headcount_target',15,'closing_headcount_actual',14,'installation_exp_mat_customer_target',7000,'installation_exp_mat_customer_actual',1070)),
   ('2025-10-01'::date,'Kartik 2082-83','monthly',
    jsonb_build_object('period_type','monthly','period_label','Kartik 2082-83','opening_target',68,'opening_actual',1471,'new_addition_target',19,'new_addition_actual',11,'churn_target',14,'churn_actual',54,'closing_target',72,'closing_actual',1428,'growth_target',4,'growth_actual',-43,'paid_sales_actual',11,'churn_pct_target',21.28,'churn_pct_actual',3.67,'arpu_target',17631,'arpu_actual',842,
     'retail_operating_income_target',1292553,'retail_operating_income_actual',1261002,'retail_revenue_target',1237173,'retail_revenue_actual',1220896,'otc_revenue_target',55380,'otc_revenue_actual',35500,'equipment_sales_actual',4606,
     'enterprise_operating_income_target',694210,'enterprise_operating_income_actual',428812,'enterprise_revenue_target',694210,'enterprise_revenue_actual',428812,'total_revenue_target',1986763,'total_revenue_actual',1689814,
     'opex_target',45790635,'opex_actual',1392048,'staff_cost_target',905155,'staff_cost_actual',652914,
     'lease_rent_power_target',233114,'lease_rent_power_actual',75900,'onm_repair_maintenance_target',343437,'onm_repair_maintenance_actual',136504,
     'installation_expense_target',124353,'installation_expense_actual',12144,'marketing_target',6535,
     'other_operating_expense_target',87342,'other_operating_expense_actual',64588,
     'bandwidth_international_target',25046456,'bandwidth_international_actual',236214,'bandwidth_others_target',3974541,'bandwidth_others_actual',42175,
     'royalty_expense_target',9695431,'royalty_expense_actual',119363,'wallet_commission_target',1341547,'wallet_commission_actual',6355,
     'nitv_commission_target',4032724,'nitv_commission_actual',45891,
     'ebitda_target',-43803872,'ebitda_actual',297766,'ebitda_pct_target',-2205,'ebitda_pct_actual',18,
     'depreciation_interest_actual',61527,'depreciation_ou_assets_actual',61527,'pbbt_target',-43803872,'pbbt_actual',236240,'pbbt_pct_target',-2205,'pbbt_pct_actual',14,
     'hr_efficiency_target',4,'hr_efficiency_actual',95,'hr_cost_revenue_pct_target',45.56,'hr_cost_revenue_pct_actual',38.64,
     'closing_headcount_target',19,'closing_headcount_actual',15,'installation_exp_mat_customer_target',6475,'installation_exp_mat_customer_actual',1104)),
   ('2025-11-01'::date,'Mangsir 2082-83','monthly',
    jsonb_build_object('period_type','monthly','period_label','Mangsir 2082-83','opening_target',72,'opening_actual',1428,'new_addition_target',18,'new_addition_actual',11,'churn_target',25,'churn_actual',21,'closing_target',66,'closing_actual',1418,'growth_target',-6,'growth_actual',-10,'churn_pct_target',34.09,'churn_pct_actual',1.47,'arpu_target',18146,'arpu_actual',823,
     'retail_operating_income_target',1306649,'retail_operating_income_actual',1209010,'retail_revenue_target',1253869,'retail_revenue_actual',1171824,'otc_revenue_target',52780,'otc_revenue_actual',36208,'equipment_sales_actual',978,
     'enterprise_operating_income_target',702761,'enterprise_revenue_target',702761,'total_revenue_target',2009410,'total_revenue_actual',1209010,
     'opex_target',46352724,'opex_actual',281112,'staff_cost_target',1226152,'staff_cost_actual',166876,
     'lease_rent_power_target',244232,'lease_rent_power_actual',16826,'onm_repair_maintenance_target',349674,'onm_repair_maintenance_actual',17310,
     'installation_expense_target',253290,'installation_expense_actual',12024,'marketing_target',13961,'marketing_actual',3000,
     'other_operating_expense_target',82939,'other_operating_expense_actual',65077,
     'bandwidth_international_target',25060705,'bandwidth_others_target',3983972,'royalty_expense_target',9763338,
     'wallet_commission_target',1294465,'nitv_commission_target',4079997,
     'ebitda_target',-44343314,'ebitda_actual',927899,'ebitda_pct_target',-2207,'ebitda_pct_actual',77,
     'pbbt_target',-44343314,'pbbt_actual',927899,'pbbt_pct_target',-2207,'pbbt_pct_actual',77,
     'hr_efficiency_target',3,'hr_efficiency_actual',0,'hr_cost_revenue_pct_target',61.02,'hr_cost_revenue_pct_actual',13.80,
     'closing_headcount_target',23,'installation_exp_mat_customer_target',13697,'installation_exp_mat_customer_actual',1093))
  ) as seed(month_start,period_label,period_type,metrics)
 loop
  update public.monthly_performance
   set metrics=coalesce(metrics,'{}'::jsonb) || r.metrics,
       branch_name=coalesce(branch_name,'Region-7 NBU-6'),
       notes=coalesce(notes,'Imported from user-provided FY 2082-83 performance table. Verify source report before final financial circulation.')
   where month_start=r.month_start and metrics->>'period_label'=r.period_label;
  get diagnostics v_count = row_count;
  if v_count=0 then
   insert into public.monthly_performance(month_start,branch_name,metrics,notes)
   values(r.month_start,'Region-7 NBU-6',r.metrics,'Imported from user-provided FY 2082-83 performance table. Verify source report before final financial circulation.');
  end if;
 end loop;
end $$;
