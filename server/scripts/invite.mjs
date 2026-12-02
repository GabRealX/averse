#!/usr/bin/env node
/* Crée un code d'invitation en parlant au Worker local (wrangler dev).
   Usage : node scripts/invite.mjs [http://127.0.0.1:8788]
   Le secret vient de .dev.vars (INVITE_SECRET). */
import {readFileSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
let secret=process.env.INVITE_SECRET||'';
if(!secret){
  try{
    const raw=readFileSync(resolve(root,'.dev.vars'),'utf8');
    const m=raw.match(/^INVITE_SECRET=(.*)$/m);
    if(m)secret=m[1].trim();
  }catch(e){}
}
if(!secret){console.error('INVITE_SECRET manquant (.dev.vars ou variable d\'environnement).');process.exit(1);}
const base=(process.argv[2]||'http://127.0.0.1:8788').replace(/\/$/,'');
const r=await fetch(base+'/admin/invites',{
  method:'POST',
  headers:{'content-type':'application/json','authorization':'Bearer '+secret},
  body:JSON.stringify({ttlDays:14})
});
const j=await r.json();
if(!r.ok){console.error(j);process.exit(1);}
console.log('Code d\'invitation (à usage unique, 14 jours) :');
console.log(j.code);
console.log('Expire le', new Date(j.expires).toLocaleString('fr-FR'));
