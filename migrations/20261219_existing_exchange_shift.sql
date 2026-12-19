create or replace function public.hadas_exchange_day_off(p_request_id uuid,p_actor_id uuid,p_note text)
returns jsonb language plpgsql set search_path=pg_catalog,public as $fn$
declare
  r public.hadas_requests%rowtype;
  e public.hadas_employees%rowtype;
  cfg public.hadas_app_settings%rowtype;
  src public.hadas_shifts%rowtype;
  added public.hadas_shifts%rowtype;
  prior public.hadas_shifts%rowtype;
  conflict_message text;
  pattern public.hadas_employee_weekly_patterns%rowtype;
  last_day date; wk date; d date; source_day date; wd int; room uuid;
  t1 time; t2 time; replacements jsonb:='[]'; saved jsonb;
begin
  if not exists(select from public.hadas_users where employee_id=p_actor_id and active and role in ('admin','scheduler')) then
    raise exception 'אין הרשאה להחלפה';
  end if;
  select * into r from public.hadas_requests where id=p_request_id for update;
  if not found or r.status<>'pending' or r.request_type not in ('leave','day_off')
    or not r.allow_schedule_on_day_off or (r.application_snapshot->>'exchange_requested') is distinct from 'true'
    then raise exception 'הבקשה אינה ממתינה להחלפה'; end if;
  select * into e from public.hadas_employees where id=r.requester_id for update;
  if not found or not e.active or not e.is_schedulable or e.assignment_mode='no_schedule' or r.request_date<e.started_at then
    raise exception 'העובד אינו זמין בתאריך זה';
  end if;
  select * into strict cfg from public.hadas_app_settings where id=1;
  last_day:=coalesce(r.request_end_date,r.request_date);
  if last_day<r.request_date or last_day>e.ended_at then raise exception 'טווח חופשה לא תקין'; end if;
  if exists(select from public.hadas_shifts s where s.employee_id=e.id and s.shift_date between r.request_date and last_day
    and (s.exchange_request_id is not null or exists(select from public.hadas_attendance where shift_id=s.id)
    or exists(select from public.hadas_daily_operations where shift_id=s.id)
    or exists(select from public.hadas_requests q where s.id in(q.shift_id,q.target_shift_id) and q.status in ('approved','pending','applied'))))
    then raise exception 'יש שיבוץ מקושר לבקשה או לדיווח. יש לבדוק אותו לפני החלפה'; end if;
  if exists(select from public.hadas_requests q where q.requester_id=e.id and q.status in ('approved','applied')
    and q.request_type in ('leave','day_off','sick') and q.request_date<=last_day and coalesce(q.request_end_date,q.request_date)>=r.request_date)
    then raise exception 'כבר קיימת היעדרות מאושרת בטווח'; end if;

  -- Only the first and last weeks can contain an alternative outside the leave.
  for wk in select distinct x from unnest(array[r.request_date-extract(dow from r.request_date)::int,
    last_day-extract(dow from last_day)::int]) x order by x loop
    perform pg_advisory_xact_lock(hashtextextended('hadas-auto-schedule:'||wk::text,0));
    select * into src from public.hadas_shifts where employee_id=e.id
      and shift_date between greatest(wk,r.request_date) and least(wk+5,last_day)
      order by shift_date,start_time limit 1 for update;
    select p.* into pattern from public.hadas_employee_weekly_patterns p
      where p.employee_id=e.id and p.day_type='work' and wk+p.weekday between r.request_date and last_day
      and not exists(select from public.hadas_calendar_events where event_date=wk+p.weekday and is_general_day_off)
      order by p.weekday limit 1;
    source_day:=coalesce(src.shift_date,wk+pattern.weekday);
    if source_day is null then continue; end if;
    if wk>=r.request_date and wk+5<=last_day then continue; end if;
    conflict_message:=null;
    for wd in select x from unnest(r.available_fixed_day_weekdays) x where x between 0 and 5
      order by (x=r.preferred_fixed_day_weekday) desc,x loop
      d:=wk+wd;
      if d between r.request_date and last_day or d<e.started_at or d>e.ended_at
        or not coalesce((select day_type='day_off' from public.hadas_employee_weekly_patterns where employee_id=e.id and weekday=wd),e.fixed_day_off=wd,false)
        or exists(select from public.hadas_calendar_events where event_date=d and is_general_day_off)
        or exists(select from public.hadas_requests where requester_id=e.id and status in ('approved','applied')
          and request_type in ('leave','day_off','sick') and d between request_date and coalesce(request_end_date,request_date))
        then continue; end if;
      select greatest(coalesce(src.start_time,pattern.start_time,e.default_start,cfg.opening_time),cfg.opening_time,max(requested_start) filter(where request_type='late_start')),
        least(coalesce(src.end_time,pattern.end_time,e.default_end,cfg.closing_time),
          case when wd=5 then cfg.friday_closing_time else cfg.closing_time end,min(requested_end) filter(where request_type='early_finish'))
        into t1,t2 from public.hadas_requests where requester_id=e.id and request_date=d and status in ('approved','applied');
      if t1>=t2 then conflict_message:='אין חפיפה בין שעות העבודה לשעות המותרות ביום החלופי'; continue; end if;
      -- A matching shift may have been entered manually before the request.
      -- Link it once, without changing hours, room, publication or staff count.
      select * into prior from public.hadas_shifts where employee_id=e.id and shift_date=d
        order by start_time limit 1 for update;
      if found then
        if prior.exchange_request_id is not null or exists(
            select from public.hadas_requests q where q.id<>r.id and prior.id in(q.shift_id,q.target_shift_id)
              and q.status in ('pending','approved','applied')) then
          conflict_message:='המשמרת ביום החלופי כבר מקושרת לבקשה אחרת'; continue;
        end if;
        if prior.start_time<>t1 or prior.end_time<>t2 or exists(
            select from public.hadas_shifts where employee_id=e.id and shift_date=d and id<>prior.id) then
          conflict_message:='ביום החלופי כבר קיים שיבוץ בשעות שונות. יש לבדוק את השעות לפני ההחלפה'; continue;
        end if;
        if not exists(select from public.hadas_classes where id=prior.class_id and active)
           or (e.job_title ~ '(גננת|גנן)' and prior.class_id is distinct from e.primary_class_id)
           or exists(select from public.hadas_employee_class_constraints k where k.employee_id=e.id and k.class_id=prior.class_id
             and k.constraint_type='forbidden' and coalesce(k.valid_from,d)<=d and coalesce(k.valid_to,d)>=d)
           or exists(select from public.hadas_attendance where shift_id=prior.id)
           or exists(select from public.hadas_daily_operations where shift_id=prior.id) then
          conflict_message:='המשמרת הקיימת אינה מתאימה להחלפה או שכבר דווחה'; continue;
        end if;
        update public.hadas_shifts set exchange_request_id=r.id where id=prior.id and exchange_request_id is null returning * into added;
        if not found then raise exception 'השיבוץ השתנה. יש לרענן ולנסות שוב'; end if;
        replacements:=replacements||jsonb_build_array(to_jsonb(added)||jsonb_build_object('preexisting',true));
        exit;
      end if;
      if (select count(distinct shift_date)>=e.max_work_days_per_week or
          coalesce(sum(extract(epoch from end_time-start_time)),0)+extract(epoch from t2-t1)>e.max_weekly_hours*3600
          from public.hadas_shifts where employee_id=e.id and shift_date between wk and wk+5
          and shift_date not between r.request_date and last_day) then
        conflict_message:='ההחלפה חורגת ממכסת ימי העבודה או השעות השבועיות'; continue; end if;
      select c.id into room from public.hadas_classes c
        where c.active and (e.job_title !~ '(גננת|גנן)' or c.id=e.primary_class_id)
          and not exists(select from public.hadas_employee_class_constraints k where k.employee_id=e.id and k.class_id=c.id
            and k.constraint_type='forbidden' and coalesce(k.valid_from,d)<=d and coalesce(k.valid_to,d)>=d)
          and (coalesce(cfg.max_daily_staff,0)=0 or not exists(
            select from (select t1 as moment union select start_time from public.hadas_shifts
              where shift_date=d and class_id=c.id and start_time>t1 and start_time<t2) points
            where (select count(distinct employee_id) from public.hadas_shifts where class_id=c.id and shift_date=d
              and start_time<=points.moment and end_time>points.moment)>=cfg.max_daily_staff))
        order by (c.id=src.class_id) desc nulls last,(c.id=e.primary_class_id) desc nulls last,
          (select count(*) from public.hadas_shifts where class_id=c.id and shift_date=d),c.sort_order,c.id limit 1;
      if room is null then conflict_message:='אין כיתה מתאימה עם מקום פנוי בשעות ההחלפה'; continue; end if;
      insert into public.hadas_shifts(employee_id,shift_date,class_id,start_time,end_time,shift_role,status,created_by,exchange_request_id,public_note)
      values(e.id,d,room,t1,t2,case when e.job_title ~ '(גננת|גנן)' then 'teacher'
        when e.can_lead or e.job_title='סייעת מובילה' then 'lead' else 'staff' end,'draft',p_actor_id,r.id,'החלפת יום חופשי חד־פעמית')
      returning * into added;
      insert into public.hadas_schedule_changes(week_start,shift_id,change_type,after_data,created_by)
        values(wk,added.id,'create',to_jsonb(added),p_actor_id);
      replacements:=replacements||jsonb_build_array(to_jsonb(added));
      exit;
    end loop;
    if exists(select from unnest(r.available_fixed_day_weekdays) x where wk+x not between r.request_date and last_day)
      and not exists(select from public.hadas_shifts where exchange_request_id=r.id and shift_date between wk and wk+5)
      then raise exception '%',coalesce(conflict_message,'היום החלופי אינו יום חופשי קבוע זמין. יש לבדוק את התאריך וההיעדרויות'); end if;
  end loop;
  if replacements='[]'::jsonb then raise exception 'לא נמצא יום חלופי פנוי באותו שבוע. יש לבדוק את ימי העבודה, השעות והחופשות'; end if;
  update public.hadas_requests set status='approved',manager_note=p_note where id=r.id;
  perform public.hadas_apply_approved_request(r.id,p_actor_id);
  update public.hadas_requests q set application_snapshot=coalesce(q.application_snapshot,'{}')||jsonb_build_object('exchange_shifts',replacements)
    where q.id=r.id returning to_jsonb(q) into saved;
  return saved;
end $fn$;
revoke all on function public.hadas_exchange_day_off(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.hadas_exchange_day_off(uuid,uuid,text) to service_role;

create or replace function public.hadas_undo_exchange() returns trigger
language plpgsql set search_path=pg_catalog,public as $fn$
declare item jsonb; current_row public.hadas_shifts%rowtype;
begin
  for item in select value from jsonb_array_elements(old.application_snapshot->'exchange_shifts') loop
    select * into current_row from public.hadas_shifts where id=(item->>'id')::uuid and exchange_request_id=old.id for update;
    if item->>'preexisting'='true' then
      -- Cancellation must not remove a shift that predates the request.
      update public.hadas_shifts set exchange_request_id=null where id=(item->>'id')::uuid and exchange_request_id=old.id;
      continue;
    end if;
    if not found or (to_jsonb(current_row)-'status'-'updated_at') is distinct from (item-'status'-'updated_at')
      or exists(select from public.hadas_requests where id<>old.id and current_row.id in (shift_id,target_shift_id) and status in ('pending','approved','applied'))
      or exists(select from public.hadas_attendance where shift_id=current_row.id)
      or exists(select from public.hadas_daily_operations where shift_id=current_row.id)
      then raise exception 'השיבוץ החלופי השתנה או דווח. יש לבדוק אותו לפני ביטול'; end if;
    insert into public.hadas_schedule_changes(week_start,shift_id,change_type,before_data,created_by)
      values(current_row.shift_date-extract(dow from current_row.shift_date)::int,current_row.id,'delete',to_jsonb(current_row),coalesce(old.cancellation_decided_by,old.decided_by));
    delete from public.hadas_shifts where id=current_row.id;
  end loop;
  return old;
end $fn$;
