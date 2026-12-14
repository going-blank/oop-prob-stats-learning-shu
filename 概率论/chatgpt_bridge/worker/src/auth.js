const utf8 = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const un64 = s => Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
const now = () => Math.floor(Date.now()/1000);
const digest = s => crypto.subtle.digest('SHA-256',utf8.encode(s));
export const json = (x,status=200,headers={}) => Response.json(x,{status,headers:{'Cache-Control':'no-store',...headers}});
export async function matches(secret,value) {
  if (!secret || secret.length<32 || !value) return false;
  const a = new Uint8Array(await digest(secret)), b = new Uint8Array(await digest(value));
  let diff = 0;
  for (let i=0;i<a.length;i++) diff |= a[i]^b[i];
  return diff===0;
}

async function key(env) {
  if (!(env.OAUTH_SIGNING_KEY?.length>=32)) throw Error('missing key');
  return crypto.subtle.importKey('raw',utf8.encode(env.OAUTH_SIGNING_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function sign(env,claims,ttl) {
  const body = b64(utf8.encode(JSON.stringify({alg:'HS256',typ:'JWT'})))+'.'+
    b64(utf8.encode(JSON.stringify({...claims,exp:now()+ttl})));
  return body+'.'+b64(await crypto.subtle.sign('HMAC',await key(env),utf8.encode(body)));
}
async function verify(env,token,iss,kind) {
  try {
    const parts = token.split('.');
    if (parts.length!==3 || token.length>10000) return;
    const [header,payload,sig] = parts;
    if (!await crypto.subtle.verify('HMAC',await key(env),un64(sig),utf8.encode(header+'.'+payload))) return;
    const c = JSON.parse(new TextDecoder().decode(un64(payload)));
    if (c.iss===iss && c.kind===kind && c.exp>now() && c.aud===iss+'/mcp') return c;
  } catch { return; }
}
export const access = (env,token,iss) => verify(env,token,iss,'access');
const clientId = async uri => 'study-'+b64(await digest(uri));
const allowed = (env,uri) => typeof uri==='string' && uri.startsWith('https://') &&
  (env.OAUTH_REDIRECT_URI||'https://chatgpt.com/connector_platform_oauth_redirect')===uri;
const bad = (error='invalid_request',status=400) => json({error},status);

export async function oauth(req,env,url) {
  const {origin:iss,pathname:path} = url, aud = iss+'/mcp';
  const post = req.method==='POST';
  if (['/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp'].includes(path))
    return json({resource:aud,authorization_servers:[iss],scopes_supported:['study'],bearer_methods_supported:['header']});
  if (path==='/.well-known/oauth-authorization-server')
    return json({issuer:iss,authorization_endpoint:iss+'/oauth/authorize',token_endpoint:iss+'/oauth/token',
      registration_endpoint:iss+'/oauth/register',response_types_supported:['code'],scopes_supported:['study'],
      authorization_response_iss_parameter_supported:true,grant_types_supported:['authorization_code'],
      token_endpoint_auth_methods_supported:['none'],code_challenge_methods_supported:['S256']});
  if (!env.DB || !(env.OAUTH_SIGNING_KEY?.length>=32) || !(env.OAUTH_PASSCODE?.length>=32))
    return bad('temporarily_unavailable',503);
  if (path==='/oauth/register' && post) {
    const {redirect_uris:uris} = await req.json();
    if (!Array.isArray(uris) || uris.length!==1 || !allowed(env,uris[0])) return bad('invalid_redirect_uri');
    return json({client_id:await clientId(uris[0]),redirect_uris:uris,token_endpoint_auth_method:'none',
      grant_types:['authorization_code'],response_types:['code']},201);
  }
  const p = Object.fromEntries(post ? new URLSearchParams(await req.text()) : url.searchParams);
  if (!allowed(env,p.redirect_uri) || p.client_id!==await clientId(p.redirect_uri)
    || (p.resource && p.resource!==aud)) return bad();
  if (path==='/oauth/authorize') {
    if (p.response_type!=='code' || p.code_challenge_method!=='S256' || !/^[\w-]{43}$/.test(p.code_challenge)
      || (p.scope && p.scope!=='study') || !p.state || p.state.length>2048) return bad();
    if (!post) {
      const hidden = ['client_id','redirect_uri','code_challenge','code_challenge_method','response_type','state','resource','scope']
        .filter(k=>p[k]).map(k=>'<input type="hidden" name="'+k+'" value="'+p[k].replaceAll('&','&amp;')
          .replaceAll('"','&quot;').replaceAll('<','&lt;')+'">').join('');
      return new Response('<!doctype html><meta charset="utf-8"><title>学习授权</title><h2>允许 ChatGPT 读取概率论与数理统计课程及进度，并写入学习记录？</h2>'+
        '<p>仅在你刚刚发起连接时继续。</p><form method="post" action="/oauth/authorize">'+hidden+
        '<label>授权口令 <input type="password" name="passcode" required></label><button>确认授权</button></form>',
        // no-referrer turns a browser form POST's Origin into "null", breaking the check below.
        {headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'strict-origin',
          'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"}});
    }
    if (req.headers.get('Origin')!==iss || !await matches(env.OAUTH_PASSCODE,p.passcode)) return bad('access_denied',403);
    const id = crypto.randomUUID();
    const code = await sign(env,{kind:'code',iss,aud,id,client:p.client_id,challenge:p.code_challenge},300);
    await env.DB.prepare('DELETE FROM codes WHERE expires <= ?').bind(now()).run();
    await env.DB.prepare('INSERT INTO codes(id,expires) VALUES (?,?)').bind(id,now()+300).run();
    const dest = new URL(p.redirect_uri);
    for (const [k,v] of Object.entries({code,state:p.state,iss})) dest.searchParams.set(k,v);
    return new Response(null,{status:303,headers:{Location:dest.href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  }
  if (path==='/oauth/token' && post) {
    const c = await verify(env,p.code,iss,'code');
    if (p.grant_type!=='authorization_code' || !c || c.client!==p.client_id ||
        !/^[\w.~-]{43,128}$/.test(p.code_verifier) || c.challenge!==b64(await digest(p.code_verifier))) return bad('invalid_grant');
    const used = await env.DB.prepare('DELETE FROM codes WHERE id = ? AND expires > ?').bind(c.id,now()).run();
    if (used.meta.changes!==1) return bad('invalid_grant');
    return json({access_token:await sign(env,{kind:'access',iss,aud,scope:'study',sub:'owner'},86400),
      token_type:'Bearer',expires_in:86400,scope:'study'});
  }
  return bad('not_found',404);
}
