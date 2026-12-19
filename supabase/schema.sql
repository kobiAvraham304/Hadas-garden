-- מערכת ניהול שיבוצים מעון הדס — גרסה 0.35.0 (סכמת נתונים 0.35.0)
-- אין שימוש ב-Supabase Auth. ההתחברות מתבצעת בשרת Vercel באמצעות טלפון + סיסמה מוצפנת.
-- התקנה נקייה ויציבה לגרסת ההקמה הראשונית.
-- הקובץ מוחק ומקים מחדש רק אובייקטים שמתחילים ב-hadas_.
-- הוא אינו נוגע בטבלאות או בנתונים של מערכת אופקים או של פרויקטים אחרים.

-- הסרה בטוחה מה-publication לפני מחיקת טבלת האותות.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='hadas_realtime_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.hadas_realtime_events;
  END IF;
END $$;


-- ניקוי התקנות חלקיות או גרסאות קודמות של מערכת הדס בלבד.
DROP TABLE IF EXISTS
  public.hadas_library_comments,
  public.hadas_library_bookmarks,
  public.hadas_library_reactions,
  public.hadas_library_files,
  public.hadas_library_items,
  public.hadas_feedback,
  public.hadas_notifications,
  public.hadas_announcement_recipients,
  public.hadas_announcement_reads,
  public.hadas_task_assignees,
  public.hadas_attendance,
  public.hadas_daily_operations,
  public.hadas_schedule_acknowledgements,
  public.hadas_schedule_changes,
  public.hadas_schedule_publications,
  public.hadas_request_messages,
  public.hadas_requests,
  public.hadas_shifts,
  public.hadas_employee_weekly_patterns,
  public.hadas_employee_class_constraints,
  public.hadas_employee_private,
  public.hadas_sessions,
  public.hadas_login_security,
  public.hadas_users,
  public.hadas_documents,
  public.hadas_calendar_events,
  public.hadas_tasks,
  public.hadas_announcements,
  public.hadas_realtime_events,
  public.hadas_audit_log,
  public.hadas_app_settings,
  public.hadas_app_meta,
  public.hadas_employees,
  public.hadas_profiles,
  public.hadas_classes
CASCADE;

DROP FUNCTION IF EXISTS public.hadas_get_session_context(text) CASCADE;
DROP FUNCTION IF EXISTS public.hadas_apply_automatic_schedule(date,date[],jsonb,uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.hadas_apply_approved_request(uuid,uuid) CASCADE;
DROP FUNCTION IF EXISTS public.hadas_apply_shift_swap(uuid,uuid) CASCADE;
DROP FUNCTION IF EXISTS public.hadas_emit_realtime_event() CASCADE;
DROP FUNCTION IF EXISTS public.hadas_prevent_shift_overlap() CASCADE;
DROP FUNCTION IF EXISTS public.hadas_set_updated_at() CASCADE;
DROP FUNCTION IF EXISTS public.hadas_audit_changes() CASCADE;
DROP FUNCTION IF EXISTS public.hadas_is_active_user() CASCADE;
DROP FUNCTION IF EXISTS public.hadas_is_manager() CASCADE;

create table if not exists public.hadas_app_meta (
  id integer primary key default 1 check (id = 1),
  schema_version text not null,
  app_version text not null,
  installed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.hadas_app_meta(id, schema_version, app_version)
values (1, '0.35.0', '0.35.0')
on conflict (id) do update set schema_version=excluded.schema_version, app_version=excluded.app_version, updated_at=now();

create table if not exists public.hadas_classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hadas_employees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  contact_phone text,
  job_title text not null default 'סייעת/ סייע',
  primary_class_id uuid references public.hadas_classes(id) on delete set null,
  can_lead boolean not null default false,
  weekly_hours numeric(5,2),
  max_weekly_hours numeric(5,2) check (max_weekly_hours is null or (max_weekly_hours >= 0 and max_weekly_hours <= 80)),
  max_work_days_per_week smallint check (max_work_days_per_week is null or max_work_days_per_week between 1 and 6),
  employment_percent numeric(5,2),
  assignment_mode text not null default 'fixed' check (assignment_mode in ('fixed','rotation','substitute','no_schedule')),
  is_schedulable boolean not null default true,
  default_start time not null default '07:30',
  default_end time not null default '15:30',
  fixed_day_off smallint check (fixed_day_off between 0 and 6),
  active boolean not null default true,
  started_at date,
  ended_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.hadas_employees add column if not exists contact_phone text;
alter table public.hadas_employees add column if not exists max_weekly_hours numeric(5,2);
alter table public.hadas_employees add column if not exists max_work_days_per_week smallint;
alter table public.hadas_employees add column if not exists employment_percent numeric(5,2);
alter table public.hadas_employees add column if not exists assignment_mode text not null default 'fixed';
alter table public.hadas_employees add column if not exists is_schedulable boolean not null default true;
alter table public.hadas_employees add column if not exists started_at date;
alter table public.hadas_employees add column if not exists ended_at date;

create table if not exists public.hadas_users (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null unique references public.hadas_employees(id) on delete cascade,
  phone text not null unique,
  password_hash text not null,
  role text not null default 'employee' check (role in ('admin','scheduler','employee')),
  active boolean not null default true,
  must_change_password boolean not null default true,
  password_changed_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hadas_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.hadas_users(id) on delete cascade,
  token_hash text not null unique,
  csrf_token text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  user_agent text,
  ip_hash text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists hadas_sessions_user_idx on public.hadas_sessions(user_id);
create index if not exists hadas_sessions_expiry_idx on public.hadas_sessions(expires_at) where revoked_at is null;

create table if not exists public.hadas_login_security (
  security_key text primary key,
  failed_count integer not null default 0,
  last_failed_at timestamptz,
  blocked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.hadas_employee_weekly_patterns (
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  day_type text not null check (day_type in ('work','day_off','as_needed')),
  start_time time,
  end_time time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (employee_id, weekday),
  check (
    (day_type in ('day_off','as_needed') and start_time is null and end_time is null)
    or
    (day_type = 'work' and start_time is not null and end_time is not null and end_time > start_time)
  )
);
create index if not exists hadas_weekly_patterns_weekday_idx on public.hadas_employee_weekly_patterns(weekday, day_type);
alter table public.hadas_employee_weekly_patterns drop constraint if exists hadas_employee_weekly_patterns_day_type_check;
alter table public.hadas_employee_weekly_patterns add constraint hadas_employee_weekly_patterns_day_type_check check (day_type in ('work','day_off','as_needed'));

create table if not exists public.hadas_employee_class_constraints (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  class_id uuid not null references public.hadas_classes(id) on delete cascade,
  constraint_type text not null check (constraint_type in ('preferred','avoid','forbidden')),
  priority_rank smallint check (priority_rank is null or priority_rank between 1 and 20),
  valid_from date,
  valid_to date,
  reason text,
  created_by uuid references public.hadas_employees(id) on delete set null,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);
create index if not exists hadas_constraints_employee_idx on public.hadas_employee_class_constraints(employee_id);

create table if not exists public.hadas_employee_private (
  employee_id uuid primary key references public.hadas_employees(id) on delete cascade,
  admin_notes text,
  updated_at timestamptz not null default now()
);

create table if not exists public.hadas_shifts (
  id uuid primary key default gen_random_uuid(),
  shift_date date not null,
  class_id uuid not null references public.hadas_classes(id) on delete restrict,
  employee_id uuid not null references public.hadas_employees(id) on delete restrict,
  start_time time not null default '07:30',
  end_time time not null default '15:30',
  shift_role text not null default 'staff' check (shift_role in ('teacher','lead','staff','replacement')),
  status text not null default 'draft' check (status in ('draft','published')),
  public_note text,
  rule_override boolean not null default false,
  rule_override_note text,
  created_by uuid references public.hadas_employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists hadas_shifts_date_idx on public.hadas_shifts(shift_date);
create index if not exists hadas_shifts_employee_date_idx on public.hadas_shifts(employee_id, shift_date);
create index if not exists hadas_shifts_class_date_idx on public.hadas_shifts(class_id, shift_date);


create table if not exists public.hadas_schedule_publications (
  week_start date primary key,
  revision integer not null default 0,
  published_at timestamptz,
  published_by uuid references public.hadas_employees(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.hadas_schedule_changes (
  id bigserial primary key,
  week_start date not null,
  shift_id uuid,
  change_type text not null check (change_type in ('create','update','delete','copy')),
  before_data jsonb,
  after_data jsonb,
  created_by uuid references public.hadas_employees(id) on delete set null,
  published_revision integer,
  created_at timestamptz not null default now()
);
create index if not exists hadas_schedule_changes_week_idx on public.hadas_schedule_changes(week_start, published_revision, created_at);

create table if not exists public.hadas_attendance (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null unique references public.hadas_shifts(id) on delete cascade,
  employee_id uuid not null references public.hadas_employees(id) on delete restrict,
  attendance_date date not null,
  actual_start time,
  actual_end time,
  status text not null default 'scheduled' check (status in ('scheduled','present','late','left_early','absent','sick','replacement')),
  note text,
  updated_by uuid references public.hadas_employees(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (actual_end is null or actual_start is null or actual_end > actual_start)
);

create index if not exists hadas_attendance_date_status_idx on public.hadas_attendance(attendance_date,status,employee_id);

create table if not exists public.hadas_daily_operations (
  id uuid primary key default gen_random_uuid(),
  operation_date date not null,
  shift_id uuid references public.hadas_shifts(id) on delete set null,
  employee_id uuid not null references public.hadas_employees(id) on delete restrict,
  class_id uuid not null references public.hadas_classes(id) on delete restrict,
  operation_type text not null check (operation_type in ('sick','absent','late','early_release','other')),
  source text not null default 'manual' check (source in ('manual','attendance')),
  start_time time,
  end_time time,
  note text,
  replacement_employee_id uuid references public.hadas_employees(id) on delete set null,
  replacement_from_class_id uuid references public.hadas_classes(id) on delete set null,
  replacement_type text check (replacement_type is null or replacement_type in ('replacement','transfer')),
  replacement_start time,
  replacement_end time,
  status text not null default 'open' check (status in ('open','resolved')),
  created_by uuid references public.hadas_employees(id) on delete set null,
  resolved_by uuid references public.hadas_employees(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hadas_daily_operations_date_idx on public.hadas_daily_operations(operation_date,class_id,status);
create unique index if not exists hadas_daily_operations_shift_unique on public.hadas_daily_operations(shift_id,operation_date) where shift_id is not null;
create index if not exists hadas_daily_operations_employee_idx on public.hadas_daily_operations(employee_id,operation_date);
create index if not exists hadas_daily_operations_source_idx on public.hadas_daily_operations(operation_date,source,status);

create table if not exists public.hadas_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.hadas_employees(id) on delete cascade,
  request_type text not null check (request_type in ('leave','day_off','late_start','early_finish','sick','swap')),
  request_date date not null,
  request_end_date date,
  requested_start time,
  requested_end time,
  shift_id uuid references public.hadas_shifts(id) on delete set null,
  target_employee_id uuid references public.hadas_employees(id) on delete set null,
  target_shift_id uuid references public.hadas_shifts(id) on delete set null,
  target_approved boolean not null default false,
  reason text,
  attachment_path text,
  attachment_name text,
  allow_schedule_on_day_off boolean not null default false,
  application_snapshot jsonb,
  available_fixed_day_weekdays integer[],
  preferred_fixed_day_weekday integer,
  cancellation_decided_by uuid,
  available_fixed_day_weekday smallint check (available_fixed_day_weekday is null or available_fixed_day_weekday between 0 and 5),
  attachment_type text,
  attachment_size integer,
  status text not null default 'pending' check (status in ('pending','approved','rejected','applied','cancelled')),
  manager_note text,
  created_by uuid references public.hadas_employees(id) on delete set null,
  submitted_by_manager boolean not null default false,
  decided_by uuid references public.hadas_employees(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (request_end_date is null or request_end_date >= request_date)
);
create table if not exists public.hadas_request_messages (
  id bigserial primary key,
  request_id uuid not null references public.hadas_requests(id) on delete cascade,
  author_id uuid not null references public.hadas_employees(id) on delete restrict,
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists hadas_request_messages_request_idx on public.hadas_request_messages(request_id,created_at);
create index if not exists hadas_request_messages_author_idx on public.hadas_request_messages(author_id);

create index if not exists hadas_requests_date_idx on public.hadas_requests(request_date);


create table if not exists public.hadas_notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  notification_type text not null default 'info',
  title text not null,
  message text,
  entity_type text,
  entity_id text,
  action_required boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hadas_notifications_employee_idx on public.hadas_notifications(employee_id, read_at, created_at desc);

create table if not exists public.hadas_schedule_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  week_start date not null,
  acknowledged_at timestamptz not null default now(),
  unique(employee_id, week_start)
);

create table if not exists public.hadas_app_settings (
  id integer primary key default 1 check (id = 1),
  opening_time time not null default '07:30',
  closing_time time not null default '15:30',
  friday_closing_time time not null default '12:00',
  morning_end_time time not null default '08:15',
  morning_required_staff integer not null default 4 check (morning_required_staff between 1 and 10),
  required_staff integer not null default 4 check (required_staff > 0),
  closing_required_staff integer not null default 3 check (closing_required_staff > 0),
  closing_window_minutes integer not null default 30 check (closing_window_minutes between 15 and 180),
  validation_slot_minutes integer not null default 30 check (validation_slot_minutes in (15,30,60)),
  require_leader boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.hadas_app_settings add column if not exists closing_window_minutes integer not null default 30;
alter table public.hadas_app_settings add column if not exists validation_slot_minutes integer not null default 30;
alter table public.hadas_app_settings add column if not exists friday_closing_time time not null default '12:00';
alter table public.hadas_app_settings add column if not exists morning_end_time time not null default '08:15';
alter table public.hadas_app_settings add column if not exists morning_required_staff integer not null default 4;
alter table public.hadas_app_settings add column if not exists require_leader boolean not null default true;
insert into public.hadas_app_settings(id) values (1) on conflict (id) do nothing;

create table if not exists public.hadas_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  announcement_type text not null default 'info' check (announcement_type in ('info','important','urgent')),
  audience_type text not null default 'all' check (audience_type in ('all','class','employees')),
  class_id uuid references public.hadas_classes(id) on delete set null,
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  active boolean not null default true,
  is_pinned boolean not null default false,
  requires_acknowledgement boolean not null default true,
  created_by uuid references public.hadas_employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hadas_announcements_pinned_idx on public.hadas_announcements(is_pinned desc, published_at desc) where active = true;
create table if not exists public.hadas_announcement_recipients (
  announcement_id uuid not null references public.hadas_announcements(id) on delete cascade,
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  primary key (announcement_id, employee_id)
);
create index if not exists hadas_announcement_recipients_employee_idx on public.hadas_announcement_recipients(employee_id);

create table if not exists public.hadas_announcement_reads (
  announcement_id uuid not null references public.hadas_announcements(id) on delete cascade,
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (announcement_id, employee_id)
);

create table if not exists public.hadas_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  due_at timestamptz,
  valid_from date,
  valid_to date,
  priority text not null default 'normal' check (priority in ('normal','important','urgent')),
  target_type text not null default 'all' check (target_type in ('all','class','employee','employees')),
  target_id uuid,
  active boolean not null default true,
  is_pinned boolean not null default false,
  created_by uuid references public.hadas_employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);
create index if not exists hadas_tasks_pinned_idx on public.hadas_tasks(is_pinned desc, created_at desc) where active = true;
create table if not exists public.hadas_task_assignees (
  task_id uuid not null references public.hadas_tasks(id) on delete cascade,
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','done')),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (task_id, employee_id)
);

create table if not exists public.hadas_calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_type text not null default 'other' check (event_type in ('holiday','meeting','training','birthday','activity','other')),
  event_date date not null,
  is_general_day_off boolean not null default false,
  start_time time,
  end_time time,
  visibility text not null default 'all' check (visibility in ('all','managers','class','private')),
  class_id uuid references public.hadas_classes(id) on delete set null,
  created_by uuid references public.hadas_employees(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time is null or start_time is null or end_time > start_time)
);
create index if not exists hadas_calendar_date_idx on public.hadas_calendar_events(event_date);


create table if not exists public.hadas_audit_log (
  id bigserial primary key,
  actor_employee_id uuid references public.hadas_employees(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  details jsonb,
  created_at timestamptz not null default now()
);

-- טבלה ציבורית שמכילה רק אות רענון ללא מידע רגיש.
create table if not exists public.hadas_realtime_events (
  id bigserial primary key,
  topic text not null default 'refresh',
  created_at timestamptz not null default now()
);

insert into public.hadas_classes(name, slug, sort_order) values
  ('סיני', 'sinai', 1),
  ('אודם', 'odem', 2),
  ('גלבוע', 'gilboa', 3)
on conflict (slug) do update set name=excluded.name, sort_order=excluded.sort_order, active=true;


-- התאמת תפקידים וסוגי שיוך לגרסה 0.11.0.
update public.hadas_employees set job_title='סייעת/ סייע' where job_title in ('סייעת','סייע','אשת צוות');
update public.hadas_employees set assignment_mode='no_schedule',is_schedulable=false,primary_class_id=null,can_lead=false where job_title in ('מנהלת מעון','מזכירה','אחות');

-- שני החשבונות הראשוניים נוצרים אוטומטית בהרצת ה-SQL.
-- אין עמוד setup, אין קוד הקמה ואין צורך ליצור משתמשים ידנית.
DO $$
DECLARE
  v_employee_id uuid;
  v_user_id uuid;
  v_odem_id uuid;
  v_initial_hash text := 'scrypt$16384$8$1$SGFkYXMyMDI2SW5pdGlhbA$9_BjY3gQuFn5SOEmFzZXXtxQyRLB5pzc8DGoXUZi0YY';
BEGIN
  SELECT id INTO v_odem_id FROM public.hadas_classes WHERE slug='odem';

  -- אילנית זאדייב — מנהלת המעון
  SELECT id INTO v_employee_id
  FROM public.hadas_employees
  WHERE contact_phone='+972544594513'
  ORDER BY created_at ASC LIMIT 1;
  IF v_employee_id IS NULL THEN
    INSERT INTO public.hadas_employees(full_name,contact_phone,job_title,can_lead,active,assignment_mode,is_schedulable,primary_class_id)
    VALUES('אילנית זאדייב','+972544594513','מנהלת מעון',false,true,'no_schedule',false,null)
    RETURNING id INTO v_employee_id;
  ELSE
    UPDATE public.hadas_employees
    SET full_name='אילנית זאדייב', contact_phone='+972544594513', job_title='מנהלת מעון', can_lead=false, assignment_mode='no_schedule', is_schedulable=false, primary_class_id=null, active=true, ended_at=null
    WHERE id=v_employee_id;
  END IF;

  SELECT id INTO v_user_id FROM public.hadas_users
  WHERE phone='+972544594513' OR employee_id=v_employee_id
  ORDER BY CASE WHEN phone='+972544594513' THEN 0 ELSE 1 END, created_at ASC LIMIT 1;
  IF v_user_id IS NULL THEN
    INSERT INTO public.hadas_users(employee_id,phone,password_hash,role,active,must_change_password)
    VALUES(v_employee_id,'+972544594513',v_initial_hash,'admin',true,true);
  ELSE
    UPDATE public.hadas_users
    SET employee_id=v_employee_id, phone='+972544594513', role='admin', active=true
    WHERE id=v_user_id;
  END IF;

  -- לינור אברהם — גננת ואחראית שיבוץ
  v_employee_id := NULL;
  v_user_id := NULL;
  SELECT id INTO v_employee_id
  FROM public.hadas_employees
  WHERE contact_phone='+972542521780'
  ORDER BY created_at ASC LIMIT 1;
  IF v_employee_id IS NULL THEN
    INSERT INTO public.hadas_employees(full_name,contact_phone,job_title,primary_class_id,can_lead,active)
    VALUES('לינור אברהם','+972542521780','גננת',v_odem_id,true,true)
    RETURNING id INTO v_employee_id;
  ELSE
    UPDATE public.hadas_employees
    SET full_name='לינור אברהם', contact_phone='+972542521780', job_title='גננת',
        primary_class_id=coalesce(primary_class_id,v_odem_id), can_lead=true, active=true, ended_at=null
    WHERE id=v_employee_id;
  END IF;

  SELECT id INTO v_user_id FROM public.hadas_users
  WHERE phone='+972542521780' OR employee_id=v_employee_id
  ORDER BY CASE WHEN phone='+972542521780' THEN 0 ELSE 1 END, created_at ASC LIMIT 1;
  IF v_user_id IS NULL THEN
    INSERT INTO public.hadas_users(employee_id,phone,password_hash,role,active,must_change_password)
    VALUES(v_employee_id,'+972542521780',v_initial_hash,'scheduler',true,true);
  ELSE
    UPDATE public.hadas_users
    SET employee_id=v_employee_id, phone='+972542521780', role='scheduler', active=true
    WHERE id=v_user_id;
  END IF;
END $$;

-- גרסה 0.24.0 — החלת השיבוץ האוטומטי כעסקה אחת, עם נעילה לשבוע
-- והגנה על ימים שכבר כוללים נוכחות או תפעול יומי.
create or replace function public.hadas_apply_automatic_schedule(
  p_week_start date,
  p_selected_dates date[],
  p_rows jsonb,
  p_actor_id uuid,
  p_mode text
)
returns jsonb
language plpgsql
security invoker
set search_path=pg_catalog,public
as $$
declare
  v_result jsonb;
begin
  if p_mode not in ('rebuild','fill') then raise exception 'מצב השיבוץ האוטומטי אינו תקין'; end if;
  if p_week_start is null or extract(dow from p_week_start)::integer <> 0 then raise exception 'תאריך תחילת השבוע אינו תקין'; end if;
  if p_selected_dates is null or cardinality(p_selected_dates) < 1 or cardinality(p_selected_dates) > 6 then raise exception 'יש לבחור בין יום אחד לשישה ימים'; end if;
  if cardinality(p_selected_dates) <> (select count(distinct selected_date) from unnest(p_selected_dates) as selected_date) then raise exception 'רשימת הימים כוללת כפילויות'; end if;
  if exists (select 1 from unnest(p_selected_dates) as selected_date where selected_date is null or selected_date < p_week_start or selected_date > p_week_start + 5) then raise exception 'נבחר תאריך שאינו שייך לשבוע'; end if;
  if p_actor_id is null or not exists (select 1 from public.hadas_employees where id=p_actor_id and active) then raise exception 'המשתמש המבצע אינו פעיל'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows)=0 then raise exception 'לא התקבלו שיבוצים להחלה'; end if;

  perform pg_advisory_xact_lock(hashtextextended('hadas-auto-schedule:' || p_week_start::text,0));
  if exists (select 1 from jsonb_to_recordset(p_rows) as candidate(shift_date date) where candidate.shift_date is null or not (candidate.shift_date=any(p_selected_dates))) then raise exception 'התקבל שיבוץ מחוץ לימים שנבחרו'; end if;
  if p_mode='rebuild' and exists (select 1 from public.hadas_attendance attendance join public.hadas_shifts shift on shift.id=attendance.shift_id where shift.shift_date=any(p_selected_dates)) then raise exception 'לא ניתן לבנות מחדש יום שכבר כולל דיווחי נוכחות; ניתן להשתמש במילוי חוסרים'; end if;
  if p_mode='rebuild' and exists (select 1 from public.hadas_daily_operations operation join public.hadas_shifts shift on shift.id=operation.shift_id where shift.shift_date=any(p_selected_dates)) then raise exception 'לא ניתן לבנות מחדש יום שכבר כולל דיווח תפעולי; ניתן להשתמש במילוי חוסרים'; end if;
  if p_mode='rebuild' and exists (select 1 from public.hadas_requests request join public.hadas_shifts shift on shift.id in (request.shift_id,request.target_shift_id) where shift.shift_date=any(p_selected_dates) and request.status in ('pending','approved')) then raise exception 'לא ניתן לבנות מחדש יום שמקושר לבקשה פתוחה; יש לטפל בבקשה או להשתמש במילוי חוסרים'; end if;

  if p_mode='rebuild' then
    with deleted as (delete from public.hadas_shifts where shift_date=any(p_selected_dates) returning *)
    insert into public.hadas_schedule_changes(week_start,shift_id,change_type,before_data,after_data,created_by)
    select p_week_start,id,'delete',to_jsonb(deleted),null,p_actor_id from deleted;
  end if;

  with source_rows as (
    select * from jsonb_to_recordset(p_rows) as row_data(shift_date date,class_id uuid,employee_id uuid,start_time time,end_time time,shift_role text,public_note text,rule_override boolean,rule_override_note text)
  ), inserted as (
    insert into public.hadas_shifts(shift_date,class_id,employee_id,start_time,end_time,shift_role,status,public_note,rule_override,rule_override_note,created_by)
    select shift_date,class_id,employee_id,start_time,end_time,shift_role,'draft',nullif(btrim(public_note),''),coalesce(rule_override,false),nullif(btrim(rule_override_note),''),p_actor_id from source_rows
    returning *
  ), logged as (
    insert into public.hadas_schedule_changes(week_start,shift_id,change_type,before_data,after_data,created_by)
    select p_week_start,id,'create',null,to_jsonb(inserted),p_actor_id from inserted returning id
  )
  select jsonb_build_object('count',count(*),'inserted',coalesce(jsonb_agg(to_jsonb(inserted) order by shift_date,start_time,employee_id),'[]'::jsonb)) into v_result from inserted;

  insert into public.hadas_audit_log(actor_employee_id,action,entity_type,entity_id,details)
  values(p_actor_id,'automatic_schedule','schedule',p_week_start::text,jsonb_build_object('mode',p_mode,'selected_dates',to_jsonb(p_selected_dates),'generated',coalesce((v_result->>'count')::integer,0)));
  return coalesce(v_result,jsonb_build_object('count',0,'inserted','[]'::jsonb));
end;
$$;
revoke all on function public.hadas_apply_automatic_schedule(date,date[],jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.hadas_apply_automatic_schedule(date,date[],jsonb,uuid,text) to service_role;


create table if not exists public.hadas_feedback (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  topic text not null check (topic in ('שיבוצים','בקשות','תפעול יומי','עובדים','הודעות ומשימות','לוח שנה','תקלה/באג','שיפור/רעיון','אחר')),
  content text not null check (char_length(content) between 3 and 4000),
  status text not null default 'open' check (status in ('open','replied','closed')),
  response_text text,
  responded_by uuid references public.hadas_employees(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hadas_feedback_employee_idx on public.hadas_feedback(employee_id, created_at desc);
create index if not exists hadas_feedback_status_idx on public.hadas_feedback(status, created_at desc);
create index if not exists hadas_feedback_responded_by_idx on public.hadas_feedback(responded_by) where responded_by is not null;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('hadas-sick-certificates','hadas-sick-certificates',false,3145728,array['application/pdf','image/jpeg','image/png','image/webp']::text[])
on conflict (id) do update set public=false, file_size_limit=excluded.file_size_limit, allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.hadas_set_updated_at()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin new.updated_at = now(); return new; end;
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'hadas_app_meta','hadas_classes','hadas_employees','hadas_users','hadas_employee_private','hadas_employee_weekly_patterns','hadas_shifts',
    'hadas_schedule_publications','hadas_requests','hadas_announcements','hadas_tasks','hadas_task_assignees','hadas_calendar_events','hadas_app_settings','hadas_feedback'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS %I_updated_at ON public.%I', t, t);
      EXECUTE format('CREATE TRIGGER %I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.hadas_set_updated_at()', t, t);
    END IF;
  END LOOP;
END $$;

create or replace function public.hadas_prevent_shift_overlap()
returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
  if current_setting('app.swap_mode', true) = 'on' then return new; end if;
  if exists (
    select 1 from public.hadas_shifts s
    where s.employee_id = new.employee_id
      and s.shift_date = new.shift_date
      and s.id <> new.id
      and new.start_time < s.end_time
      and new.end_time > s.start_time
  ) then
    raise exception 'העובד כבר משובץ בשעות חופפות';
  end if;
  return new;
end;
$$;
drop trigger if exists hadas_shifts_prevent_overlap on public.hadas_shifts;
create trigger hadas_shifts_prevent_overlap before insert or update on public.hadas_shifts
for each row execute function public.hadas_prevent_shift_overlap();

create or replace function public.hadas_apply_approved_request(p_request_id uuid, p_actor_id uuid)
returns void language plpgsql security definer set search_path=public as $$
declare
  r public.hadas_requests%rowtype;
  first_shift public.hadas_shifts%rowtype;
  first_after public.hadas_shifts%rowtype;
  affected_shift public.hadas_shifts%rowtype;
  v_end_date date;
  v_week_start date;
  original_rows jsonb:='[]';
begin
  select * into r from public.hadas_requests where id=p_request_id for update;
  if not found then raise exception 'הבקשה לא נמצאה'; end if;
  if r.status <> 'approved' then raise exception 'יש לאשר את הבקשה לפני הזרמתה'; end if;
  v_end_date := coalesce(r.request_end_date, r.request_date);

  if r.request_type in ('leave','day_off','sick') then
    for affected_shift in
      select * from public.hadas_shifts
      where employee_id=r.requester_id
        and shift_date between r.request_date and v_end_date
      for update
    loop
      insert into public.hadas_schedule_changes(
        week_start, shift_id, change_type, before_data, after_data, created_by
      ) values (
        affected_shift.shift_date - extract(dow from affected_shift.shift_date)::integer,
        affected_shift.id,
        'delete',
        to_jsonb(affected_shift),
        null,
        p_actor_id
      );
      original_rows:=original_rows||jsonb_build_array(to_jsonb(affected_shift));
      delete from public.hadas_shifts where id=affected_shift.id;
    end loop;

  elsif r.request_type in ('late_start','early_finish') then
    if r.shift_id is null then raise exception 'לא נבחר שיבוץ לעדכון'; end if;
    select * into first_shift from public.hadas_shifts where id=r.shift_id for update;
    if not found or first_shift.employee_id <> r.requester_id then
      raise exception 'השיבוץ השתנה או נמחק מאז הגשת הבקשה';
    end if;

    if r.request_type='late_start' then
      if r.requested_start is null or r.requested_start <= first_shift.start_time or r.requested_start >= first_shift.end_time then
        raise exception 'שעת ההתחלה המבוקשת אינה מתאימה עוד לשיבוץ';
      end if;
      update public.hadas_shifts
      set start_time=r.requested_start, status='draft'
      where id=first_shift.id returning * into first_after;
    else
      if r.requested_end is null or r.requested_end >= first_shift.end_time or r.requested_end <= first_shift.start_time then
        raise exception 'שעת הסיום המבוקשת אינה מתאימה עוד לשיבוץ';
      end if;
      update public.hadas_shifts
      set end_time=r.requested_end, status='draft'
      where id=first_shift.id returning * into first_after;
    end if;

    insert into public.hadas_schedule_changes(
      week_start, shift_id, change_type, before_data, after_data, created_by
    ) values (
      first_shift.shift_date - extract(dow from first_shift.shift_date)::integer,
      first_shift.id,
      'update',
      to_jsonb(first_shift),
      to_jsonb(first_after),
      p_actor_id
    );

  elsif r.request_type='swap' then
    if r.target_approved is not true then raise exception 'העובד שנבחר עדיין לא אישר את ההחלפה'; end if;
    if r.target_employee_id is null or r.target_employee_id=r.requester_id then
      raise exception 'פרטי ההחלפה אינם תקינים';
    end if;
    if not exists (
      select 1 from public.hadas_employees e
      where e.id=r.target_employee_id and e.active=true and e.is_schedulable=true
    ) then raise exception 'העובד שנבחר אינו זמין לשיבוץ'; end if;
    if exists (
      select 1 from public.hadas_shifts s
      where s.employee_id=r.target_employee_id and s.shift_date=r.request_date
    ) then raise exception 'העובד שנבחר כבר משובץ ביום זה'; end if;
    if not (
      exists (
        select 1 from public.hadas_employee_weekly_patterns p
        where p.employee_id=r.target_employee_id
          and p.weekday=extract(dow from r.request_date)::integer
          and p.day_type='day_off'
      )
      or exists (
        select 1 from public.hadas_requests q
        where q.requester_id=r.target_employee_id
          and q.request_type='day_off'
          and q.status in ('approved','applied')
          and r.request_date between q.request_date and coalesce(q.request_end_date,q.request_date)
      )
      or exists (
        select 1 from public.hadas_employees e
        where e.id=r.target_employee_id
          and e.fixed_day_off=extract(dow from r.request_date)::integer
          and not exists (
            select 1 from public.hadas_employee_weekly_patterns p2
            where p2.employee_id=e.id and p2.weekday=extract(dow from r.request_date)::integer
          )
      )
    ) then raise exception 'ניתן לבחור להחלפה רק עובד שנמצא ביום חופשי'; end if;
    if not exists (
      select 1 from public.hadas_shifts s
      where s.employee_id=r.requester_id and s.shift_date=r.request_date
    ) then raise exception 'למבקש אין שיבוץ ביום שנבחר'; end if;

    for affected_shift in
      select * from public.hadas_shifts
      where employee_id=r.requester_id and shift_date=r.request_date
      order by start_time
      for update
    loop
      if exists (
        select 1 from public.hadas_employee_class_constraints c
        where c.employee_id=r.target_employee_id and c.class_id=affected_shift.class_id
          and c.constraint_type='forbidden'
          and (c.valid_from is null or c.valid_from <= affected_shift.shift_date)
          and (c.valid_to is null or c.valid_to >= affected_shift.shift_date)
      ) then raise exception 'ההחלפה מפרה אילוץ כיתה של העובד שנבחר'; end if;

      perform set_config('app.swap_mode','on',true);
      update public.hadas_shifts
      set employee_id=r.target_employee_id, status='draft'
      where id=affected_shift.id
      returning * into first_after;

      v_week_start := affected_shift.shift_date - extract(dow from affected_shift.shift_date)::integer;
      insert into public.hadas_schedule_changes(
        week_start, shift_id, change_type, before_data, after_data, created_by
      ) values (
        v_week_start, affected_shift.id, 'update',
        to_jsonb(affected_shift), to_jsonb(first_after), p_actor_id
      );
    end loop;

  else
    raise exception 'סוג הבקשה אינו נתמך להזרמה';
  end if;

  update public.hadas_requests
  set status='applied', decided_by=p_actor_id, decided_at=now(), updated_at=now(),
      application_snapshot=jsonb_build_object('before_shifts',original_rows,'after_shifts','[]'::jsonb)
  where id=p_request_id;
end;
$$;
revoke all on function public.hadas_apply_approved_request(uuid,uuid) from public, anon, authenticated;
grant execute on function public.hadas_apply_approved_request(uuid,uuid) to service_role;

-- תאימות לאחור לגרסאות קוד ישנות שעדיין קוראות לפונקציית ההחלפה הייעודית.
create or replace function public.hadas_apply_shift_swap(p_request_id uuid, p_actor_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform public.hadas_apply_approved_request(p_request_id,p_actor_id);
end;
$$;
revoke all on function public.hadas_apply_shift_swap(uuid,uuid) from public, anon, authenticated;
grant execute on function public.hadas_apply_shift_swap(uuid,uuid) to service_role;


create or replace function public.hadas_emit_realtime_event()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  insert into public.hadas_realtime_events(topic) values (tg_table_name);
  if (select count(*) from public.hadas_realtime_events) > 2000 then
    delete from public.hadas_realtime_events
    where id in (select id from public.hadas_realtime_events order by id asc limit 500);
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.hadas_set_updated_at() from public, anon, authenticated;
revoke all on function public.hadas_prevent_shift_overlap() from public, anon, authenticated;
revoke all on function public.hadas_emit_realtime_event() from public, anon, authenticated;
grant execute on function public.hadas_set_updated_at() to service_role;
grant execute on function public.hadas_prevent_shift_overlap() to service_role;
grant execute on function public.hadas_emit_realtime_event() to service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'hadas_classes','hadas_employees','hadas_employee_weekly_patterns','hadas_shifts','hadas_attendance','hadas_daily_operations','hadas_requests','hadas_request_messages','hadas_notifications',
    'hadas_schedule_acknowledgements','hadas_schedule_publications','hadas_schedule_changes','hadas_announcements','hadas_announcement_recipients','hadas_announcement_reads',
    'hadas_tasks','hadas_task_assignees','hadas_calendar_events','hadas_app_settings','hadas_feedback'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_realtime ON public.%I', t, t);
    EXECUTE format('CREATE TRIGGER %I_realtime AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.hadas_emit_realtime_event()', t, t);
  END LOOP;
END $$;

-- כל המידע העסקי נעול ללקוחות. השרת בלבד משתמש ב-Secret Key ועושה הרשאות בעצמו.
DO $$
DECLARE t text; r record;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'hadas_app_meta','hadas_classes','hadas_employees','hadas_users','hadas_sessions','hadas_login_security',
    'hadas_employee_weekly_patterns','hadas_employee_class_constraints','hadas_employee_private','hadas_shifts','hadas_attendance','hadas_daily_operations',
    'hadas_requests','hadas_request_messages','hadas_notifications','hadas_schedule_acknowledgements','hadas_schedule_publications','hadas_schedule_changes','hadas_app_settings','hadas_announcements',
    'hadas_announcement_recipients','hadas_announcement_reads','hadas_tasks','hadas_task_assignees','hadas_calendar_events','hadas_feedback',
    'hadas_audit_log','hadas_realtime_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
  END LOOP;
  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname='public' AND policyname LIKE 'hadas_%' LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

grant usage on schema public to anon, authenticated, service_role;
grant select on public.hadas_realtime_events to anon, authenticated;
create policy hadas_realtime_public_read on public.hadas_realtime_events for select to anon, authenticated using (true);

-- הרשאות שרת רק לאובייקטים של מערכת הדס, בלי לגעת בטבלאות אחרות בפרויקט.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT tablename FROM pg_tables
    WHERE schemaname='public' AND left(tablename, 6) = 'hadas_'
  LOOP
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', r.tablename);
  END LOOP;

  FOR r IN
    SELECT sequence_name FROM information_schema.sequences
    WHERE sequence_schema='public' AND left(sequence_name, 6) = 'hadas_'
  LOOP
    EXECUTE format('GRANT ALL ON SEQUENCE public.%I TO service_role', r.sequence_name);
  END LOOP;
END $$;

-- Realtime מופעל רק על טבלת האות הציבורית.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='hadas_realtime_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.hadas_realtime_events;
  END IF;
END $$;

-- גרסה 0.20.0 — אינדקסים למפתחות זרים, הקטנת round-trips בהתחברות ומדיניות server-only מפורשת.
create index if not exists hadas_employees_primary_class_fk_idx on public.hadas_employees(primary_class_id);
create index if not exists hadas_shifts_created_by_fk_idx on public.hadas_shifts(created_by);
create index if not exists hadas_attendance_employee_fk_idx on public.hadas_attendance(employee_id);
create index if not exists hadas_attendance_updated_by_fk_idx on public.hadas_attendance(updated_by);
create index if not exists hadas_requests_requester_fk_idx on public.hadas_requests(requester_id);
create index if not exists hadas_requests_shift_fk_idx on public.hadas_requests(shift_id);
create index if not exists hadas_requests_target_employee_fk_idx on public.hadas_requests(target_employee_id);
create index if not exists hadas_requests_target_shift_fk_idx on public.hadas_requests(target_shift_id);
create index if not exists hadas_requests_decided_by_fk_idx on public.hadas_requests(decided_by);
create index if not exists hadas_announcements_class_fk_idx on public.hadas_announcements(class_id);
create index if not exists hadas_announcements_created_by_fk_idx on public.hadas_announcements(created_by);
create index if not exists hadas_announcement_reads_employee_fk_idx on public.hadas_announcement_reads(employee_id);
create index if not exists hadas_tasks_created_by_fk_idx on public.hadas_tasks(created_by);
create index if not exists hadas_task_assignees_employee_fk_idx on public.hadas_task_assignees(employee_id);
create index if not exists hadas_calendar_events_class_fk_idx on public.hadas_calendar_events(class_id);
create index if not exists hadas_calendar_events_created_by_fk_idx on public.hadas_calendar_events(created_by);
create index if not exists hadas_constraints_class_fk_idx on public.hadas_employee_class_constraints(class_id);
create index if not exists hadas_constraints_created_by_fk_idx on public.hadas_employee_class_constraints(created_by);
create index if not exists hadas_daily_operations_class_fk_idx on public.hadas_daily_operations(class_id);
create index if not exists hadas_daily_operations_replacement_employee_fk_idx on public.hadas_daily_operations(replacement_employee_id);
create index if not exists hadas_daily_operations_replacement_class_fk_idx on public.hadas_daily_operations(replacement_from_class_id);
create index if not exists hadas_daily_operations_created_by_fk_idx on public.hadas_daily_operations(created_by);
create index if not exists hadas_daily_operations_resolved_by_fk_idx on public.hadas_daily_operations(resolved_by);
create index if not exists hadas_schedule_changes_created_by_fk_idx on public.hadas_schedule_changes(created_by);
create index if not exists hadas_schedule_publications_published_by_fk_idx on public.hadas_schedule_publications(published_by);
create index if not exists hadas_audit_log_actor_fk_idx on public.hadas_audit_log(actor_employee_id);
create index if not exists hadas_documents_class_fk_idx on public.hadas_documents(class_id);
create index if not exists hadas_documents_created_by_fk_idx on public.hadas_documents(created_by);

create or replace function public.hadas_get_session_context(p_token_hash text)
returns table(session_data jsonb, user_data jsonb, employee_data jsonb)
language sql
security definer
set search_path=pg_catalog,public
as $$
  select to_jsonb(s), to_jsonb(u), to_jsonb(e)
  from public.hadas_sessions s
  join public.hadas_users u on u.id=s.user_id and u.active
  join public.hadas_employees e on e.id=u.employee_id and e.active
  where s.token_hash=p_token_hash and s.revoked_at is null and s.expires_at>now()
  limit 1
$$;
revoke all on function public.hadas_get_session_context(text) from public, anon, authenticated;
grant execute on function public.hadas_get_session_context(text) to service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'hadas_app_meta','hadas_classes','hadas_employees','hadas_users','hadas_sessions','hadas_login_security',
    'hadas_employee_weekly_patterns','hadas_employee_class_constraints','hadas_employee_private','hadas_shifts',
    'hadas_schedule_publications','hadas_schedule_changes','hadas_schedule_acknowledgements','hadas_attendance','hadas_daily_operations','hadas_requests','hadas_request_messages',
    'hadas_notifications','hadas_announcements','hadas_announcement_reads','hadas_announcement_recipients','hadas_tasks',
    'hadas_task_assignees','hadas_calendar_events','hadas_documents','hadas_audit_log','hadas_app_settings','hadas_feedback'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS hadas_server_only_deny ON public.%I',t);
    EXECUTE format('CREATE POLICY hadas_server_only_deny ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',t);
  END LOOP;
END $$;

-- גרסה 0.35.0 — העברת הצעת שיבוץ אטומית, ללא פגיעה בנתוני תפעול בפועל.
create or replace function public.hadas_apply_transfer_suggestion_v035(
  p_source_shift_id uuid,
  p_target_shift_id uuid,
  p_payload jsonb,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path=pg_catalog,public
as $$
declare
  v_source public.hadas_shifts%rowtype;
  v_target public.hadas_shifts%rowtype;
  v_after public.hadas_shifts%rowtype;
  v_date date := nullif(p_payload->>'shift_date','')::date;
  v_class_id uuid := nullif(p_payload->>'class_id','')::uuid;
  v_employee_id uuid := nullif(p_payload->>'employee_id','')::uuid;
  v_start time := nullif(p_payload->>'start_time','')::time;
  v_end time := nullif(p_payload->>'end_time','')::time;
  v_role text := coalesce(nullif(p_payload->>'shift_role',''),'staff');
  v_week_start date;
begin
  if p_source_shift_id is null or p_target_shift_id is null or p_source_shift_id=p_target_shift_id then
    raise exception 'HADAS_TRANSFER_SHIFT_IDS';
  end if;
  if p_actor_id is null or not exists(
    select 1 from public.hadas_employees where id=p_actor_id and active
  ) then
    raise exception 'HADAS_TRANSFER_ACTOR';
  end if;
  if v_date is null or v_class_id is null or v_employee_id is null
     or v_start is null or v_end is null or v_end<=v_start
     or v_role not in ('teacher','lead','staff','replacement') then
    raise exception 'HADAS_TRANSFER_PAYLOAD';
  end if;

  -- Same order as the regular atomic shift save: serialize by employee/date,
  -- then lock both rows in stable UUID order to avoid transfer races.
  perform pg_advisory_xact_lock(
    hashtextextended('hadas-shift:' || v_employee_id::text || ':' || v_date::text,0)
  );
  perform 1
  from public.hadas_shifts
  where id in (p_source_shift_id,p_target_shift_id)
  order by id
  for update;

  select * into v_source from public.hadas_shifts where id=p_source_shift_id;
  select * into v_target from public.hadas_shifts where id=p_target_shift_id;
  if v_source.id is null or v_target.id is null then
    raise exception 'HADAS_TRANSFER_STALE';
  end if;
  if v_source.employee_id<>v_employee_id
     or v_source.shift_date<>v_date
     or v_source.start_time<>v_start
     or v_source.end_time<>v_end
     or v_target.shift_date<>v_date
     or v_target.start_time<>v_start
     or v_target.end_time<>v_end
     or v_target.class_id<>v_class_id
     or v_source.class_id=v_class_id then
    raise exception 'HADAS_TRANSFER_STALE';
  end if;
  if not exists(
    select 1 from public.hadas_employees
    where id=v_employee_id and active and coalesce(is_schedulable,true)
  ) or not exists(
    select 1 from public.hadas_classes where id=v_class_id and active
  ) then
    raise exception 'HADAS_TRANSFER_STALE';
  end if;

  -- Planned schedule changes must never rewrite or cascade-delete actual
  -- attendance/daily-operation history.
  if exists(
    select 1 from public.hadas_attendance
    where shift_id in (p_source_shift_id,p_target_shift_id)
  ) or exists(
    select 1 from public.hadas_daily_operations
    where shift_id in (p_source_shift_id,p_target_shift_id)
  ) then
    raise exception 'HADAS_TRANSFER_OPERATIONAL_DATA';
  end if;
  if exists(
    select 1 from public.hadas_requests
    where status in ('pending','approved','applied')
      and (
        shift_id in (p_source_shift_id,p_target_shift_id)
        or target_shift_id in (p_source_shift_id,p_target_shift_id)
      )
  ) then
    raise exception 'HADAS_TRANSFER_ACTIVE_REQUEST';
  end if;
  if exists(
    select 1 from public.hadas_shifts s
    where s.employee_id=v_employee_id
      and s.shift_date=v_date
      and s.start_time<v_end
      and s.end_time>v_start
      and s.id not in (p_source_shift_id,p_target_shift_id)
  ) then
    raise exception 'HADAS_TRANSFER_OVERLAP';
  end if;

  v_week_start := v_date - extract(dow from v_date)::integer;

  delete from public.hadas_shifts where id=p_source_shift_id;
  update public.hadas_shifts
  set employee_id=v_employee_id,
      shift_role=v_role,
      status='draft',
      public_note=nullif(btrim(p_payload->>'public_note'),'')
  where id=p_target_shift_id
  returning * into v_after;

  insert into public.hadas_schedule_changes(
    week_start,shift_id,change_type,before_data,after_data,created_by
  ) values
    (v_week_start,v_source.id,'delete',to_jsonb(v_source),null,p_actor_id),
    (v_week_start,v_target.id,'update',to_jsonb(v_target),to_jsonb(v_after),p_actor_id);

  insert into public.hadas_audit_log(
    actor_employee_id,action,entity_type,entity_id,details
  ) values (
    p_actor_id,'apply_transfer_suggestion','shift',v_target.id::text,
    jsonb_build_object(
      'source_shift_id',v_source.id,
      'from_class_id',v_source.class_id,
      'to_class_id',v_after.class_id,
      'employee_id',v_after.employee_id
    )
  );

  return jsonb_build_object('shift',to_jsonb(v_after));
end;
$$;

revoke all on function public.hadas_apply_transfer_suggestion_v035(uuid,uuid,jsonb,uuid)
  from public,anon,authenticated;
grant execute on function public.hadas_apply_transfer_suggestion_v035(uuid,uuid,jsonb,uuid)
  to service_role;


-- 0.37.2 Web Push support
alter table public.hadas_announcements
  add column if not exists push_enabled boolean not null default false;

create table if not exists public.hadas_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  device_label text,
  active boolean not null default true,
  failure_count integer not null default 0 check (failure_count >= 0),
  last_success_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists hadas_push_subscriptions_employee_active_idx on public.hadas_push_subscriptions(employee_id,active);

create table if not exists public.hadas_push_config (
  id smallint primary key default 1 check (id=1),
  public_key text not null,
  private_key text not null,
  subject text not null default 'https://hadas-garden.vercel.app',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.hadas_push_subscriptions enable row level security;
alter table public.hadas_push_config enable row level security;
revoke all on public.hadas_push_subscriptions from anon,authenticated;
revoke all on public.hadas_push_config from anon,authenticated;
grant select,insert,update,delete on public.hadas_push_subscriptions to service_role;
grant select on public.hadas_push_config to service_role;


-- 0.38.0 Smart shift Push preferences and reminder idempotency
create table if not exists public.hadas_push_preferences (
  employee_id uuid primary key references public.hadas_employees(id) on delete cascade,
  smart_shift_reminders boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hadas_shift_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.hadas_employees(id) on delete cascade,
  shift_date date not null,
  reminder_type text not null check (reminder_type in ('one_hour','shift_start')),
  schedule_fingerprint text not null,
  status text not null default 'reserved' check (status in ('reserved','sent','failed')),
  attempts integer not null default 1 check (attempts between 1 and 3),
  push_sent_count integer not null default 0 check (push_sent_count >= 0),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(employee_id,shift_date,reminder_type)
);
create index if not exists hadas_shift_reminder_deliveries_date_status_idx
  on public.hadas_shift_reminder_deliveries(shift_date,status);

alter table public.hadas_push_preferences enable row level security;
alter table public.hadas_shift_reminder_deliveries enable row level security;
revoke all on public.hadas_push_preferences from anon,authenticated;
revoke all on public.hadas_shift_reminder_deliveries from anon,authenticated;
grant select,insert,update,delete on public.hadas_push_preferences to service_role;
grant select,insert,update,delete on public.hadas_shift_reminder_deliveries to service_role;

create or replace function public.hadas_get_shift_reminder_worker_token_v038()
returns text
language sql
security definer
set search_path = public,vault
as $$
  select decrypted_secret
  from vault.decrypted_secrets
  where name='hadas_shift_reminder_worker_token'
  limit 1
$$;
revoke all on function public.hadas_get_shift_reminder_worker_token_v038() from public,anon,authenticated;
grant execute on function public.hadas_get_shift_reminder_worker_token_v038() to service_role;

create or replace function public.hadas_claim_shift_reminder_v038(
  p_employee_id uuid,
  p_shift_date date,
  p_reminder_type text,
  p_schedule_fingerprint text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claimed boolean := false;
begin
  if p_reminder_type not in ('one_hour','shift_start') then
    raise exception 'HADAS_INVALID_REMINDER_TYPE';
  end if;
  insert into public.hadas_shift_reminder_deliveries(
    employee_id,shift_date,reminder_type,schedule_fingerprint,status,attempts,updated_at
  ) values (
    p_employee_id,p_shift_date,p_reminder_type,p_schedule_fingerprint,'reserved',1,now()
  )
  on conflict(employee_id,shift_date,reminder_type) do nothing
  returning true into v_claimed;
  if coalesce(v_claimed,false) then return true; end if;

  update public.hadas_shift_reminder_deliveries
  set status='reserved',attempts=attempts+1,schedule_fingerprint=p_schedule_fingerprint,last_error=null,updated_at=now()
  where employee_id=p_employee_id
    and shift_date=p_shift_date
    and reminder_type=p_reminder_type
    and attempts<3
    and (status='failed' or (status='reserved' and updated_at < now()-interval '5 minutes'))
  returning true into v_claimed;

  return coalesce(v_claimed,false);
end;
$$;
revoke all on function public.hadas_claim_shift_reminder_v038(uuid,date,text,text) from public,anon,authenticated;
grant execute on function public.hadas_claim_shift_reminder_v038(uuid,date,text,text) to service_role;

-- Shared library upgrade for clean installations.
-- Additive library migration; existing scheduling tables are unchanged.
create table if not exists public.hadas_library_items (
 id uuid primary key default gen_random_uuid(), created_by uuid not null references public.hadas_employees(id),
 title text not null check(char_length(title) between 1 and 140), category text not null check(category in ('meeting','craft','video','music','idea','document')),
 description text not null default '' check(char_length(description)<=6000), tags text[] not null default '{}', link_url text,
 age_range text not null default '', duration_minutes integer check(duration_minutes between 1 and 240), materials text not null default '', adaptations text not null default '',
 status text not null default 'draft' check(status in ('draft','published','deleted')), is_pinned boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz
);
create table if not exists public.hadas_library_files (
 id uuid primary key default gen_random_uuid(), item_id uuid not null references public.hadas_library_items(id) on delete cascade,
 name text not null, mime_type text not null, size_bytes bigint not null check(size_bytes between 1 and 52428800), storage_path text not null unique,
 uploaded boolean not null default false, is_thumbnail boolean not null default false, created_at timestamptz not null default now()
);
create table if not exists public.hadas_library_reactions (
 item_id uuid not null references public.hadas_library_items(id) on delete cascade, employee_id uuid not null references public.hadas_employees(id) on delete cascade,
 kind text not null check(kind in ('like','tried')), created_at timestamptz not null default now(), primary key(item_id,employee_id,kind)
);
create table if not exists public.hadas_library_bookmarks (
 item_id uuid not null references public.hadas_library_items(id) on delete cascade, employee_id uuid not null references public.hadas_employees(id) on delete cascade,
 collection text not null default 'השמורים שלי' check(char_length(collection) between 1 and 60), created_at timestamptz not null default now(), primary key(item_id,employee_id)
);
create table if not exists public.hadas_library_comments (
 id uuid primary key default gen_random_uuid(), item_id uuid not null references public.hadas_library_items(id) on delete cascade,
 employee_id uuid not null references public.hadas_employees(id), content text not null check(char_length(content) between 1 and 2000), created_at timestamptz not null default now()
);
create index if not exists hadas_library_published_idx on public.hadas_library_items(published_at desc) where status='published';
create index if not exists hadas_library_owner_idx on public.hadas_library_items(created_by,status);
create index if not exists hadas_library_files_item_idx on public.hadas_library_files(item_id);
create index if not exists hadas_library_bookmarks_employee_idx on public.hadas_library_bookmarks(employee_id,collection);
create index if not exists hadas_library_comments_item_idx on public.hadas_library_comments(item_id,created_at);
create index if not exists hadas_library_comments_employee_idx on public.hadas_library_comments(employee_id);
create index if not exists hadas_library_reactions_employee_idx on public.hadas_library_reactions(employee_id);
do $$ declare t text; begin
 foreach t in array array['hadas_library_items','hadas_library_files','hadas_library_reactions','hadas_library_bookmarks','hadas_library_comments'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon, authenticated',t);
  execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
drop trigger if exists hadas_library_updated on public.hadas_library_items;
create trigger hadas_library_updated before update on public.hadas_library_items for each row execute function public.hadas_set_updated_at();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('hadas-library','hadas-library',false,52428800,array[
 'image/jpeg','image/png','image/webp','image/gif','image/avif','image/heic','image/heif',
 'video/mp4','video/quicktime','video/webm','audio/mpeg','audio/wav','audio/ogg','audio/mp4','audio/aac','audio/flac',
 'application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 'text/csv','text/plain','application/rtf','application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet','application/vnd.oasis.opendocument.presentation',
 'application/zip','application/vnd.rar','application/x-7z-compressed']::text[])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.hadas_library_list(p_employee uuid,p_query text default '',p_category text default '',p_view text default 'all',p_collection text default '',p_sort text default 'new',p_offset integer default 0,p_id uuid default null)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 with enriched as (
  select i.*, e.full_name as author_name,
   coalesce((select jsonb_agg(to_jsonb(f)-'storage_path' order by f.is_thumbnail desc,f.created_at) from public.hadas_library_files f where f.item_id=i.id and f.uploaded),'[]'::jsonb) as files,
   (select count(*) from public.hadas_library_reactions r where r.item_id=i.id and r.kind='like') as likes_count,
   (select count(*) from public.hadas_library_reactions r where r.item_id=i.id and r.kind='tried') as tried_count,
   (select count(*) from public.hadas_library_comments c where c.item_id=i.id) as comments_count,
   exists(select 1 from public.hadas_library_reactions r where r.item_id=i.id and r.employee_id=p_employee and r.kind='like') as liked,
   exists(select 1 from public.hadas_library_reactions r where r.item_id=i.id and r.employee_id=p_employee and r.kind='tried') as tried,
   b.collection as saved_collection
  from public.hadas_library_items i join public.hadas_employees e on e.id=i.created_by
  left join public.hadas_library_bookmarks b on b.item_id=i.id and b.employee_id=p_employee
  where i.status='published' and (p_id is null or i.id=p_id)
   and (p_category='' or i.category=p_category)
   and (p_view<>'mine' or i.created_by=p_employee)
   and (p_view<>'saved' or b.item_id is not null)
   and (p_collection='' or b.collection=p_collection)
   and (p_query='' or position(lower(p_query) in lower(i.title||' '||i.description||' '||array_to_string(i.tags,' ')||' '||e.full_name))>0)
 ), page as (
  select * from enriched order by is_pinned desc,
   case when p_sort='popular' then likes_count end desc,
   case when p_sort='tried' then tried_count end desc,published_at desc,id
  limit 24 offset greatest(0,p_offset)
 ) select jsonb_build_object(
  'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
  'total',(select count(*) from enriched),
  'collections',coalesce((select jsonb_agg(collection order by collection) from (select distinct b.collection from public.hadas_library_bookmarks b join public.hadas_library_items i on i.id=b.item_id and i.status='published' where b.employee_id=p_employee) x),'[]'::jsonb)
 );
$$;
revoke all on function public.hadas_library_list(uuid,text,text,text,text,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.hadas_library_list(uuid,text,text,text,text,text,integer,uuid) to service_role;

create or replace function public.hadas_library_reserve_file(p_employee uuid,p_item uuid,p_file uuid,p_name text,p_mime text,p_size bigint,p_path text,p_thumbnail boolean default false)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare i public.hadas_library_items; f public.hadas_library_files; begin
 select * into i from public.hadas_library_items where id=p_item for update;
 if i.id is null or i.created_by<>p_employee or i.status<>'draft' then raise exception 'library_draft_unavailable'; end if;
 select * into f from public.hadas_library_files where id=p_file and item_id=p_item;
 if f.id is not null then return to_jsonb(f); end if;
 if p_thumbnail then
  if p_mime<>'image/jpeg' or p_size>524288 or exists(select 1 from public.hadas_library_files where item_id=p_item and is_thumbnail) then raise exception 'library_thumbnail_limit'; end if;
 else
  if (select count(*) from public.hadas_library_files where item_id=p_item and not is_thumbnail)>=10 then raise exception 'library_file_limit'; end if;
 end if;
 insert into public.hadas_library_files(id,item_id,name,mime_type,size_bytes,storage_path,is_thumbnail) values(p_file,p_item,p_name,p_mime,p_size,p_path,p_thumbnail) returning * into f;
 return to_jsonb(f);
end $$;
create or replace function public.hadas_library_publish(p_employee uuid,p_item uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare i public.hadas_library_items; begin
 select * into i from public.hadas_library_items where id=p_item for update;
 if i.id is null or i.created_by<>p_employee or i.status='deleted' then raise exception 'library_draft_unavailable'; end if;
 if i.status='published' then return to_jsonb(i); end if;
 if exists(select 1 from public.hadas_library_files where item_id=p_item and not uploaded) then raise exception 'library_upload_incomplete'; end if;
 if i.description='' and i.link_url is null and not exists(select 1 from public.hadas_library_files where item_id=p_item and uploaded and not is_thumbnail) then raise exception 'library_content_required'; end if;
 update public.hadas_library_items set status='published',published_at=now() where id=p_item returning * into i;
 return to_jsonb(i);
end $$;
revoke all on function public.hadas_library_reserve_file(uuid,uuid,uuid,text,text,bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.hadas_library_reserve_file(uuid,uuid,uuid,text,text,bigint,text,boolean) to service_role;
revoke all on function public.hadas_library_publish(uuid,uuid) from public,anon,authenticated;
grant execute on function public.hadas_library_publish(uuid,uuid) to service_role;

update public.hadas_app_meta set schema_version='0.40.0',app_version='0.40.0',updated_at=now() where id=1;

-- Requires the request snapshot and cancellation migrations through 0.40.15.
alter table public.hadas_shifts add column if not exists exchange_request_id uuid references public.hadas_requests(id);
create unique index if not exists hadas_exchange_once on public.hadas_shifts(exchange_request_id,shift_date) where exchange_request_id is not null;

-- Keep the installed version's existing attendance and approval guards.
do $migration$
declare
  definition text := pg_get_functiondef('public.hadas_apply_automatic_schedule(date,date[],jsonb,uuid,text)'::regprocedure);
  changed text;
begin
  if position('exchange_request_id' in definition)=0 then
    changed:=regexp_replace(definition,'(delete from public[.]hadas_shifts[[:space:]]+where shift_date=any[(]p_selected_dates[)])','\1 and exchange_request_id is null','i');
    if changed=definition then raise exception 'Unexpected automatic scheduling function'; end if;
    execute changed;
  end if;
end $migration$;

create or replace function public.hadas_check_employment() returns trigger
language plpgsql set search_path=pg_catalog,public as $fn$
begin
  if exists(select from public.hadas_employees e where e.id=new.employee_id
    and (new.shift_date<e.started_at or new.shift_date>e.ended_at)) then
    raise exception 'התאריך מחוץ לתקופת העבודה של העובד';
  end if;
  return new;
end $fn$;
drop trigger if exists hadas_employment_guard on public.hadas_shifts;
create trigger hadas_employment_guard before insert or update of employee_id,shift_date on public.hadas_shifts
for each row execute function public.hadas_check_employment();

-- The manager's decision, removal of the original shifts and creation of
-- replacements are one transaction. Failure leaves the request pending.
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
drop trigger if exists hadas_exchange_rollback on public.hadas_requests;
create trigger hadas_exchange_rollback before delete on public.hadas_requests
for each row when (old.application_snapshot ? 'exchange_shifts') execute function public.hadas_undo_exchange();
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
