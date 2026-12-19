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
 insert into public.hadas_requests(requester_id,request_date,request_type,status,created_by,allow_schedule_on_day_off,available_fixed_day_weekdays,application_snapshot)
 values(worker,'2099-01-04','day_off','pending',actor,true,array[5],'{"exchange_requested":true}') returning id into rid;
 begin
   update public.hadas_shifts set shift_date='2099-01-03' where employee_id=worker;
   raise exception 'guard did not run';
 exception when raise_exception then
   if sqlerrm not like 'התאריך מחוץ%' then raise; end if;
 end;
 insert into public.hadas_shifts(shift_date,employee_id,class_id,start_time,end_time,shift_role,status,created_by)
 values('2099-01-09',worker,room,'08:00','11:00','staff','draft',actor);
 begin
   perform public.hadas_exchange_day_off(rid,actor,null);
   raise exception 'duplicate accepted';
 exception when raise_exception then
   if sqlerrm not like 'ביום החלופי כבר%' then raise; end if;
 end;
 if not exists(select from public.hadas_requests where id=rid and status='pending') then raise exception 'partial approval'; end if;
 delete from public.hadas_shifts where employee_id=worker and shift_date='2099-01-09';
 res:=public.hadas_exchange_day_off(rid,actor,null);
 if not exists(select from public.hadas_shifts where employee_id=worker and shift_date='2099-01-09' and end_time<='12:00') or exists(select from public.hadas_shifts where employee_id=worker and shift_date='2099-01-04') then raise exception 'exchange failed';end if;
 perform public.hadas_delete_request_v030(rid,actor);
 if not exists(select from public.hadas_shifts where employee_id=worker and shift_date='2099-01-04') or exists(select from public.hadas_shifts where employee_id=worker and shift_date='2099-01-09') then raise exception 'undo failed';end if;
 -- Sunday off in exchange for an existing Wednesday shift.
 insert into public.hadas_employee_weekly_patterns(employee_id,weekday,day_type) values(worker,3,'day_off');
 insert into public.hadas_shifts(shift_date,employee_id,class_id,start_time,end_time,shift_role,status,created_by,rule_override)
 values('2099-01-07',worker,room,'08:00','15:00','staff','draft',actor,true);
 insert into public.hadas_requests(requester_id,request_date,request_type,status,created_by,allow_schedule_on_day_off,available_fixed_day_weekdays,application_snapshot)
 values(worker,'2099-01-04','day_off','pending',actor,true,array[3],'{"exchange_requested":true}') returning id into rid;
 res:=public.hadas_exchange_day_off(rid,actor,null);
 if (res#>>'{application_snapshot,exchange_shifts,0,preexisting}') is distinct from 'true'
   or (select count(*) from public.hadas_shifts where employee_id=worker)<>1
   or not exists(select from public.hadas_shifts where employee_id=worker and shift_date='2099-01-07' and exchange_request_id=rid)
   then raise exception 'reuse failed'; end if;
 perform public.hadas_delete_request_v030(rid,actor);
 if (select count(*) from public.hadas_shifts where employee_id=worker)<>2
   or not exists(select from public.hadas_shifts where employee_id=worker and shift_date='2099-01-07' and exchange_request_id is null and rule_override)
   then raise exception 'undo did not preserve manual shift'; end if;
end $test$;
rollback;
