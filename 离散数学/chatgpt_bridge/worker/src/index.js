import {tools,valid,openapi} from './tools_schema.js';
import {access,matches,oauth,json} from './auth.js';

const size = x => new TextEncoder().encode(JSON.stringify(x)).length;
async function call(env,tool,params) {
  if (!valid(tool.definition.inputSchema,params) || size(params)>65536)
    return {ok:false,error:'Invalid arguments'};
  if (!(env.GAS_SHARED_SECRET?.length>=32) ||
      !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(env.GAS_WEBAPP_URL))
    return {ok:false,error:'Bridge not configured'};
  try {
    const res = await fetch(env.GAS_WEBAPP_URL,{
      method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},redirect:'follow',
      body:JSON.stringify({secret:env.GAS_SHARED_SECRET,action:tool.action,params})
    });
    if (res.ok) {
      const data = await res.json();
      if (typeof data?.ok==='boolean' && size(data)<27000) return data;
    }
  } catch { /* Never echo upstream errors or deployment URLs. */ }
  return {ok:false,error:'Drive unavailable or invalid response'};
}

async function mcp(req,env) {
  if (req.method!=='POST') return json({error:'POST required'},405,{Allow:'POST'});
  let id = null;
  const fail = (code,message,status=200) => json({jsonrpc:'2.0',id,error:{code,message}},status);
  const send = result => {
    const body = {jsonrpc:'2.0',id,result};
    return size(body)<28000 ? json(body) : fail(-32603,'Response too large');
  };
  let msg;
  try { msg = await req.json(); } catch { return fail(-32700,'Parse error',400); }
  if (msg?.jsonrpc!=='2.0' || typeof msg.method!=='string') return fail(-32600,'Invalid request',400);
  if (msg.id===undefined) return new Response(null,{status:202});
  if (!['number','string'].includes(typeof msg.id) || size(msg.id)>512) return fail(-32600,'Invalid id',400);
  id = msg.id;
  const p = msg.params || {};
  switch (msg.method) {
    case 'initialize': {
      const versions = ['2025-11-25','2025-06-18','2025-03-26'];
      return send({protocolVersion:versions.includes(p.protocolVersion)?p.protocolVersion:versions[0],
        capabilities:{tools:{}},serverInfo:{name:'discrete-drive-sync',version:'1.0.0'}});
    }
    case 'ping': return send({});
    case 'tools/list': return send({tools:tools.map(t=>t.definition)});
    case 'tools/call': {
      const tool = tools.find(t=>t.definition.name===p.name);
      if (!tool) return fail(-32602,'Unknown tool');
      const result = await call(env,tool,p.arguments ?? {});
      return send({content:[{type:'text',text:JSON.stringify(result)}],isError:!result.ok});
    }
    default: return fail(-32601,'Method not found');
  }
}

async function route(req,env) {
  const url = new URL(req.url), path = url.pathname;
  if (Number(req.headers.get('Content-Length'))>80000) return json({error:'Too large'},413);
  if (path==='/health') return json({ok:true,service:'discrete-study-bridge'});
  if (path==='/openapi.json') return json(openapi(url.origin));
  if (path.startsWith('/.well-known/') || path.startsWith('/oauth/')) return oauth(req,env,url);
  const token = /^Bearer (\S+)$/i.exec(req.headers.get('Authorization')||'')?.[1];
  if (path==='/mcp') {
    const origin = req.headers.get('Origin');
    if (origin && ![url.origin,'https://chatgpt.com'].includes(origin)) return json({error:'Forbidden'},403);
    if (!await access(env,token,url.origin)) return json({error:'Unauthorized'},401,{
      'WWW-Authenticate':'Bearer resource_metadata="'+url.origin+'/.well-known/oauth-protected-resource/mcp", scope="study"'});
    return mcp(req,env);
  }
  if (!path.startsWith('/api/v1/')) return json({error:'Not found'},404);
  if (!await matches(env.MCP_SECRET,token)) return json({error:'Unauthorized'},401);
  const lesson = /^\/api\/v1\/lessons\/([^/]+)$/.exec(path);
  const tool = tools.find(t=>t.method===req.method.toLowerCase() &&
    (lesson ? t.action==='lesson' : path==='/api/v1/'+t.path));
  if (!tool) return json({error:'Not found'},404);
  let params;
  if (req.method==='GET') {
    params = Object.fromEntries(url.searchParams);
    if (lesson) params.lessonId = decodeURIComponent(lesson[1]);
    for (const k of ['limit','offset']) if (Object.hasOwn(params,k)) params[k] = Number(params[k]);
    if (['true','false'].includes(params.includeWrongIds)) params.includeWrongIds = params.includeWrongIds==='true';
  } else params = await req.json();
  const data = await call(env,tool,params);
  return json(data,data.ok?200:400);
}

export default {
  async fetch(req,env) {
    try { return await route(req,env); }
    catch (err) { return json({error:'Request failed'},err instanceof SyntaxError?400:500); }
  }
};
