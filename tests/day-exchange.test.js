const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
require('../lib/hotfix-v039');
const {generateAutomaticSchedule}=require('../lib/auto-schedule');
const {buildScheduleAvailability}=require('../lib/schedule');
const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
const ui={};
for(const name of ['dateISO','parseDateValue','addDays','startOfWeek','exchangeDates','regularStaffCounts','dayOffComparison','onStaffDate']){
  const source=app.slice(app.indexOf('function '+name+'('));
  vm.runInNewContext(source.slice(0,source.indexOf('\nfunction ')),ui);
}
const weekStart='2026-12-20';
const worker={id:'w',active:true,assignment_mode:'fixed',primary_class_id:'c',started_at:'2026-12-21',full_name:'QA'};
const patterns=[0,1,2].map(weekday=>({weekday,employee_id:'w',day_type:weekday===2?'day_off':'work',start_time:'08:00',end_time:'12:00'}));
const input={weekStart,patterns,employees:[worker],classes:[{active:true,id:'c',name:'QA'}],settings:{opening_time:'07:30',closing_time:'15:30'}};
test('recommendation counts only regular staff employed at start, including tied days',()=>{
  const w={...worker,weekly_patterns:[...patterns,{weekday:3,day_type:'as_needed'}]};
  const people=[w,{...w,active:false},{...w,is_schedulable:false},{...w,ended_at:weekStart},{...w,started_at:'2027-01-01'}];
  assert.deepEqual([...ui.regularStaffCounts(people,worker.started_at)],[1,1,0,0,0,0]);
});
test('exchange preview honors Sunday, preference, week boundaries and excluded leave dates',()=>{
  assert.deepEqual([...ui.exchangeDates('2026-12-21','2026-12-21',[0,2],0)],[weekStart]);
  assert.deepEqual([...ui.exchangeDates('2026-12-21','2026-12-23',[2,4],2)],['2026-12-24']);
  assert.deepEqual([...ui.exchangeDates(weekStart,'2026-12-25',[0,5],5)],[]);
  assert.deepEqual([...ui.exchangeDates('2026-12-24','2026-12-28',[0,5],5)],[weekStart,'2027-01-01']);
});
test('automatic scheduling starts on the first employed day',()=>{
  const plan=generateAutomaticSchedule(input);
  assert.deepEqual(plan.generated.map(s=>s.shift_date),[worker.started_at]);
  assert.equal(plan.metrics.mandatoryWorkMissed,0);
  assert.ok(!plan.validation.errors.some(row=>row.code==='work_day_unscheduled'));
});
test('a rebuild retains the exchanged shift once without reporting a day-off violation',()=>{
  const shift={id:'s',employee_id:'w',class_id:'c',shift_date:'2026-12-22',exchange_request_id:'r',start_time:'08:00',end_time:'12:00',shift_role:'staff'};
  const requests=[{id:'r',requester_id:'w',request_date:worker.started_at,request_type:'day_off',status:'applied'}];
  const plan=generateAutomaticSchedule({...input,existingShifts:[shift],requests});
  assert.deepEqual(plan.finalRows.map(s=>s.id),['s']);
  assert.ok(!plan.validation.errors.some(x=>x.code==='fixed_day_off'));
  const rows=buildScheduleAvailability({...input,weeklyPatterns:patterns,shifts:[shift],requests});
  assert.deepEqual(rows.map(r=>r.absence_type),['day_off','day_off_worked']);
});
test('no phantom Sunday for a null fixed day and no absence before employment',()=>{
  assert.deepEqual(buildScheduleAvailability({weekStart,employees:[{...worker,fixed_day_off:null,started_at:null}]}),[]);
  assert.deepEqual(buildScheduleAvailability({...input,weeklyPatterns:[{employee_id:'w',day_type:'day_off',weekday:0}]}),[]);
});
test('an accepted exchange authorizes only the actual date, not all alternatives',()=>{
  const {fixedDayWorkAuthorization}=require('../lib/request-rules-v039');
  const r={request_type:'leave',requester_id:'w',status:'applied',request_date:'2026-12-21',
    available_fixed_day_weekdays:[0,2],allow_schedule_on_day_off:true,
    application_snapshot:{exchange_shifts:[{shift_date:'2026-12-22'}]}};
  assert.equal(fixedDayWorkAuthorization([r],'w',weekStart),null);
  assert.equal(fixedDayWorkAuthorization([r],'w','2026-12-22'),r);
});
const regular=(id,primary_class_id,...days)=>({id,primary_class_id,active:true,assignment_mode:'fixed',weekly_patterns:days.map(weekday=>({weekday,day_type:'work'}))});
test('room coverage takes priority over a larger garden total, then garden breaks ties',()=>{
  const employees=[regular('a','c',0,2),regular('b','c',0,2),regular('d','d',2,3),regular('e','d',3),regular('f','d',3),regular('g','d',3)];
  const view=ui.dayOffComparison(employees,'','c','',weekStart);
  assert.deepEqual([...view.room],[2,0,2,0,0,0]);
  assert.deepEqual([...view.garden],[2,0,3,4,0,0]);
  assert.deepEqual([...view.best],[2]);
  assert.deepEqual([...ui.dayOffComparison(employees,'','d','',weekStart).best],[3]);
});
test('exclude the edited employee and use today for an older start date',()=>{
  const employees=[regular('self','c',2),regular('other','c',0,0,2),{...regular('expired','c',2),ended_at:'2026-11-01'}];
  const view=ui.dayOffComparison(employees,'self','c','2026-01-01',weekStart);
  assert.deepEqual([...view.room],[1,0,1,0,0,0]);
  assert.deepEqual([...view.garden],[1,0,1,0,0,0]);
  assert.deepEqual([...view.best],[0,2]);
});
test('future start, rotation, empty class and no available colleagues',()=>{
  const employees=[{...regular('a','c',2),assignment_mode:'rotation'},{...regular('b','d',1,2),started_at:'2027-01-01'}];
  const view=ui.dayOffComparison(employees,'','c','2027-01-01',weekStart);
  assert.equal(view.roomMax,0);
  assert.deepEqual([...view.garden],[0,1,2,0,0,0]);
  assert.deepEqual([...view.best],[2]);
  assert.equal(ui.dayOffComparison(employees,'','','',weekStart).room,null);
  assert.deepEqual([...ui.dayOffComparison(employees,'a','c','',weekStart).best],[]);
});
