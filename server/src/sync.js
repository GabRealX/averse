/* Synchro par note : le serveur ne voit que des blobs opaques, un numéro de version et une date. */
import {b64url, unb64url, json, err, now, quotaBytes, wrapBytes, wrapText} from './util.js';

const MAX_ITEM=1_200_000;      /* octets par note chiffrée */
export const MAX_BLOB=5_400_000; /* pièce jointe chiffrée (5 Mo max côté app + en-tête) */
const MAX_ITEMS=20;            /* par envoi : 2 requêtes D1 par élément, sous la limite gratuite de 50 par invocation */
const PULL_BYTES=3_000_000;    /* taille max des notes renvoyées par page de pull */
const CHUNK=400_000;           /* morceaux D1 largement sous 2 Mo / 100 paramètres */

function u8of(v){
  if(!v)return new Uint8Array();
  if(v instanceof Uint8Array)return v;
  if(v instanceof ArrayBuffer)return new Uint8Array(v);
  return new Uint8Array(v);
}

export async function me(env, sess){
  const a=await env.DB.prepare('SELECT id,created,used_bytes FROM accounts WHERE id=?').bind(sess.accountId).first();
  if(!a)return err(401,'auth','Session invalide.');
  const keys=await env.DB.prepare('SELECT cred_id,prf,created FROM passkeys WHERE account_id=?').bind(sess.accountId).all();
  return json({
    accountId:a.id, created:a.created,
    usedBytes:a.used_bytes||0, quotaBytes:quotaBytes(env),
    passkeys:(keys.results||[]).map(k=>({id:k.cred_id,prf:!!k.prf,created:k.created}))
  });
}

export async function putWrap(env, sess, body){
  const kind=String(body&&body.kind||'');
  if(!['prf','recovery','device'].includes(kind))return err(400,'wrap','Type de clé inconnu.');
  const lookup=String(body.lookup||'');
  if(kind==='recovery'&&lookup.length<16)return err(400,'wrap','Identifiant de récupération manquant.');
  let blob;try{blob=wrapBytes(body.blob);}catch(e){return err(400,'wrap','Coffre invalide.');}
  if(blob.length>16000)return err(400,'wrap','Coffre trop grand.');
  await env.DB.prepare('INSERT INTO wraps(account_id,kind,lookup,blob,updated) VALUES(?,?,?,?,?) ON CONFLICT(account_id,kind,lookup) DO UPDATE SET blob=excluded.blob, updated=excluded.updated')
    .bind(sess.accountId, kind, lookup, blob, now()).run();
  return json({ok:true});
}

export async function getWraps(env, sess){
  const rows=await env.DB.prepare('SELECT kind,lookup,blob,updated FROM wraps WHERE account_id=?').bind(sess.accountId).all();
  return json({wraps:(rows.results||[]).map(r=>({
    kind:r.kind, lookup:r.lookup,
    blob:wrapText(r.blob), updated:r.updated
  }))});
}

function joinParts(list){
  let total=0;const parts=list.map(r=>{const u=u8of(r.data);total+=u.length;return u;});
  const out=new Uint8Array(total);let o=0;for(const p of parts){out.set(p,o);o+=p.length;}
  return out;
}
async function loadChunks(db, accountId, itemId){
  const rows=await db.prepare('SELECT n,data FROM chunks WHERE account_id=? AND item_id=? ORDER BY n').bind(accountId,itemId).all();
  const list=rows.results||[];
  return list.length?joinParts(list):null;
}

/* Pull incrémental par numéro d'ordre serveur (seq) : une note modifiée hors ligne puis envoyée tard est quand même reçue.
   2 requêtes D1 par page quelle que soit la taille ; les pièces jointes ne sont listées que par leur id (GET /sync/blob). */
export async function pull(env, sess, body){
  const since=Math.max(0, Math.floor(+(body&&body.since)||0));
  const limit=Math.min(200, Math.max(1, Math.floor(+(body&&body.limit)||200)));
  const rows=(await env.DB.prepare('SELECT id,kind,rev,updated,deleted,size,seq FROM items WHERE account_id=? AND seq>? ORDER BY seq LIMIT ?')
    .bind(sess.accountId, since, limit).all()).results||[];
  const page=[];let bytes=0;
  for(const r of rows){
    const heavy=!r.deleted&&r.kind!=='att'?r.size:0;
    if(page.length&&bytes+heavy>PULL_BYTES)break;
    bytes+=heavy;page.push(r);
  }
  const more=page.length<rows.length||rows.length===limit;
  const next=page.length?page[page.length-1].seq:since;
  const blobs={};
  if(page.some(r=>!r.deleted&&r.kind!=='att')){
    const ch=(await env.DB.prepare("SELECT c.item_id,c.n,c.data FROM chunks c JOIN items i ON i.account_id=c.account_id AND i.id=c.item_id WHERE i.account_id=? AND i.seq>? AND i.seq<=? AND i.deleted=0 AND i.kind!='att' ORDER BY c.item_id,c.n")
      .bind(sess.accountId, since, next).all()).results||[];
    const by={};ch.forEach(c=>{(by[c.item_id]=by[c.item_id]||[]).push(c);});
    Object.keys(by).forEach(id=>{blobs[id]=wrapText(joinParts(by[id]));});
  }
  const items=page.map(r=>{
    const it={id:r.id,kind:r.kind,rev:r.rev,updated:r.updated,deleted:!!r.deleted,size:r.size};
    if(!r.deleted&&r.kind!=='att'&&blobs[r.id]!=null)it.blob=blobs[r.id];
    return it;
  });
  const a=await env.DB.prepare('SELECT used_bytes FROM accounts WHERE id=?').bind(sess.accountId).first();
  return json({items, next, more, usedBytes:a&&a.used_bytes||0, quotaBytes:quotaBytes(env), serverTime:now()});
}

function split(buf){
  const u=u8of(buf), parts=[];
  for(let i=0;i<u.length;i+=CHUNK)parts.push(u.subarray(i,i+CHUNK));
  return parts.length?parts:[new Uint8Array(0)];
}

/* écrit un élément (note, modèle, pièce jointe ou marqueur de suppression) ; renvoie {result, conflict?, used} ou {quota} */
async function writeItem(env, sess, it, used, quota){
  const id=String(it.id||'');
  const kind=String(it.kind||'note');
  if(!id||id.length>80||!/^[A-Za-z0-9_.:-]+$/.test(id))return{result:{id,error:'id'}};
  if(!['note','att','tpl','meta'].includes(kind))return{result:{id,error:'kind'}};
  const updated=Math.floor(+it.updated)||now();
  const deleted=it.deleted?1:0;
  const blob=deleted?null:it.bytes;
  if(!deleted&&!blob)return{result:{id,error:'blob'}};
  if(blob&&blob.length>(kind==='att'?MAX_BLOB:MAX_ITEM))return{result:{id,error:'too_large'}};
  const cur=await env.DB.prepare('SELECT kind,rev,updated,deleted,size FROM items WHERE account_id=? AND id=?').bind(sess.accountId,id).first();
  const base=it.baseRev!=null&&it.baseRev!==''?+it.baseRev:null;
  /* conflit si l'élément existe et que le client ne l'a pas vu dans sa dernière version (baseRev absent ou ancien) */
  if(cur&&(base==null||cur.rev!==base)){
    let blobSrv=null;
    if(!cur.deleted&&cur.kind!=='att'){const b=await loadChunks(env.DB,sess.accountId,id);blobSrv=b?wrapText(b):null;}
    return{result:{id,status:'conflict',rev:cur.rev},conflict:{id,kind,server:{rev:cur.rev,updated:cur.updated,deleted:!!cur.deleted,blob:blobSrv}},used};
  }
  const newSize=deleted?0:blob.length;
  const oldSize=cur&&!cur.deleted?cur.size:0;
  const next=used-oldSize+newSize;
  if(newSize>oldSize&&next>quota)return{quota:true,used,id};
  const nextRev=(cur&&cur.rev||0)+1;   /* la révision est décidée par le serveur, jamais par le client */
  const parts=deleted?[]:split(blob);
  const stmts=[
    env.DB.prepare('UPDATE accounts SET seq=seq+1, used_bytes=MAX(0,used_bytes+?) WHERE id=?').bind(newSize-oldSize, sess.accountId),
    env.DB.prepare('DELETE FROM chunks WHERE account_id=? AND item_id=?').bind(sess.accountId,id),
    env.DB.prepare('INSERT INTO items(id,account_id,kind,rev,updated,deleted,size,nchunks,seq) VALUES(?,?,?,?,?,?,?,?,(SELECT seq FROM accounts WHERE id=?)) ON CONFLICT(account_id,id) DO UPDATE SET kind=excluded.kind, rev=excluded.rev, updated=excluded.updated, deleted=excluded.deleted, size=excluded.size, nchunks=excluded.nchunks, seq=excluded.seq')
      .bind(id,sess.accountId,kind,nextRev,updated,deleted,newSize,parts.length,sess.accountId)
  ];
  parts.forEach((p,i)=>{stmts.push(env.DB.prepare('INSERT INTO chunks(account_id,item_id,n,data) VALUES(?,?,?,?)').bind(sess.accountId,id,i,p));});
  await env.DB.batch(stmts);
  return{result:{id,status:'ok',rev:nextRev},used:next};
}
function quotaErr(quota,used,id){
  return err(403,'quota','Espace plein : '+(Math.round(quota/1024/1024))+' Mo par compte.',{usedBytes:used,quotaBytes:quota,id});
}

export async function push(env, sess, body){
  const list=body&&Array.isArray(body.items)?body.items:[];
  if(list.length>MAX_ITEMS)return err(400,'too_many','Trop d\'éléments dans cette requête.');
  const quota=quotaBytes(env);
  const acc=await env.DB.prepare('SELECT used_bytes FROM accounts WHERE id=?').bind(sess.accountId).first();
  if(!acc)return err(401,'auth','Session invalide.');
  let used=acc.used_bytes||0;
  const results=[], conflicts=[];
  for(const raw of list){
    const it=Object.assign({},raw);
    if(it.kind==='att'&&!it.deleted){results.push({id:String(it.id||''),error:'att_via_blob'});continue;}
    if(!it.deleted&&it.blob!=null){
      try{it.bytes=String(it.blob).includes('.')?wrapBytes(it.blob):unb64url(it.blob);}catch(e){results.push({id:String(it.id||''),error:'blob'});continue;}
    }
    const w=await writeItem(env,sess,it,used,quota);
    if(w.quota)return quotaErr(quota,w.used,w.id);
    results.push(w.result);if(w.conflict)conflicts.push(w.conflict);if(w.used!=null)used=w.used;
  }
  return json({results, conflicts, usedBytes:used, quotaBytes:quota, serverTime:now()});
}

/* pièces jointes : corps binaire brut (iv || chiffré), pas de JSON ni de base64 à décoder -> peu de CPU */
export async function putBlob(env, sess, req, url){
  const quota=quotaBytes(env);
  const len=parseInt(req.headers.get('content-length')||'0',10);
  if(len>MAX_BLOB)return err(413,'too_large','Pièce jointe trop grande.');
  const buf=new Uint8Array(await req.arrayBuffer());
  if(buf.length>MAX_BLOB)return err(413,'too_large','Pièce jointe trop grande.');
  const acc=await env.DB.prepare('SELECT used_bytes FROM accounts WHERE id=?').bind(sess.accountId).first();
  if(!acc)return err(401,'auth','Session invalide.');
  const w=await writeItem(env,sess,{id:url.searchParams.get('id'),kind:'att',updated:url.searchParams.get('updated'),
    baseRev:url.searchParams.get('baseRev'),bytes:buf},acc.used_bytes||0,quota);
  if(w.quota)return quotaErr(quota,w.used,w.id);
  if(w.result.error)return err(400,w.result.error,'Pièce jointe refusée.');
  return json({result:w.result, conflict:w.conflict||null, usedBytes:w.used, quotaBytes:quota});
}
export async function getBlob(env, sess, url){
  const id=String(url.searchParams.get('id')||'');
  const row=await env.DB.prepare('SELECT kind,deleted FROM items WHERE account_id=? AND id=?').bind(sess.accountId,id).first();
  if(!row||row.deleted||row.kind!=='att')return err(404,'not_found','Pièce jointe introuvable.');
  const b=await loadChunks(env.DB,sess.accountId,id);
  return new Response(b||new Uint8Array(0),{headers:{'content-type':'application/octet-stream','cache-control':'no-store'}});
}
