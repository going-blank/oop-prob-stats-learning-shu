// One private Drive root. Only sync/devices/chatgpt.json may be written.
const fields = {
  lessons: ['completed','manualMastered','checks'],
  questions: ['done','userAns','isRight','wrong','partial','mastery','attempts','wrongCount','starred'],
  flashcards: ['status','count'], notes: ['text'],
  chatSessions: ['title','summary','topics','stages','masteredPoints','weakPoints',
    'nextRecommendation','linkedLessons','linkedQuestions']
};
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const own = (x,k) => Object.prototype.hasOwnProperty.call(x,k);
const check = ok => { if (!ok) throw Error('invalid'); };
const bytes = s => Utilities.newBlob(s).getBytes().length;
const recent = map => Object.entries(map).sort((a,b) => b[1].updatedAt-a[1].updatedAt);

function unique(it, optional) {
  if (optional && !it.hasNext()) return null;
  if (!it.hasNext()) throw Error('folder');
  const item = it.next();
  if (it.hasNext()) throw Error('duplicate');
  return item;
}

// The external deployment substitutes only a SHA-256 verifier, never the shared secret.
const ROOT_FOLDER_ID = '1b1_kTNFTiFMOadKqNXxTApR5FSza-Klc';
const SECRET_HASH = 'DEPLOY_SHA256';
function digestHex(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8)
    .map(x=>(x & 255).toString(16).padStart(2,'0')).join('');
}
function verifiedRoot() {
  const root = DriveApp.getFolderById(ROOT_FOLDER_ID);
  let folder = root;
  for (const name of ['离散数学','同步内容','大二下期末考试']) {
    check(folder.getName()===name);
    folder = unique(folder.getParents());
  }
  check(folder.getId()===DriveApp.getRootFolder().getId());
  return root;
}
function resolveDevicesDir(root, create) {
  function child(parent, name) {
    const folder = unique(parent.getFoldersByName(name), true);
    return folder || (create ? parent.createFolder(name) : null);
  }
  const sync = child(root, 'sync');
  return sync && child(sync, 'devices');
}

function authorizeDiscreteMath() {
  const root = verifiedRoot();
  const data = unique(root.getFoldersByName('data'));
  const curriculum = readJson(unique(data.getFilesByName('curriculum.json')));
  check(Array.isArray(curriculum.stages) && curriculum.stages.length === 8);
  const dir = resolveDevicesDir(root, false);
  const file = dir && unique(dir.getFilesByName('pad7.json'), true);
  if (file) readJson(file);
  return {ok:true, hasPad:!!file};
}

function doPost(e) {
  const reply = data => ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
  try {
    const req = JSON.parse(e.postData.contents);
    if (typeof req.secret!=='string' || req.secret.length<32 || digestHex(req.secret)!==SECRET_HASH) return reply({ok:false,error:'Unauthorized'});
    check(bytes(e.postData.contents) <= 68000 && object(req.params));
    const root = verifiedRoot();
    const folder = (dir,name) => unique(dir.getFoldersByName(name));
    const data = folder(root,'data');
    const cache = Object.create(null);
    const read = name => cache[name] || (cache[name] = readJson(unique(data.getFilesByName(name+'.json'))));
    const lock = req.action === 'sync_progress' ? LockService.getScriptLock() : null;
    if (lock) lock.waitLock(15000);
    try {
      const dir = resolveDevicesDir(root, !!lock);
      const state = loadDevices(dir);
      const result = runAction(req.action, req.params, read, state, dir);
      return reply(pageResult(result, req.params.offset || 0));
    } finally { if (lock) lock.releaseLock(); }
  } catch (err) {
    const safe = ['invalid','folder','duplicate','device'].includes(err.message);
    return reply({ok:false,error:safe ? err.message : 'Drive request failed'});
  }
}

// Measure the escaped JSON too, since MCP wraps the payload in a text field.
function pageResult(result, offset) {
  const json = JSON.stringify(result);
  check(Number.isInteger(offset) && offset >= 0 && offset < json.length);
  if (!offset && bytes(JSON.stringify(json)) < 25000) return result;
  let end = Math.min(offset+5000, json.length);
  while (bytes(JSON.stringify(JSON.stringify(json.slice(offset,end)))) >= 24000)
    end = offset + Math.floor((end-offset)*0.8);
  if (/[\uD800-\uDBFF]/.test(json[end-1])) end--;
  return {ok:true,truncated:true,jsonPart:json.slice(offset,end),nextOffset:end<json.length?end:null};
}

function readJson(file) {
  return JSON.parse(file.getBlob().getDataAsString('UTF-8'));
}

function ms(value, fallback) {
  if (typeof value === 'string' && !/^\d+$/.test(value)) {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : fallback;
  }
  if (!['string','number'].includes(typeof value) || !Number.isFinite(+value) || +value<0) return fallback;
  return Math.floor(+value>0 && +value<1e10 ? +value*1000 : +value);
}

function loadDevices(dir) {
  const devices = [], files = dir && dir.getFiles(), seen = new Set();
  while (files && files.hasNext()) {
    const file = files.next(), name = file.getName();
    if (!/^[a-zA-Z0-9_-]{1,64}\.json$/.test(name)) continue;
    if (seen.has(name)) throw Error('duplicate');
    seen.add(name);
    const raw = readJson(file);
    if (!object(raw) || (own(raw,'state') && !object(raw.state))) throw Error('device');
    const state = raw.state || raw;
    const updatedAt = ms(raw.updatedAt,ms(state.updatedAt,file.getLastUpdated().getTime()));
    devices.push({id:name.slice(0,-5),updatedAt,state,file});
  }
  devices.sort((a,b) => a.updatedAt-b.updatedAt || (a.id<b.id?-1:1));
  const ctx = {devices,max:0}, buckets = Object.keys(fields).concat('checklist');
  const ranks = {}, drafts = new Map();
  for (const b of buckets) {
    ctx[b] = Object.create(null);
    ranks[b] = Object.create(null);
  }
  for (const d of devices) {
    const t = ms(d.state.updatedAt,d.updatedAt);
    ctx.max = Math.max(ctx.max,t,d.updatedAt);
    for (const b of buckets) {
      if (own(d.state,b) && !object(d.state[b])) throw Error('device');
      for (const [id,r] of Object.entries(d.state[b] || {})) {
        const time = ms(r && r.updatedAt,t);
        ctx.max = Math.max(ctx.max,time);
        if (b==='questions' && object(r) && own(r,'userDraft') &&
            (!drafts.has(id) || drafts.get(id).time<=time)) drafts.set(id,{time,value:r.userDraft});
        if (!own(ranks[b],id) || time >= ranks[b][id]) {
          ranks[b][id] = time;
          ctx[b][id] = r;
        }
      }
    }
  }
  for (const [id,draft] of drafts) {
    const q = ctx.questions[id];
    if (object(q) && !own(q,'userDraft')) ctx.questions[id] = {...q,userDraft:draft.value};
  }
  return ctx;
}

function mastered(l,r={}) {
  const checks = l.checks || (l.mini_check?[l.mini_check]:[]);
  return !!r.manualMastered || (checks.length>0 && checks.every((c,i) => {
    const a = r.checks && r.checks[i] !== undefined ? r.checks[i] : (i===0?r.miniChoice:null);
    return a != null && Number(a) === Number(c.correct);
  }));
}

function overview(read,s,params) {
  const questions = read('questions').questions, cards = read('flashcards').cards;
  const stages = read('curriculum').stages.map(({code,title,lessons}) => {
    const q = questions.filter(x => x.stage===code).map(x => s.questions[x.id] || {});
    return {code,title,lessons:lessons.map(l => ({id:l.id,title:l.title,mastered:mastered(l,s.lessons[l.id])})),
      qTotal:q.length,qDone:q.filter(x=>x.done).length,qRight:q.filter(x=>x.isRight===true).length,
      qWrong:q.filter(x=>x.wrong).length};
  });
  const ls = stages.flatMap(x=>x.lessons), sum = key => stages.reduce((n,x)=>n+x[key],0);
  const totals = {lessonsTotal:ls.length,lessonsDone:ls.filter(l=>l.mastered).length,
    questionsTotal:questions.length,questionsDone:sum('qDone'),questionsRight:sum('qRight'),
    questionsWrong:sum('qWrong'),flashcardsTotal:cards.length,
    flashcardsMastered:cards.filter(c=>(s.flashcards[c.id]||{}).status==='good').length};
  return {ok:true,totals,stages,devices:s.devices.map(({id,updatedAt})=>({id,updatedAt})).sort((a,b)=>b.updatedAt-a.updatedAt || (a.id<b.id?-1:1)),
    recentWrongQuestionIds:params.includeWrongIds===false?undefined:recent(s.questions).filter(([,q])=>q.wrong).slice(0,20).map(([id])=>id),
    suggestedNextLessons:ls.filter(l=>!l.mastered).slice(0,3).map(l=>l.id),
    recentChatSessions:recent(s.chatSessions).slice(0,5).map(([id,r])=>({id,title:r.title.slice(0,100),
      summary:r.summary.slice(0,300),weakPoints:(r.weakPoints||[]).slice(0,4).map(x=>x.slice(0,80)),
      nextRecommendation:(r.nextRecommendation||'').slice(0,150)}))};
}

function validateField(k,v,db,id) {
  if (['attempts','wrongCount','count'].includes(k)) check(Number.isInteger(v) && v>=0 && v<=1000000);
  else if (['done','isRight','wrong','partial','starred','completed','manualMastered'].includes(k)) check(typeof v==='boolean');
  else if (k==='checks') {
    check(object(v) && Object.keys(v).length);
    for (const [i,a] of Object.entries(v)) {
      const c = db.lessons.get(id).checks[i];
      check(/^(0|[1-9]\d*)$/.test(i) && c && Number.isInteger(a) && a>=0 && a<c.choices.length);
    }
  } else if (['topics','stages','masteredPoints','weakPoints','linkedLessons','linkedQuestions'].includes(k)) {
    check(Array.isArray(v) && v.length<=30);
    for (const x of v) {
      check(typeof x==='string' && x.length && Array.from(x).length<=300);
      if (k==='linkedLessons') check(db.lessons.has(x));
      if (k==='linkedQuestions') check(db.questions.has(x));
      if (k==='stages') check(/^0[1-8]$/.test(x));
    }
  } else if (k==='status') check(['hard','fuzzy','good'].includes(v));
  else if (k==='mastery') check(['bad','partial','good'].includes(v));
  else check(typeof v==='string' && Array.from(v).length<=5000);
}

function syncProgress(p,read,s,dir) {
  const index = rows => new Map(rows.map(r=>[r.id,r]));
  const db = {lessons:index(materials('curriculum',read)),questions:index(read('questions').questions),
    flashcards:index(read('flashcards').cards)};
  db.notes = db.questions;
  const old = s.devices.find(d=>d.id==='chatgpt');
  if (old) check(Object.keys(old.state).every(k=>own(fields,k) ||
    ['updatedAt','deviceId','theme','font','prefsUpdatedAt','checklist'].includes(k)));
  const updatedAt = Math.max(Date.now(),s.max+1), state = {updatedAt}, counts = {};
  for (const b of Object.keys(fields)) state[b] = old && old.state[b] || Object.create(null);
  if (own(p,'chatSession')) {
    check(!own(p,'chatSessions') && object(p.chatSession) && typeof p.chatSession.id==='string');
    const {id,...r} = p.chatSession;
    p.chatSessions = {[id]:r};
    delete p.chatSession;
  }
  check(Object.keys(p).length);
  for (const [b,entries] of Object.entries(p)) {
    check(own(fields,b) && object(entries));
    counts[b] = Object.keys(entries).length;
    check(counts[b]>0 && counts[b]<=50);
    for (const [id,value] of Object.entries(entries)) {
      if (b==='chatSessions') check(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(id) &&
        !['constructor','prototype','toString'].includes(id));
      else check(db[b].has(id));
      const patch = b==='notes' && typeof value==='string' ? {text:value} : value;
      check(object(patch) && Object.keys(patch).length);
      const r = object(s[b][id]) ? {...s[b][id]} : {};
      for (const [k,v] of Object.entries(patch)) {
        check(fields[b].includes(k));
        validateField(k,v,db,id);
        if (['count','attempts','wrongCount'].includes(k)) r[k] = Math.max(r[k]||0,v);
        else if (k==='checks') r.checks = {...r.checks,...v};
        else r[k] = v;
      }
      if (b==='chatSessions') check(r.title && r.summary);
      if (b==='lessons') r.completed = mastered(db.lessons.get(id),r);
      state[b][id] = s[b][id] = {...r,updatedAt};
    }
  }
  const totals = overview(read,s,{}).totals;
  const text = JSON.stringify({deviceId:'chatgpt',updatedAt,state});
  check(bytes(text)<=8.5*1024*1024);
  if (old) old.file.setContent(text);
  else dir.createFile('chatgpt.json',text,'application/json');
  return {ok:true,updatedAt,counts,totals};
}

function stripHtmlToText(html) {
  return String(html || '').replace(/<svg\b[\s\S]*?<\/svg>/gi, ' [图示见网页端原题] ').replace(/<pre\b[^>]*>/gi,'\n~~~\n').replace(/<\/pre>/gi,'\n~~~\n')
    .replace(/<br\s*\/?>|<\/(?:p|div|li|tr|h\d)>/gi,'\n').replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$|<\/?[a-zA-Z][^<>]*>/g, token=>token.startsWith('$')?token:'')
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&nbsp;/g,' ')
    .replace(/&#(?:x27|39);/gi,"'").replace(/&amp;/g,'&').replace(/\n{3,}/g,'\n\n').trim();
}

// Templates can cover several chapters. Keys are stable course IDs.
const templateStages = {
  "tpl_01": [
    "01"
  ],
  "tpl_02": [
    "02"
  ],
  "tpl_03": [
    "02"
  ],
  "tpl_04": [
    "03"
  ],
  "tpl_05": [
    "04"
  ],
  "tpl_06": [
    "05",
    "06"
  ],
  "tpl_07": [
    "07"
  ],
  "tpl_08": [
    "08"
  ],
  "tpl_09": [
    "01"
  ],
  "tpl_10": [
    "02"
  ],
  "tpl_11": [
    "02"
  ],
  "tpl_12": [
    "03"
  ],
  "tpl_13": [
    "04"
  ],
  "tpl_14": [
    "04"
  ],
  "tpl_15": [
    "04"
  ],
  "tpl_16": [
    "05"
  ],
  "tpl_17": [
    "05"
  ],
  "tpl_18": [
    "06"
  ],
  "tpl_19": [
    "06"
  ],
  "tpl_20": [
    "06"
  ],
  "tpl_21": [
    "07",
    "08"
  ],
  "tpl_22": [
    "08"
  ]
};
const matchesStage = (r,stage) => !stage || stage===r.stage || !!r.stages?.includes(stage);
const scopes = ['curriculum','questions','digests','flashcards','manuals','templates','textbook_toc','slides'];
function materials(scope,read) {
  switch (scope) {
    case 'curriculum': return read(scope).stages.flatMap(st=>st.lessons.map(l=>({...l,stage:st.code})));
    case 'questions': return read(scope).questions.map(q=>({id:q.id,stage:q.stage,topics:q.topics,
      multi_select:!!q.multi_select,visualizer_id:q.visualizer_id,stem:stripHtmlToText(q.stem_html) || q.stem || '',options:(q.options||[]).map(({key,text,html})=>({key,text:text || stripHtmlToText(html)}))}));
    case 'digests': return read(scope).digests;
    case 'flashcards': return read(scope).cards;
    case 'manuals': return read(scope).items.map(({html,code,...r})=>({...r,code,stage:/^CH0[1-8]$/.test(code)?code.slice(2):undefined,text:stripHtmlToText(html)}));
    case 'templates': return read(scope).items.map(({content_html,...r})=>({...r,text:stripHtmlToText(content_html),
      stages:Array.isArray(r.stages) ? r.stages : (templateStages[r.id] || [])}));
    case 'textbook_toc': return read(scope).entries;
    case 'slides': {
      const {files,pages} = read('slides_index');
      const stages = new Map(files.map(f=>[f.id,f.stage]));
      return pages.map(r=>({...r,id:r.file_id+'-'+r.page,stage:stages.get(r.file_id)}));
    }
    default: throw Error('invalid');
  }
}

function search(p,read) {
  const words = p.query.toLowerCase().trim().split(/\s+/).slice(0,10);
  check(words[0]);
  const hits = [];
  for (const scope of new Set(p.scopes || scopes)) {
    for (const r of materials(scope,read)) {
      if (!matchesStage(r,p.stage)) continue;
      const title = String(r.title || r.front || r.stem || r.id).slice(0,100);
      const text = JSON.stringify(r), low = text.toLowerCase();
      let score = 0, start = text.length;
      for (const w of words) {
        const i = low.indexOf(w);
        if (i<0) continue;
        start = Math.min(start,i);
        score += title.toLowerCase().includes(w) ? 4 : 1;
      }
      if (score) hits.push({scope,id:r.id,title,stage:r.stage,score,
        excerpt:text.slice(Math.max(0,start-45)).slice(0,200)});
    }
  }
  return hits.sort((a,b)=>b.score-a.score).slice(0,Math.min(p.limit||8,15));
}

function runAction(action,p,read,s,dir) {
  if (action==='sync_progress') return syncProgress(p,read,s,dir);
  if (action==='overview') return overview(read,s,p);
  const match = r => matchesStage(r,p.stage);
  let items;
  if (action==='search') items = search(p,read);
  else if (action==='list_sessions')
    items = recent(s.chatSessions).slice(0,Math.min(p.limit||10,50)).map(([id,r])=>({...r,id}));
  else if (action==='lesson') {
    const lesson = materials('curriculum',read).find(l=>l.id===p.lessonId);
    check(lesson);
    return {ok:true,lesson,mastered:mastered(lesson,s.lessons[lesson.id])};
  } else if (action==='questions') {
    items = read('questions').questions.filter(q=>{
      const r = s.questions[q.id] || {};
      return match(q) && (!p.ids || p.ids.includes(q.id)) && (!p.qtype || p.qtype===q.question_type)
        && (!p.topic || JSON.stringify([q.topics,q.subtopics,stripHtmlToText(q.stem_html)]).toLowerCase().includes(p.topic.toLowerCase()))
        && (!p.status || p.status==='all' || (p.status==='todo'?!r.done:!!r[p.status]));
    }).slice(0,Math.min(p.limit||5,10)).map(q=>{
      const record = s.questions[q.id] || {};
      const {userAns,userDraft} = record;
      const history = {};
      for (const key of [...fields.questions,'updatedAt']) {
        if (key !== 'userAns' && own(record,key)) history[key] = record[key];
      }
      const {id,stage,question_type,topics,points} = q;
      const result = {id,stage,question_type,topics,points,blankCount:(q.blanks||[]).length,
        has_official_answer:q.has_official_answer,multi_select:!!q.multi_select,visualizer_id:q.visualizer_id,stem:stripHtmlToText(q.stem_html) || q.stem || '',
        options:(q.options||[]).map(({key,text,html})=>({key,text:text || stripHtmlToText(html)})),history};
      if (p.includeAnswers===true) Object.assign(result,{answer:q.answer,answer_key:q.answer_key,
        hint1:q.hint1,hint2:q.hint2,explanation:stripHtmlToText(q.explanation_html),
        blanks:q.blanks,rubric_steps:q.rubric_steps,userDraft,refs:q.refs,userAns,note:s.notes[id]});
      return result;
    });
  } else if (action==='reference') {
    const scope = {digest:'digests',manual:'manuals',template:'templates',toc:'textbook_toc',
      slides:'slides',flashcards:'flashcards'}[p.type];
    const id = p.questionId ? read('digests').question_map[p.questionId] : p.id;
    if (p.questionId) check(scope==='digests' && typeof id==='string');
    items = materials(scope,read).filter(r=>match(r) && (!id || id===r.id)
      && (!p.deck || p.deck===r.deck) && (!p.category || p.category===r.category)
      && (!p.query || JSON.stringify(r).toLowerCase().includes(p.query.toLowerCase()))
      && (!p.status || p.status==='all' || ((s.flashcards[r.id]||{}).status||'todo')===p.status))
      .slice(0,Math.min(p.limit||10,10)).map(r=>{
        if (scope==='flashcards') return {...r,history:s.flashcards[r.id]};
        if (!id && ['manuals','templates'].includes(scope)) return {id:r.id,title:r.title,category:r.category,stage:r.stage,stages:r.stages,code:r.code};
        return r;
      });
  } else throw Error('invalid');
  return {ok:true,items};
}
