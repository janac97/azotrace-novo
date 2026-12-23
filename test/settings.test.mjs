import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {openDB} from '../db.mjs';
import {createApp} from '../server.mjs';
import {id,now,hashPassword} from '../auth.mjs';
import {totpCode} from '../modules/account-settings.mjs';
import {sendRenewalReminders} from '../modules/renewal-mail.mjs';

function fromBase32(text){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 const bits=[...text].map(letter=>alphabet.indexOf(letter).toString(2).padStart(5,'0')).join('');
 return Buffer.from(bits.match(/.{8}/g).map(group=>parseInt(group,2)));
}

test('Preferências, TOTP e códigos de recuperação, emails de teste e segregação por papel',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-22T16:00:00.000Z')});
 const db=await openDB({databaseUrl:null,localPath:':memory:'});
 const user=id(),company=id(),operator=id(),stamp=now(),password='palavra-passe-de-teste';
 await db.run('INSERT INTO companies (id,name,created_at) VALUES(?,?,?)',[company,'Empresa de teste',stamp]);
 await db.run('INSERT INTO users (id,name,email,password_hash,role,created_at) VALUES(?,?,?,?,?,?)',
  [user,'Gestão Central','central@example.test',hashPassword(password),'superadmin',stamp]);
 await db.run('INSERT INTO users (id,company_id,name,email,password_hash,role,created_at) VALUES(?,?,?,?,?,?,?)',
  [operator,company,'Operador','operador@example.test',hashPassword(password),'operator',stamp]);
 const mail=[];
 const server=createApp(db,{checkout:null,publicSiteOrigin:'',mfaKey:randomBytes(32),
  renewalMail:{available:true,automatic:false,sender:'Azotrace <no-reply@example.test>',testEmail:'teste@example.test',
   send:async(to,message)=>{mail.push({to,message});return {id:'simulado'};}},
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.close();});
 const base='http://127.0.0.1:'+server.address().port;
 const call=async(path,data,cookie='')=>{
  const response=await fetch(base+path,{
   method:data===undefined?'GET':'POST',
   headers:{Cookie:cookie,...(data===undefined?{}:{'Content-Type':'application/json'})},
   body:data===undefined?undefined:JSON.stringify(data),
  });
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
 };
 const login=(code,email='central@example.test')=>call('/api/login',{email,password,code});
 const central=(await login()).cookie,other=(await login(undefined,'operador@example.test')).cookie;
 const prefs='/api/account/preferences';
 assert.equal((await call(prefs,undefined,central)).data.minutes,null);
 assert.equal((await call(prefs,{minutes:8},central)).status,400);
 assert.equal((await call(prefs,{minutes:5},central)).data.minutes,5);
 const before=(await db.get('SELECT last_activity FROM sessions WHERE user_id=?',[user])).last_activity;
 await call('/api/state',undefined,central);
 assert.equal((await db.get('SELECT last_activity FROM sessions WHERE user_id=?',[user])).last_activity,before);
 await db.run('UPDATE sessions SET last_activity=? WHERE user_id=?',[new Date(Date.now()-60000).toISOString(),user]);
 const touch=await call('/api/account/activity',{},central);
 assert.ok(touch.data.deadline>Date.now()+240000);
 await db.run('UPDATE sessions SET last_activity=? WHERE user_id=?',[new Date(Date.now()-360000).toISOString(),user]);
 assert.equal((await call('/api/state',undefined,central)).status,401);

 const renewed=(await login()).cookie,parallel=(await login()).cookie;
 const mfa='/api/account/mfa';
 const enrollment=await call(mfa,{action:'start',password},renewed);
 assert.ok(enrollment.data.qr.startsWith('data:image/svg+xml;base64,'));
 const secret=fromBase32(enrollment.data.manual),step=Math.floor(Date.now()/30000);
 const enabled=await call(mfa,{action:'enable',password,code:totpCode(secret,step-1)},renewed);
 assert.equal(enabled.data.codes.length,8);
 assert.equal((await call('/api/state',undefined,parallel)).status,401);
 assert.equal((await call('/api/state',undefined,renewed)).status,200);
 assert.equal((await login()).data.mfaRequired,true);
 assert.equal((await login()).cookie,undefined);
 assert.equal((await call('/api/superadmin/mfa-recovery',undefined,other)).status,403);
 const operatorSetup=await call(mfa,{action:'start',password},other);
 const operatorSecret=fromBase32(operatorSetup.data.manual);
 assert.equal((await call(mfa,{action:'enable',password,code:totpCode(operatorSecret,step)},other)).status,200);
 const recoveryClients=await call('/api/superadmin/mfa-recovery',undefined,renewed);
 assert.deepEqual(recoveryClients.data.clients.map(row=>row.id),[operator]);
 const issue=await call('/api/superadmin/mfa-recovery',{userId:operator,email:'operador@example.test',
  identityChecked:true,reason:'Contacto de teste confirmado.',password,code:totpCode(secret,step)},renewed);
 assert.equal(issue.status,201);
 assert.match(issue.data.code,/^AZR-/);
 assert.equal((await login()).data.mfaRequired,true);
 const recovered=await login(issue.data.code,'operador@example.test');
 assert.ok(recovered.cookie);
 assert.equal((await call(mfa,undefined,recovered.cookie)).data.active,false);
 assert.equal((await call('/api/state',undefined,other)).status,401);
 const completed=await login(totpCode(secret,step+1));
 assert.ok(completed.cookie);
 assert.equal((await login(totpCode(secret,step+1))).status,401);
 assert.ok((await login(enabled.data.codes[0])).cookie);
 assert.equal((await login(enabled.data.codes[0])).status,401);
 assert.equal((await call(mfa,{action:'disable',password,code:enabled.data.codes[1]},completed.cookie)).status,200);
 assert.ok((await login()).cookie);
 assert.equal((await call(mfa,undefined,completed.cookie)).data.active,false);

 const route='/api/superadmin/renewal-test';
 assert.equal((await call(route,{days:5,send:false},recovered.cookie)).status,403);
 assert.equal((await call(route,{days:8,send:false},completed.cookie)).status,400);
 const preview=await call(route,{days:5,send:false},completed.cookie);
 assert.equal(preview.data.preview,true);
 assert.match(preview.data.subject,/5 dias/);
 assert.equal(mail.length,0);
 assert.equal((await call(route,{days:10,send:true},completed.cookie)).data.emailId,'simulado');
 assert.equal(mail[0].to,'teste@example.test');
 const info=await call('/api/superadmin/settings',undefined,completed.cookie);
 assert.equal(info.data.services.sender,'Azotrace <no-reply@example.test>');
 assert.equal(info.data.services.automaticReminders,false);

 const expiry=new Date(Date.now()+15*86400000).toISOString();
 await db.run('INSERT INTO checkout_orders (id,plan,company_name,email,subtotal,total,paid_at,created_at,company_id,subscription_until) VALUES(?,?,?,?,?,?,?,?,?,?)',
  [id(),'base','Empresa de teste','cliente@example.test',23988,27826,stamp,stamp,company,expiry]);
 const automatic={automatic:true,send:async(to,message,key)=>{mail.push({to,message,key});}};
 assert.equal(await sendRenewalReminders(db,automatic),1);
 assert.equal(await sendRenewalReminders(db,automatic),0);
 assert.equal(mail[1].to,'cliente@example.test');
});

test('Vetor TOTP do RFC 6238, reduzido a seis dígitos',()=>{
 assert.equal(totpCode(Buffer.from('12345678901234567890'),1),'287082');
});
