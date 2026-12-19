const test = require('node:test');
const assert = require('node:assert/strict');
const server = require('../lib/server');
const handler = require('../lib/shifts-v039');
Object.assign(process.env,{SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture-public',SUPABASE_SECRET_KEY:'fixture-secret'});
const shift={id:'shift',employee_id:'worker',shift_date:'2026-12-21',class_id:'first',start_time:'07:30:00',end_time:'15:30:00',shift_role:'staff',exchange_request_id:'req'};
async function transfer({patch=false,date=shift.shift_date,blocked=false,sick=false,changed={},override=false}={}){
  const previous=global.fetch;
  let saved;
  global.fetch=async(url,opt)=>{
    const u=new URL(url),path=u.pathname.split('/').pop();
    let data=[];
    if(path==='hadas_get_session_context')data=[{session_data:{id:'s',csrf_token:'csrf',last_seen_at:new Date().toISOString()},user_data:{active:true,role:'scheduler',employee_id:'caller'},employee_data:{id:'caller',active:true,full_name:'QA'}}];
    if(path==='hadas_shifts'&&!u.searchParams.has('start_time'))data=[{...shift,rule_override:override}];
    if(path==='hadas_employees')data=[{id:'worker',active:true}];
    if(path==='hadas_classes')data=[{id:'second',active:true}];
    if(path==='hadas_app_settings')data=[{opening_time:'07:00',closing_time:'16:00'}];
    if(path==='hadas_employee_weekly_patterns')data=[{weekday:new Date(date).getUTCDay(),day_type:'day_off'}];
    if(path==='hadas_employee_class_constraints'&&blocked)data=[{id:'blocked'}];
    if(path==='hadas_requests'&&sick)data=[{request_type:'sick',status:'approved',request_date:date,requester_id:'worker'}];
    if(path==='hadas_save_shift_v025'){
      saved=JSON.parse(opt.body);
      data={shift:{...shift,...saved.p_payload}};
    }
    return new Response(JSON.stringify(data),{status:200,headers:{'content-type':'application/json'}});
  };
  const res={statusCode:200,headers:{},status(code){this.statusCode=code;return this},setHeader(k,v){this.headers[k]=v},getHeader(k){return this.headers[k]},end(value){this.body=JSON.parse(value)}};
  try{
    const body={...(patch?{complete_payload:true,employee_id:'worker',start_time:'07:30',end_time:'15:30'}:{action:'move'}),id:shift.id,shift_date:date,class_id:'second',...changed};
    await handler({method:patch?'PATCH':'POST',headers:{cookie:server.SESSION_COOKIE+'=test-session','x-csrf-token':'csrf'},body},res);
    return {res,saved};
  }finally{global.fetch=previous;}
}
for(const patch of [false,true]){
  test((patch?'edit':'drag')+' keeps the existing shift on a fixed day off',async()=>{
    const {res,saved}=await transfer({patch});
    assert.equal(res.statusCode,200,JSON.stringify(res.body));
    assert.equal(saved.p_shift_id,shift.id);
    assert.equal(saved.p_payload.class_id,'second');
    assert.equal(saved.p_payload.employee_id,shift.employee_id);
    assert.equal(saved.p_payload.shift_date,shift.shift_date);
    assert.equal(saved.p_payload.rule_override,false);
    assert.equal(res.body.shift.exchange_request_id,'req');
  });
}
for(const [name,options] of Object.entries({
  'different day':{date:'2026-12-22'},'different hours':{patch:true,changed:{start_time:'07:00'}},
  'different employee':{patch:true,changed:{employee_id:'other'}},'forbidden class':{blocked:true},
  'prior exception cannot override a class restriction':{blocked:true,override:true},'approved sick leave':{sick:true},
  'sick leave despite prior exception':{sick:true,override:true},
  'editing a prior exception into a forbidden class':{patch:true,blocked:true,override:true,changed:{override_rules:true}}
})){
  test('transfer rejected for '+name,async()=>{
    const {res,saved}=await transfer(options);
    assert.equal(res.statusCode,409,JSON.stringify(res.body));
    assert.equal(saved,undefined);
  });
}
