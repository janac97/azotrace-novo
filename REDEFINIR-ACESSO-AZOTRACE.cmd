@echo off
setlocal DisableDelayedExpansion
cd /d "C:\Users\Administrador\Desktop\Azotrace-2" || goto failed
if not exist ".local-data\azotrace.sqlite" goto failed
set "AZO_NEW_PASS="
echo Prima ENTER para gerar uma nova palavra-passe automaticamente.
set /p "AZO_NEW_PASS=Ou escreva a palavra-passe pretendida: "
node --input-type=module -e "import {openDB} from './db.mjs'; import {hashPassword,validPassword} from './auth.mjs'; import {randomBytes} from 'node:crypto'; const db=await openDB({databaseUrl:'',localPath:'.local-data/azotrace.sqlite',production:false}); try {const u=await db.get('SELECT id FROM users WHERE email=? AND role=?',['admin@azotrace.local','superadmin']); if(!u)throw Error('Conta de administrador nao encontrada.');const p=process.env.AZO_NEW_PASS||randomBytes(15).toString('base64url');if(!validPassword(p))throw Error('A palavra-passe deve ter pelo menos 12 caracteres.');await db.run('UPDATE users SET password_hash=? WHERE id=?',[hashPassword(p),u.id]);await db.run('DELETE FROM sessions WHERE user_id=?',[u.id]);console.log('Email: admin@azotrace.local');console.log('Nova palavra-passe: '+p);console.log('Acesso redefinido. Os restantes dados foram preservados.');}finally{await db.close();}"
if errorlevel 1 goto failed
pause
exit /b 0
:failed
echo Nao foi possivel redefinir a palavra-passe. Veja a mensagem acima.
pause
exit /b 1
