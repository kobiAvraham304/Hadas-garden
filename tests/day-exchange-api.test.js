const test=require('node:test');
const server=require('../lib/server'),handler=require('../lib/requests-v039');
const assert=require('node:assert/strict');
Object.assign(process.env,{SUPABASE_URL:'https://fixture.invalid',SUPABASE_PUBLISHABLE_KEY:'fixture-public',SUPABASE_SECRET_KEY:'fixture-secret'});
async function run(role,fail,approved,type='day_off'){
 const previous=global.fetch;
 let row,attempts=0;
 global.fetch=async(url,opt)=>{
 const path=new URL(url).pathname;
 let data=[],status=200;
 if(path.endsWith('/rpc/hadas_get_session_context'))data=[{session_data:{id:'s',csrf_token:'csrf',last_seen_at:new Date().toISOString()},user_data:{active:true,role,employee_id:'caller'},employee_data:{id:'caller',active:true,full_name:'QA'}}];
 if(path.endsWith('/hadas_employees'))data=[{id:'worker',active:true}];
 if(path.endsWith('/hadas_requests')){
 if(opt.method==='POST')row={...JSON.parse(opt.body),id:'request'};
 if(opt.method==='PATCH')Object.assign(row,JSON.parse(opt.body));
 data=[row];
 }
 if(path.endsWith('/rpc/hadas_approve_and_apply')){
 attempts++;assert.equal(row.status,'pending');assert.equal(JSON.parse(opt.body).p_expected_status,'pending');
 if(fail){data={message:'conflict'};status=400;}
 else {row.status='applied';data=row;}
 }
 if(path.endsWith('/rpc/hadas_exchange_day_off')){
 assert.equal(type,'day_off');
 attempts++;assert.equal(row.status,'pending');
 if(fail){data={message:'no option'};status=400;}
 else {row.status='applied';row.application_snapshot={exchange_shifts:[{shift_date:'2026-12-23'}]};data=row;}
 }
 return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
 };
 const res={statusCode:200,headers:{},status(code){this.statusCode=code;return this},setHeader(k,v){this.headers[k]=v},getHeader(k){return this.headers[k]},end(value){this.body=JSON.parse(value)}};
 await handler({method:'POST',headers:{cookie:server.SESSION_COOKIE+'=test-session','x-csrf-token':'csrf'},body:{action:'create',request_type:type,requested_end:'13:00',requested_start:'09:00',request_date:'2026-12-20',pre_approved:approved,apply_now:approved,allow_schedule_on_day_off:type==='day_off',available_fixed_day_weekdays:type==='day_off'?[3]:[],...(role==='employee'?{apply_now:true}:{requester_id:'worker'})}},res);
 global.fetch=previous;
 assert.equal(res.statusCode,201);
 assert.equal(attempts,role==='employee'||!approved?0:1);
 assert.equal(res.body.request.status,role==='employee'||fail||!approved?'pending':'applied');
}
test('scheduler with preapproval applies the exchange now',()=>run('scheduler',false,true));
test('clearing preapproval keeps an exchange pending',()=>run('scheduler',false,false));
test('a self request cannot bypass approval',()=>run('employee',false,true));
test('a blocked exchange remains pending',()=>run('admin',true,true));

for(const type of ['sick','leave','late_start','early_finish']){
 test(type+' preapproval updates the draft',()=>run('scheduler',false,true,type));
 test(type+' conflict leaves the request pending',()=>run('scheduler',true,true,type));
 test(type+' without approval stays pending',()=>run('scheduler',false,false,type));
}
