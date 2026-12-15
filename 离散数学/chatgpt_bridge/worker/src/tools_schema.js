const str = {type:'string',minLength:1,maxLength:300};
const text = {type:'string',maxLength:5000};
const bool = {type:'boolean'};
const integer = (minimum,maximum) => ({type:'integer',minimum,maximum});
const count = integer(0,1000000);
const choice = (...values) => ({type:'string',enum:values});
const list = (items=str) => ({type:'array',items,maxItems:30});
const obj = (properties,required=[]) => ({type:'object',properties,required,additionalProperties:false});
const map = additionalProperties => ({type:'object',minProperties:1,maxProperties:50,additionalProperties});
const stage = choice('01','02','03','04','05','06','07','08');
const session = {title:str,summary:{...text,minLength:1},topics:list(),stages:list(stage),masteredPoints:list(),
  weakPoints:list(),nextRecommendation:text,linkedLessons:list(),linkedQuestions:list()};
const delta = {
  lessons:map(obj({manualMastered:bool,completed:bool,checks:map(integer(0,100))})),
  questions:map(obj({done:bool,userAns:text,isRight:bool,wrong:bool,partial:bool,starred:bool,
    mastery:choice('good','bad','partial'),attempts:count,wrongCount:count})),
  flashcards:map(obj({status:choice('hard','fuzzy','good'),count})),
  notes:map({anyOf:[text,obj({text},['text'])]}),
  chatSession:obj({id:str,...session},['id','title','summary']),
  chatSessions:map(obj(session,['title','summary']))
};
const offset = {...integer(0,1e7),description:'大结果按 nextOffset 续取，依次拼接 jsonPart，直到 nextOffset 为 null。'};
const tool = (name,action,method,path,description,props,required=[]) => {
  const read = action!=='sync_progress';
  const inputSchema = obj(read?{...props,offset}:props,required);
  if (!read) inputSchema.minProperties=1;
  return {action,method,path,definition:{name,description,inputSchema,
    annotations:{readOnlyHint:read,destructiveHint:!read,idempotentHint:read,openWorldHint:false}}};
};
export const tools = [
  tool('get_study_overview','overview','get','overview','查看各关进度、错题和近期学习摘要',{includeWrongIds:bool}),
  tool('search_materials','search','post','search','关键词查找讲义、真题和参考资料',{query:str,stage,
    scopes:list(choice('curriculum','questions','digests','flashcards','manuals','templates','textbook_toc','slides')),
    limit:integer(1,15)},['query']),
  tool('get_lesson','lesson','get','lessons/{lessonId}','读取指定讲义和掌握情况',{lessonId:str},['lessonId']),
  tool('get_questions','questions','post','questions','筛选真题，默认隐藏答案和草稿，作答后再取解析',{ids:list(),stage,
    status:choice('wrong','todo','starred','done','all'),qtype:str,topic:str,limit:integer(1,10),includeAnswers:bool}),
  tool('get_reference_material','reference','post','reference','查询精摘、手册、模板、闪卡、教材目录和课件。手册和模板用 id 取正文。',
    {type:choice('digest','manual','template','flashcards','toc','slides'),id:str,questionId:str,stage,category:str,
      deck:choice('concepts','formulas'),query:str,status:choice('todo','hard','fuzzy','good','all'),limit:integer(1,10)},['type']),
  tool('list_chat_sessions','list_sessions','get','sessions','按时间倒序回顾学习记录',{limit:integer(1,50)}),
  tool('sync_study_progress','sync_progress','post','sync','确认后增量写入 chatgpt.json。次数传累计值，笔记按题号。chatSession 与 chatSessions 二选一，禁止传时间戳。',delta)
];

export function valid(s,v) {
  if (s.anyOf) return s.anyOf.some(x=>valid(x,v));
  if (s.enum) return s.enum.includes(v);
  if (s.type==='integer') return Number.isInteger(v) && v>=s.minimum && v<=s.maximum;
  if (s.type==='string') return typeof v==='string' && [...v].length<=(s.maxLength||5000) && v.length>=(s.minLength||0);
  if (s.type==='array') return Array.isArray(v) && v.length<=s.maxItems && v.every(x=>valid(s.items,x));
  if (s.type!=='object') return typeof v===s.type;
  if (!v || typeof v!=='object' || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  if (keys.length<(s.minProperties||0) || keys.length>(s.maxProperties||100)) return false;
  return (s.required||[]).every(k=>Object.hasOwn(v,k)) && keys.every(k=>{
    const schema = Object.hasOwn(s.properties||{},k)?s.properties[k]:s.additionalProperties;
    return schema && valid(schema,v[k]);
  });
}

export function openapi(origin) {
  const paths = {};
  for (const {method,path,definition:d} of tools) {
    const op = {operationId:d.name,summary:d.description,'x-openai-isConsequential':!d.annotations.readOnlyHint,
      responses:{200:{description:'JSON result',content:{'application/json':{schema:{type:'object',additionalProperties:true}}}}}};
    if (method==='get') op.parameters = Object.entries(d.inputSchema.properties).map(([name,schema])=>({
      name,in:name==='lessonId'?'path':'query',required:d.inputSchema.required.includes(name),schema}));
    else op.requestBody = {required:true,content:{'application/json':{schema:d.inputSchema}}};
    paths['/api/v1/'+path] = {[method]:op};
  }
  return {openapi:'3.1.0',info:{title:'Discrete Math Study',version:'1.0.0'},servers:[{url:origin}],paths,
    components:{schemas:{},securitySchemes:{bearer:{type:'http',scheme:'bearer'}}},security:[{bearer:[]}]};
}
