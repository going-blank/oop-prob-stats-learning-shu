import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {createHash, randomBytes} from 'node:crypto';
import worker from '../worker/src/index.js';

const file = path => readFileSync(new URL(path,import.meta.url),'utf8');
const secret = () => randomBytes(32).toString('base64url');
const sql = new DatabaseSync(':memory:');
sql.exec(file('../worker/schema.sql'));
const env = {GAS_SHARED_SECRET:secret(),MCP_SECRET:secret(),OAUTH_SIGNING_KEY:secret(),
  OAUTH_PASSCODE:secret(),GAS_WEBAPP_URL:'https://script.google.com/macros/s/test/exec',
  DB:{prepare:q=>({bind:(...args)=>({run:()=>({meta:sql.prepare(q).run(...args)})})})}};
const origin = 'https://study.example', redirect_uri = 'https://chatgpt.com/connector_platform_oauth_redirect';
const request = (path,body,token) => worker.fetch(new Request(origin+path,{
  method:body===undefined?'GET':'POST',headers:{Origin:origin,Authorization:'Bearer '+token},
  body:body instanceof URLSearchParams ? body : JSON.stringify(body)
}),env);
const bank = JSON.parse(file('../../data/questions.json')).questions;
const fill = bank.find(q => q.question_type === 'fill_blank' && q.blanks.length);
const qid = fill.id, time = 2000000000000;
const docs = new Map([['pc.json',JSON.stringify({updatedAt:time,theme:'word',
  questions:{[qid]:{userAns:"draft",explanation:"private",starred:true,attempts:3,updatedAt:time+10}}})]]);
docs.set('pad7.json',JSON.stringify({updatedAt:time-1,questions:{[qid]:{userDraft:{0:"1/8"}}}}));
const initial = docs.get('pc.json');
const iter = arr => ({hasNext:()=>arr.length>0,next:()=>arr.shift()});
const driveFile = (name,content) => ({
  getName:()=>name,getLastUpdated:()=>new Date(),getBlob:()=>({getDataAsString:()=>content}),
  setContent:v=>{assert.equal(name,'chatgpt.json');assert(locked);docs.set(name,v);}
});
let locked = false;
const dir = {getFilesByName:name=>iter(docs.has(name)?[driveFile(name,docs.get(name))]:[]),getFiles:()=>iter([...docs].map(([name,v])=>driveFile(name,v))),
  createFile:(name,v)=>{assert(!docs.has(name));driveFile(name).setContent(v);}};
const data = {getFilesByName:name=>iter([driveFile(name,file('../../data/'+name))])};
const parent = (name,p) => ({getName:()=>name,getParents:()=>iter([p])});
const home = {getId:()=>'home'};
const root = {...parent('离散数学',parent('同步内容',parent('大二下期末考试',home))),getFoldersByName:name=>iter([{data,sync:root,devices:dir}[name]])};
const {doPost:gas,authorizeDiscreteMath,loadDevices,stripHtmlToText,pageResult,runAction} = vm.runInNewContext(file('../gas/Code.gs').replace('DEPLOY_SHA256',createHash('sha256').update(env.GAS_SHARED_SECRET).digest('hex'))+'\n({doPost,authorizeDiscreteMath,loadDevices,stripHtmlToText,pageResult,runAction})',{
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>env[k]})},
  Utilities:{DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],newBlob:s=>({getBytes:()=>Buffer.from(s)})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({setMimeType:()=>s})},
  DriveApp:{getFolderById:()=>root,getRootFolder:()=>home},LockService:{getScriptLock:()=>({
    waitLock(){assert(!locked);locked=true;},releaseLock(){locked=false;}
  })}
});
globalThis.fetch = async (url,opts)=>{
  assert.equal(url,env.GAS_WEBAPP_URL);
  assert.equal(opts.redirect,'follow');
  const text = gas({postData:{contents:opts.body}});
  assert(Buffer.byteLength(text)<28000);
  return new Response(text);
};

test('OAuth discovery, allowlist, S256, one-time exchange and MCP',async ()=>{
  const unauth = await request('/mcp',{},env.MCP_SECRET);
  assert.equal(unauth.status,401);
  assert.match(unauth.headers.get('WWW-Authenticate'),/resource_metadata/);
  for (const name of ['oauth-protected-resource/mcp','oauth-authorization-server'])
    assert.equal((await request('/.well-known/'+name)).status,200);
  assert.equal((await request('/oauth/register',{redirect_uris:['https://evil.example']})).status,400);
  const {client_id} = await (await request('/oauth/register',{redirect_uris:[redirect_uri]})).json();
  const code_verifier = secret(), code_challenge = createHash('sha256').update(code_verifier).digest('base64url');
  const args = {redirect_uri,client_id,resource:origin+'/mcp',state:secret(),response_type:'code',
    code_challenge_method:'S256',code_challenge};
  const form = await request('/oauth/authorize?'+new URLSearchParams(args));
  assert.equal(form.status,200);
  assert.equal(form.headers.get('Referrer-Policy'),'strict-origin');
  const opaque = new Request(origin+'/oauth/authorize',{method:'POST',headers:{Origin:'null'},
    body:new URLSearchParams({...args,passcode:env.OAUTH_PASSCODE})});
  assert.equal((await worker.fetch(opaque,env)).status,403);
  assert.equal((await request('/oauth/authorize',new URLSearchParams(args))).status,403);
  const auth = await request('/oauth/authorize',new URLSearchParams({...args,passcode:env.OAUTH_PASSCODE}));
  assert.equal(auth.status,303);
  const query = new URL(auth.headers.get('Location')).searchParams;
  assert.equal(query.get('iss'),origin);
  assert.equal(query.get('state'),args.state);
  const redeem = verifier=>request('/oauth/token',new URLSearchParams({redirect_uri,client_id,
    code:query.get('code'),grant_type:'authorization_code',code_verifier:verifier}));
  assert.equal((await redeem(secret())).status,400);
  const {access_token} = await (await redeem(code_verifier)).json();
  assert.equal((await redeem(code_verifier)).status,400);
  const rpc = async (method,params={})=>{
    const res = await request('/mcp',{jsonrpc:'2.0',id:1,method,params},access_token);
    const text = await res.text();
    assert(Buffer.byteLength(text)<28000);
    const msg = JSON.parse(text);
    assert.equal(msg.id,1,text.slice(0,120));
    return msg.result;
  };
  assert.equal((await rpc('initialize',{protocolVersion:'2025-03-26'})).protocolVersion,'2025-03-26');
  assert.equal((await rpc('tools/list')).tools.length,7);
  assert.equal((await request('/mcp',{jsonrpc:'2.0',method:'notifications/initialized'},access_token)).status,202);
  const call = async (name,args={})=>{
    const response = await rpc('tools/call',{name,arguments:args});
    const data = JSON.parse(response.content[0].text);
    assert(!response.isError,JSON.stringify(data));
    return data;
  };
  assert.equal((await call('get_study_overview')).totals.questionsTotal,bank.length);
  const saved = await call('sync_study_progress',{questions:{[qid]:{done:true,attempts:1}},
    lessons:{L04_02:{manualMastered:true,checks:{0:1}}},notes:{[qid]:'笔记'},
    chatSession:{id:'test',title:'学习',summary:'摘要',linkedLessons:['L04_02']}});
  assert.equal(saved.updatedAt,time+11);
  assert.equal(saved.totals.lessonsDone,1);
  await call('sync_study_progress',{flashcards:{fc_001:{status:'good'}}});
  assert.equal((await call('list_chat_sessions')).items[0].id,'test');
  const raw = JSON.parse(docs.get('chatgpt.json')).state;
  assert.equal(raw.questions[qid].attempts,3);
  assert.equal(raw.questions[qid].starred,true);
  assert.equal(raw.notes[qid].text,'笔记');
  assert(!('theme' in raw || 'font' in raw));
  assert.equal(docs.get('pc.json'),initial);
  assert.equal(locked,false);
});

test('REST, real course data, hidden answers and pagination',async ()=>{
  const api = async (path,p)=>{
    const res = await request('/api/v1/'+path,p,env.MCP_SECRET);
    const data = await res.json();
    assert(data.ok,JSON.stringify(data));
    return data;
  };
  assert.equal((await request('/api/v1/overview',undefined,secret())).status,401);
  const spec = await (await request('/openapi.json')).json();
  assert.equal(spec.openapi,'3.1.0');
  assert.equal(Object.keys(spec.paths).length,7);
  assert.equal((await api('overview')).stages.length,8);
  assert((await api('search',{query:'关系'})).items.length);
  const hidden = (await api('questions',{ids:[qid]})).items[0];
  for (const key of ['answer','answer_key','explanation','userAns','note','userDraft','blanks','rubric_steps']) assert(!(key in hidden));
  assert.equal(hidden.blankCount,fill.blanks.length);
  assert(!('userDraft' in hidden.history || 'userAns' in hidden.history || 'explanation' in hidden.history));
  const shown = (await api('questions',{ids:[qid],includeAnswers:true})).items[0];
  assert.deepEqual(shown.userDraft,{0:'1/8'});
  assert.equal(shown.blanks.length,fill.blanks.length);
  assert('rubric_steps' in shown && 'multi_select' in shown && 'has_official_answer' in shown);
  for (const stage of ['01','08']) {
    assert.equal((await api('reference',{type:'manual',stage})).items[0].code,'CH'+stage);
    assert((await api('reference',{type:'template',stage})).items.length);
  }
  const tpl = (await api('reference',{type:'template',id:'tpl_01'})).items[0];
  assert(tpl.text && tpl.code_raw && !tpl.content_html);
  assert((await api('reference',{type:'digest',questionId:qid})).items[0].core_formula);
  assert.equal((await api('reference',{type:'digest',questionId:qid})).items.length,1);
  for (const type of ['manual','flashcards','toc','slides','template'])
    assert((await api('reference',{type,limit:1})).items.length);
  assert((await api('lessons/L04_02')).ok);
  const expected = {items:[{id:qid, text:'长内容📖'.repeat(12000)}]};
  let text = '', offset = 0;
  do {
    const page = pageResult(expected,offset);
    assert(page.truncated);
    text += page.jsonPart;
    offset = page.nextOffset;
  } while (offset);
  assert.deepEqual(JSON.parse(text),expected);
  const before = docs.get('chatgpt.json');
  for (const delta of [{questions:{[qid]:{userDraft:'x'}}},{theme:'paper'},{notes:{bad:'test'}},{questions:{[qid]:{updatedAt:1}}},{}])
    assert.equal((await request('/api/v1/sync',delta,env.MCP_SECRET)).status,400);
  assert.equal(docs.get('chatgpt.json'),before);
  assert(!locked);
});

test('math survives HTML cleanup and the wrong Drive path fails closed',()=>{
  const strip = vm.runInNewContext(file('../gas/Code.gs')+'\nstripHtmlToText');
  assert.equal(strip('<p>$a<b<c$ 与 $P(X>1)$</p>'),'$a<b<c$ 与 $P(X>1)$');
  const name = root.getName;
  try {
    root.getName = ()=>'other';
    const result = gas({postData:{contents:JSON.stringify({secret:env.GAS_SHARED_SECRET,action:'overview',params:{}})}});
    assert.equal(JSON.parse(result).ok,false);
  } finally {root.getName=name;}
});

test('SVG text and labels are removed',()=>{
  assert.equal(stripHtmlToText('<svg><text>答案</text></svg>题干'),'[图示见网页端原题] 题干');
});
const questions = rows => runAction('questions',{},name => name==='questions' ? {questions:rows} : JSON.parse(file('../../data/'+name+'.json')),loadDevices(null),null).items;
test('multi_select remains public without solutions',()=>{
  const q=bank.find(x=>x.multi_select && x.visualizer_id);
  const [result]=questions([q]);
  assert.equal(result.multi_select,true);
  assert.equal(result.visualizer_id,q.visualizer_id);
  for(const key of ['answer','answer_key','hint1','rubric_steps','blanks','userDraft','needs_table']) assert(!(key in result));
});
test('plain stem and HTML option fallbacks',()=>{
  const [result]=questions([{...bank[0],stem_html:'',stem:'题干',options:[{key:'A',html:'<b>文字</b>'}]}]);
  assert.equal(result.stem,'题干');
  assert.equal(result.options[0].text,'文字');
});
const sendGas=(action,params={})=>JSON.parse(gas({postData:{contents:JSON.stringify({secret:env.GAS_SHARED_SECRET,action,params})}}));
test('absent sync or devices is read-only and fully initialized',()=>{
  const ctx=loadDevices(null);
  assert.equal(ctx.max,0);
  assert.equal(ctx.devices.length,0);
  for(const k of ['questions','lessons','flashcards','notes','chatSessions','checklist']) assert(ctx[k]);
  const original=root.getFoldersByName;
  try {
    for(const sync of [null,{getFoldersByName:()=>iter([])}]){
      root.getFoldersByName=n=>iter([n==='data'?data:sync].filter(Boolean));
      assert(sendGas('overview').ok);
    }
  } finally { root.getFoldersByName=original; }
});
test('owner authorization without pad7',()=>{
  const pad=docs.get('pad7.json');
  docs.delete('pad7.json');
  try { assert.equal(authorizeDiscreteMath().hasPad,false); }
  finally { docs.set('pad7.json',pad); }
});
test('first write creates folders inside lock and rejects duplicates',()=>{
  const original=root.getFoldersByName, saved=new Map(docs);
  const made=[];
  const sync={getFoldersByName:()=>iter([]),createFolder(n){assert(locked);made.push(n);return dir;}};
  const write=()=>sendGas('sync_progress',{questions:{[qid]:{done:true}}});
  try {
    docs.clear();
    root.getFoldersByName=n=>iter(n==='data'?[data]:[]);
    root.createFolder=n=>{assert(locked);made.push(n);return sync;};
    assert(write().ok);
    assert.deepEqual(made,['sync','devices']);
    assert(docs.has('chatgpt.json'));
    const after=docs.get('chatgpt.json');
    for(const folders of [[sync,sync],[{getFoldersByName:()=>iter([dir,dir])}]]){
      root.getFoldersByName=n=>iter(n==='data'?[data]:folders.slice());
      assert.equal(write().error,'duplicate');
      assert(!locked);
      assert.equal(docs.get('chatgpt.json'),after);
    }
  } finally {
    root.getFoldersByName=original;delete root.createFolder;
    docs.clear();for(const [name,v] of saved) docs.set(name,v);
  }
});
