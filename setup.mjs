import {openDB} from './db.mjs';
import {id,now,hashPassword,validPassword} from './auth.mjs';
import {randomBytes} from 'node:crypto';
const db=await openDB();
try{
 const email=(process.env.ADMIN_EMAIL||'admin@azotrace.local').trim().toLowerCase();
 if(await db.get('SELECT id FROM users WHERE email=?',[email])){console.log('A conta já existe; nenhum dado alterado.');process.exitCode=1;}
 else {const password=process.env.ADMIN_PASSWORD||randomBytes(15).toString('base64url');if(!validPassword(password))throw Error('A palavra-passe deve ter pelo menos 12 caracteres.');
 await db.run('INSERT INTO users(id,name,email,password_hash,role,permissions,active,created_at) VALUES(?,?,?,?,?,?,?,?)',[id(),'Administrador Azotrace',email,hashPassword(password),'superadmin','[]',1,now()]);
 console.log('Conta inicial criada. Email: '+email);if(!process.env.ADMIN_PASSWORD)console.log('Palavra-passe inicial (guarde-a): '+password);}
}finally{await db.close();}
