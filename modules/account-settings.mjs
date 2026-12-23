import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {id,now,tokenHash} from '../auth.mjs';
import qrcode from './vendor/qrcode-generator.mjs';

export const idleOptions=[5,10,15,30,60];
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function readMfaKey({directory,encoded=process.env.MFA_ENCRYPTION_KEY,production=false}){
 if(encoded){
  if(!/^[a-f0-9]{64}$/i.test(encoded))throw Error('MFA_ENCRYPTION_KEY deve ter 64 caracteres hexadecimais.');
  return Buffer.from(encoded,'hex');
 }
 if(production)return null;
 mkdirSync(directory,{recursive:true});
 const file=join(directory,'mfa.key');
 try{writeFileSync(file,randomBytes(32),{flag:'wx',mode:0o600});}
 catch(error){if(error.code!=='EEXIST')throw error;}
 const key=readFileSync(file);
 if(key.length!==32)throw Error('A chave local de MFA tem um formato inválido.');
 return key;
}

function protect(secret,key,userId){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from(userId));
 const encrypted=Buffer.concat([cipher.update(secret),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
}
function unprotect(encoded,key,userId){
 const bytes=Buffer.from(encoded,'base64');
 const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
 cipher.setAAD(Buffer.from(userId));
 cipher.setAuthTag(bytes.subarray(12,28));
 return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]);
}
function base32(bytes){
 let result='',bits=0,value=0;
 for(const byte of bytes){
  value=(value<<8)|byte;
  bits+=8;
  while(bits>=5){bits-=5;result+=alphabet[(value>>>bits)&31];}
 }
 if(bits)result+=alphabet[(value<<(5-bits))&31];
 return result;
}
export function totpCode(secret,step){
 const counter=Buffer.alloc(8);
 counter.writeBigUInt64BE(BigInt(step));
 const digest=createHmac('sha1',secret).update(counter).digest();
 const offset=digest.at(-1)&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
function validStep(secret,code){
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
 const step=Math.floor(Date.now()/30000),candidate=Buffer.from(code);
 return [step,step-1,step+1].find(position=>timingSafeEqual(candidate,Buffer.from(totpCode(secret,position))))??null;
}
const normalizedRecovery=value=>typeof value==='string'?value.trim().toLowerCase().replace(/-/g,''):'';
const recoveryHash=(factorId,value)=>tokenHash(factorId+':'+value);

export async function beginMfa(db,key,user){
 const secret=randomBytes(20),manual=base32(secret);
 const qr=qrcode(0,'M');
 qr.addData('otpauth://totp/'+encodeURIComponent('Azotrace:'+user.email)+'?secret='+manual+'&issuer=Azotrace');
 qr.make();
 const stamp=now();
 await db.run(`INSERT INTO mfa_enrollments (user_id,secret,expires_at) VALUES(?,?,?)
  ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,expires_at=excluded.expires_at`,
 [user.id,protect(secret,key,user.id),new Date(Date.parse(stamp)+600000).toISOString()]);
 return {manual,qr:'data:image/svg+xml;base64,'+Buffer.from(qr.createSvgTag({cellSize:6,margin:24})).toString('base64')};
}

export async function enableMfa(db,key,user,code,sessionHash){
 const stamp=now();
 const pending=await db.get('SELECT * FROM mfa_enrollments WHERE user_id=? AND expires_at>?',[user.id,stamp]);
 if(!pending)return null;
 const step=validStep(unprotect(pending.secret,key,user.id),code);
 if(step===null)return null;
 const factorId=id();
 const recoveryCodes=Array.from({length:8},()=>randomBytes(10).toString('hex').match(/.{1,5}/g).join('-'));
 const saved=await db.claimAndRun(
  [`DELETE FROM mfa_enrollments WHERE user_id=? AND secret=? AND expires_at>?
    AND EXISTS (SELECT 1 FROM sessions WHERE token_hash=? AND user_id=?)`,
   [user.id,pending.secret,stamp,sessionHash,user.id]],[
   ['INSERT INTO mfa_factors VALUES(?,?,?,?,?)',[user.id,factorId,pending.secret,step,stamp]],
   ...recoveryCodes.map(code=>['INSERT INTO mfa_recovery VALUES(?,?)',[factorId,recoveryHash(factorId,normalizedRecovery(code))]]),
   ['UPDATE sessions SET mfa_id=? WHERE token_hash=? AND user_id=?',[factorId,sessionHash,user.id]],
   ['DELETE FROM sessions WHERE user_id=? AND token_hash<>?',[user.id,sessionHash]],
  ],
 );
 return saved?recoveryCodes:null;
}

export async function checkMfa(db,key,userId,factor,value){
 const code=normalizedRecovery(value);
 if(/^[a-f0-9]{20}$/.test(code)){
  const consumed=await db.run('DELETE FROM mfa_recovery WHERE factor_id=? AND code_hash=?',[factor.id,recoveryHash(factor.id,code)]);
  return (consumed.changes??consumed.rowCount)===1;
 }
 const step=validStep(unprotect(factor.secret,key,userId),typeof value==='string'?value.trim():'');
 if(step===null)return false;
 const changed=await db.run('UPDATE mfa_factors SET last_step=? WHERE user_id=? AND id=? AND last_step<?',[step,userId,factor.id,step]);
 return (changed.changes??changed.rowCount)===1;
}
export async function issueAssistedRecovery(db,actor,target,reason){
 const code='AZR-'+randomBytes(16).toString('hex');
 const expiresAt=new Date(Date.now()+15*60000).toISOString();
 const saved=await db.claimAndRun(
  [`INSERT INTO mfa_assisted_recovery (factor_id,code_hash,expires_at) VALUES(?,?,?)
   ON CONFLICT(factor_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at`,
   [target.factor_id,recoveryHash(target.factor_id,code.toLowerCase()),expiresAt]],
  [['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),target.company_id,actor.name,'Recuperação assistida de MFA emitida',reason,now()]]],
 );
 return saved?{code,expiresAt}:null;
}
export async function consumeAssistedRecovery(db,user,factor,code){
 if(typeof code!=='string'||!/^AZR-[a-f0-9]{32}$/i.test(code.trim()))return false;
 return db.claimAndRun(
  ['DELETE FROM mfa_assisted_recovery WHERE factor_id=? AND code_hash=? AND expires_at>?',
   [factor.id,recoveryHash(factor.id,code.trim().toLowerCase()),now()]],
  [
   ['DELETE FROM mfa_factors WHERE id=? AND user_id=?',[factor.id,user.id]],
   ['DELETE FROM sessions WHERE user_id=?',[user.id]],
   ['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),user.company_id,user.name,'MFA recuperado com código assistido','Acesso confirmado com palavra-passe e código de recuperação',now()]],
  ],
 );
}
