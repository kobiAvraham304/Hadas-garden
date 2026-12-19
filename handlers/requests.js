const crypto = require('node:crypto');
const {
  requireSession, parseBody, db, assertDb, isManager, notifyEmployees, notifyManagers,
  safeStoragePathPart, uploadPrivateFile, createPrivateFileUrl, deletePrivateFile,
  emitEvent, audit, send, handleError, httpError,
} = require('../lib/server');
const { timeToMinutes } = require('../lib/schedule');

const REQUEST_TYPES = new Set(['leave','day_off','late_start','early_finish','sick','swap']);
const REQUEST_LABELS = Object.freeze({
  leave:'חופשה',day_off:'יום חופשי',late_start:'התחלה מאוחרת',
  early_finish:'סיום מוקדם',sick:'מחלה',swap:'החלפת שיבוץ',
});
function requestNotificationText(request, employeeName) {
  const type=REQUEST_LABELS[request.request_type]||'אילוץ';
  const time=request.request_type==='late_start'&&request.requested_start
    ? ` · הגעה ב-${String(request.requested_start).slice(0,5)}`
    : request.request_type==='early_finish'&&request.requested_end
      ? ` · יציאה ב-${String(request.requested_end).slice(0,5)}` : '';
  return {title:`בקשה חדשה: ${type}`,message:`${employeeName} הגיש/ה בקשת ${type} לתאריך ${requestRangeLabel(request)}${time}.`};
}
const CERTIFICATE_TYPES = new Set(['application/pdf','image/jpeg','image/png','image/webp']);
const CERTIFICATE_BUCKET = 'hadas-sick-certificates';

function validDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')); }
function inclusiveDays(start,end){ const a=new Date(`${start}T12:00:00Z`),b=new Date(`${end||start}T12:00:00Z`); return Math.floor((b-a)/86400000)+1; }
function requestRangeLabel(request) {
  return request.request_end_date && request.request_end_date !== request.request_date
    ? `${request.request_date}–${request.request_end_date}` : request.request_date;
}
async function getRequest(id) {
  return assertDb(await db().from('hadas_requests').select('*').eq('id',id).maybeSingle(),'הבקשה לא נמצאה');
}
async function clearRequestActionNotifications(requestId,employeeId=null) {
  const query=db().from('hadas_notifications').update({action_required:false,read_at:new Date().toISOString()}).eq('entity_type','request').eq('entity_id',String(requestId)).eq('action_required',true);
  if(employeeId)query.eq('employee_id',employeeId);
  assertDb(await query,'לא ניתן לעדכן את מצב ההתראות');
}

async function swapCandidates(date, requesterId) {
  if (!validDate(date)) throw httpError(400,'יש לבחור תאריך תקין');
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const [employeesR, usersR, patternsR, dayOffRequestsR, unavailableRequestsR, shiftsR] = await Promise.all([
    db().from('hadas_employees').select('id,full_name,job_title,fixed_day_off,is_schedulable,active,started_at,ended_at').eq('active',true).eq('is_schedulable',true),
    db().from('hadas_users').select('employee_id').eq('active',true),
    db().from('hadas_employee_weekly_patterns').select('employee_id,weekday,day_type').eq('weekday',weekday),
    db().from('hadas_requests').select('requester_id').eq('request_type','day_off').eq('request_date',date).in('status',['approved','applied']),
    db().from('hadas_requests').select('requester_id,request_date,request_end_date').in('request_type',['leave','sick']).in('status',['approved','applied']).lte('request_date',date),
    db().from('hadas_shifts').select('employee_id').eq('shift_date',date),
  ]);
  const employees = assertDb(employeesR,'לא ניתן לטעון עובדים') || [];
  const activeAccounts = new Set((assertDb(usersR,'לא ניתן לבדוק חשבונות פעילים') || []).map((row) => row.employee_id));
  const patterns = assertDb(patternsR,'לא ניתן לבדוק ימי חופשה') || [];
  const dayOffRequests = assertDb(dayOffRequestsR,'לא ניתן לבדוק בקשות יום חופשי') || [];
  const unavailableRequests = assertDb(unavailableRequestsR,'לא ניתן לבדוק חופשות ומחלות') || [];
  const shifts = assertDb(shiftsR,'לא ניתן לבדוק שיבוצים') || [];
  const patternByEmployee = new Map(patterns.map((row) => [row.employee_id,row.day_type]));
  const requestedOff = new Set(dayOffRequests.map((row) => row.requester_id));
  const unavailable = new Set(unavailableRequests.filter((row) => date <= (row.request_end_date || row.request_date)).map((row) => row.requester_id));
  const scheduled = new Set(shifts.map((row) => row.employee_id));
  return employees.filter((employee) => {
    if (employee.started_at>date || (employee.ended_at&&employee.ended_at<date) || employee.id === requesterId || !activeAccounts.has(employee.id) || scheduled.has(employee.id) || unavailable.has(employee.id)) return false;
    const pattern = patternByEmployee.get(employee.id);
    return requestedOff.has(employee.id) || pattern === 'day_off' || (pattern === undefined && employee.fixed_day_off!=null && Number(employee.fixed_day_off) === weekday);
  }).map(({ id,full_name,job_title }) => ({ id,full_name,job_title }));
}

async function validateSwapTarget(date, requesterId, targetId) {
  const candidates = await swapCandidates(date, requesterId);
  if (!candidates.some((item) => item.id === targetId)) throw httpError(409,'ניתן לבחור רק עובד שנמצא ביום חופשי ואינו משובץ בתאריך זה');
  const own = assertDb(await db().from('hadas_shifts').select('id').eq('employee_id',requesterId).eq('shift_date',date),'לא ניתן לבדוק את השיבוץ שלך') || [];
  if (!own.length) throw httpError(409,'אין לך שיבוץ בתאריך שנבחר');
}

function decodeCertificate(body, employeeId) {
  if (!body.attachment_data) return null;
  const match = String(body.attachment_data).match(/^data:([^;]+);base64,(.+)$/s);
  if (!match || !CERTIFICATE_TYPES.has(match[1])) throw httpError(400,'אפשר לצרף PDF או תמונה מסוג JPG, PNG או WEBP');
  let buffer;
  try { buffer = Buffer.from(match[2],'base64'); } catch { throw httpError(400,'הקובץ שצורף אינו תקין'); }
  if (!buffer.length || buffer.length > 3 * 1024 * 1024) throw httpError(400,'אישור המחלה חייב להיות בגודל של עד 3MB');
  const originalName = String(body.attachment_name || 'אישור-מחלה').slice(0,180);
  const extension = ({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[match[1]];
  const path = `requests/${employeeId}/${crypto.randomUUID()}-${safeStoragePathPart(originalName.replace(/\.[^.]+$/,''))}.${extension}`;
  return { buffer, path, name:originalName, type:match[1], size:buffer.length };
}

module.exports = async function handler(req,res) {
  try {
    if (req.method !== 'POST') return send(res,405,{ ok:false,error:'Method not allowed' });
    const caller = await requireSession(req);
    const body = parseBody(req);
    const action = body.action || 'create';

    if (action === 'swap_candidates') {
      const requesterId=isManager(caller)&&body.requester_id?String(body.requester_id):caller.employee.id;
      const candidates = await swapCandidates(String(body.request_date || ''), requesterId);
      return send(res,200,{ ok:true,candidates });
    }

    if (action === 'attachment_url') {
      const request = await getRequest(body.id);
      if (!request) throw httpError(404,'הבקשה לא נמצאה');
      if (!isManager(caller) && request.requester_id !== caller.employee.id) throw httpError(403,'אין הרשאה לצפות באישור זה');
      if (!request.attachment_path) throw httpError(404,'לא צורף אישור לבקשה');
      const url = await createPrivateFileUrl(CERTIFICATE_BUCKET, request.attachment_path, 300);
      return send(res,200,{ ok:true,url,name:request.attachment_name || 'אישור מחלה' });
    }

    if (action === 'create') {
      const type = String(body.request_type || '');
      if (!REQUEST_TYPES.has(type)) throw httpError(400,'סוג הבקשה אינו תקין');
      const requestedRequester=String(body.requester_id||''); const onBehalf=Boolean(requestedRequester&&requestedRequester!==caller.employee.id);
      if(onBehalf&&!isManager(caller))throw httpError(403,'רק הנהלת המעון יכולה להגיש בקשה עבור עובד אחר');
      const requesterId=onBehalf?requestedRequester:caller.employee.id;
      if(onBehalf){const target=assertDb(await db().from('hadas_employees').select('id,full_name,active').eq('id',requesterId).maybeSingle(),'העובד לא נמצא');if(!target?.active)throw httpError(409,'העובד אינו פעיל');}
      if (!validDate(body.request_date)) throw httpError(400,'יש לבחור תאריך');
      const endDate = ['leave','sick'].includes(type) && body.request_end_date ? String(body.request_end_date) : null;
      if (endDate && (!validDate(endDate) || endDate < body.request_date)) throw httpError(400,'תאריך הסיום חייב להיות לאחר תאריך ההתחלה');
      const payload = {
        requester_id:requesterId,
        created_by:caller.employee.id,
        submitted_by_manager:onBehalf,
        request_type:type,
        request_date:String(body.request_date),
        request_end_date:endDate,
        requested_start:body.requested_start || null,
        requested_end:body.requested_end || null,
        shift_id:body.shift_id || null,
        target_employee_id:body.target_employee_id || null,
        target_shift_id:null,
        reason:String(body.reason || '').trim() || null,
        allow_schedule_on_day_off:['leave','day_off'].includes(type) ? (body.allow_schedule_on_day_off === true || String(body.allow_schedule_on_day_off) === 'true') : false,
        available_fixed_day_weekday: body.available_fixed_day_weekday !== undefined && body.available_fixed_day_weekday !== '' ? Number(body.available_fixed_day_weekday) : null,
        status:onBehalf?'approved':'pending',
        decided_by:onBehalf?caller.employee.id:null,
        decided_at:onBehalf?new Date().toISOString():null,
      };
      if (payload.available_fixed_day_weekday !== null && (!Number.isInteger(payload.available_fixed_day_weekday) || payload.available_fixed_day_weekday < 0 || payload.available_fixed_day_weekday > 5)) throw httpError(400,'יום החופשי הקבוע אינו תקין');
      if (!payload.allow_schedule_on_day_off) payload.available_fixed_day_weekday = null;
      const rawDays = body.available_fixed_day_weekdays;
      if (rawDays !== undefined && !Array.isArray(rawDays)) throw httpError(400,'רשימת הימים אינה תקינה');
      const selectedDays = [...new Set((rawDays || (payload.available_fixed_day_weekday === null ? [] : [payload.available_fixed_day_weekday])).map(Number))];
      if (selectedDays.some(day => !Number.isInteger(day) || day < 0 || day > 5)) throw httpError(400,'יום חופשי אינו תקין');
      const preferred = body.preferred_fixed_day_weekday == null || body.preferred_fixed_day_weekday === '' ? null : Number(body.preferred_fixed_day_weekday);
      if (preferred !== null && !selectedDays.includes(preferred)) throw httpError(400,'היום המועדף חייב להיות מתוך הימים שנבחרו');
      payload.available_fixed_day_weekdays = payload.allow_schedule_on_day_off ? selectedDays : [];
      payload.preferred_fixed_day_weekday = payload.allow_schedule_on_day_off ? preferred : null;
      payload.available_fixed_day_weekday = payload.available_fixed_day_weekdays[0] ?? null;
      if(payload.allow_schedule_on_day_off){
        if(!selectedDays.length)throw httpError(400,'יש לבחור יום חופשי חלופי');
        payload.status='pending';
        payload.decided_by=null;
        payload.decided_at=null;
        payload.shift_id=null;
        payload.application_snapshot={exchange_requested:true};
      }
      let own = null;
      if (['late_start','early_finish'].includes(type)) {
        if (payload.shift_id) {
        own = assertDb(await db().from('hadas_shifts').select('*').eq('id',payload.shift_id).maybeSingle(),'השיבוץ שלך לא נמצא');
        if (!own || own.employee_id !== requesterId) throw httpError(409,'השיבוץ שנבחר אינו שייך לך');
        payload.request_date = own.shift_date;
        }
      }
      if (type === 'late_start' && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(payload.requested_start || '') || (own && (timeToMinutes(payload.requested_start) <= timeToMinutes(own.start_time) || timeToMinutes(payload.requested_start) >= timeToMinutes(own.end_time))))) throw httpError(400,'שעת ההתחלה המבוקשת חייבת להיות בתוך שעות השיבוץ');
      if (type === 'early_finish' && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(payload.requested_end || '') || (own && (timeToMinutes(payload.requested_end) <= timeToMinutes(own.start_time) || timeToMinutes(payload.requested_end) >= timeToMinutes(own.end_time))))) throw httpError(400,'שעת הסיום המבוקשת חייבת להיות בתוך שעות השיבוץ');
      if (type === 'swap') {
        if (!payload.target_employee_id) throw httpError(400,'יש לבחור עובד שנמצא ביום חופשי');
        if (payload.target_employee_id === requesterId) throw httpError(400,'לא ניתן לבחור את עצמך');
        await validateSwapTarget(payload.request_date,requesterId,payload.target_employee_id);
      }
      const certificate = type === 'sick' ? decodeCertificate(body,requesterId) : null;
      if (certificate) {
        await uploadPrivateFile(CERTIFICATE_BUCKET,certificate.path,certificate.buffer,certificate.type);
        Object.assign(payload,{ attachment_path:certificate.path,attachment_name:certificate.name,attachment_type:certificate.type,attachment_size:certificate.size });
      }
      let request;
      try {
        request = assertDb(await db().from('hadas_requests').insert(payload).select('*').single(),'לא ניתן לשלוח את הבקשה');
      } catch (error) {
        if (certificate) await deletePrivateFile(CERTIFICATE_BUCKET,certificate.path);
        throw error;
      }
      let exchangeError=null;
      if(onBehalf&&payload.allow_schedule_on_day_off&&body.apply_now===true){
        const result=await db().rpc('hadas_exchange_day_off',{p_request_id:request.id,p_actor_id:caller.employee.id,p_note:null});
        if(result.error)exchangeError=result.error.message||'לא ניתן לבצע החלפה';
        else request=result.data;
      }
      const postCreateTasks = [
        audit(caller.employee.id,'create','request',request.id,{ type,on_behalf:onBehalf,requester_id:requesterId }),
      ];
      if(onBehalf){
        postCreateTasks.push(notifyEmployees([requesterId],{type:'request',title:'נוספה עבורך בקשה במערכת',message:`${caller.employee.full_name} הזין/ה עבורך ${type==='leave'?'חופשה':type==='sick'?'מחלה':type==='day_off'?'יום חופשי':'בקשה'} (${requestRangeLabel(request)}).`,entityType:'request',entityId:request.id,actionRequired:false}));
      }
      if (type === 'swap') {
        postCreateTasks.push(notifyEmployees([payload.target_employee_id],{
          type:'swap',title:'בקשת החלפה ממתינה לאישור שלך',
          message:`${onBehalf?'הנהלת המעון':caller.employee.full_name} ביקש/ה להחליף איתך בתאריך ${payload.request_date}.`,
          entityType:'request',entityId:request.id,actionRequired:true,
        }));
      }
      // Managers receive every employee-submitted request, including swaps and hour constraints.
      // Swap approval remains gated by the target employee's consent.
      if(!onBehalf) {
        const notice=requestNotificationText(request,caller.employee.full_name);
        const manualNote=type==='leave'&&inclusiveDays(payload.request_date,payload.request_end_date)>2?' יש להשלים גם טופס חופשה ידני.':'';
        postCreateTasks.push(notifyManagers({
          type:'request',title:notice.title,message:notice.message+manualNote,
          entityType:'request',entityId:request.id,actionRequired:true,
          push:true,pushUrl:`/?push=request&id=${encodeURIComponent(request.id)}`,
          pushTag:`hadas-request-${request.id}`,
        },caller.employee.id));
      }
      if(onBehalf&&payload.allow_schedule_on_day_off&&request.status==='pending'){
        postCreateTasks.push(notifyManagers({type:'request',title:'החלפת יום חופשי ממתינה לאישור',
          message:exchangeError||'הוזנה בקשת החלפה עבור עובד ללא אישור מראש.',
          entityType:'request',entityId:request.id,actionRequired:true}));
      }
      await Promise.all(postCreateTasks);
      let finalRequest=request;
      if(!payload.allow_schedule_on_day_off&&onBehalf&&body.apply_now===true&&['leave','day_off'].includes(type)){
        const rpc=await db().rpc('hadas_apply_approved_request',{p_request_id:request.id,p_actor_id:caller.employee.id});
        if(rpc.error)throw httpError(409,rpc.error.message||'הבקשה נשמרה אך לא ניתן היה להזרים אותה לשיבוץ');
        finalRequest=await getRequest(request.id)||request;
      }
      await Promise.all([emitEvent('requests'),...(finalRequest.status==='applied'?[emitEvent('shifts'),emitEvent('calendar')]:[])]);
      return send(res,201,{ ok:true,request:finalRequest,exchange_error:exchangeError });
    }

    const request = await getRequest(body.id);
    if (!request) throw httpError(404,'הבקשה לא נמצאה');

    if(action==='comment'){
      const allowed=isManager(caller)||request.requester_id===caller.employee.id||request.target_employee_id===caller.employee.id;if(!allowed)throw httpError(403,'אין הרשאה להגיב לבקשה זו');
      const message=String(body.message||'').trim().slice(0,2000);if(!message)throw httpError(400,'יש לכתוב תגובה');
      const row=assertDb(await db().from('hadas_request_messages').insert({request_id:request.id,author_id:caller.employee.id,message}).select('*').single(),'לא ניתן לשמור את התגובה');
      const recipients=new Set();if(isManager(caller))recipients.add(request.requester_id);else{const managers=assertDb(await db().from('hadas_users').select('employee_id').in('role',['admin','scheduler']).eq('active',true),'לא ניתן לאתר הנהלה')||[];managers.forEach((m)=>recipients.add(m.employee_id));}recipients.delete(caller.employee.id);
      if(recipients.size)await notifyEmployees([...recipients],{type:'request',title:'תגובה חדשה לבקשה',message:`${caller.employee.full_name}: ${message.slice(0,120)}`,entityType:'request',entityId:request.id,actionRequired:false});
      await audit(caller.employee.id,'comment','request',request.id);await emitEvent('requests');return send(res,201,{ok:true,message:row});
    }

    if (action === 'cancel') {
      if (request.requester_id !== caller.employee.id || request.status !== 'pending') throw httpError(403,'לא ניתן לבטל את הבקשה');
      assertDb(await db().from('hadas_requests').update({ status:'cancelled' }).eq('id',request.id),'לא ניתן לבטל את הבקשה');
      await clearRequestActionNotifications(request.id);
      if (request.target_employee_id) await notifyEmployees([request.target_employee_id],{ type:'swap',title:'בקשת ההחלפה בוטלה',message:`${caller.employee.full_name} ביטל את בקשת ההחלפה.`,entityType:'request',entityId:request.id });
    } else if (action === 'target_accept') {
      if (request.target_employee_id !== caller.employee.id) throw httpError(403,'רק העובד שקיבל את ההצעה יכול לאשר');
      if (request.status !== 'pending') throw httpError(409,'הבקשה כבר טופלה');
      if (request.target_approved) throw httpError(409,'ההחלפה כבר אושרה על ידך');
      assertDb(await db().from('hadas_requests').update({ target_approved:true }).eq('id',request.id),'לא ניתן לאשר את ההחלפה');
      await clearRequestActionNotifications(request.id,caller.employee.id);
      await notifyEmployees([request.requester_id],{ type:'swap',title:'בקשת ההחלפה אושרה על ידי העובד',message:`${caller.employee.full_name} אישר את ההחלפה. הבקשה הועברה לאישור מנהלת המעון או אחראית השיבוץ.`,entityType:'request',entityId:request.id });
      await notifyManagers({ type:'swap',title:'החלפה ממתינה לאישור הנהלה',message:`${caller.employee.full_name} אישר את בקשת ההחלפה לתאריך ${request.request_date}.`,entityType:'request',entityId:request.id,actionRequired:true,push:true,pushUrl:`/?push=request&id=${encodeURIComponent(request.id)}`,pushTag:`hadas-swap-ready-${request.id}` },caller.employee.id);
    } else if (action === 'target_reject') {
      if (request.target_employee_id !== caller.employee.id) throw httpError(403,'רק העובד שקיבל את ההצעה יכול לדחות');
      if (request.status !== 'pending' || request.target_approved) throw httpError(409,'הבקשה כבר טופלה');
      assertDb(await db().from('hadas_requests').update({ status:'rejected',manager_note:'העובד שנבחר דחה את בקשת ההחלפה',decided_by:caller.employee.id,decided_at:new Date().toISOString() }).eq('id',request.id),'לא ניתן לדחות את ההחלפה');
      await clearRequestActionNotifications(request.id);
      await notifyEmployees([request.requester_id],{ type:'swap',title:'בקשת ההחלפה נדחתה',message:`${caller.employee.full_name} לא אישר את בקשת ההחלפה לתאריך ${request.request_date}.`,entityType:'request',entityId:request.id });
    } else if (action === 'decide') {
      if (!isManager(caller)) throw httpError(403,'אין הרשאה לטפל בבקשה');
      if (request.status !== 'pending') throw httpError(409,'הבקשה כבר טופלה');
      if (!['approved','rejected'].includes(body.status)) throw httpError(400,'החלטה לא תקינה');
      if (request.request_type === 'swap' && body.status === 'approved' && !request.target_approved) throw httpError(409,'העובד שנבחר עדיין לא אישר את ההחלפה');
      const managerNote = String(body.manager_note || '').trim() || null;
      const exchange=body.status==='approved'&&request.application_snapshot?.exchange_requested===true;
      if(!exchange)assertDb(await db().from('hadas_requests').update({ status:body.status,manager_note:managerNote,decided_by:caller.employee.id,decided_at:new Date().toISOString() }).eq('id',request.id).eq('status','pending').select('id').single(),'הבקשה כבר טופלה או נמחקה');
      if (body.status === 'approved') {
        const applied = exchange
          ? await db().rpc('hadas_exchange_day_off',{p_request_id:request.id,p_actor_id:caller.employee.id,p_note:managerNote})
          : await db().rpc('hadas_apply_approved_request',{ p_request_id:request.id,p_actor_id:caller.employee.id });
        if (applied.error) {
          if(!exchange)await db().from('hadas_requests').update({ status:'pending',decided_by:null,decided_at:null }).eq('id',request.id);
          throw httpError(409,applied.error.message || 'הבקשה אושרה אך לא ניתן היה לעדכן את השיבוץ');
        }
        await clearRequestActionNotifications(request.id);
        await emitEvent('shifts');
        await notifyEmployees([request.requester_id],{
          type:'request',title:'הבקשה שלך אושרה',
          message:managerNote || (['early_finish','late_start'].includes(request.request_type)&&!request.shift_id ? `בקשתך לתאריך ${requestRangeLabel(request)} אושרה. השעה המבוקשת תיכלל בשיבוץ האוטומטי ותוצג כהערה בשיבוץ ידני.` : `בקשתך לתאריך ${requestRangeLabel(request)} אושרה ועודכנה בטיוטת השיבוץ.`),
          entityType:'request',entityId:request.id,actionRequired:false,
        });
        if (request.target_employee_id) await notifyEmployees([request.target_employee_id],{
          type:'swap',title:'בקשת ההחלפה אושרה והוזרמה',
          message:`השיבוץ לתאריך ${request.request_date} עודכן בטיוטת השיבוץ.`,
          entityType:'request',entityId:request.id,
        });
      } else {
        await clearRequestActionNotifications(request.id);
        await notifyEmployees([request.requester_id],{ type:'request',title:'הבקשה שלך נדחתה',message:managerNote || `בקשתך לתאריך ${requestRangeLabel(request)} נדחתה.`,entityType:'request',entityId:request.id,actionRequired:false });
        if (request.target_employee_id) await notifyEmployees([request.target_employee_id],{ type:'swap',title:'בקשת ההחלפה נדחתה',message:`הבקשה לתאריך ${request.request_date} נדחתה על ידי מנהלת המעון או אחראית השיבוץ.`,entityType:'request',entityId:request.id });
      }
    } else if (action === 'apply') {
      if (!isManager(caller)) throw httpError(403,'אין הרשאה להזרים בקשה');
      if (request.status !== 'approved') throw httpError(409,'יש לאשר את הבקשה לפני הזרמתה');
      assertDb(await db().rpc('hadas_apply_approved_request',{ p_request_id:request.id,p_actor_id:caller.employee.id }),'לא ניתן להזרים את הבקשה לשיבוץ');
      await clearRequestActionNotifications(request.id);
      await notifyEmployees([request.requester_id],{ type:'request',title:'הבקשה הוזרמה לשיבוץ',message:`הבקשה לתאריך ${requestRangeLabel(request)} עודכנה בטיוטת השיבוץ.`,entityType:'request',entityId:request.id });
      if (request.target_employee_id) await notifyEmployees([request.target_employee_id],{ type:'swap',title:'ההחלפה הוזרמה לשיבוץ',message:`השיבוץ לתאריך ${request.request_date} הועבר אליך בטיוטת השיבוץ.`,entityType:'request',entityId:request.id });
    } else {
      throw httpError(400,'פעולה לא מוכרת');
    }
    await audit(caller.employee.id,action,'request',request.id);
    await emitEvent('requests');
    if (action === 'apply') await emitEvent('shifts');
    return send(res,200,{ ok:true });
  } catch (error) { handleError(res,error); }
};
