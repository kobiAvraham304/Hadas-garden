-- Run against a migrated test database with an active manager and classroom.
begin;
do $test$
declare actor uuid; worker uuid; room uuid; rid uuid; res jsonb;
begin
 select employee_id into strict actor from public.hadas_users where active and role in ('admin','scheduler') limit 1;
 select id into strict room from public.hadas_classes where active limit 1;
 insert into public.hadas_employees(full_name,job_title,primary_class_id,started_at,assignment_mode) values('QA','סייעת/ סייע',room,'2099-01-04','fixed') returning id into worker;
 insert into public.hadas_employee_weekly_patterns(employee_id,weekday,day_type,start_time,end_time)
 values(worker,0,'work','08:00','15:00'),(worker,5,'day_off',null,null);
 insert into public.hadas_shifts(shift_date,employee_id,class_id,start_time,end_time,shift_role,status,created_by)
 values('2099-01-04',worker,room,'08:00','15:00','staff','draft',actor);

 insert into public.hadas_requests(requester_id,request_date,request_type,status,created_by,requested_end)
 values(worker,'2099-01-04','early_finish','pending',actor,'13:00') returning id into rid;
 res:=public.hadas_approve_and_apply(rid,actor,null,'pending');
 if res->>'status'<>'applied' or not exists(select from public.hadas_shifts where employee_id=worker and end_time='13:00') then raise exception 'hour update missing';end if;
 insert into public.hadas_requests(requester_id,request_date,request_type,status,created_by,allow_schedule_on_day_off,available_fixed_day_weekday)
 values(worker,'2099-01-04','day_off','approved',actor,true,5) returning id into rid;
 begin
   perform public.hadas_approve_and_apply(rid,actor,null,'approved');
   raise exception 'linked shift was overwritten';
 exception when raise_exception then
   if sqlerrm not like 'יש שיבוץ מקושר%' then raise; end if;
 end;
 if not exists(select from public.hadas_requests where id=rid and status='approved') then raise exception 'partial update'; end if;
 perform public.hadas_delete_request_v030(id,actor) from public.hadas_requests where requester_id=worker and request_type='early_finish';
 res:=public.hadas_approve_and_apply(rid,actor,null,'approved');
 if not exists(select from public.hadas_shifts where exchange_request_id=rid and shift_date='2099-01-09') then raise exception 'missing exchange'; end if;
 perform public.hadas_delete_request_v030(rid,actor);
 insert into public.hadas_requests(requester_id,request_date,request_type,status,created_by)
 values(worker,'2099-01-04','sick','pending',actor) returning id into rid;
 res:=public.hadas_approve_and_apply(rid,actor,null,'pending');
 if res->>'status'<>'applied' or exists(select from public.hadas_shifts where employee_id=worker) then raise exception 'sick leave not applied';end if;
end $test$;
rollback;
