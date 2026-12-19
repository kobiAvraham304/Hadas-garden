-- A failed roster edit must also roll back the approval.
create or replace function public.hadas_approve_and_apply(p_request_id uuid,p_actor_id uuid,p_note text,p_expected_status text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $fn$
declare
 r public.hadas_requests%rowtype;
 s public.hadas_shifts%rowtype;
 candidate uuid;
begin
 if not exists(select from public.hadas_users where active and employee_id=p_actor_id and role in ('scheduler','admin')) then
   raise exception 'אין הרשאה לעדכון השיבוץ';
 end if;
 select * into r from public.hadas_requests where id=p_request_id for update;
 if not found or r.status is distinct from p_expected_status or r.status not in ('pending','approved')
   or r.cancellation_status='pending' or r.request_type not in ('sick','day_off','leave','late_start','early_finish','swap') then
   raise exception 'מצב הבקשה השתנה. יש לרענן את הרשימה';
 end if;
 if r.request_type in ('day_off','leave') and r.allow_schedule_on_day_off then
   -- Older forms stored only the weekday and the consent flag.
   update public.hadas_requests set status='pending',shift_id=null,
     available_fixed_day_weekdays=case when coalesce(cardinality(r.available_fixed_day_weekdays),0)=0 and r.available_fixed_day_weekday is not null
       then array[r.available_fixed_day_weekday::integer] else r.available_fixed_day_weekdays end,
     application_snapshot=coalesce(r.application_snapshot,'{}'::jsonb)||'{"exchange_requested":true}'::jsonb
     where id=r.id;
   return public.hadas_exchange_day_off(r.id,p_actor_id,p_note);
 end if;
 candidate:=r.shift_id;
 if r.request_type in ('early_finish','late_start') then
   -- A draft may have appeared since submission. Only shorten a unique matching shift.
   for s in select * from public.hadas_shifts where employee_id=r.requester_id and shift_date=r.request_date
     and (r.shift_id is null or id=r.shift_id) for update loop
     if r.shift_id is null and ((r.request_type='early_finish' and s.end_time<=r.requested_end)
       or (r.request_type='late_start' and s.start_time>=r.requested_start)) then continue; end if;
     if candidate is not null and candidate<>s.id then raise exception 'יש כמה משמרות לעדכון. יש לבחור משמרת'; end if;
     candidate:=s.id;
   end loop;
   if r.shift_id is not null and not found then raise exception 'השיבוץ השתנה מאז הגשת הבקשה'; end if;
 end if;
 if exists(select from public.hadas_shifts h where h.employee_id=r.requester_id
   and h.shift_date between r.request_date and coalesce(r.request_end_date,r.request_date)
   and (r.request_type not in ('early_finish','late_start') or h.id=candidate)
   and (h.exchange_request_id is not null or exists(select from public.hadas_attendance where shift_id=h.id)
     or exists(select from public.hadas_daily_operations where shift_id=h.id))) then
   raise exception 'המשמרת מקושרת לדיווח או להחלפה. יש לבדוק את השיבוץ';
 end if;
 update public.hadas_requests set status='approved',manager_note=p_note,decided_by=p_actor_id,decided_at=now(),shift_id=candidate where id=r.id;
 perform public.hadas_apply_approved_request(r.id,p_actor_id);
 select * into strict r from public.hadas_requests where id=p_request_id;
 if r.status<>'applied' and not (r.request_type in ('early_finish','late_start') and candidate is null) then
   raise exception 'לא ניתן לעדכן את השיבוץ';
 end if;
 return to_jsonb(r);
end $fn$;
revoke all on function public.hadas_approve_and_apply(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.hadas_approve_and_apply(uuid,uuid,text,text) to service_role;
