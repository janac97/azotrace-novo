import {randomBytes, scryptSync, timingSafeEqual, createHash, randomUUID} from 'node:crypto';
export const id=()=>randomUUID();
export const now=()=>new Date().toISOString();
export function hashPassword(password){const salt=randomBytes(16).toString('hex');return `${salt}:${scryptSync(password,salt,64).toString('hex')}`;}
export function verifyPassword(password,encoded){try{const [salt,hash]=encoded.split(':');return timingSafeEqual(Buffer.from(hash,'hex'),scryptSync(password,salt,64));}catch{return false;}}
export const token=()=>randomBytes(32).toString('hex');
export const tokenHash=value=>createHash('sha256').update(value).digest('hex');
export const safeUser=u=>({id:u.id,company_id:u.company_id,name:u.name,email:u.email,role:u.role,permissions:JSON.parse(u.permissions),active:!!u.active});
export function validPassword(v){return typeof v==='string'&&v.length>=12&&v.length<=200;}
