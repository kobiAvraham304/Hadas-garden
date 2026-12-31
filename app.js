/* מערכת ניהול שיבוצים מעון הדס — גרסה 0.40.20 */
function resolveRoot(root = document) {
  if (typeof root === 'string') return document.querySelector(root);
  return root || null;
}
const $ = (selector, root = document) => resolveRoot(root)?.querySelector(selector) || null;
const $$ = (selector, root = document) => { const scope = resolveRoot(root); return scope?.querySelectorAll ? [...scope.querySelectorAll(selector)] : []; };

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const ROLE_LABELS = { admin: 'מנהלת מעון', scheduler: 'אחראית שיבוץ', employee: 'עובד' };
const SHIFT_ROLE_LABELS = { teacher: 'גננת/גנן — אחראי/ת כיתה', lead: 'מוביל/ת כיתה — אחראי/ת כיתה', staff: 'צוות כיתה', replacement: 'מילוי מקום / החלפה' };
const SHIFT_ROLE_SHORT_LABELS = { teacher: 'גננת/גנן', lead: 'מוביל/ה', staff: 'צוות', replacement: 'מילוי מקום' };
const SHIFT_STATUS_LABELS = { draft: 'ממתין לפרסום', published: 'פורסם' };
const REQUEST_LABELS = { work:'בקשה לעבוד',leave: 'חופשה', day_off: 'יום חופשי', late_start: 'התחלה מאוחרת', early_finish: 'סיום מוקדם', sick: 'מחלה', swap: 'החלפת שיבוץ', other: 'בקשה ישנה' };
const REQUEST_STATUS_LABELS = { pending: 'ממתין', approved: 'אושר', rejected: 'נדחה', applied: 'אושר', cancelled: 'בוטל' };
const REQUEST_ICONS = { work:'✚',leave: '☀', day_off: '⌂', late_start: '◷', early_finish: '◴', sick: '✚', swap: '↔', other: '✎' };
const ATTENDANCE_LABELS = { scheduled: 'טרם עודכן', present: 'נכח', late: 'איחר', left_early: 'שוחרר מוקדם', absent: 'נעדר', sick: 'מחלה', replacement: 'החליף עובד' };
const EVENT_LABELS = { holiday: 'חופשה/חג', approved_leave: 'חופשה מאושרת', meeting: 'ישיבה', training: 'הדרכה', birthday: 'יום הולדת', activity: 'פעילות', other: 'אחר' };
const EVENT_ICONS = { holiday: '☀', approved_leave: '☀', meeting: '◉', training: '✦', birthday: '🎈', activity: '★', other: '●' };
const PRIORITY_LABELS = { normal: 'רגילה', important: 'חשובה', urgent: 'דחופה' };
const CHANGE_LABELS = { create: 'שיבוץ חדש', update: 'שיבוץ השתנה', delete: 'שיבוץ נמחק', copy: 'הועתק משבוע קודם' };

function storageGet(kind, key, fallback = '') { try { return window[kind]?.getItem(key) ?? fallback; } catch { return fallback; } }
function storageSet(kind, key, value) { try { window[kind]?.setItem(key, String(value)); } catch {} }

const state = {
  config: null,
  realtimeClient: null,
  csrfToken: '',
  profile: null,
  classes: [],
  employees: [],
  constraints: [],
  settings: {},
  shifts: [],
  todayShifts: [],
  attendance: [],
  attendanceShifts: [],
  attendanceShiftsDate: '',
  todayAttendance: [],
  todayOperations: [],
  dailyOperations: [],
  dailyShifts: [],
  dailyAttendance: [],
  dailyScheduleMeta: null,
  requests: [],
  requestMessages: [],
  acknowledgements: [],
  announcements: [],
  announcementRecipients: [],
  announcementReads: [],
  tasks: [],
  taskAssignees: [],
  calendarEvents: [],
  notifications: [],
  notificationFilter: 'action',
  employeeActivity: null,
  employeeActivityLoadedAt: 0,
  employeeActivityLoading: false,
  swapCandidates: [],
  swapCandidatesLoading: false,
  publication: null,
  scheduleChanges: [],
  scheduleAbsences: [],
  weekStart: startOfWeek(new Date()),
  attendanceDate: dateISO(new Date()),
  dailyDate: dateISO(new Date()),
  dailySuggestionsContext: null,
  dailyStatusFilter: 'all',
  dailyCache: new Map(),
  dailyInflight: new Map(),
  dailyRequestId: 0,
  calendarMonth: monthStart(new Date()),
  realtimeChannel: null,
  reloadTimer: null,
  realtimeTopics: new Set(),
  pollTimer: null,
  suggestionsContext: null,
  shiftSuggestionCache: new Map(),
  shiftSuggestionRequestId: 0,
  shiftPickerCandidates: [],
  shiftPickerRejected: [],
  shiftPickerQuery: '',
  autoSchedulePreview: null,
  autoScheduleIssueDecisions: new Map(),
  autoScheduleSelectedDates: [],
  autoScheduleManualGenerated: [],
  feedback: [],
  feedbackCanManage: false,
  feedbackStatusFilter: 'open',
  feedbackSearch: '', 
  postPublishContext: null,
  lastRefreshAt: 0,
  refreshing: false,
  scheduleLoading: false,
  weekRequestId: 0,
  dataRevision: 0,
  refreshQueued: false,
  weekCache: new Map(),
  weekInflight: new Map(),
  weekLatestRequest: new Map(),
  expandedWeekDay: null,
  scheduleIssueMap: new Map(),
  scheduleIssuesOpen: false,
  scheduleValidationCache: { key: '', value: null },
  calendarCache: new Map(),
  calendarInflight: new Map(),
  calendarRequestId: 0,
  activeTab: storageGet('sessionStorage', 'hadas-active-tab', 'dashboard'),
  scheduleMode: storageGet('localStorage', 'hadas-schedule-mode', '') || (matchMedia('(max-width:760px)').matches ? 'day' : 'week'),
  scheduleDay: Number(storageGet('localStorage', 'hadas-schedule-day', String(Math.min(new Date().getDay(), 5)))),
  requestStatusFilter: 'open',
  requestSearch: '',
  announcementViewFilter: 'all',
  taskViewFilter: 'open',
  swapCandidateSearch: '',
  employeeStatusFilter: 'active',
  employeeSearch: '',
  employeeClassFilter: 'all',
  employeeTypeFilter: 'all',
};

function escapeHtml(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}
function dateISO(date) { const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function parseDateValue(value) { if (value instanceof Date) return value; if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T12:00:00`); return new Date(value); }
function addDays(date, days) { const d = new Date(date); d.setDate(d.getDate() + days); return d; }
function addMonths(date, months) { const d = new Date(date); d.setDate(1); d.setMonth(d.getMonth() + months); return d; }
function startOfWeek(date) { const d = new Date(date); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - d.getDay()); return d; }
function monthStart(date) { const d = new Date(date); d.setHours(12, 0, 0, 0); d.setDate(1); return d; }
function monthParam(date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; }
const dateFormatters=new Map();
function formatDate(value, options = { day: '2-digit', month: '2-digit', year: 'numeric' }) { const parsed = parseDateValue(value); if(Number.isNaN(parsed.getTime()))return '—';
  const key=JSON.stringify(options);
  if(!dateFormatters.has(key))dateFormatters.set(key,new Intl.DateTimeFormat('he-IL',options));
  return dateFormatters.get(key).format(parsed); }
function trimTime(value) { return value ? String(value).slice(0, 5) : ''; }
// On desktop browsers, native time fields require entering ':' and vary by OS locale.
// A constrained HH:MM text control keeps 24-hour formatting while preserving form values and validation.
function initializeWindows24HourFields() {
  // Preserve the native clock picker on touch phones; use easy digits on desktops
  // (Windows, macOS, Linux). Four digits such as 0730 become 07:30 instantly.
  if (!window.matchMedia('(pointer:fine)').matches) return;
  const valid = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const enhance = (input) => {
    if (!input || input.dataset.hadas24h) return;
    input.dataset.hadas24h = 'true';
    input.type = 'text';
    input.lang = 'en-GB';
    input.dir = 'ltr';
    input.inputMode = 'numeric';
    input.maxLength = 5;
    input.pattern = '(?:[01]\\d|2[0-3]):[0-5]\\d';
    input.placeholder = '0730 → 07:30';
    input.autocomplete = 'off';
    const normalize = () => {
      const current = input.value.trim();
      if (/^\d{3,4}$/.test(current)) input.value = current.padStart(4,'0').replace(/^(\d{2})(\d{2})$/, '$1:$2');
      else if (/^\d{1,2}:\d{2}$/.test(current)) input.value = current.padStart(5,'0');
      const value = input.value.trim(),min=input.getAttribute('min'),max=input.getAttribute('max');
      const invalid = value && (!valid.test(value) || (min && value < min) || (max && value > max));
      input.setCustomValidity(invalid ? 'יש להזין שעה תקינה בפורמט 24 שעות (לדוגמה 07:30) ובהתאם לטווח המותר.' : '');
    };
    input.addEventListener('change',normalize);
    input.addEventListener('blur',normalize);
    input.addEventListener('focus',normalize);
    input.addEventListener('input',()=>{
      input.setCustomValidity('');
      if(/^\d{4}$/.test(input.value.trim()) || valid.test(input.value.trim()))normalize();
    });
    normalize();
  };
  document.querySelectorAll('input[type="time"]').forEach(enhance);
  const observer = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (node.matches?.('input[type="time"]')) enhance(node);
      node.querySelectorAll?.('input[type="time"]').forEach(enhance);
    }
  });
  observer.observe(document.body,{childList:true,subtree:true});
}
initializeWindows24HourFields();

function timeHtml(start, end) { return `<bdi class="time-value">${escapeHtml(trimTime(start) || '—')}${end ? `-${escapeHtml(trimTime(end))}` : ''}</bdi>`; }
function timeToMinutes(value) { if (!value) return 0; const [h, m] = String(value).slice(0, 5).split(':').map(Number); return h * 60 + m; }
function normalizeDisplayScore(value) { return Math.max(1, Math.min(100, Math.round(Number(value) || 1))); }
function scoreScaleHtml(value, label = 'התאמה', compact = false) { const score = normalizeDisplayScore(value); return `<span class="match-score ${compact ? 'is-compact' : ''}" aria-label="${escapeHtml(label)} ${score} מתוך 100"><span><strong>${score}</strong><small>/100</small></span><i aria-hidden="true"><b style="--score:${score}%"></b></i></span>`; }
function closingTimeForDate(value) { const date=parseDateValue(value); return date.getDay()===5 ? trimTime(state.settings.friday_closing_time)||'12:00' : trimTime(state.settings.closing_time)||'15:30'; }
function overlaps(aStart, aEnd, bStart, bEnd) { return timeToMinutes(aStart) < timeToMinutes(bEnd) && timeToMinutes(aEnd) > timeToMinutes(bStart); }
function initials(name) { return String(name || '').trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join(''); }
function isManager() { return ['admin', 'scheduler'].includes(state.profile?.role); }
function canManageDailyOperations() {
  if (state.profile?.can_manage_daily_operations !== undefined) return Boolean(state.profile.can_manage_daily_operations);
  const title = String(state.profile?.job_title || '').trim();
  return isManager() || /גנ(?:נ|ן)/.test(title) || title === 'מנהלת מעון';
}
function scheduleScope() {
  if (state.profile?.schedule_scope) return state.profile.schedule_scope;
  const title = String(state.profile?.job_title || '');
  if (state.profile?.can_view_full_schedule || isManager() || /גנ(?:נ|ן)/.test(title) || ['אחות','מנהלת מעון','מזכירה'].includes(title)) return 'full';
  if (title === 'סייעת מובילה' && state.profile?.primary_class_id) return 'class';
  return 'personal';
}
function canViewFullSchedule() { return scheduleScope() === 'full'; }
function canViewClassSchedule() { return scheduleScope() === 'class'; }
function canViewScheduleGrid() { return ['full','class'].includes(scheduleScope()); }
function visibleScheduleClasses() { return canViewClassSchedule() ? state.classes.filter((item) => item.active && item.id === state.profile?.primary_class_id) : state.classes.filter((item) => item.active); }
function canCreateContent() {
  const title = String(state.profile?.job_title || '');
  return Boolean(state.profile?.can_create_content || isManager() || /גנ(?:נ|ן)/.test(title) || ['אחות','מזכירה'].includes(title));
}
function employeeById(id) { return state.employees.find((item) => item.id === id); }
function classById(id) { return state.classes.find((item) => item.id === id); }
function earlyFinishNote(shift) {
  const requests = state.requests.filter(r => r.requester_id === shift.employee_id && r.request_date === shift.shift_date && ['early_finish','late_start'].includes(r.request_type) && ['approved','applied'].includes(r.status));
  const end = requests.filter(r => r.request_type === 'early_finish').map(r => trimTime(r.requested_end)).filter(Boolean).sort()[0];
  const start = requests.filter(r => r.request_type === 'late_start').map(r => trimTime(r.requested_start)).filter(Boolean).sort().pop();
  return [start ? `התחלה מאוחרת מאושרת: ${start}` : '', end ? `יציאה מוקדמת מאושרת: ${end}` : ''].filter(Boolean).map(note => `<span class="early-finish-note">${escapeHtml(note)}</span>`).join('');
}
function shiftRoleRank(role) { return ({ teacher:0, lead:1, staff:2, replacement:3 })[role] ?? 9; }
function sortScheduleRows(rows=[]) { return [...rows].sort((a,b)=>shiftRoleRank(a.shift_role)-shiftRoleRank(b.shift_role)||timeToMinutes(a.start_time)-timeToMinutes(b.start_time)||String(employeeById(a.employee_id)?.full_name||'').localeCompare(String(employeeById(b.employee_id)?.full_name||''),'he')); }
function activeTaskAssignments(employeeId=state.profile?.id) { const activeIds=new Set(state.tasks.filter((task)=>task.active).map((task)=>task.id)); return state.taskAssignees.filter((assignment)=>assignment.employee_id===employeeId&&assignment.status!=='done'&&activeIds.has(assignment.task_id)); }
function fixedClassLabel(employeeId) { const employee=employeeById(employeeId); return employee?.primary_class_id ? (classById(employee.primary_class_id)?.name || '') : ''; }
function currentWeekDates() { return Array.from({ length: 6 }, (_, index) => addDays(state.weekStart, index)); }
function showToast(message, type = '') {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.className = `toast ${type}`.trim();
  toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  let topLayer = false;
  if (typeof toast.showPopover === 'function') {
    try {
      toast.setAttribute('popover','manual');
      if (!toast.matches(':popover-open')) toast.showPopover();
      topLayer = true;
    } catch {}
  }
  if (!topLayer) {
    const openDialogs = [...document.querySelectorAll('dialog[open]')];
    const topDialog = openDialogs[openDialogs.length - 1];
    if (topDialog && toast.parentElement !== topDialog) topDialog.append(toast);
  }
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    toast.classList.add('hidden');
    if (toast.parentElement !== document.body) document.body.append(toast);
  }, type === 'error' ? 5200 : 3800);
}
function setScreen(id) { for (const screen of ['loadingScreen', 'loginScreen', 'passwordScreen', 'appShell']) $(`#${screen}`).classList.toggle('hidden', screen !== id); }
function setBusy(button, busy, text = 'שומר…') {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.textContent = text;
    button.setAttribute('aria-busy', 'true');
    button.classList.add('is-busy');
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) button.innerHTML = button.dataset.originalHtml;
    delete button.dataset.originalHtml;
    button.removeAttribute('aria-busy');
    button.classList.remove('is-busy');
  }
}
function formObject(form) { return Object.fromEntries(new FormData(form).entries()); }
function toIsoDateTime(local) { return local ? new Date(local).toISOString() : null; }
function debounce(fn, delay = 180) { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); }; }

function setSyncState(kind, text) {
  const live = $('#liveStatus');
  if (!live) return;
  live.dataset.state = kind;
  live.innerHTML = `<span></span> ${escapeHtml(text)}`;
}
function timeoutSignal(milliseconds = 12000) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(milliseconds);
  const controller = new AbortController(); setTimeout(() => controller.abort(), milliseconds); return controller.signal;
}
async function apiFetch(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && state.csrfToken) headers['X-CSRF-Token'] = state.csrfToken;
  const attempts = method === 'GET' ? 2 : 1;
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(url, { method, headers, credentials: 'same-origin', cache: 'no-store', signal: timeoutSignal(options.timeout || 12000), body: options.body === undefined ? undefined : JSON.stringify(options.body) });
      let data = {}; try { data = await response.json(); } catch {}
      if (response.status === 401) { window.HadasLibrary?.reset(); state.profile = null; setScreen('loginScreen'); throw Object.assign(new Error(data.error || 'ההתחברות פגה'), { status: 401 }); }
      if (!response.ok) { const error = new Error(data.error || 'הפעולה נכשלה'); error.data = data; error.status = response.status; throw error; }
      const preview=['auto_preview','copy_preview','publish_preview','swap_candidates','attachment_url','work_days'].includes(options.body?.action);
      if (!preview && method !== 'GET' && /\/api\/(shifts|requests|calendar|employees|settings|attendance|daily-operations)(?:\?|$)/.test(url)) {
        state.dataRevision += 1;
        state.weekRequestId += 1;
        state.weekCache.clear();
        state.weekInflight.clear();
        state.calendarCache.clear();
        state.dailyCache.clear();
        state.dailyInflight.clear();
        state.dailyRequestId++;
      }
      return data;
    } catch (error) {
      lastError = error;
      if (error.status || attempt === attempts - 1) break;
      await new Promise((resolve) => setTimeout(resolve, 320));
    }
  }
  if (lastError?.name === 'TimeoutError' || lastError?.name === 'AbortError') throw new Error('החיבור לשרת התארך. בדקו אינטרנט ונסו שוב.');
  throw lastError || new Error('לא ניתן להתחבר לשרת');
}

function setScheduleToolsOpen(menu, opened) {
  const trigger = menu?.querySelector('.schedule-tools-trigger');
  const actions = menu?.querySelector('.schedule-secondary-actions');
  if (!trigger || !actions) return;
  menu.toggleAttribute('open', Boolean(opened));
  trigger.setAttribute('aria-expanded', String(Boolean(opened)));
  actions.hidden = !opened;
}
function syncScheduleToolsForViewport() {
  const tools = document.querySelector('.schedule-tools-menu');
  if (!tools || tools.dataset.viewportMenuInitialized === 'true') return;
  tools.dataset.viewportMenuInitialized = 'true';
  // Initialize once; iOS scroll/resize must never reset the user's choice.
  setScheduleToolsOpen(tools, !window.matchMedia('(max-width: 820px)').matches);
}
async function init() {
  bindEvents();
  syncScheduleToolsForViewport();
  try {
    const configResponse = await fetch('/api/config', { cache: 'no-store' });
    state.config = await configResponse.json();
    if (!configResponse.ok) throw new Error(state.config.error || 'לא ניתן לטעון הגדרות');
    const version = state.config.version || '0.21.0';
    $('#loginVersion').textContent = `גרסה ${version}`;
    if ($('#appVersionBadge')) $('#appVersionBadge').textContent = `v${version}`;
    if (window.supabase) state.realtimeClient = window.supabase.createClient(state.config.supabaseUrl, state.config.supabasePublishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    try {
      const me = await apiFetch('/api/auth-me');
      state.csrfToken = me.csrfToken; state.profile = me.profile;
      if (state.profile.must_change_password) return setScreen('passwordScreen');
      await enterApp();
    } catch (error) { if (error.status !== 401) console.warn(error); setScreen('loginScreen'); }
  } catch (error) { setScreen('loginScreen'); showToast(error.message, 'error'); }
}

function bindEvents() {
  $('#loginForm').addEventListener('submit', handleLogin);
  $('#passwordForm').addEventListener('submit', handlePasswordChange);
  $('#logoutBtn').addEventListener('click', logout);
  $('#notificationsBtn').addEventListener('click', openNotificationsDialog);
  $('#markAllNotificationsBtn').addEventListener('click', markAllNotificationsRead);
  $('#notificationFilterChips').addEventListener('click', handleNotificationFilterClick);
  $('#notificationsList').addEventListener('click', handleNotificationClick);
  $('#refreshBtn').addEventListener('click', () => refreshAll(true));
  $$('.nav-btn[data-tab]').forEach((button) => button.addEventListener('click', () => switchTab(button.dataset.tab)));
  $('#mobileMoreBtn').addEventListener('click', openMobileMore);
  $('#mobileMoreClose').addEventListener('click', closeMobileMore);
  $('#mobileMoreBackdrop').addEventListener('click', closeMobileMore);
  $$('#mobileMoreSheet [data-more-tab]').forEach((button) => button.addEventListener('click', () => { closeMobileMore(); switchTab(button.dataset.moreTab); }));

  $('#prevWeekBtn').addEventListener('click', () => setWeek(addDays(state.weekStart, -7)));
  $('#nextWeekBtn').addEventListener('click', () => setWeek(addDays(state.weekStart, 7)));
  $('#todayWeekBtn').addEventListener('click', () => setWeek(startOfWeek(new Date())));
  $('#autoScheduleBtn').addEventListener('click', openAutoScheduleDialog);
  $('#calculateAutoScheduleBtn').addEventListener('click', calculateAutomaticSchedule);
  $('#autoScheduleWeek')?.addEventListener('change', renderAutoScheduleDateChoices);
  $$('#autoScheduleDialog input[name="auto_schedule_scope"]').forEach((input)=>input.addEventListener('change',()=>{$$('.auto-scope-card').forEach((card)=>card.classList.toggle('selected',Boolean(card.querySelector('input:checked'))));renderAutoScheduleDateChoices();}));
  $('#autoScheduleDateChoices')?.addEventListener('change',()=>{$$('.auto-date-chip').forEach((chip)=>chip.classList.toggle('selected',Boolean(chip.querySelector('input:checked'))));state.autoScheduleSelectedDates=autoSelectedDates();});
  $('#autoSchedulePreview').addEventListener('click', handleAutoSchedulePreviewClick);
  $$('#autoScheduleDialog input[name="auto_schedule_mode"]').forEach((input) => input.addEventListener('change', syncAutoScheduleModeCards));
  installScheduleToolsMenu();
  $('#copyWeekBtn').addEventListener('click', openCopyWeekDialog);
  $('#copyReplaceBtn').addEventListener('click', () => copyPreviousWeek('replace'));
  $('#copyMergeBtn').addEventListener('click', () => copyPreviousWeek('merge'));
  $('#addShiftBtn').addEventListener('click', () => openShiftDialog());
  $('#publishScheduleBtn').addEventListener('click', openPublishDialog);
  $('#confirmPublishBtn').addEventListener('click', publishWeek);
  $('#publishSummary').addEventListener('click', handlePublishIssueClick);
  $('#ackScheduleBtn').addEventListener('click', acknowledgeSchedule);
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#scheduleIssuesToggle').addEventListener('click', toggleScheduleIssues);
  $('#printBtn')?.addEventListener('click', printWeeklySchedule);
  $('#imageBtn')?.addEventListener('click', downloadScheduleImage);
  $('#monthImageBtn')?.addEventListener('click', downloadMonthlyScheduleImage);
  $('#scheduleMode').addEventListener('click', (event) => { const button = event.target.closest('[data-mode]'); if (!button) return; state.scheduleMode = button.dataset.mode; storageSet('localStorage', 'hadas-schedule-mode', state.scheduleMode); renderSchedule(); });
  $('#scheduleDaySelect').addEventListener('change', (event) => { state.scheduleDay = Number(event.target.value); storageSet('localStorage', 'hadas-schedule-day', state.scheduleDay); renderSchedule(); });

  $('#newEmployeeBtn').addEventListener('click', () => openEmployeeDialog());
  $('#feedbackBtn')?.addEventListener('click', openFeedbackDialog);
  $('#mobileFeedbackBtn')?.addEventListener('click', () => { closeMobileMore(); openFeedbackDialog(); });
  $('#feedbackForm')?.addEventListener('submit', saveFeedback);
  $('#feedbackRefreshBtn')?.addEventListener('click', () => loadFeedback({ force:true }));
  $('#feedbackSearch')?.addEventListener('input', debounce((event)=>{ state.feedbackSearch=event.target.value; renderFeedback(); },120));
  $('#feedbackStatusChips')?.addEventListener('click',(event)=>{ const button=event.target.closest('[data-feedback-status]'); if(!button)return; state.feedbackStatusFilter=button.dataset.feedbackStatus; renderFeedback(); });
  $('#feedbackList')?.addEventListener('click', handleFeedbackAction);
  $('#myFeedbackList')?.addEventListener('click', handleFeedbackAction);
  $('#employeeStatusFilter').addEventListener('change', (event) => { state.employeeStatusFilter = event.target.value; syncFilterChips('#employeeStatusChips', event.target.value); renderEmployees(); });
  $('#employeeClassFilter').addEventListener('change', (event) => { state.employeeClassFilter = event.target.value; renderEmployees(); });
  $('#employeeTypeFilter').addEventListener('change', (event) => { state.employeeTypeFilter = event.target.value; syncFilterChips('#employeeTypeChips', event.target.value); renderEmployees(); });
  $('#employeeStatusChips').addEventListener('click', (event) => handleFilterChip(event, '#employeeStatusFilter', 'employeeStatusFilter', renderEmployees));
  $('#employeeTypeChips').addEventListener('click', (event) => handleFilterChip(event, '#employeeTypeFilter', 'employeeTypeFilter', renderEmployees));
  $('#employeeSummary').addEventListener('click', handleEmployeeSummaryClick);
  $('#employeeSearch').addEventListener('input', debounce((event) => { state.employeeSearch = event.target.value; renderEmployees(); }));
  $('#employeeForm [name="job_title"]').addEventListener('change', syncEmployeeAssignmentFields);
  $('#employeeForm [name="assignment_mode"]').addEventListener('change', syncEmployeeAssignmentFields);
  $('#employeeForm [name="primary_class_id"]').addEventListener('change', () => renderConstraintFields(employeeById($('#employeeForm').elements.id.value)||{}));
  $('.employee-form-nav', $('#employeeForm')).addEventListener('click', handleEmployeeFormNav);

  $('#newRequestBtn').addEventListener('click', () => openRequestDialog());
  $('#newEmployeeRequestBtn')?.addEventListener('click', () => openRequestDialog({onBehalf:true}));
  $('#requestForm [name="requester_id"]')?.addEventListener('change', () => { updateRequestShiftOptions(); renderFixedDayOffOptions(); updateRequestFields(); });
  $('#requestStatusFilter').addEventListener('change', (event) => { state.requestStatusFilter = event.target.value; syncFilterChips('#requestStatusChips', event.target.value); renderRequests(); });
  $('#requestStatusChips').addEventListener('click', (event) => handleFilterChip(event, '#requestStatusFilter', 'requestStatusFilter', renderRequests));
  $('#requestSearch').addEventListener('input', debounce((event) => { state.requestSearch = event.target.value; renderRequests(); }));
  $('#requestSummary').addEventListener('click', handleRequestSummaryClick);
  $('#requestWorkflow').addEventListener('click', handleRequestSummaryClick);
  $('#swapCandidateSearch').addEventListener('input', debounce((event) => { state.swapCandidateSearch = event.target.value; renderSwapCandidateCards(); }, 100));
  $('#swapCandidateCards').addEventListener('click', handleSwapCandidateSelection);
  $('#leaveDayOffField').addEventListener('change', event=>{
    const form=$('#requestForm'), box=form.elements.pre_approved;
    if(event.target.name==='allow_schedule_on_day_off'&&box&&!box.disabled&&isManager()&&!$('#requestRequesterField').classList.contains('hidden')){
      if(event.target.value==='true'){
        box.dataset.previous=String(box.checked);
        box.checked=true;
      }else if(box.dataset.previous!==undefined){
        box.checked=box.dataset.previous==='true';
        delete box.dataset.previous;
      }
      box.dispatchEvent(new Event('change',{bubbles:true}));
    }
    syncFixedDayOffChoice();
  });
  $('#requestForm').addEventListener('change',event=>{
    if(event.target.name==='pre_approved'){
      if(event.isTrusted)delete event.target.dataset.previous;
      previewExchange();
    }
    $('#requestError').hidden=true;
  });
  $('#requestForm').addEventListener('invalid',event=>{
    const field=event.target;
    if(field.type==='hidden'||field.disabled)return;
    const message={requester_id:'יש לבחור עובד',request_date:'יש לבחור תאריך',request_end_date:'יש לבחור תאריך סיום',target_employee_id:'יש לבחור עובד להחלפה'};
    requestError(message[field.name]||field.validationMessage);
  },true);
  $('#fixedDayOffOptions').addEventListener('click', handleFixedDayOffSelection);
  $$('input[name="request_type"]', $('#requestForm')).forEach((input) => input.addEventListener('change', updateRequestFields));
  $('#requestForm [name="request_date"]').addEventListener('change', handleRequestDateChange);
  $('#requestForm [name="request_end_date"]').addEventListener('change', updateRequestFields);
  $('#requestForm [name="shift_id"]').addEventListener('change', syncRequestDateFromShift);

  $('#dailyDate').addEventListener('change', async (event) => { state.dailyDate = event.target.value; await loadDailyOperations(state.dailyDate); });
  $('#prevDailyBtn').addEventListener('click', () => changeDailyDate(-1));
  $('#nextDailyBtn').addEventListener('click', () => changeDailyDate(1));
  $('#todayDailyBtn').addEventListener('click', () => setDailyDate(dateISO(new Date())));
  $('#dailyStatusChips').addEventListener('click', (event) => handleDailyFilterClick(event));
  $('#markAllPresentBtn').addEventListener('click', markAllPresent);
  $('#dailyRefreshBtn').addEventListener('click', () => loadDailyOperations(state.dailyDate, { force:true }));
  $('#dailyReportForm').addEventListener('submit', saveDailyReport);
  $$('input[name="operation_type"]', $('#dailyReportForm')).forEach((input) => input.addEventListener('change', syncDailyReportFields));
  $('#dailyClasses').addEventListener('click', handleDailyClick);
  $('#dailySuggestionsList').addEventListener('click', handleDailySuggestionClick);
  $('#dailyAttendanceForm').addEventListener('submit', saveDailyAttendance);
  $$('input[name="status"]', $('#dailyAttendanceForm')).forEach((input) => input.addEventListener('change', syncDailyAttendanceFields));
  $('#attendanceDate').max=dateISO(new Date());
  $('#attendanceDate').addEventListener('change', async (event) => { await loadSelfAttendance(event.target.value,{force:true}); });
  $('#newAnnouncementBtn').addEventListener('click', openAnnouncementDialog);
  $('#newTaskBtn').addEventListener('click', openTaskDialog);
  $('#announcementViewChips').addEventListener('click', handleAnnouncementViewClick);
  $('#taskViewChips').addEventListener('click', handleTaskViewClick);
  $$('[data-audience-group="announcement"] input').forEach((input) => input.addEventListener('change', updateAnnouncementAudience));
  $$('[data-audience-group="task"] input').forEach((input) => input.addEventListener('change', updateTaskAudience));

  $('#prevMonthBtn').addEventListener('click', () => changeCalendarMonth(-1));
  $('#nextMonthBtn').addEventListener('click', () => changeCalendarMonth(1));
  $('#todayMonthBtn').addEventListener('click', () => setCalendarMonth(monthStart(new Date())));
  $('#newCalendarBtn').addEventListener('click', () => openCalendarDialog());
  $('#calendarForm [name="visibility"]').addEventListener('change', syncCalendarVisibility);

  $('#shiftForm').addEventListener('submit', saveShift);
  $('#shiftEmployeeSearch').addEventListener('input', (event) => { state.shiftPickerQuery = event.target.value; renderShiftEmployeePicker(); });
  $('#shiftEmployeeOptionsList').addEventListener('click', handleShiftEmployeePickerClick);
  $('#approvedLeaveOverrideCheck').addEventListener('change', updateShiftEmployeeHint);
  $('#deleteShiftFromDialogBtn').addEventListener('click', deleteShiftFromDialog);
  $('#addLeaveFromShiftBtn')?.addEventListener('click', openLeaveFromShift);
  $('#shiftForm [name="shift_date"]').addEventListener('change', () => { syncApprovedLeaveOverride(); syncShiftHoursFromPattern(); queueShiftRecommendations(); });
  for (const name of ['class_id','start_time','end_time','shift_role']) $('#shiftForm [name="'+name+'"]').addEventListener(name.includes('time') ? 'input' : 'change', (event) => { if (name === 'shift_role') $('#shiftForm').dataset.roleTouched = 'true'; queueShiftRecommendations(event); });
  $('#shiftRecommendations').addEventListener('click', handleShiftRecommendationClick);
  $('#publishChangeNowBtn').addEventListener('click', publishPendingChangeNow);
  ['default_start','default_end'].forEach(name=>$('#employeeForm').elements[name].addEventListener('change',promptWeeklyDefaultHoursChoice));
  $('#employeeDefaultHoursChoice').addEventListener('click',handleWeeklyDefaultHoursChoice);
  $('#employeeForm').addEventListener('submit', saveEmployee);
  $('#requestForm').addEventListener('submit', saveRequest);
  $('#requestForm').addEventListener('reset',event=>{
    $('#requestError').hidden=true;
    const box=event.currentTarget.elements.pre_approved;
    if(box)delete box.dataset.previous;
    event.currentTarget.scrollTop=0;
  });
  $('#announcementForm').addEventListener('submit', saveAnnouncement);
  $('#taskForm').addEventListener('submit', saveTask);
  $('#calendarForm').addEventListener('submit', saveCalendarEvent);
  $('#settingsForm').addEventListener('submit', saveSettings);
  $('#settingsForm').addEventListener('input', renderSettingsPreview);
  $('#settingsForm').addEventListener('click', handleSettingsStepper);
  $('#settingsPresetBtn').addEventListener('click', () => applyStandardsPreset(4, 3, 30));
  $('#settingsPresetFullBtn').addEventListener('click', () => applyStandardsPreset(4, 4, 0));
  $('#settingsPresetLeanBtn').addEventListener('click', () => applyStandardsPreset(3, 3, 0));

  $$('.close-dialog').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));
  $('#scheduleExport').addEventListener('click', handleScheduleClick);
  $('#scheduleWarnings').addEventListener('click', handleScheduleWarningClick);
  $('#employeesList').addEventListener('click', handleEmployeeClick);
  $('#requestsList').addEventListener('click', handleRequestClick);
  $('#attendanceList').addEventListener('click', handleAttendanceClick);
  $('#announcementsList').addEventListener('click', handleAnnouncementClick);
  $('#tasksList').addEventListener('click', handleTaskClick);
  $('#calendarGrid').addEventListener('click', handleCalendarClick);
  $('#calendarGrid').addEventListener('keydown', handleCalendarKeydown);
  $('#calendarEventActions').addEventListener('click', handleCalendarEventAction);
  $('#suggestionsList').addEventListener('click', handleSuggestionClick);
  $('#dashboardPanel').addEventListener('click', (event) => {
    const notificationButton = event.target.closest('[data-dashboard-notifications]');
    if (notificationButton) return openNotificationsDialog();
    const button = event.target.closest('[data-dashboard-tab]');
    if (button) switchTab(button.dataset.dashboardTab);
  });

  window.addEventListener('online', () => { setSyncState('online', 'חזר החיבור — מעדכן'); refreshAll(); });
  window.addEventListener('offline', () => setSyncState('offline', 'אין חיבור — הנתונים נשארים במסך'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - state.lastRefreshAt > 45000) refreshAll(); });
}

function syncFilterChips(selector, value) { $$(selector + ' [data-value]').forEach((button) => button.classList.toggle('active', button.dataset.value === value)); }
function handleFilterChip(event, selectSelector, stateKey, renderer) {
  const button = event.target.closest('[data-value]'); if (!button) return;
  const value = button.dataset.value; state[stateKey] = value;
  const select = $(selectSelector); if (select) select.value = value;
  syncFilterChips(event.currentTarget.id ? `#${event.currentTarget.id}` : '', value); renderer();
}
function openMobileMore() { const sheet = $('#mobileMoreSheet'); sheet.classList.remove('hidden'); sheet.setAttribute('aria-hidden', 'false'); document.body.classList.add('sheet-open'); }
function closeMobileMore() { const sheet = $('#mobileMoreSheet'); sheet.classList.add('hidden'); sheet.setAttribute('aria-hidden', 'true'); document.body.classList.remove('sheet-open'); }

async function handleLogin(event) {
  event.preventDefault();
  const button = event.currentTarget.querySelector('button'); setBusy(button, true, 'מתחבר…');
  try {
    const data = await apiFetch('/api/auth-login', { method: 'POST', body: formObject(event.currentTarget) });
    state.csrfToken = data.csrfToken; state.profile = data.profile;
    if (state.profile.must_change_password) setScreen('passwordScreen'); else await enterApp();
  } catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}
async function handlePasswordChange(event) {
  event.preventDefault(); const body = formObject(event.currentTarget);
  if (body.password !== body.confirmPassword) return showToast('הסיסמאות אינן זהות', 'error');
  const button = event.currentTarget.querySelector('button'); setBusy(button, true);
  try {
    const data = await apiFetch('/api/auth-change-password', { method: 'POST', body: { password: body.password } });
    state.csrfToken = data.csrfToken; state.profile = data.profile; await enterApp(); showToast('הסיסמה נשמרה', 'success');
  } catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}
async function logout() {
  try { await apiFetch('/api/auth-logout', { method: 'POST', body: {} }); } catch {}
  window.HadasLibrary?.reset();
  state.profile = null; state.csrfToken = '';
  if (state.realtimeChannel && state.realtimeClient) state.realtimeClient.removeChannel(state.realtimeChannel);
  clearInterval(state.pollTimer); setScreen('loginScreen');
}
async function enterApp() { setScreen('appShell'); applyPermissions(); $('#attendanceDate').value = state.attendanceDate; $('#dailyDate').value = state.dailyDate; switchTab(new URLSearchParams(location.search).has('library')?'library':state.activeTab); await refreshAll(); subscribeRealtime(); }
function applyPermissions() {
  $$('.manager-only').forEach((element) => element.classList.toggle('hidden', !isManager()));
  $$('.daily-operations-only').forEach((element) => element.classList.toggle('hidden', !canManageDailyOperations()));
  $$('.employee-only').forEach((element) => element.classList.toggle('hidden', isManager()));
  $$('.content-creator-only').forEach((element) => element.classList.toggle('hidden', !canCreateContent()));
  const scheduleGrid = canViewScheduleGrid();
  $$('#scheduleMode [data-mode="week"], #scheduleMode [data-mode="day"]').forEach((element) => element.classList.toggle('hidden', !scheduleGrid));
  if (!scheduleGrid) {
    state.scheduleMode = 'mine';
    storageSet('localStorage', 'hadas-schedule-mode', 'mine');
  }
  $('#userName').textContent = state.profile?.full_name || '';
  $('#userRole').textContent = `${ROLE_LABELS[state.profile?.role] || state.profile?.role || ''} · ${state.profile?.job_title || ''}`;
  const feedbackManager=String(state.profile?.phone||'').replace(/\D/g,'').endsWith('542521780');
  const feedbackButton=$('#feedbackBtn'),mobileFeedback=$('#mobileFeedbackBtn');
  if(feedbackButton){feedbackButton.title=feedbackManager?'צפייה במשובי הצוות':'שלח משוב';const label=feedbackButton.querySelector('.desktop-label');if(label)label.textContent=feedbackManager?'משובים':'משוב';}
  if(mobileFeedback){mobileFeedback.querySelector('strong').textContent=feedbackManager?'משובי הצוות':'שלח משוב';mobileFeedback.querySelector('small').textContent=feedbackManager?'צפייה וטיפול במשובים של עובדים אחרים':'רעיון, תקלה או הצעה לשיפור';}
}
function switchTab(tab) {
  if (tab === 'employees' && !isManager()) tab = 'dashboard';
  if (tab === 'daily' && !canManageDailyOperations()) tab = 'dashboard';
  const secondaryTabs = new Set(['daily', 'attendance', 'tasks', 'calendar', 'employees', 'library']);
  state.activeTab = tab; storageSet('sessionStorage', 'hadas-active-tab', tab);
  $$('.nav-btn[data-tab]').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
  $('#mobileMoreBtn').classList.toggle('active', secondaryTabs.has(tab));
  $$('.panel').forEach((panel) => panel.classList.toggle('active', panel.id === `${tab}Panel`));
  closeMobileMore();
  if (tab === 'daily' && canManageDailyOperations()) loadDailyOperations(state.dailyDate).catch(() => {});
  else if (tab === 'attendance') {
    renderAttendance();
    loadSelfAttendance(state.attendanceDate).catch(() => {});
  } else renderPanel(tab);
  if(tab==='employees')void loadEmployeeActivity();
  window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
function scheduleCacheKey(date = state.weekStart) { return dateISO(startOfWeek(date)); }
function schedulePayloadFromState() {
  return {
    shifts: state.shifts,
    publication: state.publication,
    scheduleChanges: state.scheduleChanges,
    scheduleAbsences: state.scheduleAbsences,
    acknowledgements: state.acknowledgements,
    settings: state.settings,
  };
}
function cacheSchedulePayload(key, payload) {
  state.weekCache.set(key, { payload, fetchedAt: Date.now() });
  if (state.weekCache.size > 8) {
    const oldest = [...state.weekCache.entries()].sort((a, b) => a[1].fetchedAt - b[1].fetchedAt)[0]?.[0];
    if (oldest) state.weekCache.delete(oldest);
  }
}
function applySchedulePayload(payload) {
  state.shifts = payload.shifts || [];
  state.publication = payload.publication || null;
  state.scheduleChanges = payload.scheduleChanges || [];
  state.scheduleAbsences = payload.scheduleAbsences || [];
  state.acknowledgements = payload.acknowledgements || [];
  if (payload.settings) state.settings = { ...state.settings, ...payload.settings };
}
function renderScheduleLoading() {
  $('#weekLabel').textContent = `${formatDate(state.weekStart, { day: 'numeric', month: 'long' })} – ${formatDate(addDays(state.weekStart, 5), { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('#schedulePublicationState').innerHTML = '<div class="publication-banner"><div><strong>טוען את השבוע…</strong><small>השיבוץ יופיע מיד.</small></div><span class="loading-dot"></span></div>';
  $('#scheduleWarnings').innerHTML = '';
  $('#scheduleExport').className = `schedule-wrap mode-${state.scheduleMode}`;
  $('#scheduleExport').innerHTML = '<div class="schedule-loading"><span></span><span></span><span></span><p>טוען שיבוצים…</p></div>';
  $('#scheduleAbsences').innerHTML = '';
}
async function fetchScheduleWeek(weekStart, { force = false, apply = true } = {}) {
  const key = scheduleCacheKey(weekStart);
  const cached = state.weekCache.get(key);
  if (!force && cached && Date.now() - cached.fetchedAt < 180000) {
    if (apply) { applySchedulePayload(cached.payload); renderSchedule(); }
    return cached.payload;
  }
  const revision = state.dataRevision;
  const requestId = apply ? ++state.weekRequestId : state.weekRequestId;
  if (apply) { state.scheduleLoading = true; document.body.classList.add('schedule-is-loading'); }
  let request = null;
  try {
    request = !force ? state.weekInflight.get(key) : null;
    if (!request) {
      request = apiFetch(`/api/shifts?week_start=${key}`, { timeout: 9000 });
      state.weekInflight.set(key, request);
      (state.weekLatestRequest ||= new Map()).set(key, request);
    }
    const payload = await request;
    if (revision !== state.dataRevision || state.weekLatestRequest?.get(key) !== request) return null;
    cacheSchedulePayload(key, payload);
    if (apply && requestId === state.weekRequestId && key === scheduleCacheKey()) {
      applySchedulePayload(payload);
      renderSchedule();
      setSyncState('online', 'מעודכן בזמן אמת');
    }
    return payload;
  } catch (error) {
    if (apply) showToast(error.message, 'error');
    throw error;
  } finally {
    if (request && state.weekInflight.get(key) === request) state.weekInflight.delete(key);
    if (apply && requestId === state.weekRequestId) {
      state.scheduleLoading = false;
      document.body.classList.remove('schedule-is-loading');
    }
  }
}
function prefetchAdjacentWeeks() {
  if(state.activeTab!=='schedule'||document.hidden||navigator.connection?.saveData)return;
  const weeks = [addDays(state.weekStart, -7), addDays(state.weekStart, 7)];
  const run = () => weeks.forEach((week) => {
    const cached = state.weekCache.get(scheduleCacheKey(week));
    if (!cached || Date.now() - cached.fetchedAt > 180000) fetchScheduleWeek(week, { apply: false }).catch(() => {});
  });
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 1800 }); else setTimeout(run, 300);
}
async function refreshScheduleWeek({ force = true } = {}) {
  await fetchScheduleWeek(state.weekStart, { force, apply: true });
  const today = dateISO(new Date());
  if (currentWeekDates().some((date) => dateISO(date) === today)) state.todayShifts = state.shifts.filter((shift) => shift.shift_date === today);
}
async function setWeek(date) {
  const target = startOfWeek(date); const key = scheduleCacheKey(target);
  if (key === scheduleCacheKey() && !state.scheduleLoading) return;
  state.weekStart = target; state.expandedWeekDay = null; state.scheduleIssuesOpen = false;
  const cached = state.weekCache.get(key);
  if (cached) {
    applySchedulePayload(cached.payload); renderSchedule();
    const stale = Date.now() - cached.fetchedAt > 30000;
    if (stale) fetchScheduleWeek(target, { force: true, apply: true }).then(prefetchAdjacentWeeks).catch(() => {}); else prefetchAdjacentWeeks();
    return;
  }
  renderScheduleLoading();
  try { await fetchScheduleWeek(target, { force: false, apply: true }); prefetchAdjacentWeeks(); } catch {}
}

async function refreshAll(showSuccess = false) {
  if (state.refreshing) { state.refreshQueued = true; return; }
  state.refreshing = true; const button = $('#refreshBtn'); if (button) setBusy(button, true, 'מעדכן…'); setSyncState('syncing', 'מעדכן נתונים…');
  try {
    const revision = state.dataRevision, weekKey = scheduleCacheKey(), weekRequestId = state.weekRequestId;
    const selectedDaily = state.dailyDate, selectedAttendance = state.attendanceDate, selectedMonth = monthParam(state.calendarMonth);
    const url = `/api/data?week_start=${dateISO(state.weekStart)}&attendance_date=${state.attendanceDate}&daily_date=${state.dailyDate}&calendar_month=${monthParam(state.calendarMonth)}`;
    const data = await apiFetch(url);
    if (revision !== state.dataRevision || weekKey !== scheduleCacheKey() || selectedDaily !== state.dailyDate || selectedAttendance !== state.attendanceDate || selectedMonth !== monthParam(state.calendarMonth)) {
      state.refreshQueued = true; return;
    }
    if (weekRequestId !== state.weekRequestId) {
      Object.assign(data, schedulePayloadFromState());
    }
    Object.assign(state, {
      profile: data.profile,
      classes: data.classes,
      employees: data.employees,
      constraints: data.constraints,
      settings: data.settings,
      shifts: data.shifts,
      todayShifts: data.todayShifts || [],
      attendance: data.attendance,
      todayAttendance: data.todayAttendance || [],
      todayOperations: data.todayOperations || [],
      dailyOperations: data.dailyOperations || [],
      dailyShifts: data.dailyShifts || [],
      dailyAttendance: data.dailyAttendance || [],
      dailyScheduleMeta: data.dailyScheduleMeta || null,
      requests: data.requests,
      requestMessages: data.requestMessages || [],
      acknowledgements: data.acknowledgements,
      announcements: data.announcements,
      announcementRecipients: data.announcementRecipients || [],
      announcementReads: data.announcementReads,
      tasks: data.tasks,
      taskAssignees: data.taskAssignees,
      calendarEvents: data.calendarEvents,
      notifications: data.notifications || [],
      publication: data.publication || null,
      scheduleChanges: data.scheduleChanges || [],
      scheduleAbsences: data.scheduleAbsences || [],
    });
    cacheSchedulePayload(scheduleCacheKey(), schedulePayloadFromState());
    if(canManageDailyOperations()) state.dailyCache.set(state.dailyDate,{ operations:state.dailyOperations,shifts:state.dailyShifts,attendance:state.dailyAttendance,scheduleMeta:state.dailyScheduleMeta,fetchedAt:Date.now() });
    state.calendarCache.set(monthParam(state.calendarMonth), { events: state.calendarEvents, fetchedAt: Date.now() });
    state.lastRefreshAt = Date.now(); applyPermissions(); populateSelects(); renderAll(); prefetchAdjacentWeeks(); setSyncState('online', 'מעודכן בזמן אמת');
    if(state.activeTab==='employees')void loadEmployeeActivity(showSuccess);
    prefetchCalendarMonths();
    if (showSuccess) showToast('הנתונים עודכנו', 'success');
  } catch (error) {
    setSyncState(navigator.onLine ? 'error' : 'offline', navigator.onLine ? 'העדכון נכשל — נסו רענון' : 'אין חיבור'); showToast(error.message, 'error');
  } finally { state.refreshing = false; if (button) setBusy(button, false); if (state.refreshQueued) { state.refreshQueued = false; setTimeout(() => refreshAll(), 0); } }
}
function subscribeRealtime() {
  if (!state.realtimeClient) return;
  if (state.realtimeChannel) state.realtimeClient.removeChannel(state.realtimeChannel);
  state.realtimeChannel = state.realtimeClient.channel('hadas-public-refresh').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'hadas_realtime_events' }, (payload) => {
    const topic = String(payload?.new?.topic || 'refresh');
    if (window.HadasLibrary?.handleRealtime(topic)) return;
    state.realtimeTopics.add(topic);
    clearTimeout(state.reloadTimer);
    state.reloadTimer = setTimeout(async () => {
      const topics = new Set(state.realtimeTopics); state.realtimeTopics.clear();
      const onlyTopics = (allowed) => [...topics].every((item) => allowed.has(item));
      try {
        if (state.activeTab === 'daily' && canManageDailyOperations() && onlyTopics(new Set(['hadas_daily_operations','hadas_attendance','hadas_shifts','hadas_schedule_publications','hadas_schedule_changes']))) {
          invalidateDailyCache(state.dailyDate); await loadDailyOperations(state.dailyDate, { force:true }); return;
        }
        if (state.activeTab === 'schedule' && onlyTopics(new Set(['hadas_shifts','hadas_schedule_acknowledgements','hadas_schedule_publications','hadas_schedule_changes','hadas_app_settings']))) {
          await refreshScheduleWeek({ force:true }); return;
        }
        if (state.activeTab === 'calendar' && onlyTopics(new Set(['hadas_calendar_events']))) {
          await setCalendarMonth(state.calendarMonth, { force:true }); return;
        }
        const elapsed = Date.now() - state.lastRefreshAt;
        if (elapsed < 1200) {
          clearTimeout(state.reloadTimer);
          state.reloadTimer = setTimeout(() => refreshAll().catch(() => {}), 1250 - elapsed);
          return;
        }
        await refreshAll();
      } catch {}
    }, 650);
  }).subscribe((status) => {
    if (status === 'SUBSCRIBED') setSyncState('online', 'מעודכן בזמן אמת');
    else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) setSyncState('error', 'עדכון חי נותק — קיים רענון אוטומטי');
  });
  clearInterval(state.pollTimer); state.pollTimer = setInterval(() => { if (!document.hidden && Date.now() - state.lastRefreshAt > 90000) refreshAll(); }, 120000);
}

function employeePickerHtml(name, selected = []) {
  const chosen = new Set(selected);
  return state.employees.filter((employee) => employee.active).map((employee) => `<label class="employee-check"><input type="checkbox" name="${name}" value="${employee.id}" ${chosen.has(employee.id) ? 'checked' : ''}/><span>${escapeHtml(employee.full_name)}<small> ${escapeHtml(employee.job_title)}</small></span></label>`).join('');
}
function populateSelects() {
  const classOptions = state.classes.filter((item) => item.active).map((item) => `<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('');
  const employeeOptions = state.employees.filter((item) => item.active && item.is_schedulable !== false).map((item) => `<option value="${item.id}">${escapeHtml(item.full_name)} — ${escapeHtml(item.job_title)}</option>`).join('');
  if(!$('#shiftDialog').open){
    $('#shiftForm [name="class_id"]').innerHTML = classOptions;
    $('#shiftForm [name="employee_id"]').innerHTML = employeeOptions;
  }
  // Preserve the in-progress class choice when background data refreshes.
  const employeeClassSelect = $('#employeeForm [name="primary_class_id"]');
  const selectedClassId = employeeClassSelect.value;
  const selectedClassLabel = employeeClassSelect.selectedOptions[0]?.textContent || "";
  employeeClassSelect.innerHTML = '<option value="">ללא כיתה קבועה</option>' + classOptions;
  if (selectedClassId) {
    if (![...employeeClassSelect.options].some(option=>option.value===selectedClassId)) {
      const priorClass=classById(selectedClassId);
      employeeClassSelect.add(new Option(priorClass?.name || selectedClassLabel || "כיתה משויכת",selectedClassId));
    }
    employeeClassSelect.value=selectedClassId;
  }
  if(!$('#requestDialog').open)$('#requestForm [name="target_employee_id"]').innerHTML = '<option value="">בחרו תאריך כדי לראות עובדים זמינים</option>';
  if(!$('#announcementForm [name="class_id"]').closest('dialog')?.open)$('#announcementForm [name="class_id"]').innerHTML = `<option value="">בחר כיתה</option>${classOptions}`;
  if(!$('#taskForm [name="target_id"]').closest('dialog')?.open)$('#taskForm [name="target_id"]').innerHTML = `<option value="">בחר כיתה</option>${classOptions}`;
  if(!$('#calendarForm [name="class_id"]').closest('dialog')?.open)$('#calendarForm [name="class_id"]').innerHTML = `<option value="">ללא</option>${classOptions}`;
  if(!$('#announcementEmployeesField').closest('dialog')?.open)$('#announcementEmployeesField').innerHTML = employeePickerHtml('announcement_employee_ids');
  if(!$('#taskEmployeesField').closest('dialog')?.open)$('#taskEmployeesField').innerHTML = employeePickerHtml('task_employee_ids');
  const classFilter=$('#employeeClassFilter').value;
  $('#employeeClassFilter').innerHTML = `<option value="all">כל הכיתות</option><option value="none">ללא כיתה</option>${classOptions}`;
  if(classFilter&&[...$('#employeeClassFilter').options].some(o=>o.value===classFilter))$('#employeeClassFilter').value=classFilter;
}
function renderPanel(tab) {
  if (tab === 'library') return window.HadasLibrary?.open();
  if (tab === 'dashboard') return renderDashboard();
  if (tab === 'schedule') return renderSchedule();
  if (tab === 'requests') return renderRequests();
  if (tab === 'daily' && canManageDailyOperations()) return renderDailyOperations();
  if (tab === 'attendance') return renderAttendance();
  if (tab === 'announcements') return renderAnnouncements();
  if (tab === 'tasks') return renderTasks();
  if (tab === 'calendar') return renderCalendar();
  if (tab === 'employees' && isManager()) return renderEmployees();
}
function renderAll() { if(state.activeTab!=='dashboard')renderDashboard(); renderPanel(state.activeTab); renderNavBadges(); }
function renderNavBadges() {
  const unread = state.announcements.filter((announcement) => announcement.requires_acknowledgement !== false && !state.announcementReads.some((read) => read.announcement_id === announcement.id && read.employee_id === state.profile.id)).length;
  const openTasks = activeTaskAssignments().length;
  const notificationCount = state.notifications.filter(notificationIsUnread).length;
  for (const [id, count] of [['announcementBadge', unread], ['taskBadge', openTasks], ['notificationBadge', notificationCount]]) { const element = $(`#${id}`); if (!element) continue; element.textContent = count > 99 ? '99+' : String(count); element.classList.toggle('hidden', !count); }
}

function coverageFor(rows, dateValue = dateISO(new Date())) {
  const count = new Set(rows.map((shift) => shift.employee_id)).size;
  const open = timeToMinutes(state.settings.opening_time || '07:30');
  const close = timeToMinutes(closingTimeForDate(dateValue));
  const slot = Number(state.settings.validation_slot_minutes || 30);
  const closingWindow = Number(state.settings.closing_window_minutes || 30);
  const requireLeader = state.settings.require_leader !== false;
  let closing = Infinity; let leader = true; let ok = true;
  for (let minute = open; minute < close; minute += slot) {
    const end = Math.min(minute + slot, close);
    const startText = minutesLabel(minute); const endText = minutesLabel(end);
    const active = rows.filter((shift) => overlaps(shift.start_time, shift.end_time, startText, endText));
    const activeCount = new Set(active.map((shift) => shift.employee_id)).size;
    const required = minute >= close - closingWindow ? Number(state.settings.closing_required_staff || 3) : Number(state.settings.required_staff || 4);
    if (minute >= close - closingWindow) closing = Math.min(closing, activeCount);
    if (activeCount < required) ok = false;
    if (requireLeader && !active.some((shift) => ['teacher', 'lead'].includes(shift.shift_role))) { leader = false; ok = false; }
  }
  if (!Number.isFinite(closing)) closing = 0;
  return { count, closing, leader, ok };
}
function todayAttendanceForShift(shiftId) {
  return (state.todayAttendance || []).find((row) => row.shift_id === shiftId) || null;
}
function todayOperationForShift(shiftId) {
  return (state.todayOperations || []).find((row) => row.shift_id === shiftId) || null;
}
function effectiveTodayShift(shift) {
  const attendance = todayAttendanceForShift(shift.id);
  const operation = todayOperationForShift(shift.id);
  const status = attendance?.status || (operation?.operation_type === 'early_release' ? 'left_early' : operation?.operation_type) || 'scheduled';
  if (['absent','sick'].includes(status)) return null;
  return {
    ...shift,
    start_time: attendance?.actual_start || (status === 'late' ? operation?.start_time : null) || shift.start_time,
    end_time: attendance?.actual_end || (status === 'left_early' ? operation?.end_time : null) || shift.end_time,
  };
}
function todayReplacementRange(operation, shifts) {
  const original = shifts.find((row) => row.id === operation.shift_id);
  const affected = dailyAffectedRange(operation, original);
  return {
    start: trimTime(operation.replacement_start) || affected.start,
    end: trimTime(operation.replacement_end) || affected.end,
  };
}
function todayOperationalReplacementRows(shifts) {
  return (state.todayOperations || []).filter((operation) => operation.status === 'resolved' && operation.replacement_employee_id && operation.class_id).map((operation) => {
    const employee = employeeById(operation.replacement_employee_id);
    const range = todayReplacementRange(operation, shifts);
    if (!range.start || !range.end) return null;
    return {
      id: `daily-operation-${operation.id}`,
      employee_id: operation.replacement_employee_id,
      class_id: operation.class_id,
      shift_date: operation.operation_date,
      start_time: range.start,
      end_time: range.end,
      shift_role: employee?.can_lead || /(גננת|גנן|סייעת מובילה)/.test(String(employee?.job_title || '')) ? 'lead' : 'replacement',
      _dailyOperation: operation,
    };
  }).filter(Boolean);
}
function todayTransferForShift(shift) {
  return (state.todayOperations || []).find((operation) => operation.status === 'resolved'
    && operation.replacement_type === 'transfer'
    && operation.replacement_employee_id === shift.employee_id
    && operation.replacement_from_class_id === shift.class_id) || null;
}
function dashboardCoverageForClass(classId, dateValue, effectiveShifts, plannedShifts) {
  const open = timeToMinutes(state.settings.opening_time || '07:30');
  const close = timeToMinutes(closingTimeForDate(dateValue));
  const slot = Math.max(15, Number(state.settings.validation_slot_minutes || 30));
  const closingWindow = Math.max(0, Number(state.settings.closing_window_minutes || 30));
  const requireLeader = state.settings.require_leader !== false;
  let ok = true; let leader = true; let closing = Infinity; let minCount = Infinity;
  const base = effectiveShifts.filter((row) => row.class_id === classId);
  for (let minute = open; minute < close; minute += slot) {
    const slotStart = minutesLabel(minute); const slotEnd = minutesLabel(Math.min(minute + slot, close));
    const active = new Map();
    for (const shift of base.filter((row) => overlaps(row.start_time, row.end_time, slotStart, slotEnd))) {
      active.set(shift.employee_id, { leader: ['teacher','lead'].includes(shift.shift_role) });
    }
    for (const operation of state.todayOperations || []) {
      if (operation.status !== 'resolved' || !operation.replacement_employee_id) continue;
      const range = todayReplacementRange(operation, plannedShifts);
      if (!range.start || !range.end || !overlaps(range.start, range.end, slotStart, slotEnd)) continue;
      if (operation.class_id === classId) {
        const employee = employeeById(operation.replacement_employee_id);
        active.set(operation.replacement_employee_id, { leader:Boolean(employee?.can_lead || /(גננת|גנן|סייעת מובילה)/.test(String(employee?.job_title || ''))) });
      }
      if (operation.replacement_type === 'transfer' && operation.replacement_from_class_id === classId) active.delete(operation.replacement_employee_id);
    }
    const count = active.size;
    minCount = Math.min(minCount, count);
    if (minute >= close - closingWindow) closing = Math.min(closing, count);
    const required = minute >= close - closingWindow ? Number(state.settings.closing_required_staff || 3) : Number(state.settings.required_staff || 4);
    if (count < required) ok = false;
    if (requireLeader && ![...active.values()].some((item) => item.leader)) { leader = false; ok = false; }
  }
  if (!Number.isFinite(closing)) closing = 0;
  if (!Number.isFinite(minCount)) minCount = 0;
  return { count:minCount, closing, leader, ok };
}
function dashboardShiftTimeHtml(shift) {
  if (shift._dailyOperation) {
    return `<bdi class="time-value dashboard-effective-time dashboard-operational-time" dir="ltr"><span>${escapeHtml(trimTime(shift.start_time))}</span><i>–</i><span>${escapeHtml(trimTime(shift.end_time))}</span></bdi>`;
  }
  const transfer = todayTransferForShift(shift);
  if (transfer) {
    const target = classById(transfer.class_id);
    const range = todayReplacementRange(transfer, state.todayShifts || []);
    return `<span class="dashboard-operational-change">עבר/ה זמנית ל${escapeHtml(target?.name || 'כיתה אחרת')} · <bdi dir="ltr">${escapeHtml(range.start || '')}–${escapeHtml(range.end || '')}</bdi></span>`;
  }
  const attendance = todayAttendanceForShift(shift.id);
  const operation = todayOperationForShift(shift.id);
  const status = attendance?.status || (operation?.operation_type === 'early_release' ? 'left_early' : operation?.operation_type) || 'scheduled';
  if (status === 'sick') return '<span class="dashboard-attendance-absence">מחלה</span>';
  if (status === 'absent') return '<span class="dashboard-attendance-absence">נעדר/ה</span>';
  const start = trimTime(attendance?.actual_start || (status === 'late' ? operation?.start_time : null) || shift.start_time);
  const end = trimTime(attendance?.actual_end || (status === 'left_early' ? operation?.end_time : null) || shift.end_time);
  const late = status === 'late';
  const early = status === 'left_early';
  return `<bdi class="time-value dashboard-effective-time" dir="ltr"><span class="${late?'is-exception':''}">${escapeHtml(start)}</span><i>–</i><span class="${early?'is-exception':''}">${escapeHtml(end)}</span></bdi>`;
}
function shiftLineHtml(shift) {
  const employee = employeeById(shift.employee_id);
  const operation = shift._dailyOperation;
  const source = operation?.replacement_from_class_id ? classById(operation.replacement_from_class_id) : null;
  const subtitle = operation
    ? `${operation.replacement_type === 'transfer' ? 'מעבר תפעולי זמני' : 'כיסוי תפעולי'}${source ? ` מכיתת ${source.name}` : ''}`
    : `${SHIFT_ROLE_LABELS[shift.shift_role] || 'צוות'}${shift.public_note ? ` · ${shift.public_note}` : ''}`;
  return `<div class="employee-line ${operation ? 'is-operational-row' : ''}"><span><strong>${escapeHtml(employee?.full_name || 'עובד')}</strong><small>${escapeHtml(subtitle)}</small></span>${dashboardShiftTimeHtml(shift)}</div>`;
}
function renderDashboard() {
  const today=dateISO(new Date());
  const shifts=state.todayShifts.length?state.todayShifts:state.shifts.filter((shift)=>shift.shift_date===today&&shift.status==='published');
  const effectiveShifts=shifts.map(effectiveTodayShift).filter(Boolean);
  const operationalReplacements=todayOperationalReplacementRows(shifts);
  const mine=shifts.filter((shift)=>shift.employee_id===state.profile.id);
  const gridViewer=canViewScheduleGrid();
  const staffed=new Set([...effectiveShifts,...operationalReplacements].map((shift)=>shift.employee_id));
  const pending=state.requests.filter((request)=>request.status==='pending'||request.cancellation_status==='pending').length;
  const dueTasks=activeTaskAssignments().length;
  const unread=state.announcements.filter((announcement)=>announcement.requires_acknowledgement!==false&&!state.announcementReads.some((read)=>read.announcement_id===announcement.id&&read.employee_id===state.profile.id)).length;
  const unreadNotifications=state.notifications.filter(notificationIsUnread).length;
  const absentToday=new Set([
    ...state.scheduleAbsences.filter((item)=>item.absence_date===today).map((item)=>item.employee_id),
    ...state.todayAttendance.filter((item)=>['absent','sick'].includes(item.status)).map((item)=>item.employee_id),
  ]).size;
  const dailyOpen=state.dailyOperations.filter((item)=>item.status==='open'&&item.operation_date===today).length;
  const quickActions=isManager()?`<section class="quick-actions"><button data-dashboard-tab="daily" class="quick-sun"><span>⚡</span><strong>תפעול יומי</strong><small>${dailyOpen} אירועים פתוחים</small></button><button data-dashboard-tab="schedule" class="quick-blue"><span>▦</span><strong>בניית שיבוץ</strong><small>הוספה, בדיקה ופרסום</small></button><button data-dashboard-tab="employees" class="quick-lilac"><span>♙</span><strong>ניהול עובדים</strong><small>שעות, כיתה ואילוצים</small></button><button data-dashboard-tab="requests" class="quick-coral"><span>↔</span><strong>בקשות והחלפות</strong><small>${pending} ממתינים לטיפול</small></button></section>`:`<section class="quick-actions"><button data-dashboard-tab="schedule" class="quick-blue"><span>▦</span><strong>${gridViewer?'השיבוץ השבועי':'השיבוץ שלי'}</strong><small>${gridViewer?'צפייה בשיבוץ המורשה':'הימים והשעות שלי'}</small></button><button data-dashboard-tab="requests" class="quick-coral"><span>↔</span><strong>בקשה חדשה</strong><small>חופשה, מחלה או החלפה</small></button><button data-dashboard-tab="tasks" class="quick-lilac"><span>☑</span><strong>המשימות שלי</strong><small>${dueTasks} פתוחות</small></button><button data-dashboard-tab="announcements" class="quick-sun"><span>◉</span><strong>הודעות</strong><small>${unread} טרם נקראו</small></button></section>`;
  const summary=`<div class="dashboard-grid dashboard-action-grid">
    <article class="summary-card tone-blue"><span class="summary-icon">▦</span><span class="caption">השיבוץ שלי היום</span><span class="metric">${mine.length||'—'}</span><small>${mine.length?mine.map((shift)=>`${escapeHtml(classById(shift.class_id)?.name||'')} ${dashboardShiftTimeHtml(shift)}`).join(' · '):'אין שיבוץ'}</small></article>
    <button type="button" class="summary-card tone-lilac summary-card-button" data-dashboard-notifications><span class="summary-icon">🔔</span><span class="caption">עדכונים חדשים</span><span class="metric">${unreadNotifications}</span><small>בקשות, שיבוצים ופעולות שקשורות אליך</small><b class="card-link">פתיחת עדכונים ›</b></button>
    <button type="button" class="summary-card tone-coral summary-card-button" data-dashboard-tab="requests"><span class="summary-icon">↔</span><span class="caption">בקשות ממתינות</span><span class="metric">${pending}</span><small>${isManager()?'דורשות טיפול וקבלת החלטה':'הבקשות שלך והחלפות שמחכות לך'}</small><b class="card-link">לצפייה בבקשות ›</b></button>
    <button type="button" class="summary-card tone-sun summary-card-button" data-dashboard-tab="announcements"><span class="summary-icon">◉</span><span class="caption">הודעות שלא נקראו</span><span class="metric">${unread}</span><small>עדכונים חשובים מצוות המעון</small><b class="card-link">לצפייה בהודעות ›</b></button>
  </div>`;
  let details='';
  if(gridViewer){
    const visibleClasses=canViewClassSchedule()?state.classes.filter((item)=>item.id===state.profile.primary_class_id):state.classes.filter((item)=>item.active);
    const classCards=visibleClasses.map((item,index)=>{ const rows=sortScheduleRows([...shifts.filter((shift)=>shift.class_id===item.id),...operationalReplacements.filter((shift)=>shift.class_id===item.id)]); const result=dashboardCoverageForClass(item.id,today,effectiveShifts,shifts); return `<article class="class-card class-tone-${index%4}"><div class="class-card-top"><span class="class-symbol">${['☁','✿','☀','★'][index%4]}</span><div class="card-heading"><h3>${escapeHtml(item.name)}</h3><span class="status-chip ${result.ok?'ok':'error'}">${result.ok?'תקין':'דורש טיפול'}</span></div></div>${rows.length?rows.map(shiftLineHtml).join(''):'<div class="empty-state compact">אין שיבוץ להיום</div>'}<p class="small-note">${result.count} נוכחים/מתוכננים · ${result.closing} בסגירה${state.settings.require_leader!==false?` · ${result.leader?'יש אחראי/ת כיתה':'חסר/ה אחראי/ת כיתה'}`:''}</p></article>`; }).join('');
    details=`<div class="section-heading dashboard-section"><div><p class="eyebrow">תמונת מצב יומית</p><h2>${canViewClassSchedule()?'הכיתה שלי היום':'מצב הכיתות היום'}</h2><p class="muted">${staffed.size} עובדים משובצים · ${absentToday} בחופשה או בהיעדרות</p></div></div><div class="dashboard-grid class-grid">${classCards}</div>`;
  }else{
    details=`<div class="section-heading dashboard-section"><div><p class="eyebrow">היום שלי</p><h2>פרטי השיבוץ שלי</h2></div></div><div class="my-schedule-list">${mine.length?mine.map((shift)=>`<article class="my-day-card"><div class="my-day-date"><strong>${escapeHtml(classById(shift.class_id)?.name||'')}</strong><span>${dashboardShiftTimeHtml(shift)}</span></div><div class="my-day-shifts"><div class="shift-item"><strong>${SHIFT_ROLE_LABELS[shift.shift_role]}</strong><small>${escapeHtml(shift.public_note||'ללא הערה')}</small></div></div></article>`).join(''):'<div class="empty-state">אין לך שיבוץ היום.</div>'}</div>`;
  }
  $('#dashboardPanel').innerHTML=`<div class="dashboard-welcome"><div class="welcome-copy"><span class="welcome-kicker">✿ יום נעים במעון הדס</span><h2>שלום ${escapeHtml(state.profile.full_name)}</h2><p>${formatDate(today,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p></div><div class="welcome-illustration" aria-hidden="true"><span class="cloud cloud-one"></span><span class="cloud cloud-two"></span><span class="sun-shape">☀</span><span class="flower-shape">✿</span></div><span class="dashboard-role">${escapeHtml(ROLE_LABELS[state.profile.role]||state.profile.job_title)}</span></div>${summary}${quickActions}${details}`;
}

function compactProblemRanges(rows, includeCounts = false) {
  if (!rows.length) return '';
  const ranges = [];
  let current = { start: rows[0].start, end: rows[0].end, counts: includeCounts ? [rows[0].count] : [] };
  for (const row of rows.slice(1)) {
    if (row.start === current.end) {
      current.end = row.end;
      if (includeCounts) current.counts.push(row.count);
    } else {
      ranges.push(current);
      current = { start: row.start, end: row.end, counts: includeCounts ? [row.count] : [] };
    }
  }
  ranges.push(current);
  return ranges.map((range) => {
    const minimum = includeCounts && range.counts.length ? ` · בפועל לפחות ${Math.min(...range.counts)}` : '';
    return `${range.start}–${range.end}${minimum}`;
  }).join(', ');
}
function scheduleValidationKey() {
  const settingsKey = ['opening_time','closing_time','friday_closing_time','required_staff','closing_required_staff','closing_window_minutes','validation_slot_minutes','require_leader'].map((key) => `${key}:${state.settings[key] ?? ''}`).join('|');
  const shiftKey = state.shifts.map((shift) => `${shift.id}:${shift.shift_date}:${shift.class_id}:${shift.employee_id}:${trimTime(shift.start_time)}:${trimTime(shift.end_time)}:${shift.shift_role}:${shift.status}`).sort().join(';');
  const employeeKey = state.employees.filter((item) => item.active).map((employee) => `${employee.id}:${employee.weekly_hours ?? ''}:${employee.max_weekly_hours ?? ''}`).sort().join(';');
  const generalOffKey = (state.calendarEvents || []).filter((item) => item?.is_general_day_off).map((item) => String(item.event_date || '')).sort().join(',');
  return `${dateISO(state.weekStart)}|${settingsKey}|${shiftKey}|${employeeKey}|${generalOffKey}`;
}
function validateScheduleClient() {
  const validationKey = scheduleValidationKey();
  if (state.scheduleValidationCache.key === validationKey && state.scheduleValidationCache.value) return state.scheduleValidationCache.value;
  const issues = []; const warnings = [];
  const open = timeToMinutes(state.settings.opening_time || '07:30');
  const slot = Math.max(15, Number(state.settings.validation_slot_minutes || 30));
  const closingWindow = Math.max(15, Number(state.settings.closing_window_minutes || 30));
  const requireLeader = state.settings.require_leader !== false;
  const generalDayOffDates = new Set((state.calendarEvents || []).filter((item) => item?.is_general_day_off).map((item) => String(item.event_date || '')));
  for (const date of currentWeekDates().map(dateISO)) {
    if (generalDayOffDates.has(date)) continue;
    const close = timeToMinutes(closingTimeForDate(date));
    for (const classItem of state.classes.filter((item) => item.active)) {
      const classShifts=state.shifts.filter(row=>row.shift_date===date&&row.class_id===classItem.id);
      const staffProblems = []; const leaderProblems = [];
      for (let minute = open; minute < close; minute += slot) {
        const endMinute = Math.min(minute + slot, close);
        const startText = minutesLabel(minute); const endText = minutesLabel(endMinute);
        const rows = classShifts.filter((shift) => overlaps(shift.start_time, shift.end_time, startText, endText));
        const count = new Set(rows.map((shift) => shift.employee_id)).size;
        const required = minute >= close - closingWindow ? Number(state.settings.closing_required_staff || 3) : Number(state.settings.required_staff || 4);
        if (count < required) staffProblems.push({ start: startText, end: endText, count, required });
        if (requireLeader && !rows.some((shift) => ['teacher', 'lead'].includes(shift.shift_role))) leaderProblems.push({ start: startText, end: endText });
      }
      if (staffProblems.length || leaderProblems.length) {
        const details = [];
        if (staffProblems.length) details.push(`חוסר בכוח אדם: ${compactProblemRanges(staffProblems, true)}`);
        if (leaderProblems.length) details.push(`חסר/ה אחראי/ת כיתה: ${compactProblemRanges(leaderProblems)}`);
        issues.push({ id: `coverage-${date}-${classItem.id}`, kind: 'coverage', date, classId: classItem.id, title: `${classItem.name} · ${formatDate(date, { weekday: 'long', day: '2-digit', month: '2-digit' })}`, text: details.join(' · ') });
      }
    }
  }
  for (const employee of state.employees.filter((item) => item.active && item.is_schedulable !== false)) {
    const hours = state.shifts.filter((shift) => shift.employee_id === employee.id).reduce((sum, shift) => sum + (timeToMinutes(shift.end_time) - timeToMinutes(shift.start_time)) / 60, 0);
    if (employee.max_weekly_hours != null && hours > Number(employee.max_weekly_hours)) {
      issues.push({ id: `max-hours-${employee.id}`, kind: 'hours', employeeId: employee.id, title: employee.full_name, text: `שובץ ${hours.toFixed(1)} שעות ועבר את המקסימום השבועי ${Number(employee.max_weekly_hours).toFixed(1)}` });
    } else if (employee.weekly_hours != null && Math.abs(hours - Number(employee.weekly_hours)) >= 2) {
      warnings.push({ id: `hours-${employee.id}`, kind: 'hours', employeeId: employee.id, title: employee.full_name, text: `שובץ ${hours.toFixed(1)} שעות מתוך ${Number(employee.weekly_hours).toFixed(1)}` });
    }
  }
  const result = { errors: issues, warnings };
  state.scheduleValidationCache = { key: validationKey, value: result };
  return result;
}
function minutesLabel(value) { return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`; }
function toggleScheduleIssues() {
  if (!isManager()) return;
  state.scheduleIssuesOpen = !state.scheduleIssuesOpen;
  const toggle = $('#scheduleIssuesToggle'); const panel = $('#scheduleWarnings');
  toggle.setAttribute('aria-expanded', String(state.scheduleIssuesOpen));
  panel.classList.toggle('hidden', !state.scheduleIssuesOpen);
  if (state.scheduleIssuesOpen) requestAnimationFrame(() => panel.scrollIntoView({ behavior:'smooth', block:'nearest' }));
}
function renderWarnings() {
  const panel = $('#scheduleWarnings'); const toggle = $('#scheduleIssuesToggle'); const count = $('#scheduleIssuesCount');
  if (!isManager()) { panel.innerHTML = ''; panel.classList.add('hidden'); return; }
  const validation = validateScheduleClient();
  state.scheduleIssueMap = new Map([...validation.errors, ...validation.warnings].map((item) => [item.id, item]));
  const total = validation.errors.length + validation.warnings.length;
  toggle.classList.toggle('has-errors', validation.errors.length > 0);
  toggle.classList.toggle('has-warnings', validation.errors.length === 0 && validation.warnings.length > 0);
  toggle.classList.toggle('is-ok', total === 0);
  toggle.querySelector('i').textContent = validation.errors.length ? '!' : validation.warnings.length ? 'i' : '✓';
  count.textContent = validation.errors.length ? `${validation.errors.length} שגיאות · ${validation.warnings.length} התראות` : validation.warnings.length ? `${validation.warnings.length} התראות` : 'הכול תקין';
  toggle.setAttribute('aria-expanded', String(state.scheduleIssuesOpen));
  panel.classList.toggle('hidden', !state.scheduleIssuesOpen);
  if (!state.scheduleIssuesOpen) { panel.innerHTML=''; return; }
  if (!total) {
    panel.innerHTML = '<div class="schedule-health-card is-ok"><span>✓</span><div><strong>השיבוץ עומד בבדיקות התקינה</strong><small>לא נמצאו חוסרים או חריגות שעות בשבוע המוצג.</small></div></div>';
    return;
  }
  const errorCards = validation.errors.map((item) => {
    const isCoverage = item.kind === 'coverage';
    const fixText = isCoverage ? 'הדרך המהירה: הצגת עובדים מתאימים לשעות החסרות.' : 'הדרך המהירה: פתיחת כרטיס העובד ובדיקת היקף השעות.';
    return `<article class="schedule-issue-card is-error" data-issue-card="${escapeHtml(item.id)}"><div class="issue-icon">!</div><div class="issue-copy"><span class="issue-level">חוסם פרסום</span><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.text)}</p><small>${fixText}</small></div><div class="issue-actions">${isCoverage ? `<button type="button" class="primary-btn" data-issue-id="${escapeHtml(item.id)}" data-fix-action="suggest">הצגת עובדים מתאימים</button><button type="button" class="ghost-btn" data-issue-id="${escapeHtml(item.id)}" data-fix-action="add">הוספה ידנית</button>` : `<button type="button" class="primary-btn" data-issue-id="${escapeHtml(item.id)}" data-fix-action="employee">פתיחת כרטיס עובד</button>`}</div></article>`;
  }).join('');
  const warningCards = validation.warnings.map((item) => `<article class="schedule-issue-card is-warning" data-issue-card="${escapeHtml(item.id)}"><div class="issue-icon">i</div><div class="issue-copy"><span class="issue-level">מומלץ לבדוק</span><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.text)}</p><small>ההתראה אינה חוסמת את הפרסום.</small></div><div class="issue-actions"><button type="button" class="ghost-btn" data-issue-id="${escapeHtml(item.id)}" data-fix-action="employee">בדיקת העובד</button></div></article>`).join('');
  panel.innerHTML = `<section class="schedule-issues-panel"><header><div><strong>בדיקות התקינה של השבוע</strong><small>השגיאות האדומות דורשות תיקון לפני פרסום.</small></div><button type="button" class="ghost-btn" data-fix-action="settings">שינוי הגדרות תקינה</button></header><div class="warning-details-list">${errorCards}${warningCards}</div></section>`;
}
function focusScheduleIssue(issue) {
  const index = currentWeekDates().findIndex((date) => dateISO(date) === issue.date);
  state.scheduleDay = Math.max(0, index); state.scheduleMode = 'day';
  storageSet('localStorage', 'hadas-schedule-mode', 'day'); storageSet('localStorage', 'hadas-schedule-day', state.scheduleDay);
  renderSchedule();
  requestAnimationFrame(() => {
    const card = document.querySelector(`[data-day-class="${issue.classId}"]`);
    if (card) { card.classList.add('attention-pulse'); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => card.classList.remove('attention-pulse'), 1800); }
  });
}
function handleScheduleWarningClick(event) {
  const settingsButton=event.target.closest('[data-fix-action="settings"]');
  if(settingsButton)return openSettings();
  const button = event.target.closest('[data-issue-id]'); if (!button) return;
  const issue = state.scheduleIssueMap.get(button.dataset.issueId); if (!issue) return;
  const action=button.dataset.fixAction||'';
  if (issue.kind === 'hours' || action==='employee') {
    switchTab('employees');
    const card = document.querySelector(`[data-employee-card="${issue.employeeId}"]`);
    if (card) { card.classList.add('attention-pulse'); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => card.classList.remove('attention-pulse'), 1800); }
    return;
  }
  if(action==='add')return openShiftDialog({shift_date:issue.date,class_id:issue.classId});
  if(action==='suggest')return showSuggestions(issue.date,issue.classId,null);
  focusScheduleIssue(issue);
}

function renderPublicationState() {
  const drafts=state.shifts.filter((shift)=>shift.status==='draft').length;
  const published=state.publication?.published_at;
  const button=$('#publishScheduleBtn');
  if(button){
    const clean=Boolean(published)&&drafts===0;
    button.classList.add('publication-toggle'); button.classList.toggle('is-published',clean); button.classList.toggle('has-drafts',drafts>0); button.classList.toggle('is-unpublished',!clean);
    button.innerHTML=clean?'<span class="publication-toggle-dot"></span><span>מפורסם</span>':`<span class="publication-toggle-dot"></span><span>${published?'שינויים לא פורסמו':'לא פורסם'}</span>`;
  }
  const teacherPreview = !isManager() && /גנ(?:נ|ן)/.test(String(state.profile?.job_title || ''));
  const text=drafts
    ? teacherPreview
      ? `<div class="publication-banner compact draft"><div><strong>תצוגת גננת · השיבוץ עדיין בטיוטה</strong><small>ניתן לצפות בכל הכיתות, אך השיבוצים עשויים להשתנות עד הפרסום.</small></div></div>`
      : `<div class="publication-banner compact draft"><div><strong>${drafts} שינויים ממתינים לפרסום</strong><small>הצוות ממשיך לראות את הגרסה האחרונה שפורסמה.</small></div></div>`
    : published
      ? `<div class="publication-banner compact published"><div><strong>השבוע מפורסם</strong><small>גרסה ${state.publication.revision||1} · ${formatDate(published,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</small></div></div>`
      : '<div class="publication-banner compact"><div><strong>השבוע טרם פורסם</strong><small>פרסום מתבצע מהכפתור למעלה.</small></div></div>';
  $('#schedulePublicationState').innerHTML=text;
}
function shiftCardHtml(shift, compact = false) {
  const employee=employeeById(shift.employee_id);
  const roleClass=`role-${shift.shift_role||'staff'}`;
  const roleLabel=(compact?SHIFT_ROLE_LABELS:SHIFT_ROLE_SHORT_LABELS)[shift.shift_role]||'צוות';
  return `<article class="shift-item ${roleClass} ${shift.status==='draft'?'is-draft':''} ${compact?'shift-card':''} ${isManager()?'is-editable':''}" data-shift-id="${shift.id}" ${isManager()?`data-action="edit" data-id="${shift.id}" role="button" tabindex="0" aria-label="עריכת השיבוץ של ${escapeHtml(employee?.full_name||'עובד')}"`:''}><div class="shift-main"><strong>${escapeHtml(employee?.full_name||'עובד')}</strong><span class="shift-time">${timeHtml(shift.start_time,shift.end_time)}</span><small class="shift-meta">${escapeHtml(roleLabel)}${shift.public_note?` · ${escapeHtml(shift.public_note)}`:''}${earlyFinishNote(shift)}</small></div>${isManager()?'<span class="shift-edit-hint" aria-hidden="true">✎</span>':''}</article>`;
}
function renderMobileWeekClass(classItem, date) {
  const iso = dateISO(date);
  const rows = sortScheduleRows(state.shifts.filter((shift) => shift.shift_date === iso && shift.class_id === classItem.id));
  const coverage = coverageFor(rows, iso);
  return `<section class="mobile-week-class"><div class="mobile-week-class-head"><div><h4>${escapeHtml(classItem.name)}</h4><small>${coverage.count} משובצים · ${coverage.closing} בסגירה</small></div><span class="status-chip ${coverage.ok ? 'ok' : 'error'}">${coverage.ok ? 'תקין' : 'דורש טיפול'}</span></div><div class="mobile-week-class-shifts">${rows.length ? rows.map((shift) => shiftCardHtml(shift, true)).join('') : '<div class="empty-state compact">אין שיבוצים בכיתה</div>'}</div>${isManager() ? `<button class="mobile-add-shift" data-action="add" data-date="${iso}" data-class="${classItem.id}">＋ הוספת עובד לכיתה</button>` : ''}</section>`;
}
function renderMobileWeekDay(date, index) {
  const iso = dateISO(date);
  const dayRows = state.shifts.filter((shift) => shift.shift_date === iso);
  const classResults = visibleScheduleClasses().map((item) => coverageFor(dayRows.filter((shift) => shift.class_id === item.id), iso));
  const issues = classResults.filter((result) => !result.ok).length;
  const open = state.expandedWeekDay === index;
  return `<details class="mobile-week-day ${issues ? 'has-issue' : ''}" data-day-index="${index}" ${open ? 'open' : ''}><summary><span class="mobile-week-day-name"><strong>${DAY_NAMES[date.getDay()]}</strong><small>${formatDate(date, { day: '2-digit', month: '2-digit' })}</small></span><span class="mobile-week-day-stats"><b>${new Set(dayRows.map((shift) => shift.employee_id)).size}</b><small>עובדים</small></span><span class="mobile-week-day-status ${issues ? 'issue' : 'ok'}">${issues ? `${issues} כיתות לבדיקה` : 'כל הכיתות תקינות'}</span><span class="mobile-week-chevron">⌄</span></summary><div class="mobile-week-day-body">${visibleScheduleClasses().map((item) => renderMobileWeekClass(item, date)).join('')}</div></details>`;
}
function renderScheduleWeek() {
  const dates = currentWeekDates();
  const header = dates.map((date) => `<th><strong>${DAY_NAMES[date.getDay()]}</strong><small>${formatDate(date, { day: '2-digit', month: '2-digit' })}</small></th>`).join('');
  const rows = visibleScheduleClasses().map((classItem) => `<tr><td class="class-name">${escapeHtml(classItem.name)}</td>${dates.map((date) => { const iso = dateISO(date); const shifts = sortScheduleRows(state.shifts.filter((shift) => shift.shift_date === iso && shift.class_id === classItem.id)); return `<td><div class="schedule-cell">${shifts.map((shift) => shiftCardHtml(shift)).join('')}<div class="cell-footer manager-only ${isManager() ? '' : 'hidden'}"><button class="mini-btn cell-action" data-action="add" data-date="${iso}" data-class="${classItem.id}">＋ הוספת שיבוץ</button></div></div></td>`; }).join('')}</tr>`).join('');
  const desktop = `<div class="schedule-desktop-week"><div class="schedule-table-scroll"><table class="schedule-table"><thead><tr><th class="class-name">כיתה</th>${header}</tr></thead><tbody>${rows}</tbody></table></div></div>`;
  const mobile = `<div class="schedule-mobile-week"><div class="mobile-week-intro"><span>שבוע מלא בלי גלילה לצדדים</span><small>לחץ על יום כדי לפתוח את כל הכיתות והשיבוצים.</small></div>${dates.map(renderMobileWeekDay).join('')}</div>`;
  return desktop + mobile;
}
function renderScheduleDay() {
  const date = currentWeekDates()[Math.min(Math.max(state.scheduleDay, 0), 5)] || currentWeekDates()[0]; const iso = dateISO(date);
  return `<div class="day-view-heading"><strong>${DAY_NAMES[date.getDay()]}</strong><span>${formatDate(date, { day: 'numeric', month: 'long' })}</span></div><div class="day-schedule-grid">${visibleScheduleClasses().map((classItem) => { const rows = sortScheduleRows(state.shifts.filter((shift) => shift.shift_date === iso && shift.class_id === classItem.id)); const coverage = coverageFor(rows, iso); return `<article class="day-class-card" data-day-class="${classItem.id}"><div class="card-heading"><div><h3>${escapeHtml(classItem.name)}</h3><p>${coverage.count} משובצים · ${coverage.closing} בסגירה</p></div><span class="status-chip ${coverage.ok ? 'ok' : 'error'}">${coverage.ok ? 'תקין' : 'חוסר'}</span></div><div class="day-shifts">${rows.length ? rows.map((shift) => shiftCardHtml(shift, true)).join('') : '<div class="empty-state compact">אין שיבוצים</div>'}</div>${isManager() ? `<button class="secondary-btn full-button" data-action="add" data-date="${iso}" data-class="${classItem.id}">＋ הוספת עובד</button>` : ''}</article>`; }).join('')}</div>`;
}
function renderScheduleMine() {
  const cards=currentWeekDates().map((date)=>{const iso=dateISO(date),rows=sortScheduleRows(state.shifts.filter((shift)=>shift.shift_date===iso&&shift.employee_id===state.profile.id));const shifts=rows.length?rows.map((row)=>`<div class="v033-personal-shift"><strong>${escapeHtml(classById(row.class_id)?.name||'ללא כיתה')}</strong><b>${escapeHtml(trimTime(row.start_time))}–${escapeHtml(trimTime(row.end_time))}</b><small>${escapeHtml(SHIFT_ROLE_LABELS[row.shift_role]||'צוות')}</small></div>`).join(''):'<div class="v033-personal-empty">אין שיבוץ</div>';return `<article class="v033-personal-day"><header><strong>${escapeHtml(DAY_NAMES[date.getDay()])}</strong><span>${escapeHtml(formatDate(iso,{day:'numeric',month:'numeric'}))}</span></header>${shifts}</article>`;}).join('');
  return `<div class="v033-week-scroll-shell v034-mine-week"><div class="v033-week-swipe-hint"><span>השבוע שלי מוצג לרוחב · החליקו לצדדים</span></div><div class="v033-personal-week" role="region" tabindex="0" aria-label="השיבוץ האישי לכל השבוע">${cards}</div></div>`;
}
function absenceLabel(type) { return type === 'leave' ? 'חופשה מאושרת' : type === 'day_off' ? 'יום חופשי מאושר' : type === 'sick' ? 'מחלה מאושרת' : type === 'fixed_day_off' ? 'יום חופשי קבוע' : type === 'day_off_worked' ? 'משובץ/ת ביום חופשי קבוע' : 'לא זמין/ה'; }
function absenceIcon(type) { return type === 'leave' ? '☀' : type === 'day_off' || type === 'fixed_day_off' ? '⌂' : type === 'sick' ? '✚' : type === 'day_off_worked' ? '✓' : '•'; }
function renderAbsenceDay(date) {
  const iso = typeof date === 'string' ? date : dateISO(date);
  const rows = state.scheduleAbsences.filter((item) => item.absence_date === iso);
  const unavailable=rows.filter((item)=>item.absence_type!=='day_off_worked');
  const available=Math.max(0,state.employees.filter((employee)=>employee.active&&employee.is_schedulable!==false&&onStaffDate(employee,iso)).length-unavailable.length);
  return `<article class="absence-day-card ${rows.length ? 'has-absences' : ''}"><div class="absence-day-heading"><div><strong>${DAY_NAMES[parseDateValue(iso).getDay()]}</strong><span>${formatDate(iso, { day: '2-digit', month: '2-digit' })} · ${available} זמינים</span></div><span class="absence-count" title="לא זמינים">${unavailable.length}</span></div><div class="absence-people">${rows.length ? rows.map((item) => {const kind=item.absence_kind||'one_time_absence';return `<div class="absence-person type-${item.absence_type} ${kind.replaceAll('_','-')}"><span class="absence-icon">${absenceIcon(item.absence_type)}</span><span><strong>${escapeHtml(employeeById(item.employee_id)?.full_name || item.employee_name || 'עובד')}</strong><small>${absenceLabel(item.absence_type)}${fixedClassLabel(item.employee_id)?` · ${escapeHtml(fixedClassLabel(item.employee_id))}`:''}</small></span></div>`;}).join('') : '<span class="absence-empty">כל העובדים זמינים לפי כרטיסי העובד והבקשות</span>'}</div></article>`;
}
function renderScheduleAbsences() {
  const target = $('#scheduleAbsences');
  const dates = state.scheduleMode === 'day' ? [currentWeekDates()[Math.min(Math.max(state.scheduleDay, 0), 5)]] : currentWeekDates();
  const total = dates.reduce((sum, date) => sum + state.scheduleAbsences.filter((item) => item.absence_date === dateISO(date)&&item.absence_type!=='day_off_worked').length, 0);
  target.innerHTML = `<div class="absence-section-heading"><div><span class="section-icon">☀</span><div><p class="eyebrow">זמינות צוות</p><h3>${state.scheduleMode === 'day' ? 'מי לא זמין באותו יום' : 'מי לא זמין בכל יום השבוע'}</h3><small>כולל חופשות מאושרות, מחלה וימי חופש קבועים</small></div></div><span class="absence-total">${total} ימי אי־זמינות</span></div><div class="absence-grid ${state.scheduleMode === 'day' ? 'single-day' : ''}">${dates.map(renderAbsenceDay).join('')}</div>`;
}

function renderSchedule() {
  $('#weekLabel').textContent = `${formatDate(state.weekStart, { day: 'numeric', month: 'long' })} – ${formatDate(addDays(state.weekStart, 5), { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('#scheduleDaySelect').innerHTML = currentWeekDates().map((date, index) => `<option value="${index}" ${index === state.scheduleDay ? 'selected' : ''}>${DAY_NAMES[date.getDay()]} · ${formatDate(date, { day: '2-digit', month: '2-digit' })}</option>`).join('');
  $$('#scheduleMode [data-mode]').forEach((button) => button.classList.toggle('active', button.dataset.mode === state.scheduleMode));
  $('#scheduleDayField').classList.toggle('hidden', state.scheduleMode !== 'day');
  const exportElement = $('#scheduleExport'); exportElement.className = `schedule-wrap mode-${state.scheduleMode}`;
  exportElement.innerHTML = state.scheduleMode === 'day' ? renderScheduleDay() : state.scheduleMode === 'mine' ? renderScheduleMine() : renderScheduleWeek();
  renderWarnings(); renderPublicationState(); renderScheduleAbsences();
  const acknowledged = state.acknowledgements.some((row) => row.employee_id === state.profile.id);
  $('#ackScheduleBtn').textContent = acknowledged ? 'השיבוץ נקרא ✓' : 'קראתי את השיבוץ'; $('#ackScheduleBtn').disabled = acknowledged;
}
function employeePatternForDate(employeeId, dateValue) {
  const employee = employeeById(employeeId);
  if (!employee || !dateValue) return null;
  const weekday = parseDateValue(dateValue).getDay();
  return (employee.weekly_patterns || []).find((row) => Number(row.weekday) === weekday) || null;
}
function matchingCacheKey({ date, classId, start, end, role, shiftId = null }) {
  return [date, classId, start, end, role, shiftId || "new"].join("|");
}
function shiftRecommendationKey(form = $("#shiftForm")) {
  const data = formObject(form);
  return matchingCacheKey({ date:data.shift_date, classId:data.class_id, start:data.start_time, end:data.end_time, role:data.shift_role, shiftId:data.id || null });
}
async function fetchMatchingCandidates(context, { force = false, timeout = 8000 } = {}) {
  const key = matchingCacheKey(context);
  const cached = state.shiftSuggestionCache.get(key);
  if (!force && cached && Date.now() - cached.fetchedAt < 120000) return cached.result;
  const params = new URLSearchParams({
    date:context.date, class_id:context.classId, start_time:context.start, end_time:context.end,
    shift_role:context.role || 'staff', mode:context.shiftId ? 'replace' : 'add',
  });
  if (context.shiftId) params.set('exclude_shift_id', context.shiftId);
  const result = await apiFetch(`/api/suggestions?${params}`, { timeout });
  state.shiftSuggestionCache.set(key, { result, candidates:result.candidates || [], fetchedAt:Date.now() });
  return result;
}
function setShiftEmployeeOptions(candidates = [], selectedId = "") {
  const form = $("#shiftForm");
  state.shiftPickerCandidates = candidates;
  const current = selectedId || form.elements.employee_id.value || "";
  form.elements.employee_id.value = candidates.some((item) => item.employee_id === current) || employeeById(current) ? current : "";
  renderShiftEmployeePicker();
  updateShiftEmployeeHint();
}
function selectedShiftCandidate() {
  const employeeId = $("#shiftForm").elements.employee_id.value;
  return state.shiftPickerCandidates.find((item) => item.employee_id === employeeId) || null;
}
function candidateTypeText(candidate) {
  if(candidate?.candidate_type==='transfer'){
    const className=candidate.from_class_name||classById(candidate.from_class_id)?.name||'כיתה אחרת';
    return `משובץ/ת ב־${className} · ניתן להעביר לכיתה זו`;
  }
  const shifts=(candidate?.current_day_shifts||[]).filter((row)=>row.id!==candidate?.source_shift_id);
  return shifts.length?'זמין/ה בטווח הזה · יש שיבוץ נוסף היום':'פנוי/ה לשיבוץ';
}

function candidateSourceAssignmentText(candidate) {
  if (candidate?.candidate_type !== 'transfer') return '';
  const className = candidate.from_class_name || classById(candidate.from_class_id)?.name || 'כיתה אחרת';
  const start = trimTime(candidate.source_start_time || candidate.current_day_shifts?.find((row)=>row.id===candidate.source_shift_id)?.start_time);
  const end = trimTime(candidate.source_end_time || candidate.current_day_shifts?.find((row)=>row.id===candidate.source_shift_id)?.end_time);
  return `משובץ/ת כרגע ב־${className}${start&&end?` · ${start}–${end}`:''}`;
}
function candidateMetaText(candidate) {
  const reasons = (candidate?.reasons || []).slice(0, 2);
  return [candidate?.job_title, ...reasons].filter(Boolean).join(' · ');
}
function candidateCautionsHtml(candidate) {
  const cautions = candidate?.cautions || [];
  return cautions.length ? `<ul class="candidate-cautions">${cautions.slice(0, 3).map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : '';
}
function rejectedReasonsHtml(rejected = []) {
  const query=String(state.shiftPickerQuery||'').trim().toLowerCase();
  const rows=rejected.filter((item)=>{ const employee=employeeById(item.employee_id); const hay=`${item.full_name||''} ${employee?.job_title||''} ${fixedClassLabel(item.employee_id)} ${item.reason||''}`.toLowerCase(); return !query||hay.includes(query); });
  if (!rows.length) return '';
  return `<details class="matching-rejected-details"><summary>עובדים שלא עברו את כללי השיבוץ <b>${rows.length}</b></summary><div class="rejected-worker-list">${rows.map((item)=>{ const employee=employeeById(item.employee_id); const className=fixedClassLabel(item.employee_id); return `<article class="rejected-worker-row"><div><strong>${escapeHtml(item.full_name||employee?.full_name||'עובד')}</strong><small>${escapeHtml([employee?.job_title,className?`כיתה קבועה: ${className}`:''].filter(Boolean).join(' · '))}</small><em>${escapeHtml(item.reason||'לא עבר/ה את בדיקות ההתאמה')}</em></div></article>`; }).join('')}</div></details>`;
}
function suggestionCandidateCard(candidate, { actionLabel = 'בחירת העובד', shift = false } = {}) {
  const recommendationText = candidate.recommended ? 'מומלץ' : 'אפשרות נוספת';
  const source = candidateSourceAssignmentText(candidate);
  const sourceHtml = source ? `<div class="candidate-source-assignment"><strong>שיבוץ נוכחי</strong><span>${escapeHtml(source.replace(/^משובץ\/ת כרגע ב־/,''))}</span></div>` : '';
  return `<article class="suggestion-card level-${candidate.recommendation_level || 'possible'} ${candidate.recommended ? 'is-recommended' : 'is-possible'}"><div class="card-heading"><div><span class="candidate-type-badge ${candidate.candidate_type === 'transfer' ? 'transfer' : 'direct'}">${escapeHtml(candidateTypeText(candidate))}</span><span class="recommendation-label">${recommendationText}</span><h3>${escapeHtml(candidate.full_name)}</h3><p class="muted">${escapeHtml(candidate.job_title)} · ${escapeHtml(candidate.availability?.start_time || '')}–${escapeHtml(candidate.availability?.end_time || '')}</p></div>${scoreScaleHtml(candidate.score)}</div>${sourceHtml}<ul class="reason-list">${(candidate.reasons || []).map((reason) => `<li>${escapeHtml(reason)}</li>`).join('')}</ul>${candidateCautionsHtml(candidate)}<button class="primary-btn" data-action="use-suggestion" data-id="${candidate.employee_id}" data-role="${candidate.suggested_role || 'staff'}" data-candidate-type="${candidate.candidate_type || 'direct'}" data-source-shift="${candidate.source_shift_id || ''}">${shift ? (candidate.candidate_type==='transfer'?'העברת השיבוץ לכיתה זו':'בחירת העובד/ת') : actionLabel}</button></article>`;
}

function shiftCurrentAssignments(employeeId) {
  const form=$('#shiftForm');
  const date=String(form?.elements.shift_date?.value||'');
  const start=String(form?.elements.start_time?.value||'');
  const end=String(form?.elements.end_time?.value||'');
  const currentShiftId=String(form?.elements.id?.value||'');
  if(!date||!start||!end)return [];
  return (state.shifts||[]).filter((shift)=>
    shift.employee_id===employeeId &&
    shift.shift_date===date &&
    String(shift.id||'')!==currentShiftId &&
    overlaps(start,end,shift.start_time,shift.end_time)
  ).map((shift)=>({
    id:shift.id,
    class_id:shift.class_id,
    class_name:classById(shift.class_id)?.name||'כיתה אחרת',
    start_time:trimTime(shift.start_time),
    end_time:trimTime(shift.end_time),
  }));
}
function shiftAssignmentHtml(employeeId, candidate=null) {
  let rows=[];
  if(candidate?.current_day_shifts?.length){
    rows=candidate.current_day_shifts
      .filter((row)=>String(row.id||'')!==String($('#shiftForm')?.elements?.id?.value||''))
      .map((row)=>({class_name:classById(row.class_id)?.name||'כיתה אחרת',start_time:trimTime(row.start_time),end_time:trimTime(row.end_time),source:Boolean(candidate.source_shift_id&&String(candidate.source_shift_id)===String(row.id))}));
  }
  if(candidate?.candidate_type==='transfer'&&!rows.some((row)=>row.source)){
    rows.unshift({class_name:candidate.from_class_name||classById(candidate.from_class_id)?.name||'כיתה אחרת',start_time:trimTime(candidate.source_start_time),end_time:trimTime(candidate.source_end_time),source:true});
  }
  if(!rows.length)rows=shiftCurrentAssignments(employeeId).map((row)=>({...row,source:false}));
  if(!rows.length)return '';
  return rows.map((row)=>`<div class="shift-current-assignment ${row.source?'is-source':''}">
    <span>${row.source?'קיים שיבוץ — השיבוץ הזה יועבר':'כבר קיים שיבוץ בכיתה אחרת'}</span>
    <strong>${escapeHtml(row.class_name)} · <bdi dir="ltr">${escapeHtml(row.start_time||'')}–${escapeHtml(row.end_time||'')}</bdi></strong>
  </div>`).join('');
}
function shiftWorkerAvailabilityDetails(employeeId, backendReason = '') {
  const form = $('#shiftForm');
  const date = String(form?.elements.shift_date?.value || '');
  const start = String(form?.elements.start_time?.value || '');
  const end = String(form?.elements.end_time?.value || '');
  const details = [];
  const tones = [];

  const absenceLabels = {
    leave:'חופשה מאושרת',
    sick:'מחלה מאושרת',
    day_off:'יום חופשי מאושר',
    fixed_day_off:'יום חופשי קבוע',
  };
  for (const row of (state.scheduleAbsences || []).filter((item) =>
    item.employee_id === employeeId &&
    item.absence_date === date &&
    item.absence_type !== 'day_off_worked'
  )) {
    const label = absenceLabels[row.absence_type] || row.label || 'לא זמין/ה';
    if (!details.includes(label)) { details.push(label); tones.push(row.absence_type === 'leave' || row.absence_type === 'sick' ? 'leave' : 'off'); }
  }

  const pattern = date ? employeePatternForDate(employeeId, date) : null;
  if (pattern?.day_type === 'day_off' && !details.includes('יום חופשי קבוע')) {
    details.push('יום חופשי קבוע'); tones.push('off');
  }

  for(const assignment of shiftCurrentAssignments(employeeId)){
    const text=`משובץ/ת ב־${assignment.class_name} · ${assignment.start_time}–${assignment.end_time}`;
    if(!details.includes(text)){details.push(text);tones.push('busy');}
  }

  const cleanedBackend = String(backendReason || '').trim();
  const generic = ['לא זמין כרגע','לא עבר/ה את בדיקות ההתאמה'];
  if (cleanedBackend && !generic.includes(cleanedBackend) && !details.some((item) => cleanedBackend.includes(item) || item.includes(cleanedBackend))) {
    details.push(cleanedBackend); tones.push('rule');
  }
  if (!details.length) { details.push(cleanedBackend || 'לא זמין/ה בטווח שנבחר'); tones.push('rule'); }
  return details.map((text,index)=>({ text, tone:tones[index] || 'rule' }));
}
function shiftWorkerAvailabilityHtml(employeeId, backendReason = '', { includeBusy=true } = {}) {
  return shiftWorkerAvailabilityDetails(employeeId, backendReason)
    .filter((item)=>includeBusy||item.tone!=='busy')
    .map((item)=>`<span class="shift-worker-reason tone-${item.tone}">${escapeHtml(item.text)}</span>`).join('');
}
function shiftManualOverrideAllowed(item) {
  if(shiftCurrentAssignments(item.employee_id).length)return false;
  const reason=String(item.reason||'');
  return !/(אינו פעיל לשיבוץ|טרם התחיל|סיים\/ה לעבוד|אינו מתאים לתפקיד|קיימים כמה שיבוצים חופפים)/.test(reason);
}
function approvedLeaveForShift(employeeId, dateValue = '') {
  const date = dateValue || $('#shiftForm')?.elements.shift_date?.value || '';
  if (!employeeId || !date) return null;
  return (state.scheduleAbsences || []).find((row) => row.employee_id === employeeId && row.absence_date === date && ['leave', 'day_off'].includes(row.absence_type))
    || (state.requests || []).find((row) => row.requester_id === employeeId && ['leave', 'day_off'].includes(row.request_type) && ['approved', 'applied'].includes(row.status) && row.request_date <= date && date <= (row.request_end_date || row.request_date))
    || null;
}
function syncApprovedLeaveOverride() {
  const form = $('#shiftForm'), field = $('#approvedLeaveOverrideField'), checkbox = $('#approvedLeaveOverrideCheck');
  if (!form || !field || !checkbox) return;
  const available = Boolean(approvedLeaveForShift(form.elements.employee_id.value));
  field.classList.toggle('hidden', !available);
  field.hidden = !available;
  field.setAttribute('aria-hidden', String(!available));
  checkbox.disabled = !available;
  if (!available) checkbox.checked = false;
}
function renderShiftEmployeePicker() {
  const form = $("#shiftForm"); const target = $("#shiftEmployeeOptionsList"); if (!form || !target) return;
  const selectedId = form.elements.employee_id.value;
  const targetClassName=classById(form.elements.class_id.value)?.name||'הכיתה שנבחרה';
  const query = String(state.shiftPickerQuery || '').trim().toLowerCase();
  const rows = state.shiftPickerCandidates.filter((candidate) => !query || `${candidate.full_name} ${candidate.job_title} ${candidate.from_class_name||''} ${fixedClassLabel(candidate.employee_id)}`.toLowerCase().includes(query));
  const recommended = rows.filter((item) => item.recommended !== false && normalizeDisplayScore(item.score) >= 62);
  const possible = rows.filter((item) => !recommended.includes(item));
  const card = (candidate) => {
    const transfer=candidate.candidate_type==='transfer';
    const assignment=shiftAssignmentHtml(candidate.employee_id,candidate);
    const transferHint=transfer?`<span class="shift-transfer-result"><strong>מה יקרה בשמירה?</strong> השיבוץ הקיים ב־${escapeHtml(candidate.from_class_name||'הכיתה הנוכחית')} יעבור ל־${escapeHtml(targetClassName)}. לא ייווצר שיבוץ כפול.</span>`:'';
    return `<button type="button" class="shift-employee-option ${candidate.employee_id === selectedId ? 'selected' : ''} ${transfer ? 'is-transfer' : ''} ${candidate.recommended ? 'is-recommended' : 'is-possible'}" data-picker-employee="${candidate.employee_id}" data-picker-role="${candidate.suggested_role || 'staff'}" role="option" aria-selected="${candidate.employee_id === selectedId}"><span class="employee-option-avatar">${escapeHtml(initials(candidate.full_name))}</span><span class="employee-option-copy"><strong>${escapeHtml(candidate.full_name)}</strong><small>${escapeHtml(candidateMetaText(candidate))}</small>${assignment}${transferHint}${candidate.cautions?.length ? `<em>${escapeHtml(candidate.cautions[0])}</em>` : ''}</span>${scoreScaleHtml(candidate.score, 'מידת התאמה', true)}</button>`;
  };
  const selectedEmployee = employeeById(selectedId);
  let selectedFallback = '';
  if (selectedEmployee && !state.shiftPickerCandidates.some((item) => item.employee_id === selectedId)) {
    const rejected = state.shiftPickerRejected.find((item)=>item.employee_id===selectedId);
    selectedFallback = `<div class="employee-picker-current"><div><small>עובד/ת בשיבוץ הזה</small><strong>${escapeHtml(selectedEmployee.full_name)}</strong></div>${shiftAssignmentHtml(selectedId)}<div class="shift-worker-reasons">${shiftWorkerAvailabilityHtml(selectedId,rejected?.reason||'',{includeBusy:false})}</div></div>`;
  }
  const blocked=state.shiftPickerRejected.filter((item)=>{const employee=employeeById(item.employee_id);const details=shiftWorkerAvailabilityDetails(item.employee_id,item.reason).map((x)=>x.text).join(' ');const hay=`${item.full_name||''} ${employee?.job_title||''} ${fixedClassLabel(item.employee_id)} ${details}`.toLowerCase();return !query||hay.includes(query);});
  const blockedHtml=blocked.length?`<details class="employee-option-group blocked-employees" open><summary>לא זמינים כרגע <b>${blocked.length}</b></summary><div class="blocked-employee-list">${blocked.map((item)=>{const employee=employeeById(item.employee_id);const assignment=shiftAssignmentHtml(item.employee_id);const overrideAllowed=isManager()&&shiftManualOverrideAllowed(item);return `<div class="rejected-worker-row"><div class="rejected-worker-copy"><strong>${escapeHtml(item.full_name||employee?.full_name||'עובד')}</strong><small>${escapeHtml([employee?.job_title,fixedClassLabel(item.employee_id)?`כיתה קבועה: ${fixedClassLabel(item.employee_id)}`:''].filter(Boolean).join(' · '))}</small>${assignment}<div class="shift-worker-reasons">${shiftWorkerAvailabilityHtml(item.employee_id,item.reason,{includeBusy:false})}</div></div>${overrideAllowed?`<button type="button" data-manual-override="${item.employee_id}" data-override-reason="${escapeHtml(item.reason||'חריגה ידנית')}">בחירה למרות החסימה</button>`:assignment?`<span class="shift-blocked-action">כבר משובץ/ת בטווח הזה — לא ניתן ליצור שיבוץ כפול</span>`:''}</div>`;}).join('')}</div></details>`:'';
  target.innerHTML = `${selectedFallback}${recommended.length ? `<div class="employee-option-group"><span>מומלצים (${recommended.length})</span>${recommended.map(card).join('')}</div>` : ''}${possible.length ? `<div class="employee-option-group"><span>אפשרויות נוספות שעברו בדיקות (${possible.length})</span>${possible.map(card).join('')}</div>` : ''}${!rows.length&&!blocked.length ? '<div class="empty-state compact">לא נמצאו עובדים מתאימים.</div>' : ''}${blockedHtml}`;
  syncApprovedLeaveOverride();
  const selected = selectedShiftCandidate();
  const pill = $('#shiftEmployeeSelectedScore');
  if (selected) { pill.textContent = `${normalizeDisplayScore(selected.score)}/100`; pill.classList.remove('hidden'); }
  else pill.classList.add('hidden');
}

function handleShiftEmployeePickerClick(event) {
  const override = event.target.closest('[data-manual-override]');
  const form=$('#shiftForm');
  if (override) {
    form.elements.employee_id.value=override.dataset.manualOverride;
    const hasApprovedLeave = Boolean(approvedLeaveForShift(override.dataset.manualOverride));
    form.elements.override_rules.value=hasApprovedLeave?'false':'true';
    form.elements.override_reason.value=hasApprovedLeave?'':(override.dataset.overrideReason||'חריגה ידנית');
    form.elements.override_approved_leave.checked=false;
    syncShiftRoleFromEmployee(true); syncShiftHoursFromPattern(); renderShiftEmployeePicker(); updateShiftEmployeeHint(); return;
  }
  const button = event.target.closest('[data-picker-employee]'); if (!button) return;
  const nextEmployeeId=button.dataset.pickerEmployee;
  const preserveExistingHours=Boolean(form.elements.id.value) && nextEmployeeId===form.dataset.originalEmployeeId;
  form.elements.employee_id.value = nextEmployeeId;
  form.elements.override_rules.value='false'; form.elements.override_reason.value='';
  form.elements.override_approved_leave.checked=false;
  if (button.dataset.pickerRole && form.dataset.roleTouched !== 'true') form.elements.shift_role.value = button.dataset.pickerRole;
  renderShiftEmployeePicker(); if(!preserveExistingHours) syncShiftHoursFromPattern(); syncShiftRoleFromEmployee(true); updateShiftEmployeeHint();
}
function updateShiftEmployeeHint() {
  syncApprovedLeaveOverride();
  const form = $("#shiftForm"); const employeeId = form.elements.employee_id.value;
  const candidate = state.shiftPickerCandidates.find((item) => item.employee_id === employeeId);
  const employee = employeeById(employeeId); const hint = $("#shiftEmployeeHint"); if (!hint) return;
  const manual=form.elements.override_rules.value==='true';
  const rejected=state.shiftPickerRejected.find((item)=>item.employee_id===employeeId);
  const blockedDetails=employee?shiftWorkerAvailabilityDetails(employeeId,rejected?.reason||'').map((item)=>item.text):[];
  if (approvedLeaveForShift(employeeId) && !manual) {
    hint.textContent=form.elements.override_approved_leave.checked?'אושר שיבוץ ידני בזמן חופשה מאושרת. החופשה נשארת רשומה והשיבוץ יישמר כטיוטה.':'לעובד/ת חופשה מאושרת. כדי לשבץ בכל זאת, יש לסמן ✓ באישור החריגה המוצג מעל הודעה זו.';
  } else if(manual){
    hint.textContent=`בחירה למרות החסימה: ${form.elements.override_reason.value}. זו חריגה ידנית בלבד; שום שינוי לא מתבצע עד לחיצה על “שמירת השיבוץ”.`;
  }else if(candidate?.candidate_type==='transfer'){
    const source=candidate.from_class_name||classById(candidate.from_class_id)?.name||'כיתה אחרת';
    const target=classById(form.elements.class_id.value)?.name||'הכיתה שנבחרה';
    hint.textContent=`העברה: העובד/ת משובץ/ת כרגע ב־${source}. רק לאחר “שמירת השיבוץ” השיבוץ הקיים יעבור ל־${target}; לא ייווצר שיבוץ כפול.`;
  }else if(candidate){
    const assignments=(candidate.current_day_shifts||[]).filter((row)=>String(row.id||'')!==String(form.elements.id.value||'')).map((row)=>`${classById(row.class_id)?.name||'כיתה אחרת'} ${trimTime(row.start_time)}–${trimTime(row.end_time)}`);
    const extra=assignments.length?` שיבוצים נוספים היום: ${assignments.join(' · ')}.`:'';
    hint.textContent=`התאמה ${normalizeDisplayScore(candidate.score)} מתוך 100: ${candidate.reasons.slice(0,3).join(" · ")}.${extra} אין שינוי עד “שמירת השיבוץ”.`;
  }else if(employee){
    hint.textContent=`${employee.job_title || 'עובד/ת'} · ${blockedDetails.join(' · ')}.`;
  }else{
    hint.textContent="בחרו עובד/ת מתוך הרשימה. אם קיים שיבוץ בכיתה אחרת, שם הכיתה והשעות יופיעו במפורש.";
  }
}

function renderShiftRecommendations(candidates = []) {
  const target=$("#shiftRecommendations"),status=$("#shiftRecommendationStatus");
  if(target){target.innerHTML='';target.classList.add('hidden');}
  const recommended=candidates.filter((item)=>item.recommended!==false&&normalizeDisplayScore(item.score)>=62);
  if(!candidates.length){status.textContent='אין עובדים זמינים';status.className='status-chip warn';return;}
  status.textContent=recommended.length?`${recommended.length} מומלצים · ${candidates.length} זמינים`:`${candidates.length} אפשרויות`;
  status.className=`status-chip ${recommended.length?'ok':'warn'}`;
}
async function updateShiftRecommendations({ force = false } = {}) {
  const form = $("#shiftForm"); const data = formObject(form); const selected = form.elements.employee_id.value;
  if (!data.shift_date || !data.class_id || !data.start_time || !data.end_time || timeToMinutes(data.end_time) <= timeToMinutes(data.start_time)) { $("#shiftRecommendations").innerHTML = '<div class="empty-state compact">השלימו תאריך, כיתה וטווח שעות תקין.</div>'; state.shiftPickerCandidates=[]; renderShiftEmployeePicker(); return; }
  const requestId = ++state.shiftSuggestionRequestId;
  $("#shiftRecommendationStatus").textContent = "מחשב…"; $("#shiftRecommendationStatus").className = "status-chip";
  $("#shiftRecommendations").innerHTML = '<div class="recommendation-loading"><span></span><span>בודק העדפות, שעות, חופשות וזמינות…</span></div>';
  try {
    const result = await fetchMatchingCandidates({ date:data.shift_date, classId:data.class_id, start:data.start_time, end:data.end_time, role:data.shift_role || 'staff', shiftId:data.id || null }, { force, timeout:8000 });
    if (requestId !== state.shiftSuggestionRequestId) return;
    const candidates = result.candidates || [];
    state.shiftPickerRejected = result.rejected || [];
    renderShiftRecommendations(candidates); setShiftEmployeeOptions(candidates, selected);
  } catch (error) {
    if (requestId !== state.shiftSuggestionRequestId) return;
    state.shiftPickerCandidates=[]; state.shiftPickerRejected=[]; renderShiftEmployeePicker();
    $("#shiftRecommendations").innerHTML = `<div class="empty-state compact">${escapeHtml(error.message)}</div>`;
    $("#shiftRecommendationStatus").textContent = "לא נטען"; $("#shiftRecommendationStatus").className = "status-chip error";
  }
}
function queueShiftRecommendations() { clearTimeout(queueShiftRecommendations.timer); queueShiftRecommendations.timer = setTimeout(() => updateShiftRecommendations(), 180); }
function handleShiftRecommendationClick(event) {
  const button = event.target.closest("[data-recommended-employee]"); if (!button) return;
  const form = $("#shiftForm"); form.elements.employee_id.value = button.dataset.recommendedEmployee;
  if (button.dataset.recommendedRole) form.elements.shift_role.value = button.dataset.recommendedRole;
  $$(".shift-recommendation-card").forEach((item) => item.classList.toggle("selected", item === button)); renderShiftEmployeePicker(); updateShiftEmployeeHint();
}

function suggestedShiftRoleForEmployee(employee) {
  const title = String(employee?.job_title || '');
  if (/(גננת|גנן)/.test(title)) return 'teacher';
  if (title === 'סייעת מובילה' || employee?.can_lead) return 'lead';
  return 'staff';
}
function syncShiftRoleFromEmployee(force = false) {
  const form = $('#shiftForm'); const employee = employeeById(form.elements.employee_id.value);
  if (!employee || (!force && form.dataset.roleTouched === 'true')) return;
  form.elements.shift_role.value = suggestedShiftRoleForEmployee(employee);
  form.dataset.roleTouched = 'false';
}
function syncShiftHoursFromPattern() {
  const form = $('#shiftForm');
  const employee = employeeById(form.elements.employee_id.value);
  const date = form.elements.shift_date.value;
  if (!employee || !date) return;
  const pattern = employeePatternForDate(employee.id, date);
  const dayClose = closingTimeForDate(date);
  if (pattern?.day_type === 'work') {
    form.elements.start_time.value = trimTime(pattern.start_time) || trimTime(employee.default_start) || '07:30';
    form.elements.end_time.value = trimTime(pattern.end_time) || trimTime(employee.default_end) || dayClose;
  } else {
    form.elements.start_time.value = trimTime(employee.default_start) || '07:30';
    form.elements.end_time.value = trimTime(employee.default_end) || dayClose;
  }
  if (timeToMinutes(form.elements.end_time.value) > timeToMinutes(dayClose)) form.elements.end_time.value = dayClose;
  form.elements.end_time.max = dayClose;
}
function openShiftDialog(shift = {}) {
  const form = $("#shiftForm"); form.reset();
  const previewIndex = Number.isInteger(shift._autoPreviewIndex) ? shift._autoPreviewIndex : null;
  form.dataset.autoPreviewMode = shift._autoPreview ? 'true' : 'false';
  form.dataset.autoPreviewIndex = previewIndex === null ? '' : String(previewIndex);
  form.elements.id.value = shift._autoPreview ? "" : (shift.id || "");
  form.elements.shift_date.value = shift.shift_date || dateISO(state.weekStart);
  form.elements.class_id.value = shift.class_id || state.classes.find((item) => item.active)?.id || "";
  const initialEmployee = shift.employee_id || "";
  form.dataset.originalEmployeeId=initialEmployee;
  state.shiftPickerCandidates = []; state.shiftPickerQuery = ''; $('#shiftEmployeeSearch').value = '';
  form.elements.employee_id.value = initialEmployee; renderShiftEmployeePicker();
  if (shift.id || shift._autoPreview || (shift.start_time && shift.end_time)) {
    form.elements.start_time.value = trimTime(shift.start_time) || "07:30";
    form.elements.end_time.value = trimTime(shift.end_time) || closingTimeForDate(form.elements.shift_date.value);
    form.elements.end_time.max = closingTimeForDate(form.elements.shift_date.value);
  } else syncShiftHoursFromPattern();
  form.dataset.roleTouched = "false";
  form.elements.shift_role.value = shift.shift_role || suggestedShiftRoleForEmployee(employeeById(initialEmployee));
  form.elements.public_note.value = shift.public_note || "";
  const existingLeaveOverride = /שיבוץ ידני בזמן חופשה מאושרת/.test(shift.rule_override_note || '');
  const existingHoursOverride = Boolean(shift.rule_override) && String(shift.rule_override_note||'').startsWith('חריגה מאושרת משעות קבועות');
  form.elements.override_hours.value=existingHoursOverride?'true':'false';
  form.dataset.hoursOverrideSignature=existingHoursOverride?fixedHoursOverrideSignature({employee_id:shift.employee_id,shift_date:shift.shift_date,start_time:shift.start_time,end_time:shift.end_time}):'';
  form.elements.override_day_off.value = "false";
  form.elements.override_rules.value = shift.rule_override && !existingLeaveOverride && !existingHoursOverride ? "true" : "false";
  form.elements.override_reason.value = existingLeaveOverride ? '' : (shift.rule_override_note || '');
  form.elements.override_approved_leave.checked = existingLeaveOverride;
  syncApprovedLeaveOverride();
  $("#shiftRecommendations").innerHTML = '<div class="recommendation-loading"><span></span><span>מחשב התאמות…</span></div>';
  $("#shiftRecommendationStatus").textContent = "מחשב התאמות"; $("#shiftRecommendationStatus").className = "status-chip";
  const deleteButton=$('#deleteShiftFromDialogBtn'); if(deleteButton) deleteButton.classList.toggle('hidden',!(shift.id || shift._autoPreview));
  const saveButton=form.querySelector('button[value="default"]'); if(saveButton) saveButton.textContent=shift._autoPreview?'שמירת התיקון בתצוגה':'שמירת השיבוץ';
  $("#shiftDialog").showModal(); queueShiftRecommendations();
}

function isPublishedWeekDate(dateValue) {
  if (!state.publication?.published_at || !dateValue) return false;
  const date = dateISO(parseDateValue(dateValue)); const start = dateISO(state.weekStart); const end = dateISO(addDays(state.weekStart,5));
  return date >= start && date <= end;
}
function showPostPublishChangePrompt(details) {
  state.postPublishContext = details || {};
  $("#postPublishChangeDetails").innerHTML = `<div class="publish-change-icon">↻</div><div><strong>${escapeHtml(details.title || "השיבוץ השתנה")}</strong><p>${escapeHtml(details.message || "השינוי נשמר בטיוטה ומחכה לפרסום.")}</p><small>המערכת תבצע בדיקת תקינה נוספת לפני הפרסום.</small></div>`;
  $("#postPublishChangeDialog").showModal();
}
async function publishPendingChangeNow() {
  $("#postPublishChangeDialog").close();
  await openPublishDialog();
}

function fixedHoursOverrideSignature(data) {
  return [data.employee_id||'',data.shift_date||'',trimTime(data.start_time),trimTime(data.end_time)].join('|');
}
function isFixedHoursShiftError(error) {
  return error?.status===409 && /השעות חורגות מהשעות הקבועות/.test(String(error.message||''));
}
function confirmFixedHoursShiftOverride(data, employeeName, message) {
  const dialog=$('#shiftHoursOverrideDialog');
  const pattern=employeePatternForDate(data.employee_id,data.shift_date);
  const range=String(message||'').match(/(\d{2}:\d{2})[–-](\d{2}:\d{2})/);
  const start=trimTime(pattern?.start_time)||range?.[1]||'—';
  const end=trimTime(pattern?.end_time)||range?.[2]||'—';
  $('#shiftHoursOverrideEmployee').textContent=employeeName;
  $('#shiftHoursOverrideFixed').textContent=`${start}–${end}`;
  $('#shiftHoursOverrideRequested').textContent=`${trimTime(data.start_time)}–${trimTime(data.end_time)}`;
  dialog.returnValue='';
  return new Promise((resolve)=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='approve'),{once:true});
    dialog.showModal();
  });
}

async function saveShift(event) {
  event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('button[value="default"]'); const data = formObject(form); data.override_day_off = data.override_day_off === 'true'; data.override_rules=data.override_rules==='true';
  data.override_approved_leave = Boolean(form.elements.override_approved_leave.checked);
  data.override_hours=data.override_hours==='true' && form.dataset.hoursOverrideSignature===fixedHoursOverrideSignature(data);
  if (data.override_approved_leave && !approvedLeaveForShift(data.employee_id, data.shift_date)) return showToast('החופשה כבר אינה מאושרת בנתונים. יש לרענן את השיבוץ.', 'error');
  if (data.override_approved_leave) data.override_day_off = true;
  const selectedEmployee=employeeById(data.employee_id); if(selectedEmployee) data.shift_role=suggestedShiftRoleForEmployee(selectedEmployee);
  if(form.dataset.autoPreviewMode==='true'){
    if(!data.employee_id)return showToast('יש לבחור עובד לתיקון','error');
    const index=form.dataset.autoPreviewIndex===''?null:Number(form.dataset.autoPreviewIndex);
    const row={shift_date:data.shift_date,class_id:data.class_id,employee_id:data.employee_id,start_time:data.start_time,end_time:data.end_time,shift_role:data.shift_role,status:'draft',public_note:data.public_note||null};
    if(index===null||!Number.isInteger(index))state.autoScheduleManualGenerated.push(row);else state.autoScheduleManualGenerated[index]=row;
    setBusy(button,true,'בודק תיקון…');
    try{await revalidateAutomaticPreview();$('#shiftDialog').close();showToast('התיקון נשמר בתצוגה המקדימה','success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}return;
  }
  const wasPublished=isPublishedWeekDate(data.shift_date); const employeeName=employeeById(data.employee_id)?.full_name || 'העובד'; if(data.override_approved_leave&&!confirm('לעובד/ת קיימת חופשה מאושרת. השיבוץ יתועד כחריגה והחופשה לא תימחק. להמשיך?'))return;
  if(data.override_rules&&!confirm(`זהו שיבוץ ידני חריג עבור ${employeeName}.
הכלל שנעקף: ${data.override_reason||'כלל שיבוץ'}
להמשיך ולשמור?`)) return; setBusy(button, true);
  try {
    const candidate = selectedShiftCandidate();
    let approvedHoursNow=false;
    try {
      if (!data.override_rules && !data.override_approved_leave && !data.override_hours && candidate && candidate.employee_id === data.employee_id) {
        await apiFetch('/api/shifts', { method:'POST', body:{ action:'apply_suggestion', target_shift_id:data.id || null, candidate_id:data.employee_id, candidate_type:candidate.candidate_type || 'direct', source_shift_id:candidate.source_shift_id || null, shift_date:data.shift_date, class_id:data.class_id, start_time:data.start_time, end_time:data.end_time, shift_role:data.shift_role, public_note:data.public_note } });
      } else {
        try { await apiFetch('/api/shifts', { method: data.id ? 'PATCH' : 'POST', body: data }); }
        catch (error) { if (error.status === 409 && /יום החופשי/.test(error.message) && confirm(`${error.message}\nלשמור בכל זאת?`)) { data.override_day_off = true; await apiFetch('/api/shifts', { method: data.id ? 'PATCH' : 'POST', body: data }); } else throw error; }
      }
    } catch(error) {
      if(!isFixedHoursShiftError(error) || data.override_rules || data.override_approved_leave || data.override_hours) throw error;
      setBusy(button,false);
      if(!await confirmFixedHoursShiftOverride(data,employeeName,error.message)) return;
      data.override_hours=true;
      setBusy(button,true,'שומר חריגה…');
      // Retry as a direct shift save: suggestions are not allowed to bypass confirmation.
      await apiFetch('/api/shifts', {method:data.id?'PATCH':'POST',body:data});
      approvedHoursNow=true;
    }
    $('#shiftDialog').close(); state.shiftSuggestionCache.clear(); await refreshScheduleWeek({ force: true }); showToast(approvedHoursNow||data.override_hours ? 'השיבוץ נשמר כחריגה מאושרת מהשעות הקבועות (טיוטה)' : candidate?.candidate_type === 'transfer' ? 'העובד הועבר בבטחה והשיבוץ נשמר בטיוטה' : 'השיבוץ נשמר בטיוטה', 'success');
    if(wasPublished)showPostPublishChangePrompt({title:data.id?'שיבוץ פורסם עודכן':'נוסף שיבוץ לשבוע שכבר פורסם',message:`השינוי עבור ${employeeName} עדיין אינו גלוי לצוות. לפרסם אותו עכשיו?`});
  } catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}

async function openPublishDialog() {
  const button = $('#publishScheduleBtn'); setBusy(button, true, 'בודק…');
  try {
    const preview = await apiFetch('/api/shifts', { method: 'POST', body: { action: 'publish_preview', week_start: dateISO(state.weekStart) } });
    $('#publishSummary').innerHTML = `<div class="request-summary"><div class="mini-stat"><strong>${preview.shiftCount}</strong><span>שיבוצים בשבוע</span></div><div class="mini-stat"><strong>${preview.draftCount}</strong><span>שינויים לפרסום</span></div><div class="mini-stat"><strong>${preview.errors.length}</strong><span>שגיאות תקינה</span></div><div class="mini-stat"><strong>${preview.warnings.length}</strong><span>התראות</span></div></div>${preview.errors.length ? `<div class="notice error">יש לטפל בשגיאות לפני הפרסום.</div>` : '<div class="notice success">השיבוץ מוכן לפרסום.</div>'}`;
    const issueList = [...(preview.errors || []), ...(preview.warnings || [])];
    $('#publishSummary').innerHTML += issueList.length ? `<div class="publish-issue-list">${issueList.map((issue, index) => `<button type="button" class="actionable-warning ${index < preview.errors.length ? 'error' : 'warn'}" data-publish-date="${escapeHtml(issue.date || '')}" data-publish-class="${escapeHtml(issue.class_id || '')}"><span><strong>${index < preview.errors.length ? 'שגיאה' : 'התראה'}</strong><small>${escapeHtml(issue.message || '')}</small></span><b>הצגה ›</b></button>`).join('')}</div>` : '';
    $('#publishChanges').innerHTML = preview.changes.length ? preview.changes.map(changeRowHtml).join('') : '<div class="empty-state compact">אין שינויים חדשים, אך אפשר לפרסם מחדש את השבוע.</div>';
    $('#confirmPublishBtn').disabled = preview.errors.length > 0;
    $('#publishDialog').showModal();
  } catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}
function handlePublishIssueClick(event) {
  const button = event.target.closest('[data-publish-date]'); if (!button || !button.dataset.publishDate) return;
  $('#publishDialog').close();
  const index = currentWeekDates().findIndex((date) => dateISO(date) === button.dataset.publishDate);
  state.scheduleDay = Math.max(0, index); state.scheduleMode = 'day';
  storageSet('localStorage', 'hadas-schedule-mode', 'day'); storageSet('localStorage', 'hadas-schedule-day', state.scheduleDay);
  renderSchedule();
  requestAnimationFrame(() => { const card = document.querySelector(`[data-day-class="${button.dataset.publishClass}"]`); if (card) { card.classList.add('attention-pulse'); card.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => card.classList.remove('attention-pulse'), 1800); } });
}
function changeRowHtml(change) {
  const data = change.after_data || change.before_data || {}; const employee = employeeById(data.employee_id); const classItem = classById(data.class_id);
  const icon = change.change_type === 'delete' ? '−' : change.change_type === 'update' ? '↻' : '+';
  return `<div class="change-row"><span class="change-icon">${icon}</span><div><strong>${CHANGE_LABELS[change.change_type] || 'שינוי'}</strong><small>${escapeHtml(employee?.full_name || 'עובד')} · ${escapeHtml(classItem?.name || 'כיתה')} · ${formatDate(data.shift_date)} · ${timeHtml(data.start_time, data.end_time)}</small></div></div>`;
}
async function publishWeek() {
  const button = $('#confirmPublishBtn'); setBusy(button, true, 'מפרסם…');
  try { await apiFetch('/api/shifts', { method: 'POST', body: { action: 'publish', week_start: dateISO(state.weekStart) } }); $('#publishDialog').close(); await refreshScheduleWeek({ force: true }); showToast('השיבוץ פורסם לכל הצוות', 'success'); }
  catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}
function syncAutoScheduleModeCards() {
  $$('.auto-mode-card').forEach((card) => card.classList.toggle('selected', Boolean(card.querySelector('input:checked'))));
}
function relativeWeekLabel(offset) { return offset===0?'השבוע הנוכחי':offset===1?'שבוע הבא':offset===-1?'שבוע שעבר':offset>1?`בעוד ${offset} שבועות`:`לפני ${Math.abs(offset)} שבועות`; }
function populateAutoScheduleWeeks() {
  const input=$('#autoScheduleWeek'); if(!input)return;
  const current=startOfWeek(new Date()); const selected=dateISO(startOfWeek(state.weekStart));
  input.innerHTML=Array.from({length:17},(_,i)=>i-4).map((offset)=>{ const start=addDays(current,offset*7),end=addDays(start,5),value=dateISO(start); return `<option value="${value}" ${value===selected?'selected':''}>${relativeWeekLabel(offset)} · ${formatDate(start,{day:'2-digit',month:'2-digit'})}–${formatDate(end,{day:'2-digit',month:'2-digit'})}</option>`; }).join('');
  if(!input.value) input.value=selected;
}
function autoSelectedWeekStart() {
  const input = $('#autoScheduleWeek');
  return input?.value ? parseDateValue(input.value) : startOfWeek(state.weekStart);
}
function renderAutoScheduleDateChoices() {
  const target=$('#autoScheduleDateChoices'); if(!target)return;
  const start=autoSelectedWeekStart(); const scope=$('#autoScheduleDialog input[name="auto_schedule_scope"]:checked')?.value||'week';
  const dates=Array.from({length:6},(_,index)=>addDays(start,index));
  if(scope==='week'){state.autoScheduleSelectedDates=dates.map(dateISO);target.classList.add('hidden');target.innerHTML='';return;}
  target.classList.remove('hidden');
  const previous=new Set(state.autoScheduleSelectedDates);
  target.innerHTML=dates.map((date,index)=>{const iso=dateISO(date),checked=previous.size?previous.has(iso):true;return `<label class="auto-date-chip ${checked?'selected':''}"><input type="checkbox" value="${iso}" ${checked?'checked':''}/><strong>${DAY_NAMES[date.getDay()]}</strong><small>${formatDate(date,{day:'2-digit',month:'2-digit'})}</small></label>`;}).join('');
  state.autoScheduleSelectedDates=$$('#autoScheduleDateChoices input:checked').map((input)=>input.value);
}
function autoSelectedDates() {
  const scope=$('#autoScheduleDialog input[name="auto_schedule_scope"]:checked')?.value||'week';
  if(scope==='week')return Array.from({length:6},(_,index)=>dateISO(addDays(autoSelectedWeekStart(),index)));
  return $$('#autoScheduleDateChoices input:checked').map((input)=>input.value);
}
function autoPreviewDates(preview = state.autoSchedulePreview) {
  const start = parseDateValue(preview?.weekStart || dateISO(state.weekStart));
  return Array.from({ length:6 }, (_, index)=>addDays(start,index));
}
function autoIssueKey(item={}) {
  return [item.code||'issue',item.date||'',item.class_id||'',item.employee_id||'',item.start_time||item.start||'',item.end_time||item.end||'',item.message||''].join('|');
}
function openAutoScheduleDialog() {
  state.autoSchedulePreview = null;
  state.autoScheduleIssueDecisions = new Map();
  $('#autoScheduleSetup').classList.remove('hidden');
  $('#autoSchedulePreview').classList.add('hidden');
  $('#autoSchedulePreview').innerHTML = '';
  const rebuild = $('#autoScheduleDialog input[value="rebuild"]'); if (rebuild) rebuild.checked = true;
  const fullScope=$('#autoScheduleDialog input[name="auto_schedule_scope"][value="week"]'); if(fullScope) fullScope.checked=true;
  populateAutoScheduleWeeks(); renderAutoScheduleDateChoices();
  syncAutoScheduleModeCards();
  $('#autoScheduleDialog').showModal();
}
function autoQualityLabel(value) { return value >= 92 ? 'מצוין' : value >= 80 ? 'טוב מאוד' : value >= 65 ? 'טוב עם תיקונים' : 'טיוטה חלקית'; }
function autoPreviewShiftHtml(shift, preview=state.autoSchedulePreview) {
  const employee = employeeById(shift.employee_id); const classItem = classById(shift.class_id);
  const note=(preview?.assignmentNotes||[]).find((item)=>item.shift_date===shift.shift_date&&item.class_id===shift.class_id&&item.employee_id===shift.employee_id)?.note;
  return `<div class="auto-preview-shift"><strong>${escapeHtml(employee?.full_name || 'עובד')}</strong><span>${escapeHtml(classItem?.name || '')} · ${timeHtml(shift.start_time,shift.end_time)}</span><small>${escapeHtml(SHIFT_ROLE_LABELS[shift.shift_role] || '')}</small>${note?`<em class="auto-assignment-note">ⓘ ${escapeHtml(note)}</em>`:''}</div>`;
}
function autoIssuePresenceHtml(item,preview=state.autoSchedulePreview) {
  if(!item?.date||!item?.class_id)return '';
  const start=trimTime(item.time||item.start_time||item.start||state.settings.opening_time||'07:30');
  const end=trimTime(item.end_time||item.end||closingTimeForDate(item.date));
  const rows=sortScheduleRows((preview?.finalRows||[]).filter((row)=>row.shift_date===item.date&&row.class_id===item.class_id&&overlaps(row.start_time,row.end_time,start,end)));
  const title=rows.length?`מי נמצא כרגע (${rows.length})`:'מי נמצא כרגע (אין עובדים בטווח)';
  return `<details class="auto-issue-presence"><summary>${title}</summary><div>${rows.length?rows.map((row)=>`<span><strong>${escapeHtml(employeeById(row.employee_id)?.full_name||'עובד')}</strong><small>${timeHtml(row.start_time,row.end_time)}</small></span>`).join(''):'<small>אין שיבוץ פעיל בכיתה בשעות האלו.</small>'}</div></details>`;
}
function autoIssueDiagnosticHtml(item,preview=state.autoSchedulePreview) {
  if(!['understaffed','missing_leader'].includes(item?.code))return '';
  const issueStart=trimTime(item.time||item.start_time||item.start||'');
  const sameContext=(preview?.coverageGaps||[]).filter((row)=>row.code===item.code&&row.date===item.date&&row.class_id===item.class_id);
  const gap=sameContext.find((row)=>trimTime(row.start_time)===issueStart)||sameContext[0];
  if(!gap)return '';
  const names=(gap.candidate_employee_ids||[]).map((id)=>employeeById(id)?.full_name).filter(Boolean);
  return `<div class="auto-gap-diagnostic"><strong>למה המערכת לא השלימה לבד?</strong><span>${escapeHtml(gap.explanation||'לא נמצאה אפשרות בטוחה להשלמת החוסר.')}</span>${names.length?`<small>אפשר לבדוק ידנית: ${escapeHtml(names.join(', '))}</small>`:'<small>כדאי לעדכן זמינות או שעות בכרטיסי העובדים לפני חישוב מחדש.</small>'}</div>`;
}
function autoIssueCanApprove(item){return ['understaffed','missing_leader','short_nonfixed_shift'].includes(item?.code);}
function autoGeneratedRows(){return state.autoScheduleManualGenerated.length?state.autoScheduleManualGenerated:(state.autoSchedulePreview?.generated||[]);}
function autoRelatedRows(item){const rows=state.autoScheduleManualGenerated;return rows.map((row,index)=>({row,index})).filter(({row})=>{if(item.date&&row.shift_date!==item.date)return false;if(item.class_id&&row.class_id!==item.class_id)return false;if(item.employee_id&&row.employee_id!==item.employee_id&&item.code!=='understaffed'&&item.code!=='missing_leader')return false;return true;});}
function autoIssueCorrectionHtml(item){
  const related=autoRelatedRows(item);
  return `<div class="auto-issue-correction"><strong>תיקון הנקודה לפני החלה</strong>${related.length?related.map(({row,index})=>`<div class="auto-correction-row"><div><strong>${escapeHtml(employeeById(row.employee_id)?.full_name||'עובד')}</strong><small>${escapeHtml(classById(row.class_id)?.name||'')} · ${timeHtml(row.start_time,row.end_time)}</small></div><button type="button" class="secondary-btn" data-auto-edit-row="${index}">עריכה</button></div>`).join(''):'<small>אין שיבוץ מוצע שמקושר ישירות לנקודה. ניתן להוסיף עובד/ת לטווח הזה.</small>'}<button type="button" class="secondary-btn auto-correction-add" data-auto-add-row="true">＋ הוספת עובד לנקודה</button></div>`;
}
function autoIssueCardHtml(item) {
  const key=autoIssueKey(item); const decision=state.autoScheduleIssueDecisions.get(key)||''; const canApprove=autoIssueCanApprove(item);
  const className=classById(item.class_id)?.name || '';
  const time=item.start_time||item.start||item.time||'';const end=item.end_time||item.end||'';
  return `<article class="auto-issue-card ${decision?`decision-${decision}`:''}" data-auto-issue-key="${escapeHtml(key)}" data-auto-issue-date="${escapeHtml(item.date||'')}" data-auto-issue-class="${escapeHtml(item.class_id||'')}"><div class="auto-issue-main"><span>!</span><div><strong>${escapeHtml(item.message||'שגיאת תקינה')}</strong><small>${[item.date?formatDate(item.date):'',className,time?`${trimTime(time)}${end?`-${trimTime(end)}`:''}`:''].filter(Boolean).join(' · ')}</small></div></div>${autoIssueDiagnosticHtml(item)}${autoIssuePresenceHtml(item)}${decision==='fixing'?autoIssueCorrectionHtml(item):''}<div class="auto-issue-actions"><button type="button" data-auto-issue-action="fix">${decision==='fixing'?'סגירת תיקון':'תיקון'}</button><button type="button" data-auto-issue-action="approve" class="approve" ${canApprove?'':'disabled title="נקודה זו חייבת תיקון ולא ניתנת לאישור כחריגה"'}>אישור חריגה</button><button type="button" data-auto-issue-action="reject" class="reject">דחייה</button></div>${decision&&decision!=='fixing'?`<small class="auto-issue-decision">${decision==='approved'?'אושר כחריגה':'סומן כלא מאושר — יש לתקן לפני החלה'}</small>`:''}</article>`;
}
function autoReviewSuggestionHtml(item){
  const employee=employeeById(item.employee_id),classItem=classById(item.class_id);
  const reasons=(item.reasons||[]).slice(0,4).join(' · ');
  const segments=Array.isArray(item.segments)&&item.segments.length?item.segments:[];
  const route=segments.length?`<div class="auto-review-route">${segments.map((segment,index)=>`<div><span>${index+1}</span><strong>${escapeHtml(classById(segment.class_id)?.name||'כיתה')}</strong><b>${timeHtml(segment.start_time,segment.end_time)}</b></div>`).join('')}</div>`:'';
  const isPlan=Boolean(item.plan);
  const label=isPlan?'פתרון מרוכז לעובד/ת אחת':'הצעת השלמה לחלק מהיום';
  const title=isPlan?`${employee?.full_name||'עובד/ת'} · רצף עבודה אחד`:`${employee?.full_name||'עובד/ת'} · ${classItem?.name||'כיתה'}`;
  const buttonText=isPlan?'＋ הוסף את התכנית לשיבוץ':'＋ הוסף לשיבוץ';
  return `<article class="auto-review-suggestion ${isPlan?'is-plan':''}" data-auto-review-id="${escapeHtml(item.id||'')}"><div class="auto-review-suggestion-copy"><span>${escapeHtml(label)}</span><strong>${escapeHtml(title)}</strong><small>${item.shift_date?formatDate(item.shift_date):''} · ${timeHtml(item.start_time,item.end_time)}</small>${route}<p>${escapeHtml(item.explanation||'המערכת מצאה אפשרות בטוחה להשלמת החוסר, אך לא הוסיפה אותה אוטומטית כי זו משמרת חלקית.')}</p>${reasons?`<em>למה: ${escapeHtml(reasons)}</em>`:''}</div><button type="button" class="secondary-btn auto-review-add" data-auto-review-add="${escapeHtml(item.id||'')}">${buttonText}</button></article>`;
}
function autoReviewSuggestionRows(item){
  const segments=Array.isArray(item.segments)&&item.segments.length?item.segments:[item];
  return segments.map((segment)=>({
    shift_date:segment.shift_date||item.shift_date,
    class_id:segment.class_id||item.class_id,
    employee_id:segment.employee_id||item.employee_id,
    start_time:segment.start_time||item.start_time,
    end_time:segment.end_time||item.end_time,
    shift_role:segment.shift_role||item.shift_role||'staff',
    public_note:item.plan?'אושר כפתרון מרוכז מתוך המלצות השיבוץ האוטומטי':'אושר מתוך המלצות השיבוץ האוטומטי',
  }));
}
function sameAutoGeneratedRow(a,b){
  return a.shift_date===b.shift_date&&a.class_id===b.class_id&&a.employee_id===b.employee_id&&trimTime(a.start_time)===trimTime(b.start_time)&&trimTime(a.end_time)===trimTime(b.end_time);
}
async function approveAutoReviewSuggestion(item,button){
  if(!item)return;
  const rows=autoReviewSuggestionRows(item);
  const duplicate=rows.every((row)=>state.autoScheduleManualGenerated.some((existing)=>sameAutoGeneratedRow(existing,row)));
  if(duplicate)return showToast('ההמלצה כבר נמצאת בשיבוץ המתוכנן','success');
  const previous=state.autoScheduleManualGenerated.map((existing)=>({...existing}));
  const previousPreview=state.autoSchedulePreview;
  const previousErrors=new Set((previousPreview?.validation?.errors||[]).filter((issue)=>!['understaffed','missing_leader'].includes(issue.code)).map(autoIssueKey));
  for(const row of rows){
    if(!state.autoScheduleManualGenerated.some((existing)=>sameAutoGeneratedRow(existing,row)))state.autoScheduleManualGenerated.push(row);
  }
  setBusy(button,true,item.plan?'בודק תכנית…':'מוסיף…');
  try{
    const next=await revalidateAutomaticPreview({render:false});
    const introducedHard=(next?.validation?.errors||[]).filter((issue)=>!['understaffed','missing_leader'].includes(issue.code)&&!previousErrors.has(autoIssueKey(issue)));
    if(introducedHard.length){
      state.autoScheduleManualGenerated=previous;
      state.autoSchedulePreview=previousPreview;
      await revalidateAutomaticPreview();
      showToast('התכנית לא נוספה כי היא יצרה חריגה חדשה. המערכת השאירה את השיבוץ ללא שינוי.','error');
      return;
    }
    renderAutomaticSchedulePreview(next);
    showToast(item.plan?'התכנית המרוכזת נוספה ונבדקה מחדש':'ההמלצה נוספה לשיבוץ המתוכנן ונבדקה מחדש','success');
  }catch(error){
    state.autoScheduleManualGenerated=previous;
    state.autoSchedulePreview=previousPreview;
    try{await revalidateAutomaticPreview();}catch{}
    showToast(error.message||'לא ניתן להוסיף את ההמלצה','error');
  }finally{setBusy(button,false);}
}
function renderAutomaticSchedulePreview(preview) {
  state.autoSchedulePreview = preview;
  const metrics = preview.metrics || {}; const errors = preview.validation?.errors || []; const warnings=preview.validation?.warnings||[]; const reviewSuggestions=preview.reviewSuggestions||[];
  const dates = autoPreviewDates(preview);
  const dayCards = dates.map((date) => {const iso=dateISO(date),rows=preview.finalRows.filter((row)=>row.shift_date===iso);const classBlocks=state.classes.filter((item)=>item.active).map((classItem)=>{const classRows=sortScheduleRows(rows.filter((row)=>row.class_id===classItem.id));return `<section><header><strong>${escapeHtml(classItem.name)}</strong><span>${classRows.length} עובדים</span></header>${classRows.length?classRows.map((row)=>autoPreviewShiftHtml(row,preview)).join(''):'<div class="auto-empty-class">אין שיבוץ</div>'}</section>`;}).join('');const dayErrors=errors.filter((item)=>item.date===iso).length;return `<details class="auto-preview-day ${dayErrors?'has-errors':''}"><summary><div><strong>${DAY_NAMES[date.getDay()]}</strong><small>${formatDate(date,{day:'2-digit',month:'2-digit'})}</small></div><span>${new Set(rows.map((row)=>row.employee_id)).size} עובדים${dayErrors?` · ${dayErrors} לבדיקת תקינות`:''}</span><i>⌄</i></summary><div class="auto-preview-day-body">${classBlocks}</div></details>`;}).join('');
  const issueHtml=errors.length ? '<div class="notice soft-notice auto-validation-handoff"><strong>יש נקודות שדורשות בדיקת תקינות.</strong> ניתן לשמור טיוטה כעת; לאחר השמירה מטפלים בחריגות ובאישורים במסך ״בדיקות תקינות״ בלבד.</div>' : '';
  const recommendationCount=warnings.length+reviewSuggestions.length;
  const warningHtml=recommendationCount?`<details class="auto-warning-list" ${reviewSuggestions.length?'open':''}><summary><strong>${recommendationCount} המלצות לבדיקה</strong><span>${reviewSuggestions.length?`${reviewSuggestions.length} הצעות מחכות לאישור`:'אינן חוסמות את השמירה'}</span><i>⌄</i></summary><div>${reviewSuggestions.map(autoReviewSuggestionHtml).join('')}${warnings.map((item)=>`<p><strong>${escapeHtml(item.message||'מומלץ לבדוק את השיבוץ')}</strong><small>${[item.date?formatDate(item.date):'',classById(item.class_id)?.name||'',item.start_time&&item.end_time?`${trimTime(item.start_time)}–${trimTime(item.end_time)}`:''].filter(Boolean).join(' · ')}</small></p>`).join('')}</div></details>`:'';
  $('#autoScheduleSetup').classList.add('hidden');const target=$('#autoSchedulePreview');target.classList.remove('hidden');const start=parseDateValue(preview.weekStart);const rejected=[...state.autoScheduleIssueDecisions.values()].filter((v)=>v==='rejected').length;const approved=[...state.autoScheduleIssueDecisions.values()].filter((v)=>v==='approved').length;const fixing=[...state.autoScheduleIssueDecisions.values()].filter((v)=>v==='fixing').length;
  target.innerHTML=`<section class="auto-preview-hero"><div class="auto-quality-ring" style="--quality:${metrics.quality||0}"><strong>${metrics.quality||0}</strong><small>${autoQualityLabel(metrics.quality||0)}</small></div><div><p class="eyebrow">תצוגה מקדימה בלבד</p><h3>השיבוץ האוטומטי מוכן לבדיקה</h3><p>${(preview.selectedDates||[]).length===6?`שבוע ${formatDate(start)}-${formatDate(addDays(start,5))}`:`${(preview.selectedDates||[]).length} ימים שנבחרו`} · ${metrics.generatedCount||0} שיבוצים מוצעים. שום שינוי עדיין לא נשמר.</p></div></section><div class="auto-metrics"><article><strong>${metrics.coveragePercent||0}%</strong><span>כיסוי תקינה</span></article><article><strong>${metrics.leaderPercent||0}%</strong><span>כיסוי אחראי/ת כיתה</span></article><article><strong>${metrics.preferenceScore||0}%</strong><span>התאמה להעדפות</span></article><article class="${errors.length?'bad':'good'}"><strong>${errors.length}</strong><span>בדיקות לאחר שמירה</span></article></div>${issueHtml}${warningHtml}<section class="auto-preview-schedule"><header><div><p class="eyebrow">השבוע המתוכנן</p><h4>${formatDate(start)} - ${formatDate(addDays(start,5))}</h4></div><span>${preview.mode==='fill'?'מילוי חוסרים':'בנייה מחדש'}</span></header>${dayCards}</section><div class="auto-preview-review-summary">אישורים וחריגות מטופלים בבדיקות תקינות לאחר שמירת הטיוטה.</div><div class="modal-actions auto-preview-actions"><button type="button" class="ghost-btn" data-auto-action="back">שינוי אפשרויות</button><button type="button" class="secondary-btn" data-auto-action="recalculate">חישוב מחדש</button><button type="button" class="auto-schedule-btn" data-auto-action="apply">שמירת השיבוץ כטיוטה</button></div>`;
}
async function calculateAutomaticSchedule(){const button=$('#calculateAutoScheduleBtn'),mode=$('#autoScheduleDialog input[name="auto_schedule_mode"]:checked')?.value||'rebuild',weekStart=autoSelectedWeekStart(),selectedDates=autoSelectedDates();if(!selectedDates.length){showToast('יש לבחור לפחות יום אחד לשיבוץ','error');return;}state.autoScheduleSelectedDates=selectedDates;state.autoScheduleIssueDecisions=new Map();state.autoScheduleManualGenerated=[];setBusy(button,true,'מחשב שיבוץ…');try{const result=await apiFetch('/api/shifts',{method:'POST',body:{action:'auto_preview',week_start:dateISO(weekStart),mode,selected_dates:selectedDates},timeout:25000});state.autoScheduleManualGenerated=(result.preview.generated||[]).map((row)=>({...row}));renderAutomaticSchedulePreview(result.preview);}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}}
async function revalidateAutomaticPreview({render=true}={}){const preview=state.autoSchedulePreview;if(!preview)return null;const result=await apiFetch('/api/shifts',{method:'POST',body:{action:'auto_preview',week_start:preview.weekStart,mode:preview.mode,selected_dates:preview.selectedDates||state.autoScheduleSelectedDates,signature:preview.signature,manual_generated:state.autoScheduleManualGenerated},timeout:25000});const old=state.autoScheduleIssueDecisions;state.autoScheduleIssueDecisions=new Map();for(const item of result.preview.validation?.errors||[]){const prior=old.get(autoIssueKey(item));if(prior==='approved'&&autoIssueCanApprove(item))state.autoScheduleIssueDecisions.set(autoIssueKey(item),'approved');}state.autoSchedulePreview=result.preview;if(render)renderAutomaticSchedulePreview(result.preview);return result.preview;}
async function applyAutomaticSchedule(){
  const preview=state.autoSchedulePreview;
  if(!preview)return false;
  const button=$('#autoSchedulePreview [data-auto-action="apply"]');
  setBusy(button,true,'שומר טיוטה…');
  try{
    const result=await apiFetch('/api/shifts',{method:'POST',body:{
      action:'auto_apply',week_start:preview.weekStart,mode:preview.mode,
      selected_dates:preview.selectedDates||state.autoScheduleSelectedDates,
      signature:preview.signature,manual_generated:state.autoScheduleManualGenerated,
      allow_incomplete:true
    },timeout:30000});
    $('#autoScheduleDialog').close();
    state.shiftSuggestionCache.clear();
    state.weekStart=startOfWeek(parseDateValue(preview.weekStart));
    if(result.unchanged){showToast('השיבוץ הקיים זהה לתוצאה — לא נשמר שינוי מיותר','success');return true;}
    await refreshScheduleWeek({force:true});
    showToast(`נשמרו ${result.count} שיבוצים בטיוטה. חריגות מטופלות דרך בדיקות תקינות.`,'success');
    if(state.publication?.published_at)showPostPublishChangePrompt({title:'נוצר שיבוץ לשבוע שכבר פורסם',message:'השיבוץ נשמר בטיוטה. בדקו תקינות ופרסמו את השינויים.'});
    return true;
  }catch(error){
    if(error.status===409&&/השתנו/.test(error.message)){showToast(error.message,'error');await calculateAutomaticSchedule();}
    else showToast(error.message,'error');
    return false;
  }finally{setBusy(button,false);}
}

function openAutoCorrectionShift(item,index=null){const row=index===null?null:state.autoScheduleManualGenerated[index];const start=trimTime(item.start_time||item.start||item.time||state.settings.opening_time||'07:30');const end=trimTime(item.end_time||item.end||closingTimeForDate(item.date));openShiftDialog(row?{...row,_autoPreview:true,_autoPreviewIndex:index}:{shift_date:item.date||state.autoScheduleSelectedDates[0],class_id:item.class_id||state.classes.find((c)=>c.active)?.id||'',employee_id:item.employee_id||'',start_time:start,end_time:end,_autoPreview:true});}
async function handleAutoSchedulePreviewClick(event){const action=event.target.closest('[data-auto-action]')?.dataset.autoAction;if(action==='back'){state.autoSchedulePreview=null;state.autoScheduleManualGenerated=[];state.autoScheduleIssueDecisions=new Map();$('#autoSchedulePreview').classList.add('hidden');$('#autoScheduleSetup').classList.remove('hidden');return;}if(action==='recalculate')return calculateAutomaticSchedule();if(action==='apply')return applyAutomaticSchedule();const reviewButton=event.target.closest('[data-auto-review-add]');if(reviewButton){const item=(state.autoSchedulePreview?.reviewSuggestions||[]).find((row)=>row.id===reviewButton.dataset.autoReviewAdd);return approveAutoReviewSuggestion(item,reviewButton);}const issueCard=event.target.closest('[data-auto-issue-key]');if(!issueCard)return;const item=(state.autoSchedulePreview?.validation?.errors||[]).find((row)=>autoIssueKey(row)===issueCard.dataset.autoIssueKey);if(!item)return;const edit=event.target.closest('[data-auto-edit-row]');if(edit)return openAutoCorrectionShift(item,Number(edit.dataset.autoEditRow));if(event.target.closest('[data-auto-add-row]'))return openAutoCorrectionShift(item,null);const issueAction=event.target.closest('[data-auto-issue-action]')?.dataset.autoIssueAction;if(!issueAction)return;if(issueAction==='approve'){if(!autoIssueCanApprove(item))return showToast('נקודה זו חייבת תיקון ואינה ניתנת לאישור כחריגה','error');state.autoScheduleIssueDecisions.set(autoIssueKey(item),'approved');renderAutomaticSchedulePreview(state.autoSchedulePreview);return;}if(issueAction==='reject'){state.autoScheduleIssueDecisions.set(autoIssueKey(item),'rejected');renderAutomaticSchedulePreview(state.autoSchedulePreview);return;}if(issueAction==='fix'){const key=autoIssueKey(item);state.autoScheduleIssueDecisions.set(key,state.autoScheduleIssueDecisions.get(key)==='fixing'?'':'fixing');renderAutomaticSchedulePreview(state.autoSchedulePreview);}}

async function openCopyWeekDialog() {
  const button = $('#copyWeekBtn'); setBusy(button, true, 'בודק…');
  try {
    const preview = await apiFetch('/api/shifts', { method: 'POST', body: { action: 'copy_preview', week_start: dateISO(state.weekStart) } });
    $('#copyWeekPreview').innerHTML = `<div class="notice"><strong>שבוע מקור:</strong> ${formatDate(preview.previousStart)} · ${preview.previousCount} שיבוצים<br/><strong>השבוע הנוכחי:</strong> ${preview.existingCount} שיבוצים קיימים</div>`;
    $('#copyWeekDialog').showModal();
  } catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}
async function copyPreviousWeek(mode) {
  const button = mode === 'merge' ? $('#copyMergeBtn') : $('#copyReplaceBtn'); setBusy(button, true, 'מעתיק…');
  try { const result = await apiFetch('/api/shifts', { method: 'POST', body: { action: 'copy_previous', week_start: dateISO(state.weekStart), mode } }); $('#copyWeekDialog').close(); await refreshScheduleWeek({ force: true }); showToast(`הועתקו ${result.count} שיבוצים${result.skipped ? `, ${result.skipped} דולגו` : ''}`, 'success'); }
  catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}
async function acknowledgeSchedule() { try { await apiFetch('/api/shifts', { method: 'POST', body: { action: 'ack', week_start: dateISO(state.weekStart) } }); await refreshScheduleWeek({ force: true }); showToast('אישור הקריאה נשמר', 'success'); } catch (error) { showToast(error.message, 'error'); } }
function exportRoleShort(role) {
  return ({ teacher: 'גננת/גנן', lead: 'מוביל/ה', staff: 'צוות כיתה', replacement: 'מילוי מקום' })[role] || 'צוות';
}
function roundedRectPath(ctx, x, y, width, height, radius = 14) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
function fillRoundedRect(ctx, x, y, width, height, radius, fill, stroke = null) {
  roundedRectPath(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}
function fitCanvasText(ctx, text, maxWidth) {
  const value = String(text || '');
  if (ctx.measureText(value).width <= maxWidth) return value;
  let output = value;
  while (output.length > 1 && ctx.measureText(`${output}…`).width > maxWidth) output = output.slice(0, -1);
  return `${output}…`;
}
function drawCanvasText(ctx, text, x, y, maxWidth, { font = '700 18px Arial', color = '#2f3246', align = 'right' } = {}) {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(fitCanvasText(ctx, text, maxWidth), x, y, maxWidth);
}
function isolateCanvasLtr(value) { return `\u2066${String(value || '')}\u2069`; }
function exportRolePalette(role) {
  if (role === 'teacher') return { fill: '#d8f0e1', border: '#9bcfb3', accent: '#246b4c' };
  if (role === 'lead') return { fill: '#e5dcf7', border: '#bca9e1', accent: '#603d94' };
  if (role === 'replacement') return { fill: '#ffe9c3', border: '#e9bb73', accent: '#8b5914' };
  return { fill: '#eef0f8', border: '#cdd2e5', accent: '#525c7b' };
}
function weeklyExportLayout(payload, weekStart) {
  const dates = Array.from({ length: 6 }, (_, index) => addDays(weekStart, index));
  const shifts = payload.shifts || [];
  const classes = visibleScheduleClasses();
  const rowHeights = classes.map((classItem) => {
    const maxItems = Math.max(1, ...dates.map((date) => shifts.filter((shift) => shift.shift_date === dateISO(date) && shift.class_id === classItem.id).length));
    return Math.max(118, 28 + maxItems * 40);
  });
  const absences = payload.scheduleAbsences || [];
  const maxAbsences = Math.max(1, ...dates.map((date) => absences.filter((item) => item.absence_date === dateISO(date)).length));
  const absenceHeight = Math.max(76, 24 + maxAbsences * 24);
  const width = 1920;
  const headerHeight = 116;
  const daysHeaderHeight = 64;
  const footerHeight = 38;
  const margin = 34;
  const height = margin * 2 + headerHeight + daysHeaderHeight + rowHeights.reduce((sum, value) => sum + value, 0) + absenceHeight + footerHeight;
  return { width, height: Math.max(960, height), dates, shifts, classes, rowHeights, absenceHeight, headerHeight, daysHeaderHeight, footerHeight, margin };
}
// Use a verified Hebrew font for all PDF and image exports, regardless of device.
async function ensureScheduleExportFont() {
  if (!document.fonts?.load || !document.fonts?.check) {
    throw new Error('המכשיר אינו תומך בטעינת גופן לייצוא. נסו דפדפן מעודכן.');
  }
  const sample='שיבוץ מעון הדס אודם גלבוע סיני 0123456789';
  for (const weight of [600,700,800,900]) {
    const spec=`${weight} 24px "Heebo"`;
    const faces=await document.fonts.load(spec,sample);
    if(!faces.length || !document.fonts.check(spec,sample)){
      throw new Error('לא ניתן לטעון את הגופן האחיד של השיבוץ. בדקו חיבור לאינטרנט ונסו שוב.');
    }
  }
}
function drawWeeklyScheduleCanvas(payload = schedulePayloadFromState(), weekStart = state.weekStart, title = 'שיבוץ שבועי') {
  const layout = weeklyExportLayout(payload, weekStart);
  const canvas = document.createElement('canvas'); canvas.width = layout.width; canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  ctx.direction = 'rtl';
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);

  const { margin, width, dates, shifts, classes, rowHeights, absenceHeight, headerHeight, daysHeaderHeight } = layout;
  const contentWidth = width - margin * 2;
  const classColumnWidth = 150;
  const dayWidth = (contentWidth - classColumnWidth) / 6;

  fillRoundedRect(ctx, margin, margin, contentWidth, headerHeight - 12, 24, '#f5f4ff', '#dedff0');
  drawCanvasText(ctx, 'מערכת ניהול שיבוצים מעון הדס', width - margin - 28, margin + 31, 760, { font: '800 22px Heebo', color: '#6267bb' });
  drawCanvasText(ctx, title, width - margin - 28, margin + 72, 760, { font: '900 42px Heebo', color: '#2f3246' });
  drawCanvasText(ctx, `${formatDate(weekStart, { day: 'numeric', month: 'long' })} – ${formatDate(addDays(weekStart, 5), { day: 'numeric', month: 'long', year: 'numeric' })}`, margin + 28, margin + 67, 650, { font: '800 26px Heebo', color: '#474b66', align: 'left' });

  let y = margin + headerHeight;
  fillRoundedRect(ctx, margin, y, contentWidth, daysHeaderHeight, 16, '#eef0ff', '#dcdfee');
  drawCanvasText(ctx, 'כיתה', width - margin - classColumnWidth / 2, y + daysHeaderHeight / 2, classColumnWidth - 20, { font: '900 22px Heebo', align: 'center' });
  dates.forEach((date, index) => {
    const xRight = width - margin - classColumnWidth - index * dayWidth;
    drawCanvasText(ctx, DAY_NAMES[date.getDay()], xRight - dayWidth / 2, y + 23, dayWidth - 20, { font: '900 20px Heebo', align: 'center' });
    drawCanvasText(ctx, formatDate(date, { day: '2-digit', month: '2-digit' }), xRight - dayWidth / 2, y + 46, dayWidth - 20, { font: '700 15px Heebo', color: '#777b91', align: 'center' });
    if (index < 5) { ctx.strokeStyle = '#d9dcea'; ctx.beginPath(); ctx.moveTo(xRight - dayWidth, y); ctx.lineTo(xRight - dayWidth, y + daysHeaderHeight); ctx.stroke(); }
  });
  y += daysHeaderHeight;

  classes.forEach((classItem, rowIndex) => {
    const rowHeight = rowHeights[rowIndex];
    ctx.fillStyle = rowIndex % 2 ? '#fcfcff' : '#ffffff'; ctx.fillRect(margin, y, contentWidth, rowHeight);
    ctx.strokeStyle = '#e2e4ed'; ctx.lineWidth = 1; ctx.strokeRect(margin, y, contentWidth, rowHeight);
    ctx.fillStyle = '#f8f7ff'; ctx.fillRect(width - margin - classColumnWidth, y, classColumnWidth, rowHeight);
    drawCanvasText(ctx, classItem.name, width - margin - classColumnWidth / 2, y + rowHeight / 2, classColumnWidth - 24, { font: '900 27px Heebo', align: 'center' });

    dates.forEach((date, index) => {
      const iso = dateISO(date);
      const items = sortScheduleRows(shifts.filter((shift) => shift.shift_date === iso && shift.class_id === classItem.id));
      const cellRight = width - margin - classColumnWidth - index * dayWidth;
      const cellLeft = cellRight - dayWidth;
      ctx.strokeStyle = '#e4e6ef'; ctx.beginPath(); ctx.moveTo(cellLeft, y); ctx.lineTo(cellLeft, y + rowHeight); ctx.stroke();
      if (!items.length) {
        drawCanvasText(ctx, '—', cellLeft + dayWidth / 2, y + rowHeight / 2, dayWidth - 30, { font: '700 25px Heebo', color: '#b2b4c0', align: 'center' });
        return;
      }
      items.forEach((shift, itemIndex) => {
        const employee = employeeById(shift.employee_id);
        const cardY = y + 8 + itemIndex * 40;
        if (cardY + 34 > y + rowHeight) return;
        const palette = exportRolePalette(shift.shift_role);
        fillRoundedRect(ctx, cellLeft + 7, cardY, dayWidth - 14, 34, 8, palette.fill, palette.border);
        fillRoundedRect(ctx, cellRight - 12, cardY + 4, 4, 26, 2, palette.accent);
        drawCanvasText(ctx, employee?.full_name || 'עובד', cellRight - 16, cardY + 12, dayWidth - 102, { font: '800 16px Heebo', color: '#303348' });
        drawCanvasText(ctx, isolateCanvasLtr(`${trimTime(shift.start_time)}-${trimTime(shift.end_time)}`), cellLeft + 16, cardY + 12, 92, { font: '800 14px Heebo', color: palette.accent, align: 'left' });
        const note = [exportRoleShort(shift.shift_role), shift.public_note].filter(Boolean).join(' · ');
        drawCanvasText(ctx, note, cellRight - 16, cardY + 25, dayWidth - 32, { font: '600 12px Heebo', color: '#74788b' });
      });
    });
    y += rowHeight;
  });

  const absences = payload.scheduleAbsences || [];
  ctx.fillStyle = '#fffaf0'; ctx.fillRect(margin, y, contentWidth, absenceHeight);
  ctx.strokeStyle = '#eadfca'; ctx.strokeRect(margin, y, contentWidth, absenceHeight);
  ctx.fillStyle = '#fff4d8'; ctx.fillRect(width - margin - classColumnWidth, y, classColumnWidth, absenceHeight);
  drawCanvasText(ctx, 'חופש / היעדרות', width - margin - classColumnWidth / 2, y + absenceHeight / 2, classColumnWidth - 20, { font: '900 20px Heebo', color: '#7d5c1f', align: 'center' });
  dates.forEach((date, index) => {
    const cellRight = width - margin - classColumnWidth - index * dayWidth; const cellLeft = cellRight - dayWidth;
    const items = absences.filter((item) => item.absence_date === dateISO(date));
    ctx.strokeStyle = '#eadfca'; ctx.beginPath(); ctx.moveTo(cellLeft, y); ctx.lineTo(cellLeft, y + absenceHeight); ctx.stroke();
    if (!items.length) drawCanvasText(ctx, 'אין', cellLeft + dayWidth / 2, y + absenceHeight / 2, dayWidth - 24, { font: '600 14px Heebo', color: '#a99b83', align: 'center' });
    items.forEach((item, itemIndex) => {
      const employee = employeeById(item.employee_id); const worked=item.absence_type==='day_off_worked';
      const rowY=y+8+itemIndex*24; fillRoundedRect(ctx,cellLeft+7,rowY,dayWidth-14,20,7,worked?'#edf9f1':'#fff0f0',worked?'#add7bb':'#efb1b1');
      drawCanvasText(ctx, `${employee?.full_name || item.employee_name || 'עובד'} · ${absenceLabel(item.absence_type)}`, cellRight - 12, rowY + 10, dayWidth - 24, { font: '700 12px Heebo', color: worked?'#2f754a':'#923b3b' });
    });
  });
  y += absenceHeight;
  drawCanvasText(ctx, `נוצר בתאריך ${formatDate(new Date(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`, margin, y + 22, 600, { font: '600 12px Heebo', color: '#9699a7', align: 'left' });
  return canvas;
}
async function canvasBlob(canvas) {
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.96));
  if (!blob) throw new Error('לא ניתן ליצור קובץ תמונה');
  return blob;
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob); const link = document.createElement('a');
  link.download = filename; link.href = url; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
async function shareOrDownloadFiles(files, title) {
  if (navigator.share && navigator.canShare?.({ files })) {
    try { await navigator.share({ files, title }); return 'shared'; }
    catch (error) { if (error?.name === 'AbortError') throw error; }
  }
  files.forEach((file, index) => setTimeout(() => downloadBlob(file, file.name), index * 250));
  return 'downloaded';
}
async function downloadScheduleImage() {
  const button = $('#imageBtn'); setBusy(button, true, 'מכין תמונה…');
  try {
    await ensureScheduleExportFont();
    const canvas = drawWeeklyScheduleCanvas(); const blob = await canvasBlob(canvas);
    const file = new File([blob], `שיבוץ-שבועי-מעון-הדס-${dateISO(state.weekStart)}.png`, { type: 'image/png' });
    const mode = await shareOrDownloadFiles([file], 'שיבוץ שבועי מעון הדס');
    showToast(mode === 'shared' ? 'נפתח שיתוף — אפשר לשלוח ל-WhatsApp או לשמור לתמונות' : 'התמונה הורדה למכשיר', 'success');
  } catch (error) { if (error.name !== 'AbortError') showToast(error.message || 'שמירת התמונה נכשלה', 'error'); }
  finally { setBusy(button, false); }
}
async function monthSchedulePayloads(monthDate) {
  const first = monthStart(monthDate); const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12);
  let cursor = startOfWeek(first); const weeks = [];
  while (cursor <= last) { weeks.push(new Date(cursor)); cursor = addDays(cursor, 7); }
  return Promise.all(weeks.map(async (week) => ({ week, payload: await fetchScheduleWeek(week, { apply: false }) })));
}
async function downloadMonthlyScheduleImage() {
  const button = $('#monthImageBtn'); setBusy(button, true, 'מכין תמונות…');
  try {
    await ensureScheduleExportFont();
    const monthDate = monthStart(state.weekStart); const weeks = await monthSchedulePayloads(monthDate);
    const monthLabel = formatDate(monthDate, { month: 'long', year: 'numeric' });
    const files = [];
    for (let index = 0; index < weeks.length; index += 1) {
      const { week, payload } = weeks[index];
      const canvas = drawWeeklyScheduleCanvas(payload, week, `${monthLabel} · שבוע ${index + 1}`);
      const blob = await canvasBlob(canvas);
      files.push(new File([blob], `שיבוץ-${monthParam(monthDate)}-שבוע-${index + 1}.png`, { type: 'image/png' }));
    }
    const mode = await shareOrDownloadFiles(files, `שיבוץ חודשי מעון הדס · ${monthLabel}`);
    showToast(mode === 'shared' ? `נפתח שיתוף עם ${files.length} תמונות שבועיות ברורות` : `הורדו ${files.length} תמונות — אחת לכל שבוע`, 'success');
  } catch (error) { if (error.name !== 'AbortError') showToast(error.message || 'שמירת החודש נכשלה', 'error'); }
  finally { setBusy(button, false); }
}
async function printWeeklySchedule() {
  const button = $('#printBtn');
  const printWindow = window.open('about:blank', '_blank');
  if (!printWindow) return showToast('יש לאפשר חלונות קופצים כדי להדפיס', 'error');
  setBusy(button, true, 'מכין PDF…');
  try {
    await ensureScheduleExportFont();
    const canvas = drawWeeklyScheduleCanvas(); const dataUrl = canvas.toDataURL('image/png', 0.98);
    const printHtml = `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>שיבוץ שבועי מעון הדס</title><style>@page{size:A4 landscape;margin:6mm}html,body{margin:0;background:#fff}img{display:block;width:100%;height:auto;object-fit:contain}</style></head><body><img id="scheduleImage" src="${dataUrl}"><script>document.getElementById('scheduleImage').addEventListener('load',()=>setTimeout(()=>window.print(),150));<\/script></body></html>`;
    const printUrl = URL.createObjectURL(new Blob([printHtml], { type:'text/html;charset=utf-8' }));
    printWindow.location.replace(printUrl);
    setTimeout(() => URL.revokeObjectURL(printUrl), 60000);
  } catch (error) { printWindow.close(); showToast(error.message || 'הכנת ההדפסה נכשלה', 'error'); }
  finally { setBusy(button, false); }
}
async function deleteShiftFromDialog() {
  const form=$('#shiftForm');
  if(form?.dataset.autoPreviewMode==='true'){
    const index=Number(form.dataset.autoPreviewIndex); if(!Number.isInteger(index))return;
    if(!confirm('להסיר את השיבוץ המוצע מהתצוגה המקדימה?'))return;
    state.autoScheduleManualGenerated.splice(index,1);
    const button=$('#deleteShiftFromDialogBtn');setBusy(button,true,'מעדכן…');
    try{await revalidateAutomaticPreview();$('#shiftDialog').close();showToast('השיבוץ המוצע הוסר','success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}return;
  }
  const id=form?.elements.id.value; if(!id)return;
  const shift=state.shifts.find((row)=>row.id===id); if(!shift)return;
  if(!confirm(`למחוק את השיבוץ של ${employeeById(shift.employee_id)?.full_name||'העובד'}? השינוי ימתין לפרסום.`))return;
  const button=$('#deleteShiftFromDialogBtn'); setBusy(button,true,'מוחק…');
  try{
    await apiFetch('/api/shifts',{method:'DELETE',body:{id}});
    $('#shiftDialog').close(); state.shiftSuggestionCache.clear(); await refreshScheduleWeek({force:true});
    showToast('השיבוץ הוסר מהטיוטה','success');
  }catch(error){showToast(error.message,'error');}
  finally{setBusy(button,false);}
}

async function handleScheduleClick(event) {
  const summary = event.target.closest('.mobile-week-day > summary');
  if (summary) {
    event.preventDefault();
    const details = summary.parentElement;
    const nextOpen = !details.open;
    $$('.mobile-week-day').forEach((item) => { item.open = false; });
    details.open = nextOpen;
    state.expandedWeekDay = nextOpen ? Number(details.dataset.dayIndex) : null;
    return;
  }
  const button = event.target.closest('[data-action]'); if (!button) return;
  const shift = state.shifts.find((item) => item.id === button.dataset.id);
  if (button.dataset.action === 'add') return openShiftDialog({ shift_date: button.dataset.date, class_id: button.dataset.class });
  if (button.dataset.action === 'edit' && shift) return openShiftDialog(shift);
  if (['suggest', 'suggest-empty'].includes(button.dataset.action)) return showSuggestions(button.dataset.date || shift?.shift_date, button.dataset.class || shift?.class_id, shift);
  if (button.dataset.action === 'delete' && shift && confirm('למחוק את השיבוץ? השינוי ימתין לפרסום.')) {
    const wasPublished=isPublishedWeekDate(shift.shift_date); const employeeName=employeeById(shift.employee_id)?.full_name||'העובד';
    try { await apiFetch('/api/shifts', { method: 'DELETE', body: { id: shift.id } }); state.shiftSuggestionCache.clear(); await refreshScheduleWeek({ force: true }); showToast('השיבוץ הוסר מהטיוטה', 'success'); if(wasPublished)showPostPublishChangePrompt({title:'שיבוץ פורסם הוסר',message:`מחיקת השיבוץ של ${employeeName} עדיין אינה גלויה לצוות. לפרסם את השינוי עכשיו?`}); } catch (error) { showToast(error.message, 'error'); }
  }
}

function employeeType(employee) {
  const title = String(employee.job_title || '');
  if (employee.assignment_mode === 'rotation' || employee.assignment_mode === 'substitute') return 'flexible';
  if (title === 'גננת') return 'teacher';
  if (title === 'סייעת מובילה') return 'lead';
  if (title === 'סייעת/ סייע' || ['סייעת','סייע'].includes(title)) return 'assistant';
  return 'other';
}
function handleEmployeeSummaryClick(event) {
  const button=event.target.closest('[data-employee-summary-filter]'); if(!button)return;
  const value=button.dataset.employeeSummaryFilter; state.employeeTypeFilter=value;
  const select=$('#employeeTypeFilter'); if(select)select.value=value;
  syncFilterChips('#employeeTypeChips',value); renderEmployees();
}
function employeeAssignmentLabel(employee) {
  if (employee.is_schedulable === false || employee.assignment_mode === 'no_schedule') return 'ללא שיבוץ';
  if (employee.assignment_mode === 'substitute') return 'משלימ/ת מקום';
  if (employee.assignment_mode === 'rotation') return 'רוטציה בין כיתות';
  return classById(employee.primary_class_id)?.name || 'טרם נבחרה כיתה';
}
function employeeDaysOffLabel(employee) {
  const days = (employee.weekly_patterns || []).filter((row) => row.day_type === 'day_off').map((row) => DAY_NAMES[Number(row.weekday)]).filter(Boolean);
  return days.length ? days.join(', ') : 'ללא ימים קבועים';
}
function employeeWorkPatternLabel(employee) {
  const patterns = employee.weekly_patterns || [];
  if (!patterns.length) return 'לא הוגדרו ימים קבועים';
  const visible = patterns.filter((row) => row.day_type);
  return visible.map((row) => row.day_type === 'day_off' ? `${DAY_NAMES[Number(row.weekday)]} חופשי` : row.day_type === 'as_needed' ? `${DAY_NAMES[Number(row.weekday)]} לפי צורך` : `${DAY_NAMES[Number(row.weekday)]} ${trimTime(row.start_time)}–${trimTime(row.end_time)}`).join(' · ');
}
function employeeRegistrationState(employee) {
  if (employee.last_login_at && !employee.must_change_password) return { className:'registered', label:'נרשם/ה', detail:`כניסה אחרונה ${formatDate(employee.last_login_at,{day:'2-digit',month:'2-digit'})}` };
  if (employee.last_login_at) return { className:'started', label:'בהרשמה', detail:'נדרשת החלפת סיסמה' };
  return { className:'not-registered', label:'טרם נרשם/ה', detail:'הסיסמה הראשונית היא hadas' };
}
async function loadEmployeeActivity(force=false) {
  if(!isManager()||state.activeTab!=='employees'||state.employeeActivityLoading)return;
  if(!force&&state.employeeActivity&&Date.now()-state.employeeActivityLoadedAt<90000)return;
  state.employeeActivityLoading=true;
  try {
    const result=await apiFetch('/api/employees?activity=weekly',{timeout:15000});
    if(!isManager())return;
    state.employeeActivity=result.byEmployee||{};
    state.employeeActivityLoadedAt=Date.now();
    if(state.activeTab==='employees')renderEmployees();
  } catch(error) {
    // Employee management must remain usable if the optional activity request fails.
    console.warn('Weekly employee activity unavailable',error?.message||error);
  } finally {state.employeeActivityLoading=false;}
}
function renderEmployees() {
  syncFilterChips('#employeeStatusChips', state.employeeStatusFilter); syncFilterChips('#employeeTypeChips', state.employeeTypeFilter);
  const term = state.employeeSearch.trim().toLowerCase();
  const filtered = state.employees.filter((employee) => {
    const statusOk = state.employeeStatusFilter === 'all' || (state.employeeStatusFilter === 'active' ? employee.active : !employee.active);
    const classOk = state.employeeClassFilter === 'all' || (state.employeeClassFilter === 'none' ? !employee.primary_class_id : employee.primary_class_id === state.employeeClassFilter);
    const typeOk = state.employeeTypeFilter === 'all' || employeeType(employee) === state.employeeTypeFilter;
    const haystack = `${employee.full_name} ${employee.phone || ''} ${employee.job_title || ''} ${employeeAssignmentLabel(employee)}`.toLowerCase();
    return statusOk && classOk && typeOk && (!term || haystack.includes(term));
  });
  const activeRows=state.employees.filter((employee)=>employee.active);
  const registeredRows=activeRows.filter((employee)=>employee.last_login_at && !employee.must_change_password);
  const startedRows=activeRows.filter((employee)=>employee.last_login_at && employee.must_change_password);
  const notRegistered=Math.max(0,activeRows.length-registeredRows.length-startedRows.length);
  $('#employeeRegistrationSummary').innerHTML = `<span class="registration-summary-icon">✓</span><div><strong>${registeredRows.length} מתוך ${activeRows.length} עובדים השלימו הרשמה</strong><small>${notRegistered} טרם נכנסו${startedRows.length ? ` · ${startedRows.length} התחילו וטרם החליפו סיסמה` : ''}</small></div>`;
  const counts={ all:activeRows.length, assistant:activeRows.filter((e)=>employeeType(e)==='assistant').length, lead:activeRows.filter((e)=>employeeType(e)==='lead').length, teacher:activeRows.filter((e)=>employeeType(e)==='teacher').length, flexible:activeRows.filter((e)=>employeeType(e)==='flexible').length };
  const summaryItems=[['all','כל העובדים','♙'],['assistant','סייעות','☀'],['lead','סייעות מובילות','★'],['teacher','גננות','✿'],['flexible','רוטציה / השלמה','↻']];
  $('#employeeSummary').innerHTML = summaryItems.map(([key,label,icon])=>`<button type="button" class="mini-stat employee-summary-button ${state.employeeTypeFilter===key?'active':''}" data-employee-summary-filter="${key}"><span>${icon}</span><strong>${counts[key]}</strong><small>${label}</small></button>`).join('');
  $('#employeesList').innerHTML = filtered.length ? filtered.map((employee) => {
    const type = employeeType(employee); const registration=employeeRegistrationState(employee);
    const activity=state.employeeActivity?.[employee.id];
    const activityReady=Boolean(state.employeeActivity);
    const entryCount=Number(activity?.logins_this_week||0);
    const pushEnabled=Boolean(activity?.push_enabled);
    const activityBadges=`<div class="employee-card-activity" aria-label="פעילות דיגיטלית"><span class="employee-activity-pill entry-count" title="מספר התחברויות מוצלחות מתחילת השבוע הנוכחי (יום ראשון)"><span aria-hidden="true">↪</span> <strong>${activityReady?entryCount:'…'}</strong> כניסות השבוע</span><span class="employee-activity-pill push-state ${activityReady?(pushEnabled?'enabled':'disabled'):'loading'}" title="${activityReady?(pushEnabled?'יש לפחות מכשיר אחד שרשום לקבלת התראות פוש':'לא נמצא מכשיר עם הרשמה פעילה לפוש'):'מצב ההתראות נטען'}"><span aria-hidden="true">${activityReady?(pushEnabled?'🔔':'🔕'):'◌'}</span> ${activityReady?(pushEnabled?'פוש פעיל':'פוש כבוי'):'בודק פוש'}</span></div>`;
    const titleBadge = type === 'teacher' ? '✿ גננת' : type === 'lead' ? '★ סייעת מובילה' : type === 'assistant' ? '☀ סייעת/ סייע' : type === 'flexible' ? '↻ צוות גמיש' : employee.job_title === 'אחות' ? '✚ אחות' : employee.job_title === 'מזכירה' ? '▤ מזכירה' : '♙ ניהול';
    return `<article data-employee-card="${employee.id}" class="employee-card employee-type-${type} ${employee.active ? '' : 'inactive'}"><div class="employee-card-accent"></div><div class="employee-card-badges"><span class="employee-card-status status-chip ${employee.active ? 'ok' : 'error'}">${employee.active ? 'פעיל' : 'לא פעיל'}</span><span class="employee-registration-badge ${registration.className}" title="${escapeHtml(registration.detail)}" aria-label="${escapeHtml(registration.label)}: ${escapeHtml(registration.detail)}"><i>${registration.className==='registered'?'✓':registration.className==='started'?'◷':'○'}</i>${registration.label}</span></div><div class="employee-card-head"><span class="employee-avatar">${escapeHtml(initials(employee.full_name))}</span><div><h3>${escapeHtml(employee.full_name)}</h3><p>${escapeHtml(employee.job_title)}${employeeAssignmentLabel(employee) ? ` · ${escapeHtml(employeeAssignmentLabel(employee))}` : ''}</p></div></div><div class="employee-role-strip"><span>${titleBadge}</span>${employee.can_lead ? '<span>תפקיד הובלה</span>' : ''}${employee.is_schedulable === false ? '<span>ללא שיבוץ</span>' : ''}</div>${activityBadges}<div class="employee-card-meta"><div><small>טלפון</small><strong>${escapeHtml(employee.phone || '—')}</strong></div><div><small>הרשאה</small><strong>${escapeHtml(ROLE_LABELS[employee.role] || 'עובד')}</strong></div><div><small>שעות מתוכננות / מקסימום</small><strong>${employee.weekly_hours ?? '—'} / ${employee.max_weekly_hours ?? '—'}</strong></div><div><small>ימי חופשה קבועים</small><strong>${escapeHtml(employeeDaysOffLabel(employee))}</strong></div></div><div class="employee-pattern-preview"><small>ימים קבועים</small><span>${escapeHtml(employeeWorkPatternLabel(employee))}</span></div><div class="card-actions"><button type="button" class="secondary-btn" data-action="edit" data-id="${employee.id}"><span>✎</span> עריכת כרטיס</button><button type="button" class="ghost-btn" data-action="reset" data-id="${employee.id}">איפוס סיסמה</button><button type="button" class="${employee.active ? 'danger-btn' : 'primary-btn'}" data-action="toggle" data-id="${employee.id}">${employee.active ? 'השבתה' : 'הפעלה'}</button></div></article>`;
  }).join('') : '<div class="empty-state">לא נמצאו עובדים לפי הסינון.</div>';
}
function renderConstraintFields(employee = {}) {
  const form=$('#employeeForm'); const target=$('#constraintsFields'); if(!form||!target)return;
  const existing=state.constraints.filter((constraint)=>constraint.employee_id===employee.id);
  const mode=form.elements.assignment_mode?.value || employee.assignment_mode || 'fixed';
  const primary=(mode==='fixed' ? (form.elements.primary_class_id?.value || employee.primary_class_id || '') : '');
  const activeClasses=state.classes.filter((item)=>item.active);
  const editable=activeClasses.filter((item)=>item.id!==primary);
  const rankStart=primary?2:1;
  const fixedClass=primary?classById(primary):null;
  const intro=fixedClass
    ? `<div class="class-priority-fixed"><span>★</span><div><strong>עדיפות 1 — ${escapeHtml(fixedClass.name)}</strong><small>הכיתה הקבועה מקבלת אוטומטית את העדיפות הגבוהה ביותר ואינה מופיעה שוב ברשימה.</small></div></div>`
    : `<div class="class-priority-fixed no-fixed"><span>↕</span><div><strong>ללא כיתה קבועה</strong><small>אפשר לקבוע סדר עדיפות בין כל הכיתות.</small></div></div>`;
  target.innerHTML=intro+editable.map((item,index)=>{
    const constraint=existing.find((row)=>row.class_id===item.id);
    const fallback=constraint?.constraint_type==='preferred' ? rankStart+index : 0;
    const currentRank=Number(constraint?.priority_rank||fallback||0);
    const rankOptions=editable.map((_,i)=>rankStart+i).map((rank)=>`<option value="rank:${rank}" ${currentRank===rank?'selected':''}>עדיפות ${rank}</option>`).join('');
    const selectedForbidden=constraint?.constraint_type==='forbidden';
    return `<div class="constraint-row compact-constraint class-priority-row" data-class-id="${item.id}"><label><span class="field-title">${escapeHtml(item.name)}</span><select class="constraint-priority"><option value="">ללא העדפה</option>${rankOptions}<option value="forbidden" ${selectedForbidden?'selected':''}>לא ניתן לשבץ</option></select></label><label class="constraint-reason-field">הסבר<input class="constraint-reason" value="${escapeHtml(constraint?.reason||'')}" placeholder="לא חובה"/></label></div>`;
  }).join('');
}
function collectConstraints() {
  return $$('.constraint-row').map((row)=>{
    const value=$('.constraint-priority',row)?.value||'';
    if(!value)return null;
    if(value==='forbidden')return {class_id:row.dataset.classId,constraint_type:'forbidden',priority_rank:null,valid_from:null,valid_to:null,reason:$('.constraint-reason',row)?.value||''};
    const rank=Number(value.replace('rank:',''));
    return {class_id:row.dataset.classId,constraint_type:'preferred',priority_rank:rank,valid_from:null,valid_to:null,reason:$('.constraint-reason',row)?.value||''};
  }).filter(Boolean);
}
function syncWeeklyPatternRow(row) {
  const type = $('.weekly-day-type', row).value;
  row.classList.toggle('is-work', type === 'work');
  row.classList.toggle('is-day-off', type === 'day_off');
  row.classList.toggle('is-as-needed', type === 'as_needed');
  $$('.weekly-time', row).forEach((field) => { field.classList.toggle('hidden', type !== 'work'); field.querySelector('input').required = type === 'work'; });
  const note=$('.weekly-day-off-note',row); if(note) note.textContent=type==='as_needed'?'רק אם באמת חסר כוח אדם · עדיפות נמוכה':type==='day_off'?'אסור לשיבוץ אוטומטי':'שעות עבודה קבועות';
}
function installScheduleToolsMenu() {
  const menu = document.querySelector('.schedule-tools-menu');
  const trigger = menu?.querySelector('.schedule-tools-trigger');
  if (!menu || !trigger || menu.dataset.hadasMenuInstalled === 'true') return;
  menu.dataset.hadasMenuInstalled = 'true';
  trigger.addEventListener('click', () => setScheduleToolsOpen(menu, !menu.hasAttribute('open')));
  document.addEventListener('click', event => {
    if (menu.hasAttribute('open') && !menu.contains(event.target)) setScheduleToolsOpen(menu, false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.hasAttribute('open')) {
      setScheduleToolsOpen(menu, false);
      trigger.focus();
    }
  });
  setScheduleToolsOpen(menu, menu.hasAttribute('open'));
}
function employeeDefaultHoursValues() {
  const form=$('#employeeForm');
  return {start:trimTime(form.elements.default_start.value),end:trimTime(form.elements.default_end.value)};
}
function showEmployeeHoursChoice(open) {
  const prompt=$('#employeeDefaultHoursChoice');
  prompt.hidden=!open;
  prompt.classList.toggle('hidden',!open);
}
function promptWeeklyDefaultHoursChoice() {
  const current=employeeDefaultHoursValues();
  const previous=state.employeeHoursBaseline||current;
  const changed=current.start!==previous.start || current.end!==previous.end;
  showEmployeeHoursChoice(changed);
  if(!changed)return;
  const active=$$('.weekly-pattern-row').filter(row=>$('.weekly-day-type',row).value==='work');
  const overrides=active.filter(row=>row.dataset.hoursOverride==='true').length;
  $('#employeeDefaultHoursExplanation').textContent=
    'השעות החדשות יחולו על '+active.length+' ימי עבודה. ב־'+overrides+
    ' ימים הוגדרו שעות שונות. איך תרצו לעדכן? ימים חופשיים לא ישתנו.';
}
function handleWeeklyDefaultHoursChoice(event) {
  const button=event.target.closest('[data-hours-choice]');
  if(!button)return;
  const action=button.dataset.hoursChoice;
  const form=$('#employeeForm');
  const current=employeeDefaultHoursValues();
  const old=state.employeeHoursBaseline||current;
  if(action==='cancel'){
    form.elements.default_start.value=old.start;
    form.elements.default_end.value=old.end;
    showEmployeeHoursChoice(false);
    return;
  }
  if(!current.start || !current.end || timeToMinutes(current.end)<=timeToMinutes(current.start)){
    showToast('יש לבחור שעות התחלה וסיום תקינות','error');
    return;
  }
  if(action==='all'){
    $$('.weekly-pattern-row').forEach(row=>{
      if($('.weekly-day-type',row).value!=='work')return;
      const base=weeklyEffectiveDefault(Number(row.dataset.weekday));
      $('.weekly-start',row).value=base.start;
      $('.weekly-end',row).value=base.end;
      updateWeeklyHoursBadge(row);
    });
  }else if(action==='preserve'){
    // Existing overrides remain untouched. Only inherited hours change.
    syncInheritedWeeklyHours();
  }else return;
  state.employeeHoursBaseline=current;
  showEmployeeHoursChoice(false);
  showToast(action==='all'?'השעות הוחלו על כל ימי העבודה':'השעות עודכנו, ושעות מיוחדות נשמרו','success');
}
function weeklyEffectiveDefault(weekday) {
  const form = $('#employeeForm');
  const start = trimTime(form?.elements.default_start?.value) || '07:30';
  const end = trimTime(form?.elements.default_end?.value) || '15:30';
  return { start, end: weekday === 5 && timeToMinutes(end)>720 ? '12:00' : end };
}
function updateWeeklyHoursBadge(row) {
  const weekday=Number(row.dataset.weekday), base=weeklyEffectiveDefault(weekday);
  const override=$('.weekly-day-type',row).value==='work' && (
    trimTime($('.weekly-start',row).value)!==base.start ||
    trimTime($('.weekly-end',row).value)!==base.end
  );
  row.dataset.hoursOverride=String(override);
  row.classList.toggle('hours-override',override);
  const badge=$('.v0403-hours-badge',row);
  if(badge) badge.textContent=override?'שעות שונות ביום הזה':'לפי שעות רגילות';
  const reset=$('.v0403-reset-hours',row);
  if(reset) reset.hidden=!override;
}
function syncInheritedWeeklyHours() {
  $$('.weekly-pattern-row').forEach(row=>{
    if(row.dataset.hoursOverride==='true') return;
    const base=weeklyEffectiveDefault(Number(row.dataset.weekday));
    $('.weekly-start',row).value=base.start;
    $('.weekly-end',row).value=base.end;
    updateWeeklyHoursBadge(row);
  });
}
function renderWeeklyPatternFields(employee = {}) {
  const patterns = employee.weekly_patterns || [];
  const hasPatterns=patterns.length>0;
  $('#weeklyPatternFields').innerHTML = Array.from({ length: 6 }, (_, weekday) => {
    const pattern = patterns.find(row=>Number(row.weekday)===weekday);
    // Existing day-off rules stay intact. New employees default to Sun–Thu work.
    const type = ['work','day_off','as_needed'].includes(pattern?.day_type) ? pattern.day_type
      : pattern?.day_type==='avoid' ? 'as_needed'
      : !hasPatterns && weekday!==5 ? 'work' : 'day_off';
    const base=weeklyEffectiveDefault(weekday);
    const start=trimTime(pattern?.start_time) || base.start;
    let end=trimTime(pattern?.end_time) || base.end;
    if(weekday===5 && timeToMinutes(end)>720)end='12:00';
    return `<article class="weekly-pattern-row" data-weekday="${weekday}"><div class="weekly-pattern-head"><strong>${DAY_NAMES[weekday]}</strong><select class="weekly-day-type" aria-label="הגדרת יום ${DAY_NAMES[weekday]}"><option value="work" ${type==='work'?'selected':''}>יום עבודה (קבוע)</option><option value="day_off" ${type==='day_off'?'selected':''}>יום חופשי (אסור לשבץ)</option><option value="as_needed" ${type==='as_needed'?'selected':''}>לפי צורך (עדיפות נמוכה)</option></select></div><div class="v0403-hours-status"><span class="v0403-hours-badge"></span><button type="button" class="v0403-reset-hours" hidden>↺ חזרה לשעות הרגילות</button></div><label class="weekly-time">התחלה<input class="weekly-start" type="time" value="${start}"/></label><label class="weekly-time">סיום<input class="weekly-end" type="time" value="${end}" ${weekday===5?'max="12:00"':''}/></label><span class="weekly-day-off-note"></span></article>`;
  }).join('');
  $$('.weekly-pattern-row').forEach(row=>{
    const type=$('.weekly-day-type',row);
    const update=()=>{syncWeeklyPatternRow(row);updateWeeklyHoursBadge(row);};
    type.addEventListener('change',()=>{
      if(type.value==='work' && row.dataset.hoursOverride!=='true'){
        const base=weeklyEffectiveDefault(Number(row.dataset.weekday));
        $('.weekly-start',row).value=base.start;$('.weekly-end',row).value=base.end;
      }
      update();
    });
    $$('.weekly-start, .weekly-end',row).forEach(input=>{
      input.addEventListener('change',()=>updateWeeklyHoursBadge(row));
      input.addEventListener('input',()=>updateWeeklyHoursBadge(row));
    });
    $('.v0403-reset-hours',row).addEventListener('click',()=>{
      const base=weeklyEffectiveDefault(Number(row.dataset.weekday));
      $('.weekly-start',row).value=base.start;
      $('.weekly-end',row).value=base.end;
      update();
    });
    update();
  });
}
function collectWeeklyPatterns() {
  return $$('.weekly-pattern-row').map((row) => ({ weekday:Number(row.dataset.weekday), day_type:$('.weekly-day-type', row).value, start_time:$('.weekly-start', row).value, end_time:$('.weekly-end', row).value }));
}
function syncEmployeeAssignmentFields() {
  const form = $('#employeeForm');
  const title = form.elements.job_title.value;
  const managerTitle = title === 'מנהלת מעון';
  const teacher = title === 'גננת';
  const noSchedule = ['מנהלת מעון','אחות','מזכירה'].includes(title);
  const assignment = form.elements.assignment_mode;
  const patternsBefore = $$('.weekly-pattern-row').length ? collectWeeklyPatterns() : [];
  if (noSchedule) assignment.value = 'no_schedule';
  else if (teacher) assignment.value = 'fixed';
  else if (assignment.value === 'no_schedule') assignment.value = 'fixed';
  assignment.disabled = noSchedule || teacher;
  $('#assignmentModeField').classList.toggle('hidden', noSchedule || teacher);
  $('#employeeAssignmentSection').classList.toggle('hidden', noSchedule);
  $('.employee-form-nav [data-employee-section="employeeAssignmentSection"]',form).classList.toggle('hidden',noSchedule);
  const schedulingDisabled = noSchedule || assignment.value === 'no_schedule';
  const fixed = (assignment.value === 'fixed' || teacher) && !schedulingDisabled;
  $('#primaryClassField').classList.toggle('hidden', !fixed);
  form.elements.primary_class_id.required = fixed;
  $('.weekly-patterns-box', form).classList.toggle('hidden', schedulingDisabled);
  $('#employeeScheduleSection').classList.toggle('hidden',schedulingDisabled);
  $('.employee-form-nav [data-employee-section="employeeScheduleSection"]',form).classList.toggle('hidden',schedulingDisabled);
  $('#employeeConstraintsSection')?.classList.toggle('hidden', schedulingDisabled || managerTitle || teacher);
  const maxDaysField=$('#maxWorkDaysField'); if(maxDaysField) maxDaysField.classList.toggle('hidden', schedulingDisabled || assignment.value!=='substitute');
  if(assignment.value!=='substitute' && form.elements.max_work_days_per_week) form.elements.max_work_days_per_week.value='';
  const help=$('#assignmentModeHelp');
  if(help) help.textContent=assignment.value==='fixed'?'כיתה קבועה ולאחר מכן סדר עדיפות לשאר הכיתות.':assignment.value==='rotation'?'עובר/ת בין כיתות לפי סדר העדיפות שהוגדר.':'משלימ/ת מקום: מסמנים באילו ימים זמינה ובמידת הצורך גם מגבלת מספר ימי עבודה בשבוע.';
  const classHelp = $('#primaryClassField small');
  if (classHelp) classHelp.textContent = teacher ? 'גננת ניתנת לשיבוץ רק בכיתה הקבועה שלה. המערכת תחסום שיבוץ לכיתה אחרת.' : 'הכיתה תוצג בכרטיס העובד ובשיבוץ.';
  if (!schedulingDisabled) renderWeeklyPatternFields({ assignment_mode: assignment.value, default_start: form.elements.default_start.value, default_end: form.elements.default_end.value, weekly_patterns: patternsBefore });
  recommendDayOff();
  if(!schedulingDisabled && !managerTitle && !teacher) renderConstraintFields(employeeById(form.elements.id.value)||{id:form.elements.id.value,primary_class_id:form.elements.primary_class_id.value,assignment_mode:assignment.value});
}
function onStaffDate(employee, date) {
  return (!employee.started_at || employee.started_at <= date) && (!employee.ended_at || employee.ended_at >= date);
}
function regularStaffCounts(employees, date) {
  const counts = Array(6).fill(0);
  for (const employee of employees) {
    if (!employee.active || employee.is_schedulable === false || employee.assignment_mode === 'no_schedule' || !onStaffDate(employee,date)) continue;
    const days=new Set((employee.weekly_patterns || []).filter(row=>row.day_type==='work').map(row=>Number(row.weekday)));
    for(const day of days) if(Number.isInteger(day) && day>=0 && day<6) counts[day]++;
  }
  return counts;
}
function dayOffComparison(employees,employeeId,classId,start,today) {
  const date=start>today?start:today;
  const others=employees.filter(e=>!employeeId || e.id!==employeeId);
  const garden=regularStaffCounts(others,date);
  const room=classId?regularStaffCounts(others.filter(e=>e.primary_class_id===classId && (!e.assignment_mode || e.assignment_mode==='fixed')),date):null;
  const roomMax=room?Math.max(...room):0;
  const gardenMax=Math.max(...garden);
  const days=garden.map((_,i)=>i);
  const candidates=days.filter(day=>!roomMax || room[day]===roomMax);
  const bestTotal=Math.max(...candidates.map(day=>garden[day]));
  const best=bestTotal?candidates.filter(day=>garden[day]===bestTotal):[];
  return {date,room,garden,roomMax,gardenMax,best};
}
function recommendDayOff() {
  const form=$('#employeeForm'), box=$('#offRecommendation');
  const fields=form.elements, mode=fields.assignment_mode.value;
  box.hidden=mode==='no_schedule';
  if(box.hidden)return;
  const fixed=mode==='fixed'?fields.primary_class_id.value:'';
  const classId=fixed || box.dataset.previewClass || '';
  const today=dateISO(new Date());
  const {date,room,garden,roomMax,gardenMax,best}=dayOffComparison(state.employees,fields.id.value,classId,fields.started_at.value,today);
  const patterns=collectWeeklyPatterns();
  const off=patterns.filter(p=>p.day_type==='day_off').map(p=>p.weekday);
  const names=days=>days.map(d=>DAY_NAMES[d]).join(' / ');
  const roomName=escapeHtml(classById(classId)?.name||'הכיתה');
  const peakDays=garden.flatMap((n,i)=>n===gardenMax?[i]:[]);
  const explanation=roomMax?'עדיפות לכיתה, ובשוויון למעון.':classId?'אין נתוני צוות קבוע בכיתה. ההמלצה לפי המעון.':'ההמלצה לפי המעון. אפשר לבחור כיתה להשוואה.';
  const title=!best.length?'אין מספיק נתונים להמלצה':best.length===6?'כל הימים שווים בכיסוי הצוות':'מומלץ לחופש · '+names(best);
  const preview=fixed?'':'<select aria-label="כיתה להשוואה בלבד" data-preview><option value="">כל המעון</option>'+state.classes.filter(c=>c.active).map(c=>
    '<option value="'+escapeHtml(c.id)+'" '+(c.id===classId?'selected':'')+'>השוואה לכיתת '+escapeHtml(c.name)+'</option>').join('')+'</select>';
  const rows=garden.map((count,day)=>{
    const top=best.includes(day)&&best.length<6;
    const selected=off.includes(day);
    return '<div class="off-line'+(top?' off-top':'')+'"><span>'+DAY_NAMES[day]+(selected?'<small>חופשי</small>':'')+'</span>'+
      '<b>'+(room?room[day]:'—')+'</b><b>'+count+'</b><span>'+(top?'מומלץ':'')+'</span></div>';
  }).join('');
  const choices=best.length===6&&off.length?[]:best.filter(d=>!off.includes(d));
  const replace=off.length&&choices.length?'<select data-previous aria-label="יום חופשי להחלפה">'+
    (off.length>1?'<option value="">איזה יום להחליף?</option>':'')+
    off.map(d=>'<option value="'+d+'">במקום '+DAY_NAMES[d]+'</option>').join('')+
    '<option value="add">הוספת יום חופשי</option></select>':'';
  const buttons=choices.map(d=>'<button type="button" data-off="'+d+'" '+(off.length>1?'disabled':'')+'>בחירת '+DAY_NAMES[d]+'</button>').join('');
  box.innerHTML='<div class="off-title"><strong>'+title+'</strong>'+preview+'</div>'+
    '<p>'+explanation+(gardenMax&&roomMax&&!best.some(d=>garden[d]===gardenMax)?' הצוות במעון הכי גדול ביום '+names(peakDays)+'.':'')+'</p>'+
    '<div class="off-line off-head"><span>יום</span><span>'+(room?'כיתת '+roomName:'כיתה')+'</span><span>במעון</span><span></span></div>'+rows+
    '<p>הטבלה מציגה את הצוות הקבוע'+(date>today?' נכון ל־'+escapeHtml(formatDate(date)):'')+', ללא העובד שבכרטיס וללא שיבוצים לפי צורך. חופשות חד־פעמיות אינן מובאות בחשבון.</p>'+
    (buttons?'<div class="off-actions">'+replace+buttons+'</div><p>בהחלפה, היום הקודם יחזור ליום עבודה. השינוי ייכנס לתוקף בשמירת הכרטיס.</p>':
      best.length?'<strong>היום החופשי המסומן כבר מתאים להמלצה.</strong>':'');
  const previewSelect=$('[data-preview]',box);
  if(previewSelect)previewSelect.onchange=()=>{box.dataset.previewClass=previewSelect.value;recommendDayOff();};
  const previous=$('[data-previous]',box);
  if(previous)previous.onchange=()=>$$('[data-off]',box).forEach(b=>b.disabled=!previous.value);
  for(const button of $$('[data-off]',box))button.onclick=()=>{
    const old=previous?.value;
    if(old==='')return;
    const setDay=(day,type)=>{
      const select=$('.weekly-pattern-row[data-weekday="'+day+'"] .weekly-day-type');
      select.value=type;
      select.dispatchEvent(new Event('change',{bubbles:true}));
      return select;
    };
    if(old!=null&&old!=='add')setDay(old,'work');
    setDay(button.dataset.off,'day_off').focus();
  };
}
function openEmployeeDialog(employee = {}) {
  const form = $('#employeeForm'); form.reset();
  form.elements.id.value = employee.id || '';
  form.elements.started_at.value=employee.started_at||'';
  form.elements.started_at.required=!employee.id||Boolean(employee.started_at);
  delete $('#offRecommendation').dataset.previewClass;
  form.elements.started_at.onchange=recommendDayOff;
  form.elements.primary_class_id.onchange=recommendDayOff;
  $('#weeklyPatternFields').onchange=event=>{
    if(event.target.matches('.weekly-day-type'))recommendDayOff();
  };
  form.elements.full_name.value = employee.full_name || '';
  form.elements.phone.value = employee.phone || '';
  const titleSelect = form.elements.job_title;
  titleSelect.querySelectorAll('option[data-legacy-title]').forEach((option) => option.remove());
  const titleMap={'סייעת':'סייעת/ סייע','סייע':'סייעת/ סייע'};
  const selectedTitle = titleMap[employee.job_title] || employee.job_title || 'סייעת/ סייע';
  if (selectedTitle && ![...titleSelect.options].some((option) => option.value === selectedTitle)) {
    const legacyOption = document.createElement('option'); legacyOption.value = selectedTitle; legacyOption.textContent = `${selectedTitle} (תפקיד קודם — מומלץ לעדכן)`; legacyOption.dataset.legacyTitle = 'true'; titleSelect.append(legacyOption);
  }
  titleSelect.value = selectedTitle;
  form.elements.role.value = employee.role || 'employee';
  form.elements.assignment_mode.value = selectedTitle === 'גננת' ? 'fixed' : (employee.assignment_mode || (employee.primary_class_id ? 'fixed' : 'rotation'));
  // Even inactive existing classes must remain selectable on edit.
  if (employee.primary_class_id && ![...form.elements.primary_class_id.options].some(option=>option.value===employee.primary_class_id)) {
    const existingClass=classById(employee.primary_class_id);
    form.elements.primary_class_id.add(new Option(existingClass?.name || "כיתה משויכת",employee.primary_class_id));
  }
  form.elements.primary_class_id.value = employee.primary_class_id || '';
  form.elements.weekly_hours.value = employee.weekly_hours ?? '';
  form.elements.max_weekly_hours.value = employee.max_weekly_hours ?? '';
  form.elements.max_work_days_per_week.value = employee.max_work_days_per_week ?? '';
  form.elements.employment_percent.value = employee.employment_percent ?? '';
  form.elements.default_start.value = trimTime(employee.default_start) || '07:30';
  form.elements.default_end.value = trimTime(employee.default_end) || '15:30';
  state.employeeHoursBaseline=employeeDefaultHoursValues();
  showEmployeeHoursChoice(false);
  form.elements.admin_notes.value = employee.admin_notes || '';
  renderWeeklyPatternFields(employee); renderConstraintFields(employee); syncEmployeeAssignmentFields();
  $('#employeeDialogTitle').textContent = employee.full_name || 'עובד חדש';
  $('#employeeDialogSubtitle').textContent = employee.id ? 'עריכת פרטי עובד' : 'יצירת כרטיס עובד חדש';
  form.elements.full_name.oninput = () => { $('#employeeDialogTitle').textContent = form.elements.full_name.value.trim() || 'עובד חדש'; };
  const dialog=$('#employeeDialog');
  $('#employeeScheduleSection').open=true; $('#employeeConstraintsSection').open=false; $('#employeeNotesSection').open=false;
  $$('.employee-form-nav button',form).forEach((button,index)=>button.classList.toggle('active',index===0));
  dialog.showModal();
  requestAnimationFrame(()=>{ $('.modal-card',dialog).scrollTop=0; form.elements.full_name.focus({preventScroll:true}); });
}
function handleEmployeeFormNav(event) {
  const button=event.target.closest('[data-employee-section]'); if(!button)return;
  const target=$(`#${button.dataset.employeeSection}`); if(!target)return;
  if(target.tagName==='DETAILS')target.open=true;
  $$('.employee-form-nav button',$('#employeeForm')).forEach((item)=>item.classList.toggle('active',item===button));
  target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}
async function saveEmployee(event) {
  event.preventDefault();
  const form = event.currentTarget; const button = form.querySelector('button[value="default"]');
  const data = formObject(form);
  const noSchedule=['מנהלת מעון','אחות','מזכירה'].includes(data.job_title);
  data.assignment_mode = noSchedule ? 'no_schedule' : (data.job_title === 'גננת' ? 'fixed' : form.elements.assignment_mode.value);
  data.primary_class_id = data.assignment_mode === 'fixed' ? form.elements.primary_class_id.value : '';
  if (data.assignment_mode === 'fixed' && !data.primary_class_id) {
    showToast('יש לבחור כיתה קבועה לפני שמירת העובד', 'error');
    form.elements.primary_class_id.focus();
    return;
  }
  if (!$('#employeeDefaultHoursChoice').hidden) { showToast('יש לבחור איך להחיל את שינוי השעות לפני השמירה','error'); $('#employeeDefaultHoursChoice').scrollIntoView({block:'center',behavior:'smooth'}); return; }
  // Ensure an old custom error does not block a valid edited time.
  $$('#employeeForm input[data-hadas24h]').forEach(input=>input.dispatchEvent(new Event('change')));
  if (!form.reportValidity()) return;
  data.weekly_patterns = data.assignment_mode === 'no_schedule' ? [] : collectWeeklyPatterns();
  data.constraints = data.assignment_mode === 'no_schedule' ? [] : collectConstraints();
  setBusy(button, true, 'שומר עובד…');
  try {
    const result = await apiFetch('/api/employees', { method: data.id ? 'PATCH' : 'POST', body: data, timeout:12000 });
    if (result.employee) {
      const index = state.employees.findIndex((item) => item.id === result.employee.id);
      if (index >= 0) state.employees[index] = result.employee; else state.employees.push(result.employee);
      state.constraints = state.constraints.filter((item) => item.employee_id !== result.employee.id).concat(result.constraints || []);
    }
    $('#employeeDialog').close(); populateSelects(); renderEmployees(); state.weekCache.clear(); state.shiftSuggestionCache.clear();
    showToast('כרטיס העובד נשמר', 'success');
  }
  catch (error) { showToast(error.message, 'error'); }
  finally { setBusy(button, false); }
}
async function handleEmployeeClick(event) {
  const button = event.target.closest('[data-action]'); if (!button || button.disabled) return; const employee = employeeById(button.dataset.id); if (!employee) return;
  if (button.dataset.action === 'edit') return openEmployeeDialog(employee);
  const isReset=button.dataset.action==='reset';
  if (isReset && !confirm(`לאפס את הסיסמה של ${employee.full_name} ל-hadas?`)) return;
  if (button.dataset.action === 'toggle' && !confirm(`${employee.active ? 'להשבית' : 'להפעיל'} את ${employee.full_name}?`)) return;
  setBusy(button,true,isReset?'מאפס סיסמה…':employee.active?'משבית…':'מפעיל…');
  try {
    await apiFetch('/api/employees', { method: 'PATCH', body: { id: employee.id, ...(isReset ? { reset_password: true } : { active: !employee.active }) } });
    if(isReset){ employee.must_change_password=true; showToast(`הסיסמה של ${employee.full_name} אופסה ל-hadas`,'success'); }
    else { employee.active=!employee.active; showToast(employee.active?'העובד הופעל':'העובד הושבת','success'); }
    renderEmployees();
  } catch (error) { showToast(error.message, 'error'); }
  finally { setBusy(button,false); }
}

function feedbackStatusLabel(status){ return ({open:'פתוח',replied:'נענה',closed:'נסגר'})[status]||status; }
function feedbackCardHtml(item,{manager=false}={}) {
  const reply=item.response_text?`<div class="feedback-response"><strong>תגובה${item.responder_name?` מאת ${escapeHtml(item.responder_name)}`:''}</strong><p>${escapeHtml(item.response_text)}</p></div>`:'';
  const managerActions=manager?`<div class="feedback-actions"><button type="button" data-feedback-action="copy" data-id="${item.id}">העתקה</button><button type="button" data-feedback-action="reply" data-id="${item.id}">תגובה</button><button type="button" data-feedback-action="close" data-id="${item.id}">${item.status==='closed'?'פתיחה מחדש':'סגירה'}</button><button type="button" data-feedback-action="delete" data-id="${item.id}" class="danger-text">מחיקה</button></div>`:'';
  return `<article class="feedback-card status-${escapeHtml(item.status)}"><header><div><span>${escapeHtml(item.topic)}</span><strong>${manager?escapeHtml(item.employee_name||'עובד'):'המשוב שלי'}</strong></div><b>${feedbackStatusLabel(item.status)}</b></header><p>${escapeHtml(item.content)}</p><small>${formatDate(item.created_at,{day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'})}</small>${reply}${managerActions}</article>`;
}
function renderFeedback() {
  const manager=state.feedbackCanManage;
  $('#feedbackManagement')?.classList.toggle('hidden',!manager);
  $('#feedbackForm')?.classList.toggle('hidden',manager);
  $('#myFeedback')?.classList.toggle('hidden',manager);
  const heading=$('#feedbackDialog .modal-heading');
  if(heading){heading.querySelector('.eyebrow').textContent=manager?'משובי הצוות':'עוזרים לנו להשתפר';heading.querySelector('h3').textContent=manager?'משובים מהצוות':'משוב למערכת';heading.querySelector('.muted').textContent=manager?'צפייה, מענה וטיפול במשובים שנשלחו על ידי עובדים אחרים.':'אפשר לשלוח רעיון, לדווח על תקלה או להציע שיפור.';}
  if(manager) {
    $$('#feedbackStatusChips [data-feedback-status]').forEach((button)=>button.classList.toggle('active',button.dataset.feedbackStatus===state.feedbackStatusFilter));
    const query=String(state.feedbackSearch||'').trim().toLowerCase();
    const rank={open:0,replied:1,closed:2};
    const rows=[...state.feedback].filter((item)=>(state.feedbackStatusFilter==='all'||(state.feedbackStatusFilter==='open'?(item.status==='open'):item.status===state.feedbackStatusFilter))&&(!query||`${item.employee_name||''} ${item.topic||''} ${item.content||''} ${item.response_text||''}`.toLowerCase().includes(query))).sort((a,b)=>(rank[a.status]??9)-(rank[b.status]??9)||new Date(b.created_at)-new Date(a.created_at));
    const counts={open:state.feedback.filter((i)=>i.status==='open').length,replied:state.feedback.filter((i)=>i.status==='replied').length,closed:state.feedback.filter((i)=>i.status==='closed').length};
    $('#feedbackManagerSummary').innerHTML=`<span><strong>${counts.open}</strong> לטיפול</span><span><strong>${counts.replied}</strong> נענו</span><span><strong>${counts.closed}</strong> סגורים</span><span><strong>${rows.length}</strong> מוצגים</span>`;
    $('#feedbackList').innerHTML=rows.length?rows.map((item)=>feedbackCardHtml(item,{manager:true})).join(''):'<div class="empty-state compact">אין משובים בסינון הזה.</div>';
  }
  const mine=state.feedback.filter((item)=>item.employee_id===state.profile?.id);
  $('#myFeedbackList').innerHTML=mine.length?mine.map((item)=>feedbackCardHtml(item)).join(''):'<div class="empty-state compact">עדיין לא שלחת משוב.</div>';
}
async function loadFeedback({force=false}={}) {
  const button=$('#feedbackRefreshBtn'); if(button&&force)setBusy(button,true,'מעדכן…');
  try { const result=await apiFetch('/api/feedback',{timeout:9000}); state.feedback=result.feedback||[]; state.feedbackCanManage=Boolean(result.canManage); renderFeedback(); }
  catch(error){showToast(error.message,'error');}
  finally{if(button&&force)setBusy(button,false);}
}
async function openFeedbackDialog(){ $('#feedbackForm')?.reset(); await loadFeedback(); $('#feedbackDialog').showModal(); }
async function saveFeedback(event){ event.preventDefault(); const form=event.currentTarget; const button=form.querySelector('button[type="submit"]'); setBusy(button,true,'שולח…'); try{await apiFetch('/api/feedback',{method:'POST',body:{action:'create',...formObject(form)}}); form.reset(); showToast('המשוב נשלח — תודה!','success'); await loadFeedback({force:true});}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);} }
async function copyText(text){ try{await navigator.clipboard.writeText(text);return true;}catch{const area=document.createElement('textarea');area.value=text;document.body.append(area);area.select();const ok=document.execCommand('copy');area.remove();return ok;} }
async function handleFeedbackAction(event){ const button=event.target.closest('[data-feedback-action]'); if(!button)return; const item=state.feedback.find((row)=>row.id===button.dataset.id); if(!item)return; const action=button.dataset.feedbackAction;
  if(action==='copy'){await copyText(`${item.topic} — ${item.employee_name||''}\n${item.content}${item.response_text?`\n\nתגובה: ${item.response_text}`:''}`);showToast('המשוב הועתק','success');return;}
  if(action==='reply'){const response=prompt('תגובה למשוב',item.response_text||'');if(response===null||!response.trim())return;setBusy(button,true,'שומר…');try{await apiFetch('/api/feedback',{method:'POST',body:{action:'reply',id:item.id,response_text:response.trim()}});await loadFeedback({force:true});showToast('התגובה נשמרה','success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}return;}
  if(action==='close'){setBusy(button,true,'מעדכן…');try{await apiFetch('/api/feedback',{method:'POST',body:{action:'close',id:item.id,closed:item.status!=='closed'}});await loadFeedback({force:true});}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}return;}
  if(action==='delete'){if(!confirm('למחוק את המשוב?'))return;setBusy(button,true,'מוחק…');try{await apiFetch(`/api/feedback?id=${encodeURIComponent(item.id)}`,{method:'DELETE',body:{id:item.id}});await loadFeedback({force:true});showToast('המשוב נמחק','success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}}
}

function notificationIcon(type) {
  return ({ swap:'↔',request:'◷',schedule:'▦',announcement:'◉',task:'☑',calendar:'◫',feedback:'💬',daily_operation:'⚡' })[type] || '●';
}
function notificationIsUnread(item) {
  if(item.read_at)return false;
  if(!isManager()||item.entity_type!=='request'||!item.entity_id)return true;
  // Legacy manager alerts can remain unread after a request was resolved.
  // Keep employee decision/result messages unread until opened.
  if(!/^(בקשה חדשה|החלפה ממתינה לאישור הנהלה|בקשת ביטול חופשה ממתינה לאישור)/.test(String(item.title||'')))return true;
  const request=state.requests.find(row=>String(row.id)===String(item.entity_id));
  if(!request)return true;
  return request.cancellation_status==='pending'||request.status==='pending';
}
function notificationNeedsAction(item) {
  const entityId=String(item.entity_id||'');
  if(item.entity_type==='request'){
    const request=state.requests.find((row)=>String(row.id)===entityId);if(!request)return Boolean(item.action_required);
    if(isManager())return Boolean(item.action_required&&(request.cancellation_status==='pending'||(request.status==='pending'&&(request.request_type!=='swap'||request.target_approved))));
    return Boolean(item.action_required&&request.request_type==='swap'&&request.status==='pending'&&request.target_employee_id===state.profile.id&&!request.target_approved);
  }
  if(item.entity_type==='task'){
    const task=state.tasks.find((row)=>String(row.id)===entityId),assignment=state.taskAssignees.find((row)=>String(row.task_id)===entityId&&row.employee_id===state.profile.id);
    return Boolean(item.action_required&&task?.active&&assignment&&assignment.status!=='done');
  }
  return Boolean(item.action_required);
}
function notificationOpenLabel(item){return ({request:'לטיפול בבקשה',schedule:'לשיבוץ',announcement:'להודעה',task:'למשימה',calendar:'ללוח השנה',feedback:'למשוב',daily_operation:'לשיבוץ שלי'})[item.entity_type]||'לפרטים';}
function handleNotificationFilterClick(event){const button=event.target.closest('[data-notification-filter]');if(!button)return;state.notificationFilter=button.dataset.notificationFilter;renderNotifications();}
function renderNotifications() {
  const list = $('#notificationsList');
  if (!list) return;
  const decorated=state.notifications.map((item)=>({...item,effectiveAction:notificationNeedsAction(item),effectiveUnread:notificationIsUnread(item)}));
  const actionable=decorated.filter((item)=>item.effectiveAction),unread=decorated.filter((item)=>item.effectiveUnread);
  const summary=$('#notificationsSummary');if(summary)summary.innerHTML=`<span><strong>${actionable.length}</strong> דורשות טיפול</span><span><strong>${unread.length}</strong> לא נקראו</span><span><strong>${decorated.length}</strong> עדכונים</span>`;
  $$('#notificationFilterChips [data-notification-filter]').forEach((button)=>button.classList.toggle('active',button.dataset.notificationFilter===state.notificationFilter));
  const rows=decorated.filter((item)=>state.notificationFilter==='action'?item.effectiveAction:state.notificationFilter==='unread'?item.effectiveUnread:true).sort((a,b)=>Number(b.effectiveAction)-Number(a.effectiveAction)||new Date(b.created_at)-new Date(a.created_at));
  list.innerHTML = rows.length ? rows.map((item) => `
    <article class="notification-card ${item.effectiveUnread ? 'unread' : 'read'} ${item.effectiveAction ? 'requires-action' : ''}" data-id="${item.id}" data-entity-type="${escapeHtml(item.entity_type || '')}" data-entity-id="${escapeHtml(item.entity_id || '')}">
      <span class="notification-icon">${notificationIcon(item.notification_type)}</span>
      <div><div class="notification-title-row"><strong>${escapeHtml(item.title)}</strong>${item.effectiveUnread ? '<i>חדש</i>' : ''}</div><p>${escapeHtml(item.message || '')}</p><small>${formatDate(item.created_at,{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})}${item.effectiveAction ? ' · דורש טיפול' : item.action_required ? ' · הטיפול הושלם' : ''}</small></div>
      <button type="button" class="ghost-btn" data-action="open-notification">${notificationOpenLabel(item)}</button>
    </article>`).join('') : `<div class="empty-state">${state.notificationFilter==='action'?'אין כרגע פעולות שממתינות לך.':state.notificationFilter==='unread'?'כל העדכונים נקראו.':'אין עדיין עדכונים.'}</div>`;
}
function openNotificationsDialog() { const items=state.notifications.map((item)=>({...item,effectiveAction:notificationNeedsAction(item),effectiveUnread:notificationIsUnread(item)}));state.notificationFilter=items.some((item)=>item.effectiveAction)?'action':items.some((item)=>item.effectiveUnread)?'unread':'all';renderNotifications(); $('#notificationsDialog').showModal(); }
async function markAllNotificationsRead() {
  try { await apiFetch('/api/notifications',{method:'POST',body:{action:'mark_all_read'}}); state.notifications=state.notifications.map((item)=>({...item,read_at:item.read_at||new Date().toISOString()})); renderNotifications(); renderNavBadges(); } catch(error){ showToast(error.message,'error'); }
}
async function handleNotificationClick(event) {
  const button=event.target.closest('[data-action="open-notification"]'); if(!button)return;
  const card=button.closest('[data-id]'); const id=card.dataset.id; const item=state.notifications.find((row)=>row.id===id);
  try { if(item && !item.read_at) await apiFetch('/api/notifications',{method:'POST',body:{action:'mark_read',id}}); } catch {}
  if(item) item.read_at=item.read_at||new Date().toISOString();
  $('#notificationsDialog').close(); renderNavBadges();
  const type=card.dataset.entityType;
  if(type==='request') { switchTab('requests'); focusRequestCard(card.dataset.entityId); }
  else if(type==='schedule') switchTab('schedule');
  else if(type==='announcement') switchTab('announcements');
  else if(type==='task') switchTab('tasks');
  else if(type==='calendar') switchTab('calendar');
  else if(type==='feedback') openFeedbackDialog();
  else if(type==='library') { switchTab('library'); window.HadasLibrary?.openItem(card.dataset.entityId); }
  else if(type==='daily_operation') switchTab(isManager()?'daily':'schedule');
}

function selectedRequestType() { return $('#requestForm input[name="request_type"]:checked')?.value || 'leave'; }
const REQUEST_HELP = {
  leave:'חופשה מתוכננת מראש — אפשר לבחור יום אחד או טווח תאריכים.',
  day_off:'יום חופשי חד־פעמי — בקשה שלא לעבוד ביום שבדרך כלל אמורים לעבוד בו.',
  late_start:'התחלה מאוחרת — בוחרים שיבוץ קיים ושעת הגעה חדשה.',
  early_finish:'סיום מוקדם — בוחרים שיבוץ קיים ושעת יציאה חדשה.',
  sick:'דיווח מחלה — אפשר לבחור טווח ולצרף אישור רפואי.',
  swap:'החלפה — בוחרים תאריך ועובד שנמצא ביום חופשי ואינו משובץ.',
  work:'משמרת ביום חופשי קבוע ופנוי, בשעות שתבחרו.'
};
function requestDateLabel(request) { return request.request_end_date && request.request_end_date !== request.request_date ? `${formatDate(request.request_date)} – ${formatDate(request.request_end_date)}` : formatDate(request.request_date); }
function requestTargetEmployee(){
  const form=$('#requestForm'), requested=form?.elements.requester_id?.value;
  if(!$('#requestRequesterField').classList.contains('hidden')&&!requested)return null;
  return requested&&requested!==state.profile?.id?employeeById(requested):state.profile;
}
function profileDayOffPatterns() {
  const target=requestTargetEmployee();
  const patterns = Array.isArray(target?.weekly_patterns) ? target.weekly_patterns : [];
  const result = patterns.filter((row)=>row.day_type==='day_off').map((row)=>Number(row.weekday)).filter((day)=>day>=0&&day<=5);
  if (!patterns.length && target?.fixed_day_off !== null && target?.fixed_day_off !== undefined) result.push(Number(target.fixed_day_off));
  return [...new Set(result)].sort((a,b)=>a-b);
}
function renderFixedDayOffOptions() {
  const days = profileDayOffPatterns(); const wrap=$('#fixedDayOffOptions'); const field=$('#fixedDayOffChoice');
  if (!days.length) { wrap.innerHTML=requestTargetEmployee()?'<div class="small-note">לא מוגדר יום חופשי קבוע בכרטיס העובד.</div>':'<div class="small-note">יש לבחור עובד בראש הטופס.</div>'; field.classList.add('is-empty'); return; }
  field.classList.remove('is-empty');
  wrap.innerHTML=days.map((day)=>`<button type="button" class="weekday-choice" aria-pressed="false" data-weekday="${day}"><strong>${DAY_NAMES[day]}</strong><small>יום חופשי קבוע</small></button>`).join('');
}
function syncFixedDayOffChoice() {
  const form=$('#requestForm'); const type=selectedRequestType(); const allowed=form.querySelector('input[name="allow_schedule_on_day_off"]:checked')?.value==='true';
  const relevant=['leave','day_off'].includes(type); $('#fixedDayOffChoice').classList.toggle('hidden',!(relevant&&allowed));
  const hidden=form.elements.available_fixed_day_weekday;
  if (!relevant||!allowed) { hidden.value=''; $$('.weekday-choice','#fixedDayOffOptions').forEach((item)=>item.classList.remove('selected')); syncDayOffPreference(); return; }
  const days=profileDayOffPatterns(); if(days.length===1){hidden.value=String(days[0]); $$('.weekday-choice','#fixedDayOffOptions').forEach((item)=>item.classList.toggle('selected',Number(item.dataset.weekday)===days[0]));}
  syncDayOffPreference();
}
function exchangeDates(start,end,days,preferred) {
  if(!start||end<start)return [];
  const order=[...days].sort((a,b)=>Number(b===preferred)-Number(a===preferred));
  const dates=[];
  const weeks=new Set([start,end].map(d=>dateISO(startOfWeek(parseDateValue(d)))));
  for(const week of weeks){
    const date=order.map(day=>dateISO(addDays(parseDateValue(week),day))).find(d=>d<start||d>end);
    if(date)dates.push(date);
  }
  return dates;
}
function previewExchange(){
  const form=$('#requestForm'), preview=$('#exchangePreview');
  const start=form.elements.request_date.value;
  const end=selectedRequestType()==='leave'?form.elements.request_end_date.value||start:start;
  const days=$$('.weekday-choice.selected','#fixedDayOffOptions').map(b=>Number(b.dataset.weekday));
  const preferred=form.elements.preferred_fixed_day_weekday.value;
  const dates=exchangeDates(start,end,days,preferred===''?null:Number(preferred));
  const dateLabel=d=>DAY_NAMES[parseDateValue(d).getDay()]+' '+formatDate(d,{day:'2-digit',month:'2-digit'});
  const approved=form.elements.pre_approved;
  const instant=isManager()&&!$('#requestRequesterField').classList.contains('hidden')&&
    form.elements.requester_id.value!==state.profile?.id&&(approved?.checked||form.elements.manager_apply_now.value==='true');
  if(!days.length||!dates.length){
    preview.hidden=!profileDayOffPatterns().length;
    preview.textContent=!days.length?'יש לבחור יום חלופי':'יש לבחור יום מחוץ לחופשה באותו שבוע';
    return;
  }
  preview.hidden=false;
  const off=start===end?dateLabel(start):dateLabel(start)+' – '+dateLabel(end);
  const work=dates.map(dateLabel).join(', ');
  preview.innerHTML='<span>חופש<strong>'+escapeHtml(off)+'</strong></span><span>עבודה במקום<strong>'+escapeHtml(work)+'</strong></span><small>'+
    (instant?'ההחלפה תיכנס מיד לטיוטה בכפוף לזמינות':'ההחלפה תיכנס לטיוטה לאחר אישור')+'</small>';
}
function exchangeDetails(request){
  if(request.status==='approved'&&request.cancellation_status!=='pending'&&!request.application_snapshot&&
     request.request_date>=dateISO(new Date())&&['leave','day_off','sick'].includes(request.request_type)&&isManager()){
    return '<div class="notice warn">אושר וממתין לעדכון השיבוץ <button type="button" data-action="apply" data-id="'+escapeHtml(request.id)+'">עדכון השיבוץ</button></div>';
  }
  const rows=request.application_snapshot?.exchange_shifts;
  if(!rows?.length){
    if(request.status!=='pending'||!request.allow_schedule_on_day_off)return '';
    const options=exchangeDates(request.request_date,request.request_end_date||request.request_date,request.available_fixed_day_weekdays?.length?request.available_fixed_day_weekdays:request.available_fixed_day_weekday!=null?[request.available_fixed_day_weekday]:[],request.preferred_fixed_day_weekday);
    return '<div class="notice">עבודה מתוכננת בכפוף לאישור ולזמינות · '+escapeHtml(options.map(d=>formatDate(d)).join(', '))+'</div>';
  }
  return '<div class="notice"><strong>חופש '+escapeHtml(requestDateLabel(request))+'</strong>'+rows.map(row=>
    '<div>עבודה במקום · '+escapeHtml(formatDate(row.shift_date))+' · '+escapeHtml(classById(row.class_id)?.name||'')+' · '+timeHtml(row.start_time,row.end_time)+'</div>').join('')+'</div>';
}
function syncDayOffPreference() {
  const days=$$('.weekday-choice.selected','#fixedDayOffOptions').map(button=>Number(button.dataset.weekday));
  const form=$('#requestForm'); form.elements.available_fixed_day_weekday.value=days[0]??'';
  const select=form.elements.preferred_fixed_day_weekday, previous=select.value;
  select.innerHTML='<option value="">ללא עדיפות</option>'+days.map(day=>`<option value="${day}">${DAY_NAMES[day]}</option>`).join('');
  select.value=days.includes(Number(previous))&&previous!==''?previous:'';
  select.onchange=previewExchange;
  previewExchange();
  $$('.weekday-choice','#fixedDayOffOptions').forEach(button=>button.setAttribute('aria-pressed',String(button.classList.contains('selected'))));
}
function handleFixedDayOffSelection(event){
  const button=event.target.closest('[data-weekday]');if(!button||profileDayOffPatterns().length===1)return;
  $('#requestError').hidden=true;
  button.classList.toggle('selected');syncDayOffPreference();
}
function updateRequestDuration() {
  previewExchange();
  const form=$('#requestForm'); const type=selectedRequestType(); const start=form.elements.request_date.value; const end=['leave','sick'].includes(type)?(form.elements.request_end_date.value||start):start;
  let days=0; if(start&&end&&end>=start) days=Math.floor((parseDateValue(end)-parseDateValue(start))/86400000)+1;
  $('#requestDuration').textContent=days>1?`${days} ימים`:'יום אחד';
  $('#leaveManualReminder').classList.toggle('hidden',!(type==='leave'&&days>2));
}
function initializeRequestDateInput(input, value) {
  if (!input) return;
  // iOS Safari may keep a previously viewed native calendar month after form.reset().
  // Reinitialize the picker before setting the new explicit month/date.
  if (/iPad|iPhone|iPod|Macintosh/i.test(navigator.userAgent) && input.type === 'date') {
    input.type = 'text';
    input.type = 'date';
  }
  input.defaultValue = value;
  input.value = value;
}
function openRequestDialog(options={}) {
  const form = $('#requestForm'); form.reset(); state.swapCandidateSearch=''; $('#swapCandidateSearch').value='';
  const onBehalf=Boolean(options.onBehalf)&&isManager();
  const requesterField=$('#requestRequesterField'); requesterField?.classList.toggle('hidden',!onBehalf);
  if(form.elements.requester_id){form.elements.requester_id.required=onBehalf;form.elements.requester_id.innerHTML='<option value="">בחירת עובד</option>'+state.employees.filter((e)=>e.active).map((e)=>`<option value="${e.id}">${escapeHtml(e.full_name)} · ${escapeHtml(e.job_title||'')}</option>`).join('');form.elements.requester_id.value=options.employeeId||'';}
  form.elements.manager_apply_now.value=options.applyNow?'true':'false';
  const today = dateISO(new Date());
  initializeRequestDateInput(form.elements.request_date, options.date || today);
  initializeRequestDateInput(form.elements.request_end_date, options.endDate || options.date || today);
  $('input[name="request_type"][value="leave"]', form).checked = true; state.swapCandidates=[];
  $('#requestDialogTitle').textContent=onBehalf?'בקשה חדשה עבור עובד':'מה תרצו לבקש?';
  renderFixedDayOffOptions(); updateRequestShiftOptions(); updateRequestFields(); $('#requestDialog').showModal();
}
function openLeaveFromShift(){const form=$('#shiftForm');const employeeId=form.elements.employee_id.value;if(!employeeId)return showToast('יש לבחור עובד לפני הוספת חופשה','error');$('#shiftDialog').close();openRequestDialog({onBehalf:true,employeeId,date:form.elements.shift_date.value,applyNow:true});}

function updateRequestFields() {
  const form = $('#requestForm'); const type = selectedRequestType(); const needsShift=['late_start','early_finish'].includes(type); const range=['leave','sick'].includes(type);
  $('#requestTypeHelp').textContent=REQUEST_HELP[type]||'';
  window.HadasWork?.onFieldsChange(type,form);
  $$('.request-start').forEach((element)=>element.classList.toggle('hidden',!['late_start','work'].includes(type)));
  $$('.request-end').forEach((element)=>element.classList.toggle('hidden',!['early_finish','work'].includes(type)));
  $$('.request-range-end').forEach((element)=>element.classList.toggle('hidden',!range));
  $$('.shift-choice-field').forEach((element)=>element.classList.toggle('hidden',!needsShift));
  $$('.swap-field').forEach((element)=>element.classList.toggle('hidden',type!=='swap'));
  $$('.sick-attachment').forEach((element)=>element.classList.toggle('hidden',type!=='sick'));
  $('#leaveDayOffField').classList.toggle('hidden',!['leave','day_off'].includes(type));
  // Keep controls for inactive request types out of native validation and FormData.
  form.elements.shift_id.disabled=!needsShift;
  form.elements.request_end_date.disabled=!range;
  form.elements.target_employee_id.disabled=type!=='swap';
  form.elements.requested_start.disabled=!['late_start','work'].includes(type);
  form.elements.requested_end.disabled=!['early_finish','work'].includes(type);
  if(form.elements.sick_certificate)form.elements.sick_certificate.disabled=type!=='sick';
  form.elements.shift_id.required=needsShift; form.elements.target_employee_id.required=type==='swap'; form.elements.request_end_date.required=range;
  form.elements.requested_start.required=['late_start','work'].includes(type); form.elements.requested_end.required=['early_finish','work'].includes(type);
  $('.request-date-start span',form).textContent=range?'מתאריך':'תאריך';
  if(range&&!form.elements.request_end_date.value)form.elements.request_end_date.value=form.elements.request_date.value;
  updateRequestDuration(); syncFixedDayOffChoice();
  if(type==='swap')loadSwapCandidates();
}
function updateRequestShiftOptions() {
  const targetId=requestTargetEmployee()?.id;
  const mine=state.shifts.filter((shift)=>shift.employee_id===targetId);
  $('#requestForm [name="shift_id"]').innerHTML=`<option value="">בחרו שיבוץ</option>${mine.map((shift)=>`<option value="${shift.id}">${formatDate(shift.shift_date)} · ${classById(shift.class_id)?.name||''} · ${trimTime(shift.start_time)}-${trimTime(shift.end_time)}</option>`).join('')}`;
}
function syncRequestDateFromShift(){const form=$('#requestForm');const shift=state.shifts.find((item)=>item.id===form.elements.shift_id.value);if(shift){form.elements.request_date.value=shift.shift_date;form.elements.request_end_date.value=shift.shift_date;updateRequestDuration();}}
function handleRequestDateChange(){const form=$('#requestForm');if(['leave','sick'].includes(selectedRequestType())&&(!form.elements.request_end_date.value||form.elements.request_end_date.value<form.elements.request_date.value))form.elements.request_end_date.value=form.elements.request_date.value;updateRequestDuration();if(selectedRequestType()==='swap')loadSwapCandidates();}
function renderSwapCandidateCards(){
  const select=$('#requestForm').elements.target_employee_id; const term=state.swapCandidateSearch.trim().toLowerCase(); const selected=select.value;
  const rows=state.swapCandidates.filter((item)=>!term||`${item.full_name} ${item.job_title}`.toLowerCase().includes(term));
  $('#swapCandidateCards').innerHTML=rows.length?rows.map((item)=>`<button type="button" class="swap-candidate-card ${selected===item.id?'selected':''}" data-employee-id="${item.id}"><span class="employee-avatar small">${escapeHtml(initials(item.full_name))}</span><span><strong>${escapeHtml(item.full_name)}</strong><small>${escapeHtml(item.job_title||'')}</small></span><i>${selected===item.id?'✓':'בחירה'}</i></button>`).join(''):'<div class="empty-state compact">לא נמצאו עובדים לפי החיפוש.</div>';
}
function handleSwapCandidateSelection(event){const button=event.target.closest('[data-employee-id]');if(!button)return;$('#requestForm').elements.target_employee_id.value=button.dataset.employeeId;renderSwapCandidateCards();}
async function loadSwapCandidates(){
  const form=$('#requestForm');const select=form.elements.target_employee_id;const hint=$('#swapCandidatesHint');const date=form.elements.request_date.value;
  if(!date){state.swapCandidates=[];renderSwapCandidateCards();hint.textContent='בחרו תאריך כדי לראות עובדים זמינים.';return;}
  state.swapCandidatesLoading=true;select.value='';$('#swapCandidateCards').innerHTML='<div class="schedule-loading compact"><span></span><span></span><span></span><p>בודק עובדים ביום חופשי…</p></div>';hint.textContent='בודק מי נמצא ביום חופשי ואינו משובץ…';
  try{const result=await apiFetch('/api/requests',{method:'POST',body:{action:'swap_candidates',request_date:date}});state.swapCandidates=result.candidates||[];select.innerHTML='<option value="">לא נבחר עובד</option>'+state.swapCandidates.map((item)=>`<option value="${item.id}">${escapeHtml(item.full_name)}</option>`).join('');hint.textContent=state.swapCandidates.length?`נמצאו ${state.swapCandidates.length} עובדים זמינים להחלפה.`:'אין עובד ביום חופשי שאינו משובץ בתאריך זה.';renderSwapCandidateCards();}
  catch(error){state.swapCandidates=[];renderSwapCandidateCards();hint.textContent=error.message;}finally{state.swapCandidatesLoading=false;}
}
function fileToDataUrl(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('לא ניתן לקרוא את הקובץ'));reader.readAsDataURL(file);});}
function requestError(message){
  const error=$('#requestError');
  error.textContent=message;
  error.hidden=false;
  error.scrollIntoView({block:'nearest'});
}
async function saveRequest(event){
  event.preventDefault();const form=event.currentTarget;const button=form.querySelector('button[value="default"]');const data=formObject(form);data.request_type=selectedRequestType();delete data.sick_certificate;
  if(button.disabled)return;
  $('#requestError').hidden=true;
  if(data.request_type==='work'&&!window.HadasWork?.validateSubmission(data))return;
  const onBehalf=isManager()&&!$('#requestRequesterField').classList.contains('hidden'); if(!onBehalf)delete data.requester_id; data.apply_now=onBehalf&&String(data.manager_apply_now)==='true'; delete data.manager_apply_now;
  if(!['leave','sick'].includes(data.request_type))delete data.request_end_date;
  data.allow_schedule_on_day_off=['leave','day_off'].includes(data.request_type)&&String(data.allow_schedule_on_day_off)==='true';
  if(onBehalf&&!data.requester_id)return requestError('יש לבחור עובד לפני השליחה');
  if(['leave','day_off','sick','early_finish','late_start'].includes(data.request_type)){
    data.pre_approved=Boolean(onBehalf&&data.requester_id!==state.profile.id&&
      (form.elements.pre_approved?.checked||data.apply_now));
    data.apply_now=data.pre_approved;
  }
  if(data.allow_schedule_on_day_off&&!data.available_fixed_day_weekday)return requestError('יש לבחור יום חופשי קבוע להחלפה');
  data.available_fixed_day_weekdays=data.allow_schedule_on_day_off?$$('.weekday-choice.selected','#fixedDayOffOptions').map(b=>Number(b.dataset.weekday)):[];
  if(data.allow_schedule_on_day_off&&!exchangeDates(data.request_date,data.request_end_date||data.request_date,data.available_fixed_day_weekdays,null).length)
    return requestError('יש לבחור יום חלופי מחוץ לטווח החופשה באותו שבוע');
  if(!data.allow_schedule_on_day_off){delete data.available_fixed_day_weekday;data.preferred_fixed_day_weekday=null;}
  const file=data.request_type==='sick'?form.elements.sick_certificate.files?.[0]:null;if(file?.size>3*1024*1024)return showToast('אישור המחלה חייב להיות עד 3MB','error');
  setBusy(button,true,'שולח…');try{
    if(file){data.attachment_data=await fileToDataUrl(file);data.attachment_name=file.name;}
    const result=await apiFetch('/api/requests',{method:'POST',body:{action:'create',...data},timeout:20000});
    $('#requestDialog').close();
    if(result?.request){
      state.requests=[result.request,...state.requests.filter((item)=>item.id!==result.request.id)];
      renderRequests();
      renderNavBadges();
      renderDashboard();
    }
    if(result?.exchange_error)showToast('הבקשה נשמרה בהמתנה. '+result.exchange_error,'error');
    else if(result?.request?.application_snapshot?.exchange_shifts)showToast('יום החופש הוחלף בטיוטת השיבוץ','success');
    else if(data.allow_schedule_on_day_off&&result?.request?.status==='pending')showToast('הבקשה ממתינה לאישור. השיבוץ נשאר ללא שינוי','success');
    else if(data.request_type==='work'&&result?.shift_id)showToast('הבקשה אושרה ונוצר שיבוץ בטיוטה','success');
    else if(data.request_type==='work'&&result?.approval_error)showToast('הבקשה נשמרה כממתינה, אך לא נוצר שיבוץ: '+result.approval_error,'error');
    else showToast(data.request_type==='swap'?'הבקשה נשלחה לאישור העובד שנבחר':'הבקשה נשלחה','success');
    setTimeout(()=>refreshAll().catch(()=>{}),0);
  }catch(error){
    if($('#requestDialog').open)requestError(error.message);
    else showToast(error.message,'error');
  }finally{setBusy(button,false);}
}
function leaveCancellationActions(request) {
  if(request.request_type!=='leave')return '';
  const button=(action,label)=>`<button type="button" class="ghost-btn" data-action="${action}" data-id="${request.id}">${label}</button>`;
  if(request.cancellation_status==='pending')return '<span class="notice warn">ביטול החופשה ממתין לאישור. החופשה עדיין בתוקף.</span>'+(isManager()?button('approve_cancellation','אישור ביטול חופשה')+button('reject_cancellation','דחיית הביטול'):'');
  if(request.requester_id!==state.profile.id)return '';
  if(request.status==='pending')return button('delete_pending','מחיקת הבקשה');
  if(['approved','applied'].includes(request.status))return (request.cancellation_status==='rejected'?'<span class="small-note">בקשת הביטול הקודמת נדחתה</span>':'')+button('request_cancellation','בקשת ביטול חופשה');
  return '';
}
function requestFlowHtml(request){const steps=request.request_type==='swap'?['נשלח','הסכמת העובד','אישור הנהלה']:['נשלח','אישור הנהלה'];let activeIndex=request.status==='pending'?0:steps.length-1;if(request.request_type==='swap'&&request.status==='pending'&&request.target_approved)activeIndex=1;return `<div class="request-flow">${steps.map((step,index)=>`<span class="flow-step ${index<=activeIndex?'active':''}">${step}</span>`).join('<span>›</span>')}</div>`;}
function requestActionState(request){if(request.cancellation_status==='pending')return 'needs_manager';if(request.request_type==='swap'&&request.status==='pending'&&!request.target_approved)return 'waiting_target';if(request.status==='pending')return 'needs_manager';return 'closed';}
function handleRequestSummaryClick(event){const button=event.target.closest('[data-request-filter]');if(!button)return;state.requestStatusFilter=button.dataset.requestFilter;$('#requestStatusFilter').value=state.requestStatusFilter;syncFilterChips('#requestStatusChips',state.requestStatusFilter);renderRequests();}
function renderRequestsBase(){
  if(state.requestStatusFilter==='applied') state.requestStatusFilter='approved';
  const requestStatusSelect=$('#requestStatusFilter'); if(requestStatusSelect) requestStatusSelect.value=state.requestStatusFilter;
  syncFilterChips('#requestStatusChips',state.requestStatusFilter);
  const counts={pending:0,approved:0,closed:0};const workflow={needs_manager:0,waiting_target:0};
  state.requests.forEach((request)=>{if((request.status==='pending'||request.cancellation_status==='pending'))counts.pending++;else if(['approved','applied'].includes(request.status))counts.approved++;else counts.closed++;const action=requestActionState(request);if(workflow[action]!==undefined)workflow[action]++;});
  $('#requestSummary').innerHTML=`<button data-request-filter="pending"><strong>${counts.pending}</strong><span>ממתינים</span><small>בקשות שעדיין בטיפול</small></button><button data-request-filter="approved"><strong>${counts.approved}</strong><span>אושרו</span><small>בקשות שאושרו</small></button><button data-request-filter="closed"><strong>${counts.closed}</strong><span>סגורות</span><small>נדחו או בוטלו</small></button>`;
  $('#requestWorkflow').innerHTML=isManager()?`<button data-request-filter="pending" class="workflow-manager"><span>דורש החלטה</span><strong>${workflow.needs_manager}</strong></button><button data-request-filter="pending" class="workflow-target"><span>ממתין לעובד בהחלפה</span><strong>${workflow.waiting_target}</strong></button>`:'';
  const term=state.requestSearch.trim().toLowerCase();
  const visible=state.requests.filter((request)=>{const statusOk=state.requestStatusFilter==='all'||(state.requestStatusFilter==='approved'&&['approved','applied'].includes(request.status))||(state.requestStatusFilter==='pending'&&(request.status==='pending'||request.cancellation_status==='pending'))||(state.requestStatusFilter==='open'&&(request.status==='pending'||request.cancellation_status==='pending'))||(state.requestStatusFilter==='closed'&&['rejected','cancelled'].includes(request.status));const requester=employeeById(request.requester_id),target=employeeById(request.target_employee_id);const haystack=`${requester?.full_name||''} ${target?.full_name||''} ${request.reason||''} ${REQUEST_LABELS[request.request_type]||''}`.toLowerCase();return statusOk&&(!term||haystack.includes(term));});
  $('#requestsList').innerHTML=visible.length?visible.map((request)=>{const requester=employeeById(request.requester_id),target=employeeById(request.target_employee_id),statusClass=['rejected','cancelled'].includes(request.status)?'error':request.status==='applied'?'ok':'warn';const canApprove=isManager()&&request.status==='pending'&&(request.request_type!=='swap'||request.target_approved);const actionState=requestActionState(request);const fixedDay=(request.available_fixed_day_weekdays?.length?request.available_fixed_day_weekdays:request.available_fixed_day_weekday!=null?[request.available_fixed_day_weekday]:[]).map(d=>DAY_NAMES[d]).join(', ')+(request.preferred_fixed_day_weekday!=null?' · עדיפות: '+DAY_NAMES[request.preferred_fixed_day_weekday]:'');
    return `<article class="request-card type-${request.request_type} action-${actionState}" data-request-id="${request.id}"><div class="card-heading"><div class="request-title"><span class="request-avatar">${REQUEST_ICONS[request.request_type]||'●'}</span><div><h3>${REQUEST_LABELS[request.request_type]||'בקשה'}</h3><p class="muted">${escapeHtml(requester?.full_name||'')} · ${requestDateLabel(request)}</p></div></div><span class="status-chip ${statusClass}">${REQUEST_STATUS_LABELS[request.status]}</span></div>${requestFlowHtml(request)}${exchangeDetails(request)}<div class="request-key-details"><div><small>פירוט</small><strong>${escapeHtml(request.reason||'ללא פירוט')}</strong></div>${request.requested_start||request.requested_end?`<div><small>שעות</small><strong>${timeHtml(request.requested_start,request.requested_end)}</strong></div>`:''}${request.request_type==='swap'?`<div><small>החלפה עם</small><strong>${escapeHtml(target?.full_name||'טרם נבחר')}</strong><span>${request.target_approved?'העובד אישר':'ממתין להסכמת העובד'}</span></div>`:''}${['leave','day_off'].includes(request.request_type)?`<div><small>עבודה ביום חופשי קבוע</small><strong>${request.allow_schedule_on_day_off?`אפשרי${fixedDay?` ביום ${fixedDay}`:''}`:'לא'}</strong></div>`:''}</div>${request.request_type==='leave'&&request.request_end_date&&Math.floor((parseDateValue(request.request_end_date)-parseDateValue(request.request_date))/86400000)+1>2?'<div class="notice warn"><strong>תזכורת:</strong> נדרשת גם בקשת חופשה ידנית.</div>':''}${request.has_attachment?`<div class="attachment-row"><span>📎 צורף אישור מחלה</span><button class="ghost-btn" data-action="attachment_url" data-id="${request.id}">צפייה באישור</button></div>`:''}${request.manager_note?`<div class="notice"><strong>הערת הנהלה:</strong> ${escapeHtml(request.manager_note)}</div>`:''}<div class="request-action-zone">${leaveCancellationActions(request)}${request.request_type==='swap'&&request.target_employee_id===state.profile.id&&!request.target_approved&&request.status==='pending'?`<button class="secondary-btn" data-action="target_accept" data-id="${request.id}">אישור ההחלפה</button><button class="danger-btn" data-action="target_reject" data-id="${request.id}">דחיית ההחלפה</button>`:''}${request.requester_id===state.profile.id&&request.status==='pending'&&request.request_type!=='leave'?`<button class="ghost-btn" data-action="cancel" data-id="${request.id}">ביטול הבקשה</button>`:''}${canApprove?`<button class="primary-btn" data-action="approve" data-id="${request.id}">אישור מהיר</button><button class="danger-btn" data-action="reject" data-id="${request.id}">דחייה</button>`:''}${isManager()&&request.status==='pending'&&request.request_type==='swap'&&!request.target_approved?'<span class="small-note">ממתין לאישור העובד שנבחר לפני החלטת הנהלה.</span>':''}</div></article>`;}).join(''):'<div class="empty-state">אין בקשות לפי הסינון שנבחר.</div>';
  window.HadasWork?.decorateCards();
}
async function handleRequestClickBase(event){const button=event.target.closest('[data-action]');if(!button)return;if(button.dataset.action==='attachment_url'){try{const result=await apiFetch('/api/requests',{method:'POST',body:{action:'attachment_url',id:button.dataset.id}});window.open(result.url,'_blank','noopener');}catch(error){showToast(error.message,'error');}return;}let body={id:button.dataset.id,action:button.dataset.action};if(button.dataset.action==='approve')body={...body,action:'decide',status:'approved',manager_note:''};if(button.dataset.action==='reject'){const note=prompt('אפשר לכתוב סיבה לדחייה:')||'';if(!confirm('לדחות את הבקשה?'))return;body={...body,action:'decide',status:'rejected',manager_note:note};}if(button.dataset.action==='apply'&&!confirm('לעדכן את הבקשה בשיבוץ?'))return;setBusy(button,true,'מעדכן…');try{const result=await apiFetch('/api/requests',{method:'POST',body});if(result.deleted_id)state.requests=state.requests.filter(r=>r.id!==result.deleted_id);if(result.request)state.requests=state.requests.map(r=>r.id===result.request.id?result.request:r);renderRequests();renderNavBadges();showToast(result.request?.status==='applied'&&['decide','apply'].includes(body.action)?'טיוטת השיבוץ עודכנה':body.action==='request_cancellation'?'בקשת הביטול נשלחה לאישור':'הבקשה עודכנה','success');void refreshAll();}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}}

const DAILY_OPERATION_LABELS={sick:'מחלה',absent:'היעדרות',late:'איחור',early_release:'שחרור מוקדם',other:'אחר'};
const DAILY_STATUS_TONES={scheduled:'neutral',present:'ok',replacement:'ok',late:'warn',left_early:'warn',absent:'error',sick:'error'};
function operationForShift(shiftId){return state.dailyOperations.find((row)=>row.shift_id===shiftId);}
function dailyAttendanceForShift(shiftId){return state.dailyAttendance.find((row)=>row.shift_id===shiftId);}
function invalidateDailyCache(date=state.dailyDate){state.dailyCache.delete(date);state.dailyInflight.delete(date);}
async function loadDailyOperations(date=state.dailyDate,{force=false}={}){
  if(!canManageDailyOperations())return;
  const target=date||dateISO(new Date());state.dailyDate=target;$('#dailyDate').value=target;
  const requestId=++state.dailyRequestId;
  const cached=state.dailyCache.get(target);
  const cacheIsFresh=cached&&Date.now()-Number(cached.fetchedAt||0)<30000;
  if(cached&&!force){
    state.dailyOperations=cached.operations;state.dailyShifts=cached.shifts;state.dailyAttendance=cached.attendance;state.dailyScheduleMeta=cached.scheduleMeta||null;renderDailyOperations();
    if(cacheIsFresh)return;
  }
  if(!cached)$('#dailyClasses').innerHTML='<div class="schedule-loading"><span></span><span></span><span></span><p>טוען תמונת מצב יומית…</p></div>';
  let request=force?null:state.dailyInflight.get(target);
  if(!request){request=apiFetch(`/api/daily-operations?date=${encodeURIComponent(target)}`);state.dailyInflight.set(target,request);}
  try{
    const data=await request;if(requestId!==state.dailyRequestId||target!==state.dailyDate)return;
    const snapshot={operations:data.operations||[],shifts:data.shifts||[],attendance:data.attendance||[],scheduleMeta:data.scheduleMeta||null,fetchedAt:Date.now()};
    state.dailyCache.set(target,snapshot);state.dailyOperations=snapshot.operations;state.dailyShifts=snapshot.shifts;state.dailyAttendance=snapshot.attendance;state.dailyScheduleMeta=snapshot.scheduleMeta;renderDailyOperations();prefetchDailyDates();
  }catch(error){if(requestId===state.dailyRequestId){$('#dailyClasses').innerHTML=`<div class="empty-state error-state"><strong>לא ניתן לטעון את היום</strong><span>${escapeHtml(error.message)}</span><button type="button" class="ghost-btn" data-retry-daily>ניסיון נוסף</button></div>`;}}
  finally{if(state.dailyInflight.get(target)===request)state.dailyInflight.delete(target);}
}
function setDailyDate(value){const target=value||dateISO(new Date());state.dailyDate=target;$('#dailyDate').value=target;return loadDailyOperations(target);}
function changeDailyDate(delta){return setDailyDate(dateISO(addDays(parseDateValue(state.dailyDate),delta)));}
function prefetchDailyDates(){if(!canManageDailyOperations())return;for(const delta of [-1,1]){const date=dateISO(addDays(parseDateValue(state.dailyDate),delta));if(state.dailyCache.has(date)||state.dailyInflight.has(date))continue;let request=apiFetch(`/api/daily-operations?date=${encodeURIComponent(date)}`,{timeout:8000}).then((data)=>state.dailyCache.set(date,{operations:data.operations||[],shifts:data.shifts||[],attendance:data.attendance||[],scheduleMeta:data.scheduleMeta||null,fetchedAt:Date.now()})).catch(()=>{}).finally(()=>{if(state.dailyInflight.get(date)===request)state.dailyInflight.delete(date);});state.dailyInflight.set(date,request);}}

function requestConversationHtml(request,groupedMessages){
  const messages=(groupedMessages|| (state.requestMessages||[]).filter((m)=>m.request_id===request.id)).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  const thread=messages.length?messages.map((m)=>`<div class="request-message ${m.author_id===state.profile.id?'mine':''} ${m.author_is_manager?'manager':''}"><small>${escapeHtml(m.author_name||'עובד')} · ${formatDate(m.created_at,{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</small><p>${escapeHtml(m.message||'')}</p></div>`).join(''):'<small class="muted">אין עדיין תגובות לבקשה.</small>';
  const canReply=isManager()||request.requester_id===state.profile.id||request.target_employee_id===state.profile.id;
  return `<div class="request-conversation"><strong>שיחה על הבקשה</strong><div class="request-conversation-thread">${thread}</div>${canReply?`<div class="request-reply-row"><input data-request-reply-input="${request.id}" maxlength="2000" placeholder="כתיבת תגובה…"/><button type="button" class="secondary-btn" data-action="comment" data-id="${request.id}">שליחה</button></div>`:''}</div>`;
}
function focusRequestCard(requestId) {
  if(!requestId)return false;
  state.requestStatusFilter='all';
  state.requestSearch='';
  const input=$('#requestSearch');if(input)input.value='';
  renderRequests();
  const card=[...document.querySelectorAll('#requestsList [data-request-id]')].find(node=>node.dataset.requestId===String(requestId));
  if(!card)return false;
  card.classList.add('push-request-focus');
  card.scrollIntoView({block:'center',behavior:'smooth'});
  return true;
}
function renderRequests(){
  renderRequestsBase();
  const requests=new Map(state.requests.map(item=>[item.id,item]));
  const threads=new Map();
  for(const message of state.requestMessages||[]){
    if(!threads.has(message.request_id))threads.set(message.request_id,[]);
    threads.get(message.request_id).push(message);
  }
  for(const card of $$('#requestsList .request-card[data-request-id]')){
    const request=requests.get(card.dataset.requestId);
    if(request)card.insertAdjacentHTML('beforeend',requestConversationHtml(request,threads.get(request.id)||[]));
  }
}
async function handleRequestClick(event){
  if(window.HadasWork?.interceptApproval(event))return;
  const comment=event.target.closest('[data-action="comment"]');
  if(comment){const input=document.querySelector(`[data-request-reply-input="${comment.dataset.id}"]`);const message=input?.value.trim();if(!message)return showToast('יש לכתוב תגובה','error');setBusy(comment,true,'שולח…');try{await apiFetch('/api/requests',{method:'POST',body:{action:'comment',id:comment.dataset.id,message}});await refreshAll();showToast('התגובה נשלחה','success');}catch(error){showToast(error.message,'error');}finally{setBusy(comment,false);}return;}
  return handleRequestClickBase(event);
}

function dailyOperationRange(operation,shift){
  if(!operation)return '';
  if(['sick','absent'].includes(operation.operation_type))return '';
  if(operation.operation_type==='late')return `${trimTime(shift.start_time)}–${trimTime(operation.start_time)}`;
  if(operation.operation_type==='early_release')return `${trimTime(operation.end_time)}–${trimTime(shift.end_time)}`;
  return `${trimTime(operation.start_time)}–${trimTime(operation.end_time)}`;
}
function dailyAffectedRange(operation,shift){
  if(!operation||!shift)return {start:null,end:null};
  if(['sick','absent'].includes(operation.operation_type))return {start:trimTime(shift.start_time),end:trimTime(shift.end_time)};
  if(operation.operation_type==='late')return {start:trimTime(shift.start_time),end:trimTime(operation.start_time||shift.end_time)};
  if(operation.operation_type==='early_release')return {start:trimTime(operation.end_time||shift.start_time),end:trimTime(shift.end_time)};
  return {start:trimTime(operation.start_time||shift.start_time),end:trimTime(operation.end_time||shift.end_time)};
}
function dailyCoverageForClass(classId){
  const date=state.dailyDate,open=timeToMinutes(state.settings.opening_time||'07:30'),close=timeToMinutes(closingTimeForDate(date));
  const slot=Math.max(15,Number(state.settings.validation_slot_minutes||30)),closingWindow=Math.max(0,Number(state.settings.closing_window_minutes||30));
  const requireLeader=state.settings.require_leader!==false;let ok=true,leader=true,closing=Infinity,minCount=Infinity;
  const base=state.dailyShifts.filter((row)=>row.class_id===classId);
  for(let minute=open;minute<close;minute+=slot){
    const slotStart=minutesLabel(minute),slotEnd=minutesLabel(Math.min(minute+slot,close));const active=new Map();
    for(const shift of base.filter((row)=>overlaps(row.start_time,row.end_time,slotStart,slotEnd)))active.set(shift.employee_id,{employeeId:shift.employee_id,leader:['teacher','lead'].includes(shift.shift_role)});
    for(const operation of state.dailyOperations){
      const original=state.dailyShifts.find((row)=>row.id===operation.shift_id);if(!original)continue;
      const range=dailyAffectedRange(operation,original);if(!range.start||!range.end||!overlaps(range.start,range.end,slotStart,slotEnd))continue;
      if(operation.class_id===classId)active.delete(operation.employee_id);
      if(operation.status==='resolved'&&operation.replacement_employee_id&&operation.class_id===classId){const replacement=employeeById(operation.replacement_employee_id);active.set(operation.replacement_employee_id,{employeeId:operation.replacement_employee_id,leader:Boolean(replacement?.can_lead||['גננת','סייעת מובילה'].includes(replacement?.job_title))});}
      if(operation.status==='resolved'&&operation.replacement_type==='transfer'&&operation.replacement_from_class_id===classId)active.delete(operation.replacement_employee_id);
    }
    const count=active.size;minCount=Math.min(minCount,count);if(minute>=close-closingWindow)closing=Math.min(closing,count);
    const required=minute>=close-closingWindow?Number(state.settings.closing_required_staff||3):Number(state.settings.required_staff||4);if(count<required)ok=false;
    if(requireLeader&&![...active.values()].some((item)=>item.leader)){leader=false;ok=false;}
  }
  if(!Number.isFinite(closing))closing=0;if(!Number.isFinite(minCount))minCount=0;return {ok,leader,closing,minCount,count:new Set(base.map((row)=>row.employee_id)).size};
}
function dailyFilterMatches(shift){
  const operation=operationForShift(shift.id),attendance=dailyAttendanceForShift(shift.id),status=attendance?.status||'scheduled';
  if(state.dailyStatusFilter==='attention')return operation?.status==='open'||['late','left_early','absent','sick'].includes(status);
  if(state.dailyStatusFilter==='unreported')return !attendance||status==='scheduled';
  if(state.dailyStatusFilter==='resolved')return operation?.status==='resolved';
  return true;
}
function setDailyFilter(value){state.dailyStatusFilter=value;syncFilterChips('#dailyStatusChips',value);renderDailyOperations();}
function handleDailyFilterClick(event){const button=event.target.closest('[data-value]');if(button)setDailyFilter(button.dataset.value);}
function dailyAttendanceStatusHtml(attendance){const status=attendance?.status||'scheduled';return `<span class="attendance-state ${DAILY_STATUS_TONES[status]||'neutral'}"><span>${status==='present'?'✓':status==='scheduled'?'…':status==='late'?'◷':status==='left_early'?'◴':status==='sick'?'✚':'×'}</span>${ATTENDANCE_LABELS[status]||status}</span>`;}
function dailyWorkerRow(shift){
  const employee=employeeById(shift.employee_id),operation=operationForShift(shift.id),attendance=dailyAttendanceForShift(shift.id),replacement=employeeById(operation?.replacement_employee_id),source=classById(operation?.replacement_from_class_id);
  const attendanceActual=attendance&&(attendance.actual_start||attendance.actual_end)?timeHtml(attendance.actual_start,attendance.actual_end):'';
  const selfReported=attendance?.updated_by===shift.employee_id;
  const sourceLabel=operation?.source==='attendance'?'נוצר אוטומטית מנוכחות':'דיווח תפעולי';
  let operationHtml='';
  if(operation){
    const range=dailyOperationRange(operation,shift);
    operationHtml=`<div class="daily-event-strip ${operation.status==='resolved'?'resolved':'open'}"><div><span>${DAILY_OPERATION_LABELS[operation.operation_type]||'שינוי'}</span>${range?`<strong>${range}</strong>`:''}</div><small>${sourceLabel}${operation.note?` · ${escapeHtml(operation.note)}`:''}</small>${selfReported?`<small class="daily-self-reported">דווח עצמאית על ידי ${escapeHtml(employee?.full_name||'העובד')}</small>`:''}</div>`;
    if(operation.status==='resolved')operationHtml+=`<div class="daily-resolution"><strong>${operation.replacement_employee_id?`${operation.replacement_type==='transfer'?'מעבר חירום':'כיסוי'}: ${escapeHtml(replacement?.full_name||'')}`:'נסגר ללא צורך בכיסוי'}</strong><small>${source?`מכיתת ${escapeHtml(source.name)} · `:''}${operation.replacement_start?timeHtml(operation.replacement_start,operation.replacement_end):''}</small></div>`;
  }
  const actionHtml=operation?.status==='open'
    ? `<button class="primary-btn" data-daily-action="suggestions" data-id="${operation.id}">מציאת כיסוי</button><button class="ghost-btn" data-daily-action="resolve" data-id="${operation.id}">סגירה ללא כיסוי</button>`
    : operation?.status==='resolved'
      ? `<button class="ghost-btn" data-daily-action="reopen" data-id="${operation.id}">פתיחה מחדש</button>`
      : '';
  return `<tr class="daily-worker-row ${operation?'has-operation':''} ${operation?.status==='resolved'?'is-resolved':''}" data-shift-id="${shift.id}"><td data-label="עובד"><div class="daily-worker-main"><span class="employee-avatar small">${escapeHtml(initials(employee?.full_name))}</span><div><strong>${escapeHtml(employee?.full_name||'עובד')}</strong><small>${escapeHtml(SHIFT_ROLE_SHORT_LABELS[shift.shift_role]||'צוות')}</small></div></div></td><td data-label="שיבוץ"><strong class="daily-planned-time">${timeHtml(shift.start_time,shift.end_time)}</strong><small>${shift.status==='draft'?'טיוטה עדכנית':'שיבוץ שפורסם'}</small></td><td data-label="נוכחות">${dailyAttendanceStatusHtml(attendance)}${attendanceActual?`<small class="actual-time-line">בפועל ${attendanceActual}${attendance?.note?` · ${escapeHtml(attendance.note)}`:''}</small>`:''}${selfReported&&!operation?`<small class="daily-self-reported">דווח עצמאית על ידי ${escapeHtml(employee?.full_name||'העובד')}</small>`:''}</td><td data-label="חריגה / טיפול">${operationHtml||'<span class="daily-no-report">אין דיווח חריג</span>'}</td><td data-label="פעולות"><div class="daily-card-actions"><button class="attendance-btn" data-daily-action="attendance" data-shift-id="${shift.id}">עדכון נוכחות</button>${actionHtml}</div></td></tr>`;
}
function renderDailyOperations(){
  if(!canManageDailyOperations())return;
  const scheduled=state.dailyShifts.length,reported=state.dailyShifts.filter((shift)=>{const row=dailyAttendanceForShift(shift.id);return row?.status&&row.status!=='scheduled';}).length,unreported=Math.max(0,scheduled-reported),open=state.dailyOperations.filter((row)=>row.status==='open').length,resolved=state.dailyOperations.filter((row)=>row.status==='resolved').length,meta=state.dailyScheduleMeta||{};
  const sourceLabel=meta.draft_count?`השיבוץ העדכני · ${meta.draft_count} בטיוטה`:meta.published_at?`שיבוץ שפורסם · גרסה ${meta.publication_revision||1}`:'השיבוץ העדכני במערכת';
  const updatedLabel=meta.latest_shift_update?`עודכן ${formatDate(meta.latest_shift_update,{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})}`:'נטען כעת מהשיבוצים';
  $('#dailySummary').innerHTML=`<button type="button" class="daily-stat is-open" data-daily-summary-filter="attention"><span>דורש טיפול</span><strong>${open}</strong><small>חוסרים ושינויים פתוחים</small></button><button type="button" class="daily-stat is-unreported" data-daily-summary-filter="unreported"><span>טרם דווחה נוכחות</span><strong>${unreported}</strong><small>מתוך ${scheduled} שיבוצים</small></button><button type="button" class="daily-stat is-resolved" data-daily-summary-filter="resolved"><span>טופל</span><strong>${resolved}</strong><small>כיסויים והעברות</small></button><div class="daily-date-summary"><strong>${formatDate(state.dailyDate,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</strong><span class="daily-schedule-source">▦ ${escapeHtml(sourceLabel)}</span><small>${updatedLabel} · סיום היום ${closingTimeForDate(state.dailyDate)}</small></div>`;
  $$('[data-daily-summary-filter]','#dailySummary').forEach((button)=>button.addEventListener('click',()=>setDailyFilter(button.dataset.dailySummaryFilter)));
  const classes=state.classes.filter((item)=>item.active);
  $('#dailyClasses').innerHTML=classes.map((classItem,index)=>{
    const allShifts=state.dailyShifts.filter((row)=>row.class_id===classItem.id),shifts=allShifts.filter(dailyFilterMatches),result=dailyCoverageForClass(classItem.id),classOpen=allShifts.filter((row)=>operationForShift(row.id)?.status==='open').length;
    const rows=shifts.map(dailyWorkerRow).join('');
    return `<section class="daily-class-card class-tone-${index%4}"><header><div><span class="class-symbol">${['☁','✿','☀','★'][index%4]}</span><div><h3>${escapeHtml(classItem.name)}</h3><small>${allShifts.length} עובדים מתוכננים${classOpen?` · ${classOpen} דורשים טיפול`:''}</small></div></div><span class="status-chip ${result.ok?'ok':'error'}">${result.ok?'הכיתה מכוסה':'נדרש טיפול'}</span></header><div class="daily-coverage-meter"><span style="--coverage:${Math.min(100,(result.minCount/Math.max(1,Number(state.settings.required_staff||4)))*100)}%"></span><small>מינימום ${result.minCount} במהלך היום · ${result.closing} בסגירה · ${result.leader?'אחראי/ת כיתה קיים/ת':'חסר/ה אחראי/ת כיתה'}</small></div>${rows?`<div class="daily-table-wrap"><table class="daily-operations-table"><thead><tr><th>עובד</th><th>שיבוץ</th><th>נוכחות</th><th>חריגה / טיפול</th><th>פעולות</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<div class="empty-state compact">אין עובדים לפי הסינון שנבחר בכיתה זו.</div>'}</section>`;
  }).join('')||'<div class="empty-state">אין כיתות פעילות.</div>';
  if(!scheduled)$('#dailyClasses').insertAdjacentHTML('afterbegin','<div class="empty-state daily-no-schedule"><strong>אין שיבוץ עדכני לתאריך הזה</strong><span>התפעול היומי נבנה ישירות ממסך השיבוצים. יש ליצור או להעתיק שיבוץ ליום הזה.</span><button type="button" class="secondary-btn" data-daily-open-schedule>מעבר למסך השיבוצים</button></div>');
}
function openDailyReportDialog(shift,operation=null){
  const form=$('#dailyReportForm');form.reset();form.elements.shift_id.value=shift.id;form.dataset.operationId=operation?.id||'';form.dataset.shiftStart=trimTime(shift.start_time);form.dataset.shiftEnd=trimTime(shift.end_time);
  $('#dailyReportEmployee').innerHTML=`${escapeHtml(employeeById(shift.employee_id)?.full_name||'')} · ${escapeHtml(classById(shift.class_id)?.name||'')} · ${timeHtml(shift.start_time,shift.end_time)}`;
  if(operation){const radio=form.querySelector(`input[name="operation_type"][value="${operation.operation_type}"]`);if(radio)radio.checked=true;form.elements.start_time.value=trimTime(operation.start_time)||'';form.elements.end_time.value=trimTime(operation.end_time)||'';form.elements.note.value=operation.note||'';}
  syncDailyReportFields();$('#dailyReportDialog').showModal();
}
function syncDailyReportFields(){
  const form=$('#dailyReportForm'),type=form.querySelector('input[name="operation_type"]:checked')?.value||'sick';
  $('#dailyStartField').classList.toggle('hidden',!['late','other'].includes(type));$('#dailyEndField').classList.toggle('hidden',!['early_release','other'].includes(type));
  form.elements.start_time.required=['late','other'].includes(type);form.elements.end_time.required=['early_release','other'].includes(type);
  if(type==='late'&&!form.elements.start_time.value)form.elements.start_time.value=form.dataset.shiftStart||'';if(type==='early_release'&&!form.elements.end_time.value)form.elements.end_time.value=form.dataset.shiftEnd||'';
}
async function saveDailyReport(event){
  event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[value="default"]'),data=formObject(form),operationId=form.dataset.operationId;data.action=operationId?'update_report':'report';if(operationId)data.id=operationId;setBusy(button,true);
  try{const result=await apiFetch('/api/daily-operations',{method:'POST',body:data});$('#dailyReportDialog').close();invalidateDailyCache();await loadDailyOperations(state.dailyDate,{force:true});showToast(operationId?'הדיווח עודכן':'הדיווח נשמר','success');if(result.operation?.id&&!operationId)await loadDailySuggestions(result.operation.id);}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}
}
function dailyRecommendationLabel(item){
  const score=normalizeDisplayScore(item?.score);
  if(score>=86)return 'התאמה מצוינת';
  if(score>=72)return 'התאמה טובה';
  if(score>=62)return 'מתאים/ה';
  return 'גיבוי בלבד';
}

function dailyCandidateSourceText(item){
  if(item?.candidate_type!=='transfer'&&item?.replacement_type!=='transfer')return '';
  const className=item.from_class_name||classById(item.from_class_id)?.name||'כיתה אחרת';
  const start=trimTime(item.source_start_time);
  const end=trimTime(item.source_end_time);
  return `${className}${start&&end?` · ${start}–${end}`:''}`;
}
function dailySuggestionCandidateCard(item){
  const transfer=item.candidate_type==='transfer'||item.replacement_type==='transfer';
  const score=normalizeDisplayScore(item.score);
  const recommended=Boolean(item.recommended)&&score>=62;
  const rangeStart=trimTime(item.start_time||item.availability?.start_time);
  const rangeEnd=trimTime(item.end_time||item.availability?.end_time);
  const source=dailyCandidateSourceText(item);
  const topReasons=(item.reasons||[]).slice(0,4);
  const cautions=(item.cautions||[]).slice(0,3);
  const typeLabel=transfer?'כבר קיים שיבוץ בכיתה אחרת':recommended?'פנויה לכיסוי':'אפשרות חריגה בלבד';
  const decisionTitle=recommended?'מתאימה לכיסוי':'לא מומלצת אוטומטית';
  const decisionText=recommended
    ?'עברה את בדיקות הזמינות והתקינה וניתן לבחור בה לכיסוי.'
    :'האפשרות נשמרת רק למקרה חירום. היא מתחת לסף ההמלצה ודורשת בחירה מודעת.';
  const sourceHtml=transfer
    ?`<div class="daily-option-source"><span>השיבוץ הנוכחי</span><strong>${escapeHtml(source)}</strong><small>בחירה באפשרות זו מבצעת העברה תפעולית רק לטווח <bdi dir="ltr">${escapeHtml(rangeStart)}–${escapeHtml(rangeEnd)}</bdi>. מסך השיבוצים השבועי נשאר ללא שינוי.</small></div>`
    :'';
  const reasonsHtml=topReasons.length?`<div class="daily-reason-chips">${topReasons.map((reason)=>`<span>${escapeHtml(reason)}</span>`).join('')}</div>`:'';
  const cautionHtml=cautions.length?`<div class="daily-option-cautions"><strong>${recommended?'לתשומת לב':'למה זו חריגה?'}</strong>${cautions.map((text)=>`<span>⚠ ${escapeHtml(text)}</span>`).join('')}</div>`:'';
  const actionLabel=transfer
    ?(recommended?`העברה זמנית מ־${item.from_class_name||'הכיתה הנוכחית'}`:'בחירה חריגה + העברה')
    :(recommended?'בחירה לכיסוי':'בחירה חריגה');
  return `<article class="daily-coverage-option ${recommended?'is-recommended':'is-backup'} ${transfer?'is-transfer':'is-direct'}">
    <div class="daily-option-decision ${recommended?'ok':'warn'}"><strong>${escapeHtml(decisionTitle)}</strong><span>${escapeHtml(decisionText)}</span></div>
    <div class="daily-option-main">
      <div class="daily-option-identity">
        <div class="daily-option-badges"><span class="daily-option-type">${escapeHtml(typeLabel)}</span><span class="daily-option-level">${escapeHtml(dailyRecommendationLabel(item))}</span></div>
        <h3>${escapeHtml(item.full_name)}</h3>
        <p>${escapeHtml(item.job_title||'')} · כיסוי <bdi dir="ltr">${escapeHtml(rangeStart)}–${escapeHtml(rangeEnd)}</bdi></p>
      </div>
      <div class="daily-score-badge ${recommended?'ok':'warn'}"><strong>${score}</strong><span>/100</span><small>התאמה</small></div>
    </div>
    ${sourceHtml}
    ${reasonsHtml}
    ${cautionHtml}
    <button class="${recommended?'primary-btn':'secondary-btn'} daily-cover-action ${recommended?'':'is-backup-action'}" data-daily-suggestion="assign" data-employee-id="${item.employee_id}" data-replacement-type="${transfer?'transfer':'replacement'}" data-source-shift-id="${escapeHtml(item.source_shift_id||'')}" data-recommended="${recommended?'true':'false'}" data-score="${score}">${escapeHtml(actionLabel)}</button>
  </article>`;
}
function dailyRejectionCategory(reason=''){
  const text=String(reason);
  if(/תקינת כיתת המקור|משובץ\/ת|שיבוץ בכיתה אחרת|שיבוצים חופפים/.test(text))return 'משובצים / לא ניתן לשחרר';
  if(/חופשה|מחלה|חופשי|נעדר|דווח/.test(text))return 'חופשה / היעדרות';
  if(/טווח|שעות|זמין/.test(text))return 'שעות לא מתאימות';
  if(/תפקיד|גננת|מורשה/.test(text))return 'תפקיד לא מתאים';
  if(/פעיל/.test(text))return 'לא חלק ממערך השיבוץ';
  return 'כלל שיבוץ אחר';
}
function dailyRejectedReasonHtml(rejected=[],context={}){
  if(!rejected.length)return '';
  const start=String(context.range?.start||''),end=String(context.range?.end||''),shiftId=String(context.shiftId||'');
  const enriched=rejected.map((item)=>{
    const employee=employeeById(item.employee_id);
    const conflicts=(state.dailyShifts||[]).filter((shift)=>shift.employee_id===item.employee_id&&String(shift.id)!==shiftId&&(!start||!end||overlaps(start,end,shift.start_time,shift.end_time)));
    const assignments=conflicts.map((shift)=>({className:classById(shift.class_id)?.name||'כיתה אחרת',start:trimTime(shift.start_time),end:trimTime(shift.end_time)}));
    const reason=String(item.reason||'לא עבר/ה את בדיקות ההתאמה');
    return {item,employee,assignments,reason,category:dailyRejectionCategory(reason)};
  });
  const counts=new Map();
  for(const row of enriched)counts.set(row.category,(counts.get(row.category)||0)+1);
  const summaryChips=[...counts.entries()].map(([label,count])=>`<span>${escapeHtml(label)} <b>${count}</b></span>`).join('');
  const rows=enriched.map(({item,employee,assignments,reason})=>{
    const assignmentHtml=assignments.length?`<div class="daily-rejected-assignment">${assignments.map((row)=>`<span>משובץ/ת ב־<strong>${escapeHtml(row.className)}</strong> · <bdi dir="ltr">${escapeHtml(row.start)}–${escapeHtml(row.end)}</bdi></span>`).join('')}</div>`:'';
    return `<article class="daily-rejected-worker"><div class="daily-rejected-person"><strong>${escapeHtml(item.full_name||employee?.full_name||'עובד/ת')}</strong><small>${escapeHtml([employee?.job_title,fixedClassLabel(item.employee_id)?`כיתה קבועה: ${fixedClassLabel(item.employee_id)}`:''].filter(Boolean).join(' · '))}</small></div><div class="daily-rejected-explanation">${assignmentHtml}<p>${escapeHtml(reason)}</p></div></article>`;
  }).join('');
  return `<details class="daily-matching-rejected"><summary><div><strong>למה שאר הצוות לא הוצע?</strong><small>${rejected.length} עובדים נבדקו ונפסלו לפי כללי בטיחות ותקינה</small></div><span class="daily-rejected-toggle">הצגת פירוט</span></summary><div class="daily-rejected-summary">${summaryChips}</div><div class="daily-rejected-list">${rows}</div></details>`;
}
function renderDailyMatchingResults(data,context){
  const candidates=data.candidates||data.suggestions||[];
  const recommended=candidates.filter((item)=>item.recommended&&normalizeDisplayScore(item.score)>=62);
  const backup=candidates.filter((item)=>!recommended.includes(item));
  const range=data.range||context.range||{};
  const targetClass=classById(context.classId);
  const countLabel=recommended.length
    ?`${recommended.length} ${recommended.length===1?'אפשרות מומלצת':'אפשרויות מומלצות'}`
    :'אין כרגע כיסוי מומלץ';
  const statusDetail=recommended.length
    ?`נמצאו ${candidates.length} אפשרויות לאחר בדיקות זמינות ותקינה`
    :backup.length
      ?`${backup.length} אפשרויות חריגה נשמרו למקרה חירום`
      :'לא נמצא עובד/ת שעובר/ת את בדיקות הזמינות והתקינה';
  const intro=`<section class="daily-coverage-summary">
    <div class="daily-coverage-need"><span>צריך כיסוי עכשיו</span><strong>${escapeHtml(targetClass?.name||'כיתה')} · <bdi dir="ltr">${escapeHtml(trimTime(range.start))}–${escapeHtml(trimTime(range.end))}</bdi></strong><small>המערכת בודקת חופשות, שיבוצים חופפים, תקינת כיתת המקור, תפקיד ושעות. רק ציון 62 ומעלה מוצג כהמלצה.</small></div>
    <div class="daily-coverage-status ${recommended.length?'ok':backup.length?'warn':'none'}"><strong>${escapeHtml(countLabel)}</strong><span>${escapeHtml(statusDetail)}</span></div>
  </section>`;
  let groups='';
  if(recommended.length){
    groups=`<div class="daily-matching-groups">
      <section class="daily-primary-options"><h4>האפשרויות המומלצות</h4><div class="daily-modern-grid">${recommended.map(dailySuggestionCandidateCard).join('')}</div></section>
      ${backup.length?`<details class="daily-emergency-options"><summary><div><strong>אפשרויות חריגה בלבד</strong><small>לא מומלצות אוטומטית · פתיחה רק אם אין פתרון אחר</small></div><b>${backup.length}</b></summary><div class="daily-modern-grid">${backup.map(dailySuggestionCandidateCard).join('')}</div></details>`:''}
    </div>`;
  }else if(backup.length){
    groups=`<div class="daily-matching-groups">
      <div class="daily-no-safe-option"><strong>לא נמצאה התאמה בטוחה לכיסוי</strong><p>לא נציג אפשרות חלשה כאילו היא פתרון תקין. ניתן לפתוח למטה את אפשרויות החריגה רק אם נדרשת החלטת מנהלת.</p></div>
      <details class="daily-emergency-options"><summary><div><strong>פתיחת אפשרויות חריגה</strong><small>כל האפשרויות מתחת לסף ההמלצה וידרשו אישור נוסף</small></div><b>${backup.length}</b></summary><div class="daily-modern-grid">${backup.map(dailySuggestionCandidateCard).join('')}</div></details>
    </div>`;
  }else{
    groups='<div class="daily-no-safe-option"><strong>לא נמצאה אפשרות כיסוי מתאימה כרגע</strong><p>לא תתבצע העברה מכיתה אחרת אם היא תפגע בתקינת המקור, ולא יוצע עובד/ת שנמצא/ת בחופשה, בשיבוץ חופף או בחסימה קשיחה.</p></div>';
  }
  return intro+groups+dailyRejectedReasonHtml(data.rejected||[],{...context,range});
}
async function loadDailySuggestions(id){
  const operation=state.dailyOperations.find((row)=>row.id===id);
  const shift=operation?state.dailyShifts.find((row)=>row.id===operation.shift_id):null;
  state.dailySuggestionsContext={id,shiftId:shift?.id||'',classId:operation?.class_id||shift?.class_id||'',date:operation?.operation_date||state.dailyDate};
  $('#dailySuggestionsList').innerHTML='<div class="schedule-loading"><span></span><span></span><span></span><p>בודק זמינות, העדפות, שיבוצים ותקינה…</p></div>';
  $('#dailySuggestionsDialog').showModal();
  try{
    const data=await apiFetch('/api/daily-operations',{method:'POST',body:{action:'suggestions',id},timeout:8000});
    state.dailySuggestionsContext={...state.dailySuggestionsContext,range:data.range||null,candidates:data.candidates||data.suggestions||[],rejected:data.rejected||[]};
    $('#dailySuggestionsList').innerHTML=renderDailyMatchingResults(data,state.dailySuggestionsContext);
  }catch(error){
    $('#dailySuggestionsList').innerHTML=`<div class="empty-state error-state"><strong>לא ניתן לטעון אפשרויות כיסוי</strong><span>${escapeHtml(error.message)}</span><button type="button" class="ghost-btn" data-daily-retry-suggestions>ניסיון נוסף</button></div>`;
  }
}
function openDailyAttendanceDialog(shift,rowOverride=null,context='daily'){
  const form=$('#dailyAttendanceForm'),row=rowOverride||dailyAttendanceForShift(shift.id)||state.attendance.find((item)=>item.shift_id===shift.id);form.reset();form.elements.shift_id.value=shift.id;form.dataset.shiftStart=trimTime(shift.start_time);form.dataset.shiftEnd=trimTime(shift.end_time);form.dataset.context=context;
  const status=row?.status&&row.status!=='scheduled'&&row.status!=='replacement'?row.status:'present',radio=form.querySelector(`input[name="status"][value="${status}"]`);if(radio)radio.checked=true;
  form.elements.actual_start.value=trimTime(row?.actual_start)||trimTime(shift.start_time);form.elements.actual_end.value=trimTime(row?.actual_end)||trimTime(shift.end_time);form.elements.note.value=row?.note||'';
  $('#dailyAttendanceDialog h3').textContent=context==='self'?'דיווח הנוכחות שלי':'עדכון נוכחות עובד';
  $('#dailyAttendanceEmployee').innerHTML=`${escapeHtml(employeeById(shift.employee_id)?.full_name||state.profile?.full_name||'')} · ${escapeHtml(classById(shift.class_id)?.name||'')} · תוכנן ${timeHtml(shift.start_time,shift.end_time)}`;syncDailyAttendanceFields();$('#dailyAttendanceDialog').showModal();
}
function syncDailyAttendanceFields(){
  const form=$('#dailyAttendanceForm'),status=form.querySelector('input[name="status"]:checked')?.value||'present',start=form.elements.actual_start,end=form.elements.actual_end,note=form.elements.note;
  const showStart=['present','late'].includes(status),showEnd=['present','left_early'].includes(status);
  start.closest('label')?.classList.toggle('hidden',!showStart);end.closest('label')?.classList.toggle('hidden',!showEnd);
  start.disabled=!showStart;end.disabled=!showEnd;start.required=showStart;end.required=showEnd;note.required=status==='absent';
  const noteTitle=note.closest('label')?.querySelector('.attendance-note-title');if(noteTitle)noteTitle.textContent=status==='absent'?'סיבת ההיעדרות (חובה)':'הערה';
  note.placeholder=status==='absent'?'יש לכתוב סיבה להיעדרות':'מידע תפעולי קצר';
  if(status==='present'){if(!start.value)start.value=form.dataset.shiftStart||'';if(!end.value)end.value=form.dataset.shiftEnd||'';}
  if(status==='late'&&(!start.value||start.value===form.dataset.shiftStart))start.value='';
  if(status==='left_early'&&(!end.value||end.value===form.dataset.shiftEnd))end.value='';
  if(['absent','sick'].includes(status)){start.value='';end.value='';}
}
async function saveDailyAttendance(event){
  event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[value="default"]'),data=formObject(form);setBusy(button,true);
  try{const result=await apiFetch('/api/attendance',{method:'POST',body:data});$('#dailyAttendanceDialog').close();const attendance=result.attendance,keys=['attendance','dailyAttendance'];if(attendance?.attendance_date===israelDateISO())keys.push('todayAttendance');for(const key of keys){const rows=state[key]||[],index=rows.findIndex((row)=>row.shift_id===attendance?.shift_id);if(attendance){if(index>=0)rows[index]=attendance;else rows.push(attendance);state[key]=rows;}}invalidateDailyCache(attendance?.attendance_date||state.dailyDate);if(form.dataset.context==='self'){await loadSelfAttendance(attendance?.attendance_date||state.attendanceDate,{force:true});renderDashboard();}else await loadDailyOperations(state.dailyDate,{force:true});showToast(result.operation?.status==='open'?'הנוכחות נשמרה ונוצר חוסר לטיפול':'הנוכחות נשמרה','success');if(form.dataset.context!=='self'&&result.operation?.status==='open')await loadDailySuggestions(result.operation.id);}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}
}
async function markAllPresent(){
  const button=$('#markAllPresentBtn');if(!confirm('לסמן כנוכחים את כל העובדים המשובצים שטרם עודכנו היום?'))return;setBusy(button,true,'מעדכן…');
  try{const result=await apiFetch('/api/attendance',{method:'POST',body:{action:'mark_all_present',date:state.dailyDate}});invalidateDailyCache();await loadDailyOperations(state.dailyDate,{force:true});showToast(`${result.count||0} עובדים סומנו כנוכחים`,'success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}
}
async function handleDailyClick(event){
  const retry=event.target.closest('[data-retry-daily]');if(retry)return loadDailyOperations(state.dailyDate,{force:true});
  if(event.target.closest('[data-daily-open-schedule]')){state.weekStart=startOfWeek(parseDateValue(state.dailyDate));return switchTab('schedule');}
  const button=event.target.closest('[data-daily-action]');if(!button)return;const action=button.dataset.dailyAction,shift=state.dailyShifts.find((row)=>row.id===button.dataset.shiftId),operation=state.dailyOperations.find((row)=>row.id===button.dataset.id);
  if(action==='attendance'&&shift)return openDailyAttendanceDialog(shift,null,'daily');
  if(action==='suggestions')return loadDailySuggestions(button.dataset.id);
  if(action==='reopen'||action==='resolve'||action==='delete-operation'){
    if(action==='resolve'&&!confirm('לסגור את האירוע ללא שיבוץ מחליף?'))return;if(action==='delete-operation'&&!confirm('למחוק את הדיווח התפעולי?'))return;
    const apiAction=action==='resolve'?'resolve_without_replacement':action==='delete-operation'?'delete':'reopen';setBusy(button,true);
    try{await apiFetch('/api/daily-operations',{method:'POST',body:{action:apiAction,id:button.dataset.id}});invalidateDailyCache();await loadDailyOperations(state.dailyDate,{force:true});showToast(action==='reopen'?'האירוע נפתח מחדש':action==='resolve'?'האירוע נסגר':'הדיווח נמחק','success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}
  }
}
async function handleDailySuggestionClick(event){
  const retry=event.target.closest('[data-daily-retry-suggestions]');
  if(retry&&state.dailySuggestionsContext?.id)return loadDailySuggestions(state.dailySuggestionsContext.id);
  const button=event.target.closest('[data-daily-suggestion="assign"]');
  if(!button||!state.dailySuggestionsContext)return;
  const recommended=button.dataset.recommended==='true';
  if(!recommended){
    const score=Number(button.dataset.score||0);
    const candidate=(state.dailySuggestionsContext.candidates||[]).find((item)=>item.employee_id===button.dataset.employeeId);
    const name=candidate?.full_name||'העובד/ת';
    if(!confirm(`${name} אינה אפשרות מומלצת (ציון ${score}/100).\n\nזו אפשרות חריגה בלבד, מתחת לסף ההמלצה. להמשיך בכל זאת?`))return;
  }
  setBusy(button,true,'משבץ…');
  try{
    await apiFetch('/api/daily-operations',{method:'POST',body:{action:'assign',id:state.dailySuggestionsContext.id,employee_id:button.dataset.employeeId,replacement_type:button.dataset.replacementType,source_shift_id:button.dataset.sourceShiftId||null},timeout:8000});
    $('#dailySuggestionsDialog').close();invalidateDailyCache();await loadDailyOperations(state.dailyDate,{force:true});
    showToast(button.dataset.replacementType==='transfer'?'המעבר נשמר בתפעול היומי':'הכיסוי נשמר בתפעול היומי','success');
  }catch(error){showToast(error.message,'error');}
  finally{setBusy(button,false);}
}

async function loadSelfAttendance(date=state.attendanceDate,{force=false}={}){
  const target=String(date||dateISO(new Date())),today=dateISO(new Date());
  if(target>today){state.attendanceDate=today;$('#attendanceDate').value=today;showToast('לא ניתן לדווח נוכחות על יום עתידי','error');return loadSelfAttendance(today,{force});}
  state.attendanceDate=target;$('#attendanceDate').max=today;$('#attendanceDate').value=target;
  if(!force&&state.attendanceShiftsDate===target){renderAttendance();return;}
  $('#attendanceList').innerHTML='<div class="schedule-loading"><span></span><span></span><span></span><p>טוען את השיבוץ שלך…</p></div>';
  try{const data=await apiFetch(`/api/attendance?date=${encodeURIComponent(target)}`);state.attendanceShifts=data.shifts||[];state.attendance=data.attendance||[];state.attendanceShiftsDate=target;renderAttendance();}
  catch(error){$('#attendanceList').innerHTML=`<div class="empty-state error-state"><strong>לא ניתן לטעון נוכחות</strong><span>${escapeHtml(error.message)}</span><button type="button" class="ghost-btn" data-action="retry-self-attendance">ניסיון נוסף</button></div>`;}
}
function renderAttendance(){
  const fallback=state.shifts.filter((shift)=>shift.shift_date===state.attendanceDate&&shift.employee_id===state.profile?.id);
  const shifts=state.attendanceShiftsDate===state.attendanceDate?state.attendanceShifts:fallback;
  $('#attendanceDate').max=dateISO(new Date());
  $('#attendanceList').innerHTML=shifts.length?`<div class="attendance-self-intro"><span>✓</span><div><strong>הדיווח האישי שלך</strong><small>ניתן לעדכן את היום או ימים קודמים בלבד. השעות נמשכות אוטומטית מהשיבוץ.</small></div></div>${shifts.map((shift)=>{const row=state.attendance.find((attendance)=>attendance.shift_id===shift.id);const actual=row&&(row.actual_start||row.actual_end)?timeHtml(row.actual_start,row.actual_end):'<span>לפי השיבוץ</span>';return `<article class="attendance-card attendance-self-card" data-shift-id="${shift.id}"><div class="card-heading"><div><h3>${escapeHtml(state.profile?.full_name||employeeById(shift.employee_id)?.full_name||'')}</h3><p class="muted">${escapeHtml(classById(shift.class_id)?.name||'')} · תוכנן ${timeHtml(shift.start_time,shift.end_time)}</p></div>${dailyAttendanceStatusHtml(row)}</div><div class="meta-grid"><div class="meta-item"><small>מצב נוכחי</small><strong>${escapeHtml(ATTENDANCE_LABELS[row?.status||'scheduled'])}</strong></div><div class="meta-item"><small>שעות בפועל</small>${actual}</div>${row?.note?`<div class="meta-item full-field"><small>הערה / סיבה</small><strong>${escapeHtml(row.note)}</strong></div>`:''}</div><button class="primary-btn full-width" data-action="edit-self-attendance">${row&&row.status!=='scheduled'?'עדכון הדיווח':'דיווח נוכחות'}</button></article>`;}).join('')}`:`<div class="empty-state"><strong>אין לך שיבוץ בתאריך ${formatDate(state.attendanceDate)}</strong><span>נוכחות ניתנת לדיווח רק ביום שבו קיים לך שיבוץ.</span></div>`;
}
async function handleAttendanceClick(event){
  const retry=event.target.closest('[data-action="retry-self-attendance"]');if(retry)return loadSelfAttendance(state.attendanceDate,{force:true});
  const button=event.target.closest('[data-action="edit-self-attendance"]');if(!button)return;const card=button.closest('[data-shift-id]');const shift=state.attendanceShifts.find((row)=>row.id===card.dataset.shiftId)||state.shifts.find((row)=>row.id===card.dataset.shiftId);if(!shift)return;const row=state.attendance.find((item)=>item.shift_id===shift.id);openDailyAttendanceDialog(shift,row,'self');
}

function selectedCheckboxValues(container, name) { return $$(`input[name="${name}"]:checked`, container).map((input) => input.value); }
function localDateTimeValue(date=new Date()){const d=new Date(date.getTime()-date.getTimezoneOffset()*60000);return d.toISOString().slice(0,16);}
function openAnnouncementDialog(){const form=$('#announcementForm');form.reset();$('input[name="audience_type"][value="all"]',form).checked=true;$('input[name="announcement_type"][value="info"]',form).checked=true;form.elements.published_at.value=localDateTimeValue();form.elements.requires_acknowledgement.checked=true;$('#announcementEmployeesField').innerHTML=employeePickerHtml('announcement_employee_ids');updateAnnouncementAudience();$('#announcementDialog').showModal();}
function updateAnnouncementAudience(){const type=$('#announcementForm input[name="audience_type"]:checked')?.value||'all';$('#announcementClassField').classList.toggle('hidden',type!=='class');$('#announcementEmployeesField').classList.toggle('hidden',type!=='employees');}
function audienceText(item,kind='announcement'){const type=kind==='task'?item.target_type:item.audience_type;const id=kind==='task'?item.target_id:item.class_id;if(type==='all')return 'כל המעון';if(type==='class')return `כיתת ${classById(id)?.name||''}`;if(type==='employees'){const count=kind==='task'?state.taskAssignees.filter((row)=>row.task_id===item.id).length:state.announcementRecipients.filter((row)=>row.announcement_id===item.id).length;return `${count} עובדים נבחרים`;}return 'עובד נבחר';}
function canManageCreated(item){return isManager()||item.created_by===state.profile.id;}
function handleAnnouncementViewClick(event){const button=event.target.closest('[data-value]');if(!button)return;state.announcementViewFilter=button.dataset.value;syncFilterChips('#announcementViewChips',state.announcementViewFilter);renderAnnouncements();}
function renderAnnouncements(){
  syncFilterChips('#announcementViewChips',state.announcementViewFilter);
  const rows=[...state.announcements].sort((a,b)=>Number(Boolean(b.is_pinned))-Number(Boolean(a.is_pinned))||new Date(b.published_at)-new Date(a.published_at)).filter((announcement)=>{const read=state.announcementReads.some((row)=>row.announcement_id===announcement.id&&row.employee_id===state.profile.id);if(state.announcementViewFilter==='pinned')return announcement.is_pinned;if(state.announcementViewFilter==='unread')return announcement.requires_acknowledgement!==false&&!read;return true;});
  $('#announcementsList').innerHTML=rows.length?rows.map((announcement)=>{const read=state.announcementReads.some((row)=>row.announcement_id===announcement.id&&row.employee_id===state.profile.id);const readCount=state.announcementReads.filter((row)=>row.announcement_id===announcement.id).length;const creator=employeeById(announcement.created_by);const needsAck=announcement.requires_acknowledgement!==false;return `<article class="announcement-card ${announcement.announcement_type} ${announcement.is_pinned?'is-pinned':''}">${announcement.is_pinned?'<div class="pinned-ribbon">📌 נעוצה</div>':''}<div class="card-heading"><div><h3>${escapeHtml(announcement.title)}${needsAck&&!read?'<span class="unread-dot"></span>':''}</h3><p class="muted">${formatDate(announcement.published_at,{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})} · ${escapeHtml(creator?.full_name||'')}</p></div><span class="status-chip ${announcement.announcement_type==='urgent'?'error':announcement.announcement_type==='important'?'warn':'ok'}">${announcement.announcement_type==='urgent'?'דחוף':announcement.announcement_type==='important'?'חשוב':'מידע'}</span></div><span class="audience-label">◉ ${escapeHtml(audienceText(announcement))}</span><p class="announcement-body">${escapeHtml(announcement.body).replaceAll('\n','<br>')}</p><div class="card-actions">${needsAck?(!read?`<button class="primary-btn" data-action="read" data-id="${announcement.id}">קראתי</button>`:'<span class="status-chip ok">נקרא ✓</span>'):'<span class="status-chip neutral">ללא אישור קריאה</span>'}${canManageCreated(announcement)?`<button class="ghost-btn" data-action="${announcement.is_pinned?'unpin':'pin'}" data-id="${announcement.id}">${announcement.is_pinned?'ביטול נעיצה':'נעיצה'}</button>${needsAck?`<button class="ghost-btn" data-action="announcement_tracking" data-id="${announcement.id}">נקרא על ידי ${readCount}</button>`:''}<button class="danger-btn" data-action="delete" data-id="${announcement.id}">הסרה</button>`:''}</div></article>`;}).join(''):'<div class="empty-state">אין הודעות לפי הסינון שנבחר.</div>';
}
async function saveAnnouncement(event){event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[value="default"]'),data=formObject(form);data.audience_type=form.querySelector('input[name="audience_type"]:checked')?.value||'all';data.announcement_type=form.querySelector('input[name="announcement_type"]:checked')?.value||'info';data.employee_ids=selectedCheckboxValues(form,'announcement_employee_ids');data.published_at=toIsoDateTime(data.published_at)||new Date().toISOString();data.expires_at=toIsoDateTime(data.expires_at);data.is_pinned=form.elements.is_pinned.checked;data.requires_acknowledgement=form.elements.requires_acknowledgement.checked;setBusy(button,true);try{await apiFetch('/api/announcements',{method:'POST',body:data});$('#announcementDialog').close();await refreshAll();showToast('ההודעה פורסמה','success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}}
async function handleAnnouncementClick(event){const button=event.target.closest('[data-action]');if(!button)return;const action=button.dataset.action;if(action==='announcement_tracking'){const announcement=state.announcements.find((row)=>row.id===button.dataset.id);const recipientIds=announcement?.audience_type==='employees'?state.announcementRecipients.filter((row)=>row.announcement_id===announcement.id).map((row)=>row.employee_id):state.employees.filter((employee)=>employee.active&&(announcement?.audience_type==='all'||employee.primary_class_id===announcement?.class_id)).map((employee)=>employee.id);const readIds=new Set(state.announcementReads.filter((row)=>row.announcement_id===announcement.id).map((row)=>row.employee_id));$('#taskTrackingTitle').textContent=`קריאת הודעה: ${announcement?.title||''}`;$('#taskTrackingSummary').textContent=`${readIds.size} מתוך ${recipientIds.length} קראו`;$('#taskTrackingList').innerHTML=recipientIds.map((id)=>{const employee=employeeById(id);return `<article class="tracking-row ${readIds.has(id)?'done':'pending'}"><span class="employee-avatar small">${escapeHtml(initials(employee?.full_name))}</span><div><strong>${escapeHtml(employee?.full_name||'')}</strong><small>${readIds.has(id)?'קרא/ה את ההודעה':'טרם נקראה'}</small></div><b>${readIds.has(id)?'✓':'…'}</b></article>`;}).join('');return $('#taskTrackingDialog').showModal();}try{if(action==='delete'&&!confirm('להסיר את ההודעה?'))return;if(['pin','unpin'].includes(action)){await apiFetch('/api/announcements',{method:'PATCH',body:{id:button.dataset.id,is_pinned:action==='pin'}});}else{await apiFetch('/api/announcements',{method:action==='delete'?'DELETE':'POST',body:{action,id:button.dataset.id}});}await refreshAll();}catch(error){showToast(error.message,'error');}}

function openTaskDialog(){const form=$('#taskForm');form.reset();$('input[name="target_type"][value="all"]',form).checked=true;$('input[name="priority"][value="normal"]',form).checked=true;form.elements.valid_from.value=dateISO(new Date());$('#taskEmployeesField').innerHTML=employeePickerHtml('task_employee_ids');updateTaskAudience();$('#taskDialog').showModal();}
function updateTaskAudience(){const type=$('#taskForm input[name="target_type"]:checked')?.value||'all';$('#taskClassField').classList.toggle('hidden',type!=='class');$('#taskEmployeesField').classList.toggle('hidden',type!=='employees');}
function handleTaskViewClick(event){const button=event.target.closest('[data-value]');if(!button)return;state.taskViewFilter=button.dataset.value;syncFilterChips('#taskViewChips',state.taskViewFilter);renderTasks();}
function openTaskTracking(task){const assignments=state.taskAssignees.filter((row)=>row.task_id===task.id);const done=assignments.filter((row)=>row.status==='done').length;$('#taskTrackingTitle').textContent=task.title;$('#taskTrackingSummary').textContent=`${done} מתוך ${assignments.length} עובדים השלימו`;$('#taskTrackingList').innerHTML=assignments.sort((a,b)=>(a.status==='done'?1:0)-(b.status==='done'?1:0)).map((assignment)=>{const employee=employeeById(assignment.employee_id);return `<article class="tracking-row ${assignment.status==='done'?'done':'pending'}"><span class="employee-avatar small">${escapeHtml(initials(employee?.full_name))}</span><div><strong>${escapeHtml(employee?.full_name||'')}</strong><small>${assignment.status==='done'?`בוצע${assignment.completed_at?` · ${formatDate(assignment.completed_at,{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})}`:''}`:'טרם בוצע'}</small></div><b>${assignment.status==='done'?'✓':'…'}</b></article>`;}).join('')||'<div class="empty-state">לא נמצאו עובדים משויכים.</div>';$('#taskTrackingDialog').showModal();}
function renderTasks(){
  syncFilterChips('#taskViewChips',state.taskViewFilter);const rows=[...state.tasks].filter((task)=>task.active).sort((a,b)=>Number(Boolean(b.is_pinned))-Number(Boolean(a.is_pinned))||new Date(b.created_at)-new Date(a.created_at)).filter((task)=>{const assignments=state.taskAssignees.filter((row)=>row.task_id===task.id),mine=assignments.find((row)=>row.employee_id===state.profile.id),allDone=assignments.length>0&&assignments.every((row)=>row.status==='done');if(state.taskViewFilter==='pinned')return task.is_pinned;if(state.taskViewFilter==='done')return mine?mine.status==='done':allDone;if(state.taskViewFilter==='open')return mine?mine.status!=='done':!allDone;return true;});
  $('#tasksList').innerHTML=rows.length?rows.map((task)=>{const assignments=state.taskAssignees.filter((assignment)=>assignment.task_id===task.id),mine=assignments.find((assignment)=>assignment.employee_id===state.profile.id),done=assignments.filter((assignment)=>assignment.status==='done').length,percent=assignments.length?Math.round(done/assignments.length*100):0,creator=employeeById(task.created_by);return `<article class="task-card priority-${task.priority} ${task.is_pinned?'is-pinned':''}">${task.is_pinned?'<div class="pinned-ribbon">📌 נעוצה</div>':''}<div class="card-heading"><div><h3>${escapeHtml(task.title)}</h3><p class="muted">נוצרה על ידי ${escapeHtml(creator?.full_name||'')}${task.due_at?` · יעד ${formatDate(task.due_at,{day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})}`:''}</p></div><span class="status-chip ${task.priority==='urgent'?'error':task.priority==='important'?'warn':'ok'}">${PRIORITY_LABELS[task.priority]}</span></div><span class="audience-label">☑ ${escapeHtml(audienceText(task,'task'))}</span><p>${escapeHtml(task.description||'ללא פירוט')}</p><div class="task-progress-summary"><div><strong>${done}/${assignments.length}</strong><span>השלימו</span></div><div class="progress-track"><span style="width:${percent}%"></span></div><b>${percent}%</b></div><div class="card-actions">${mine?`<button class="${mine.status==='done'?'ghost-btn':'primary-btn'}" data-action="${mine.status==='done'?'reopen':'complete'}" data-id="${task.id}">${mine.status==='done'?'פתיחה מחדש':'סימון כבוצע'}</button>`:''}${canManageCreated(task)?`<button class="ghost-btn" data-action="task_tracking" data-id="${task.id}">מעקב ביצוע</button><button class="ghost-btn" data-action="${task.is_pinned?'unpin':'pin'}" data-id="${task.id}">${task.is_pinned?'ביטול נעיצה':'נעיצה'}</button><button class="danger-btn" data-action="delete" data-id="${task.id}">הסרה</button>`:''}</div></article>`;}).join(''):'<div class="empty-state">אין משימות לפי הסינון שנבחר.</div>';
}
async function saveTask(event){event.preventDefault();const form=event.currentTarget,button=form.querySelector('button[value="default"]'),data=formObject(form);data.target_type=form.querySelector('input[name="target_type"]:checked')?.value||'all';data.priority=form.querySelector('input[name="priority"]:checked')?.value||'normal';data.employee_ids=selectedCheckboxValues(form,'task_employee_ids');data.due_at=toIsoDateTime(data.due_at);data.is_pinned=form.elements.is_pinned.checked;setBusy(button,true);try{await apiFetch('/api/tasks',{method:'POST',body:data});$('#taskDialog').close();await refreshAll();showToast('המשימה נוצרה','success');}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}}
async function handleTaskClick(event){const button=event.target.closest('[data-action]');if(!button)return;const action=button.dataset.action,task=state.tasks.find((row)=>row.id===button.dataset.id);if(action==='task_tracking'&&task)return openTaskTracking(task);if(action==='delete'&&!confirm('להסיר את המשימה?'))return;setBusy(button,true,action==='complete'?'מסמן…':'מעדכן…');try{if(['pin','unpin'].includes(action))await apiFetch('/api/tasks',{method:'PATCH',body:{id:button.dataset.id,is_pinned:action==='pin'}});else await apiFetch('/api/tasks',{method:action==='delete'?'DELETE':'POST',body:{action,id:button.dataset.id}});if(['complete','reopen'].includes(action)){const assignment=state.taskAssignees.find((row)=>row.task_id===button.dataset.id&&row.employee_id===state.profile.id);if(assignment){assignment.status=action==='complete'?'done':'pending';assignment.completed_at=action==='complete'?new Date().toISOString():null;}renderTasks();renderNavBadges();renderDashboard();}await refreshAll();}catch(error){showToast(error.message,'error');}finally{setBusy(button,false);}}

async function setCalendarMonth(date, { force = false } = {}) {
  const target = monthStart(date); const key = monthParam(target); const requestId = ++state.calendarRequestId;
  state.calendarMonth = target;
  const cached = state.calendarCache.get(key);
  let request = null;
  if (cached) { state.calendarEvents = cached.events; renderCalendar(); }
  $('#calendarMonthLabel').textContent = `${formatDate(target, { month: 'long', year: 'numeric' })}${cached ? '' : ' · טוען…'}`;
  try {
    request = !force ? state.calendarInflight.get(key) : null;
    if (!request) { request = apiFetch(`/api/calendar?month=${key}`, { timeout: 8000 }); state.calendarInflight.set(key, request); }
    const result = await request;
    state.calendarCache.set(key, { events: result.events || [], fetchedAt: Date.now() });
    if (requestId === state.calendarRequestId && key === monthParam(state.calendarMonth)) { state.calendarEvents = result.events || []; renderCalendar(); }
    prefetchCalendarMonths();
  } catch (error) { if (!cached) showToast(error.message, 'error'); }
  finally { if (state.calendarInflight.get(key) === request) state.calendarInflight.delete(key); }
}
function changeCalendarMonth(delta) { return setCalendarMonth(addMonths(state.calendarMonth, delta)); }
function prefetchCalendarMonths() {
  if(state.activeTab!=='calendar'||document.hidden||navigator.connection?.saveData)return;
  const months = [addMonths(state.calendarMonth, -1), addMonths(state.calendarMonth, 1)];
  const run = () => months.forEach((date) => {
    const key = monthParam(date);
    if (state.calendarCache.has(key) || state.calendarInflight.has(key)) return;
    let request;
    request = apiFetch(`/api/calendar?month=${key}`, { timeout: 8000 })
      .then((result) => state.calendarCache.set(key, { events: result.events || [], fetchedAt: Date.now() }))
      .finally(() => { if (state.calendarInflight.get(key) === request) state.calendarInflight.delete(key); });
    state.calendarInflight.set(key, request);
  });
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 1200 }); else setTimeout(run, 180);
}
function calendarCells() { const first = monthStart(state.calendarMonth); const gridStart = addDays(first, -first.getDay()); return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index)); }
function calendarEventIcon(event){return EVENT_ICONS[event?.event_type]||EVENT_ICONS.other;}
function calendarEventLabel(event){return EVENT_LABELS[event?.event_type]||(event?.source==='approved_leave'?'חופשה מאושרת':'אירוע');}
function renderCalendar() {
  $('#calendarMonthLabel').textContent = formatDate(state.calendarMonth, { month: 'long', year: 'numeric' });
  const weekdays = DAY_NAMES.map((name) => `<div class="calendar-weekday">${name}</div>`).join(''); const today=dateISO(new Date());
  const cells=calendarCells().map((date)=>{const iso=dateISO(date),events=state.calendarEvents.filter((event)=>event.event_date===iso),outside=date.getMonth()!==state.calendarMonth.getMonth();const shown=events.slice(0,3).map((event)=>`<button class="calendar-event ${event.event_type||'other'}" data-event-id="${event.id}" title="${escapeHtml(event.title||calendarEventLabel(event))}"><span>${calendarEventIcon(event)}</span><b>${escapeHtml(event.title||calendarEventLabel(event))}</b>${event.start_time?`<small>${trimTime(event.start_time)}</small>`:''}</button>`).join('');return `<div class="calendar-day ${outside?'outside':''} ${iso===today?'today':''} ${events.length?'has-events':''} ${canCreateContent()?'selectable':''}" data-calendar-date="${iso}" ${canCreateContent()?'role="button" tabindex="0" aria-label="יצירת אירוע בתאריך '+escapeHtml(formatDate(iso))+'"':''}><div class="calendar-day-number"><span>${date.getDate()}</span><span class="calendar-day-tools">${events.length?`<small>${events.length}</small>`:''}${canCreateContent()?'<i aria-hidden="true">＋</i>':''}</span></div><div class="calendar-events">${shown}${events.length>3?`<span class="calendar-more">ועוד ${events.length-3}</span>`:''}</div></div>`;}).join('');
  const upcoming=[...state.calendarEvents].sort((a,b)=>`${a.event_date}-${a.start_time||''}`.localeCompare(`${b.event_date}-${b.start_time||''}`)).slice(0,8);
  const agenda=upcoming.length?`<section class="calendar-agenda"><div class="calendar-agenda-heading"><strong>אירועי החודש</strong><span>${state.calendarEvents.length} אירועים</span></div>${upcoming.map((event)=>`<button data-event-id="${event.id}" class="agenda-event ${event.event_type||'other'}"><span>${calendarEventIcon(event)}</span><div><strong>${escapeHtml(event.title||calendarEventLabel(event))}</strong><small>${formatDate(event.event_date,{weekday:'short',day:'numeric',month:'numeric'})}${event.start_time?` · ${trimTime(event.start_time)}`:''}</small></div></button>`).join('')}</section>`:'<section class="calendar-agenda empty">אין אירועים בחודש זה.</section>';
  $('#calendarGrid').innerHTML=`<div class="calendar-weekdays">${weekdays}</div><div class="calendar-grid">${cells}</div>${agenda}`;
}
function syncCalendarVisibility(){const form=$('#calendarForm');const visible=form.elements.visibility.value==='class';$('#calendarClassField').classList.toggle('hidden',!visible);form.elements.class_id.required=visible;}
function openCalendarDialog(event = {}) { const form = $('#calendarForm'); form.reset(); form.elements.event_date.value = event.event_date || dateISO(new Date()); form.elements.visibility.value = event.visibility || 'all'; const type=event.event_type||'meeting'; const radio=form.querySelector(`input[name="event_type"][value="${type}"]`); if(radio)radio.checked=true; syncCalendarVisibility(); $('#calendarDialog').showModal(); }
function openCalendarEvent(event) {
  $('#calendarEventTitle').textContent = event.title;
  $('#calendarEventDetails').innerHTML = `<div class="event-hero"><strong>${calendarEventIcon(event)} ${escapeHtml(calendarEventLabel(event))}</strong><p>${formatDate(event.event_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${event.start_time ? ` · ${timeHtml(event.start_time, event.end_time)}` : ''}</p></div><div class="event-detail-row"><strong>נראות</strong><span>${event.source === 'approved_leave' ? 'חופשה מאושרת ממערכת הבקשות' : event.visibility === 'all' ? 'כל העובדים' : event.visibility === 'managers' ? 'לינור ואילנית בלבד' : `כיתת ${classById(event.class_id)?.name || ''}`}</span></div>${event.description ? `<div class="event-detail-row"><strong>פירוט</strong><span>${escapeHtml(event.description).replaceAll('\n', '<br>')}</span></div>` : ''}`;
  const canManage = !event.read_only && (isManager() || event.created_by === state.profile.id);
  $('#calendarEventActions').innerHTML = canManage ? `<button class="danger-btn" data-action="delete-event" data-id="${event.id}">מחיקת אירוע</button>` : '<button type="button" class="ghost-btn close-dialog-inline">סגירה</button>';
  $('#calendarEventDialog').showModal();
}
async function saveCalendarEvent(event) { event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('button[value="default"]'); const data = formObject(form); setBusy(button, true); try { await apiFetch('/api/calendar', { method: 'POST', body: data }); $('#calendarDialog').close(); await setCalendarMonth(state.calendarMonth); showToast('האירוע נשמר', 'success'); } catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); } }
function handleCalendarClick(event) {
  const eventButton = event.target.closest('[data-event-id]');
  if (eventButton) {
    const item = state.calendarEvents.find((calendarEvent) => calendarEvent.id === eventButton.dataset.eventId);
    if (item) openCalendarEvent(item);
    return;
  }
  const day = event.target.closest('[data-calendar-date]');
  if (day && canCreateContent()) openCalendarDialog({ event_date: day.dataset.calendarDate });
}
function handleCalendarKeydown(event) {
  if (!['Enter', ' '].includes(event.key)) return;
  const day = event.target.closest('[data-calendar-date]');
  if (!day || !canCreateContent()) return;
  event.preventDefault();
  openCalendarDialog({ event_date: day.dataset.calendarDate });
}
async function handleCalendarEventAction(event) { const button = event.target.closest('[data-action],.close-dialog-inline'); if (!button) return; if (button.classList.contains('close-dialog-inline')) return $('#calendarEventDialog').close(); if (button.dataset.action === 'delete-event') { if (!confirm('למחוק את האירוע?')) return; try { await apiFetch('/api/calendar', { method: 'DELETE', body: { id: button.dataset.id } }); $('#calendarEventDialog').close(); await setCalendarMonth(state.calendarMonth); showToast('האירוע נמחק', 'success'); } catch (error) { showToast(error.message, 'error'); } } }

async function showSuggestions(date, classId, shift = null) {
  const start = trimTime(shift?.start_time) || trimTime(state.settings.opening_time) || '07:30';
  const end = trimTime(shift?.end_time) || closingTimeForDate(date);
  const dayRows = state.shifts.filter((row) => row.shift_date === date && row.class_id === classId);
  const role = shift?.shift_role || (!dayRows.some((row) => ['teacher', 'lead'].includes(row.shift_role)) ? 'teacher' : 'staff');
  const original = shift ? employeeById(shift.employee_id) : null;
  state.suggestionsContext = { date, classId, start, end, role, shiftId: shift?.id || null, originalName: original?.full_name || '', originalNote: shift?.public_note || '' };
  $('#suggestionsList').innerHTML = `<div class="empty-state">בודק זמינות, כיתות, שעות, תקינה והעברות בטוחות ל-${start}–${end}…</div>`;
  $('#suggestionsDialog').showModal();
  try {
    const result = await fetchMatchingCandidates({ date, classId, start, end, role, shiftId:shift?.id || null }, { timeout:10000 });
    const contextHtml = `<section class="suggestions-context"><div><strong>${escapeHtml(classById(classId)?.name || 'כיתה')} · ${escapeHtml(formatDate(date))}</strong><small>${timeHtml(result.context?.start_time || start, result.context?.end_time || end)} · ${escapeHtml(SHIFT_ROLE_LABELS[result.context?.shift_role || role] || '')}</small></div><div><b>${result.summary?.recommended || 0}</b><span>מומלצים</span></div><div><b>${result.summary?.transfers || 0}</b><span>העברות בטוחות</span></div></section>`;
    const rejectedHtml = rejectedReasonsHtml(result.rejected || []);
    $('#suggestionsList').innerHTML = result.candidates.length
      ? `${contextHtml}<div class="suggestions-grid">${result.candidates.map((candidate) => suggestionCandidateCard(candidate, { shift:Boolean(shift), actionLabel:'שיבוץ העובד' })).join('')}</div>${rejectedHtml}`
      : `${contextHtml}<div class="empty-state">לא נמצא עובד שעובר את בדיקות הזמינות והתקינה לטווח הזה. פתחו את ההסבר כדי לראות מה חסם כל עובד.</div>${rejectedHtml}`;
  } catch (error) { $('#suggestionsList').innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`; }
}
async function handleSuggestionClick(event) {
  const button = event.target.closest('[data-action="use-suggestion"]'); if (!button) return;
  const context = state.suggestionsContext; const wasPublished = isPublishedWeekDate(context.date);
  setBusy(button, true, 'שומר…');
  try {
    const replacementNote = [context.originalNote, context.originalName ? `מחליף/ה במקום ${context.originalName}` : 'שובץ כמחליף/ה'].filter(Boolean).join(' · ');
    await apiFetch('/api/shifts', { method:'POST', body:{ action:'apply_suggestion', target_shift_id:context.shiftId || null, candidate_id:button.dataset.id, candidate_type:button.dataset.candidateType || 'direct', source_shift_id:button.dataset.sourceShift || null, shift_date:context.date, class_id:context.classId, start_time:context.start, end_time:context.end, shift_role:button.dataset.role, public_note:context.shiftId ? replacementNote : 'שובץ כהחלפה' } });
    $('#suggestionsDialog').close(); state.shiftSuggestionCache.clear(); await refreshScheduleWeek({ force:true });
    showToast(button.dataset.candidateType === 'transfer' ? 'בוצעה העברה בטוחה בין הכיתות' : (context.shiftId ? 'העובד הוחלף בטיוטה' : 'העובד שובץ בטיוטה'), 'success');
    if (wasPublished) showPostPublishChangePrompt({ title:'שינוי בוצע בשבוע שכבר פורסם', message:'השינוי נשמר בטיוטה. יש לפרסם אותו כדי שהצוות יראה את השינוי.' });
  } catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}

function minuteText(total) {
  const safe = Math.max(0, Number(total) || 0);
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
function renderSettingsPreview() {
  const form = $('#settingsForm'); if (!form || !$('#settingsPreview')) return;
  const opening = trimTime(form.elements.opening_time.value) || '07:30';
  const morningEnd = trimTime(form.elements.morning_end_time.value) || '08:15';
  const closing = trimTime(form.elements.closing_time.value) || '15:30';
  const fridayClosing = trimTime(form.elements.friday_closing_time.value) || '12:00';
  const morningRequired=Number(form.elements.morning_required_staff.value||0);
  const required = Number(form.elements.required_staff.value || 0); const closingRequired = Number(form.elements.closing_required_staff.value || 0);
  const windowMinutes = Number(form.elements.closing_window_minutes.value || 0); const slot = Number(form.elements.validation_slot_minutes.value || 30);
  const requireLeader = form.elements.require_leader.checked;
  const closingStart = minuteText(timeToMinutes(closing) - windowMinutes); const fridayClosingStart=minuteText(timeToMinutes(fridayClosing)-windowMinutes);
  const invalid = timeToMinutes(morningEnd)<=timeToMinutes(opening) || timeToMinutes(morningEnd)>=timeToMinutes(closing) || timeToMinutes(closing) <= timeToMinutes(opening) || timeToMinutes(fridayClosing)<=timeToMinutes(opening) || timeToMinutes(fridayClosing)>720 || morningRequired<1 || required < 1 || closingRequired < 1 || windowMinutes < 0 || windowMinutes > 180;
  if (invalid) { $('#settingsPreview').innerHTML = '<div class="notice error"><strong>לא ניתן לשמור עדיין.</strong><br />בדקו ששעות הבוקר, היום והסגירה מסודרות בסדר נכון ושכל ערכי התקינה גדולים מאפס.</div>'; return; }
  const previous = state.settings;
  state.settings = { ...state.settings, opening_time: opening, morning_end_time:morningEnd, morning_required_staff:morningRequired, closing_time: closing, friday_closing_time:fridayClosing, required_staff: required, closing_required_staff: closingRequired, closing_window_minutes: windowMinutes, validation_slot_minutes: slot, require_leader:requireLeader };
  const impact = validateScheduleClient(); state.settings = previous;
  $('#settingsPreview').innerHTML = `<div class="standards-preview-title"><span>סיכום לפני שמירה</span><strong>${morningRequired} בבוקר · ${required} ביום · ${closingRequired} בסגירה${requireLeader?' · אחראי/ת כיתה חובה':''}</strong></div><div class="standards-live-summary four-zones"><article><small>בוקר</small><strong>${opening}–${morningEnd}</strong><span>${morningRequired} עובדים בכל כיתה</span></article><article><small>יום</small><strong>${morningEnd}–${windowMinutes?closingStart:closing}</strong><span>${required} עובדים בכל כיתה</span></article><article><small>סגירה</small><strong>${windowMinutes?`${closingStart}–${closing}`:'ללא חלון נפרד'}</strong><span>${closingRequired} עובדים</span></article><article><small>יום שישי</small><strong>${opening}–${fridayClosing}</strong><span>${windowMinutes?`סגירה מ־${fridayClosingStart}`:'אותו תקן לאורך היום'}</span></article></div><div class="standards-impact ${impact.errors.length ? 'has-errors' : 'is-ok'}"><strong>${impact.errors.length}</strong><span>${impact.errors.length===1?'שגיאה בשבוע המוצג':'שגיאות בשבוע המוצג'}</span><small>${impact.warnings.length} התראות נוספות · השינוי יחול לאחר לחיצה על שמירה</small></div>`;
}
function handleSettingsStepper(event) {
  const button = event.target.closest('[data-step-field]'); if (!button) return;
  event.preventDefault(); const input = $('#settingsForm').elements[button.dataset.stepField]; if (!input) return;
  const min = Number(input.min || 1); const max = Number(input.max || 10); const next = Math.max(min, Math.min(max, Number(input.value || min) + Number(button.dataset.step || 0)));
  input.value = String(next); input.dispatchEvent(new Event('input', { bubbles:true }));
}
function applyStandardsPreset(required, closingRequired, windowMinutes, morningRequired=4) {
  const form = $('#settingsForm');
  form.elements.opening_time.value = '07:30'; form.elements.morning_end_time.value='08:15'; form.elements.closing_time.value = '15:30'; form.elements.friday_closing_time.value='12:00';
  form.elements.morning_required_staff.value=String(morningRequired); form.elements.required_staff.value = String(required); form.elements.closing_required_staff.value = String(closingRequired);
  form.elements.closing_window_minutes.value = String(windowMinutes ?? 30); form.elements.validation_slot_minutes.value = '30'; form.elements.require_leader.checked=true;
  renderSettingsPreview();
}
function applyDefaultStandards() { applyStandardsPreset(4, 3, 30, 4); }
function openSettings() {
  const form = $('#settingsForm');
  for (const name of ['opening_time','morning_end_time','closing_time','friday_closing_time']) form.elements[name].value = trimTime(state.settings[name]) || (name==='friday_closing_time'?'12:00':name==='morning_end_time'?'08:15':'');
  form.elements.friday_closing_time.value = '12:00';
  for (const name of ['morning_required_staff','required_staff', 'closing_required_staff', 'closing_window_minutes', 'validation_slot_minutes']) form.elements[name].value = state.settings[name] ?? (name==='morning_required_staff'?state.settings.required_staff:30);
  form.elements.require_leader.checked=state.settings.require_leader!==false;
  renderSettingsPreview(); $('#settingsDialog').showModal();
}
async function saveSettings(event) {
  event.preventDefault();
  const form = event.currentTarget; const button = form.querySelector('button[value="default"]'); const data = formObject(form);
  for (const name of ['morning_required_staff','required_staff', 'closing_required_staff', 'closing_window_minutes', 'validation_slot_minutes']) data[name] = Number(data[name]);
  data.require_leader=form.elements.require_leader.checked;
  setBusy(button, true, 'שומר תקינה…');
  try { const result=await apiFetch('/api/settings', { method: 'PATCH', body: data }); state.settings = { ...state.settings, ...(result.settings||data) }; state.weekCache.clear(); state.scheduleValidationCache={key:'',value:null}; $('#settingsDialog').close(); await refreshScheduleWeek({ force: true }); showToast('הגדרות התקינה נשמרו', 'success'); }
  catch (error) { showToast(error.message, 'error'); } finally { setBusy(button, false); }
}
let startupPromise = null;
function startApplication() {
  if (startupPromise) return startupPromise;
  startupPromise = init().catch((error) => {
    console.error('Hadas application startup failed', error);
    try { setScreen('loginScreen'); } catch {}
    try { showToast(error?.message || 'טעינת המערכת נכשלה. יש לרענן ולנסות שוב.', 'error'); } catch {}
    throw error;
  });
  return startupPromise;
}

window.__hadasStartApplication = startApplication;
if (window.__hadasCurrentBootstrapReady) {
  startApplication().catch(() => {});
} else {
  window.addEventListener('hadas:bootstrap-ready', () => startApplication().catch(() => {}), { once:true });
  /* A broken optional patch must never strand users on the loading screen. */
  setTimeout(() => {
    if (!startupPromise) {
      console.error('Hadas bootstrap timed out; starting the base interface');
      startApplication().catch(() => {});
    }
  }, 20000);
}
