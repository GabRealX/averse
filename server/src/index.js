/* Worker AVERSE — synchro chiffrée de bout en bout.
   Ne jamais déployer depuis un test automatique : wrangler dev / vitest seulement ici. */
import {corsHeaders, allowedOrigin, json, err, readJson, rateLimit, clientIp, now} from './util.js';
import * as auth from './auth.js';
import * as sync from './sync.js';

const AUTHLIMIT=(ip,route)=>rateLimit(ip+'|'+route, 20, 10*60*1000);
const SYNCLIMIT=(ip)=>rateLimit(ip+'|sync', 300, 60*1000);

async function route(req, env, ctx){
  const url=new URL(req.url);
  const path=url.pathname.replace(/\/+$/,'')||'/';
  const origin=req.headers.get('origin')||'';
  const cors=corsHeaders(origin, env);

  if(req.method==='OPTIONS'){
    if(!allowedOrigin(origin,env))return new Response(null,{status:403,headers:cors});
    return new Response(null,{status:204,headers:cors});
  }

  const withCors=(r)=>{const h=new Headers(r.headers);for(const [k,v] of Object.entries(cors))h.set(k,v);return new Response(r.body,{status:r.status,headers:h});};

  if(req.method==='GET'&&path==='/health')return withCors(json({ok:true,name:'averse-sync'}));

  /* ----- admin : secret Worker, pas une session utilisateur ----- */
  if(path==='/admin/invites'&&req.method==='POST'){
    const ip=clientIp(req);
    if(!AUTHLIMIT(ip,'admin'))return withCors(err(429,'rate','Trop de requêtes, réessaie dans un moment.'));
    let body;try{body=await readJson(req);}catch(e){return withCors(err(e.status||400,e.code||'bad',e.message));}
    return withCors(await auth.adminInvites(env,req,body));
  }

  /* pièces jointes : corps binaire, lu par sync.putBlob (pas de JSON) */
  if(path==='/sync/blob'&&(req.method==='PUT'||req.method==='GET')){
    const sess=await auth.readSession(env,req);
    if(!sess)return withCors(err(401,'auth','Connecte-toi.'));
    if(!SYNCLIMIT(clientIp(req)))return withCors(err(429,'rate','Trop de requêtes, réessaie dans un moment.'));
    return withCors(req.method==='PUT'?await sync.putBlob(env,sess,req,url):await sync.getBlob(env,sess,url));
  }

  let body={};
  if(req.method==='POST'){
    try{body=await readJson(req);}catch(e){return withCors(err(e.status||400,e.code||'bad','Requête invalide.'));}
  }

  const ip=clientIp(req);

  /* ----- auth ----- */
  if(path==='/auth/register/begin'&&req.method==='POST'){
    if(!allowedOrigin(origin,env))return withCors(err(403,'origin','Origine non autorisée.'));
    if(!AUTHLIMIT(ip,'reg'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.registerBegin(env,body,origin));
  }
  if(path==='/auth/register/finish'&&req.method==='POST'){
    if(!allowedOrigin(origin,env))return withCors(err(403,'origin','Origine non autorisée.'));
    if(!AUTHLIMIT(ip,'reg'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.registerFinish(env,body,origin,req));
  }
  if(path==='/auth/login/begin'&&req.method==='POST'){
    if(!allowedOrigin(origin,env))return withCors(err(403,'origin','Origine non autorisée.'));
    if(!AUTHLIMIT(ip,'login'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.loginBegin(env,body,origin));
  }
  if(path==='/auth/login/finish'&&req.method==='POST'){
    if(!allowedOrigin(origin,env))return withCors(err(403,'origin','Origine non autorisée.'));
    if(!AUTHLIMIT(ip,'login'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.loginFinish(env,body,origin,req));
  }
  if(path==='/auth/recover/begin'&&req.method==='POST'){
    if(!AUTHLIMIT(ip,'recover'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.recoverBegin(env,body));
  }
  if(path==='/auth/enroll/begin'&&req.method==='POST'){
    if(!AUTHLIMIT(ip,'enroll'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.enrollBegin(env,body,origin));
  }
  if(path==='/auth/enroll/finish'&&req.method==='POST'){
    if(!AUTHLIMIT(ip,'enroll'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.enrollFinish(env,body,origin,req));
  }
  if(path==='/pair/join'&&req.method==='POST'){
    if(!AUTHLIMIT(ip,'pair'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.pairJoin(env,body));
  }
  if(path==='/pair/ticket'&&req.method==='POST'){
    if(!AUTHLIMIT(ip,'pair'))return withCors(err(429,'rate','Trop de tentatives, réessaie plus tard.'));
    return withCors(await auth.pairEnrollTicket(env,body));
  }

  /* ----- routes authentifiées ----- */
  const sess=await auth.readSession(env,req);
  if(!sess)return withCors(err(401,'auth','Connecte-toi.'));

  if(path==='/auth/logout'&&req.method==='POST')return withCors(await auth.logout(env,sess));
  if(path==='/auth/passkey/begin'&&req.method==='POST')return withCors(await auth.addPasskeyBegin(env,sess,origin));
  if(path==='/auth/passkey/finish'&&req.method==='POST')return withCors(await auth.addPasskeyFinish(env,sess,body,origin));
  if(path==='/me'&&req.method==='GET')return withCors(await sync.me(env,sess));
  if(path==='/sync/pull'&&req.method==='POST'){
    if(!SYNCLIMIT(ip))return withCors(err(429,'rate','Trop de requêtes, réessaie dans un moment.'));
    return withCors(await sync.pull(env,sess,body));
  }
  if(path==='/sync/push'&&req.method==='POST'){
    if(!SYNCLIMIT(ip))return withCors(err(429,'rate','Trop de requêtes, réessaie dans un moment.'));
    return withCors(await sync.push(env,sess,body));
  }
  if(path==='/sync/wrap'&&req.method==='POST')return withCors(await sync.putWrap(env,sess,body));
  if(path==='/sync/wraps'&&(req.method==='GET'||req.method==='POST'))return withCors(await sync.getWraps(env,sess));
  if(path==='/pair/begin'&&req.method==='POST')return withCors(await auth.pairBegin(env,sess));
  if(path==='/pair/publish'&&req.method==='POST')return withCors(await auth.pairPublish(env,sess,body));
  if(path==='/pair/status'&&req.method==='POST')return withCors(await auth.pairStatus(env,sess,body));
  if(path==='/pair/done'&&req.method==='POST')return withCors(await auth.pairDone(env,sess,body));

  return withCors(err(404,'not_found','Route inconnue.'));
}

export default {
  async fetch(req, env, ctx){
    if(ctx&&env&&env.DB)ctx.waitUntil(auth.sweepExpired(env.DB).catch(err=>console.error('sweep', err&&(err.message||err))));
    try{return await route(req,env,ctx);}
    catch(e){
      console.error('worker', e && (e.stack||e.message||e));
      const cors=corsHeaders(req.headers.get('origin')||'',env);
      const headers=Object.assign({'content-type':'application/json; charset=utf-8'},cors);
      if(e&&e.code==='config')return new Response(JSON.stringify({error:'config',message:e.message||'SESSION_SECRET manquant.'}),{status:e.status||500,headers});
      const dev=String(env.SESSION_SECRET||'').startsWith('dev-');
      const message=dev?('Erreur du serveur : '+(e&&e.message||e)):'Erreur du serveur.';
      return new Response(JSON.stringify({error:'server',message}),{status:500,headers});
    }
  }
};
