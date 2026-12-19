const previousHandler=require('./shifts-v032');
const {requireSession,parseBody,db,assertDb,handleError,httpError}=require('./server');
const rules=require('./request-rules-v039');
const {timeToMinutes}=require('./schedule');

async function mergedShiftBody(req,body){
  if(req.method!=='PATCH')return body;
  const id=String(body.id||'');
  if(!id)return body;
  const current=assertDb(await db().from('hadas_shifts').select('*').eq('id',id).maybeSingle(),'השיבוץ לא נמצא');
  if(!current)return body;
  const next={...current,...body};
  // Compare against the stored shift, including seconds. The form sends HH:mm.
  const clock=value=>String(value||'').replace(/^(\d\d:\d\d)$/, '$1:00');
  if(next.class_id!==current.class_id && next.shift_date===current.shift_date &&
     next.employee_id===current.employee_id && clock(next.start_time)===clock(current.start_time) &&
     clock(next.end_time)===clock(current.end_time)){
    // Do not carry a general exemption for the original classroom to a new one.
    if(current.rule_override && body.override_rules)body.override_rules=false;
    body.override_day_off=true;
    req.body=body;
  }
  return next;
}

async function approvedRequestsFor(employeeId,date){
  const weekEnd=rules.addDays(rules.weekStart(date),5);
  return assertDb(
    await db().from('hadas_requests')
      .select('id,shift_id,requester_id,request_type,request_date,request_end_date,requested_start,requested_end,status,application_snapshot,allow_schedule_on_day_off,available_fixed_day_weekday,available_fixed_day_weekdays,preferred_fixed_day_weekday')
      .eq('requester_id',employeeId)
      .in('status',['approved','applied'])
      .lte('request_date',weekEnd),
    'לא ניתן לבדוק בקשות מאושרות'
  )||[];
}

async function enforce(req,body){
  const payload=await mergedShiftBody(req,body);
  const employeeId=String(payload.employee_id||'');
  const date=String(payload.shift_date||'');
  if(!employeeId||!/^\d{4}-\d{2}-\d{2}$/.test(date))return;

  const [requests,patternResult]=await Promise.all([
    approvedRequestsFor(employeeId,date),
    db().from('hadas_employee_weekly_patterns').select('weekday,day_type')
      .eq('employee_id',employeeId).eq('weekday',rules.weekdayOf(date)).maybeSingle()
  ]);
  // This older pre-validation layer must honor the same explicit, manager-only
  // leave override as handlers/shifts.js. Approved sick leave is never overridable.
  const sickAbsence=rules.approvedAbsence(requests.filter((request)=>request.request_type==='sick'),employeeId,date);
  if(sickAbsence)throw httpError(409,'לעובד יש מחלה מאושרת בתאריך זה');
  const absence=rules.approvedAbsence(requests,employeeId,date);
  const confirmedLeaveOverride=body.override_approved_leave===true&&['leave','day_off'].includes(absence?.request_type);
  if(absence&&!confirmedLeaveOverride)throw httpError(409,'לעובד יש חופשה/יום חופשי מאושרים בתאריך זה');

  const bounds=rules.approvedTimeBounds(requests,employeeId,date);
  if(bounds.lateStart&&payload.start_time&&timeToMinutes(payload.start_time)<timeToMinutes(bounds.lateStart)){
    throw httpError(409,`לעובד אושרה התחלה מאוחרת בשעה ${bounds.lateStart}. אין לשבץ לפני שעה זו`);
  }
  if(bounds.earlyFinish&&payload.end_time&&timeToMinutes(payload.end_time)>timeToMinutes(bounds.earlyFinish)){
    throw httpError(409,`לעובד אושר סיום מוקדם בשעה ${bounds.earlyFinish}. אין לשבץ לאחר שעה זו`);
  }

  const pattern=assertDb(
    patternResult,
    'לא ניתן לבדוק את היום הקבוע'
  );
  // A recorded approval permits editing that *same linked shift*, not creating
  // additional unapproved shifts on the employee's regular day off.
  const workLinked=requests.some(row=>row.request_type==='work'&&row.status==='applied'&&
    row.request_date===date&&row.shift_id===String(payload.id||''));
  if(pattern?.day_type==='day_off'&&(workLinked||rules.fixedDayWorkAuthorization(requests,employeeId,date))){
    req.body={...body,override_day_off:true};
  }
}

module.exports=async function shiftsV039(req,res){
  try{
    const body=parseBody(req);
    const manualPost=req.method==='POST'&&!body.action;
    if(manualPost||req.method==='PATCH'){
      await requireSession(req,{manager:true});
      await enforce(req,body);
    }
    return previousHandler(req,res);
  }catch(error){
    return handleError(res,error);
  }
};

module.exports.enforceApprovedRequestRules=enforce;
