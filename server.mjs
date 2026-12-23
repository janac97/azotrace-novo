import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {openDB} from './db.mjs';
import {id,now,hashPassword,verifyPassword,token,tokenHash,safeUser,validPassword} from './auth.mjs';
import {MODULES,PERMISSIONS,ROLES,allowed,defaults} from './modules/catalog.mjs';
import {websiteTemplates,renderLotPage,renderLotQr,normalizeWebsiteContent} from './modules/website.mjs';
import {logisticsStatuses,logisticsTransitions,receiptSignature,renderReceiptPage,renderReceiptPdf} from './modules/logistics.mjs';
import {readStock,stockDirections} from './modules/stock.mjs';
import {qrFormats,renderQrLabel} from './modules/qr-labels.mjs';
import {parseEuroCents,readManagement} from './modules/management.mjs';
import {readBlockchain,sealPendingBlockchain} from './modules/blockchain.mjs';
import {productionFieldTypes,productionFieldModes,normalizeProductionStages,normalizeProductionValues} from './modules/production.mjs';
import {packagingBalance,packagingSummary} from './public/packaging.mjs';
import {checkoutConfig,checkoutHandler,readCheckoutOrders,readPlanCatalog} from './modules/checkout.mjs';
import {platformOverview,platformDirectory,platformCompany,platformLogs,platformSettings} from './modules/superadmin.mjs';
import {beginMfa,enableMfa,checkMfa,issueAssistedRecovery,consumeAssistedRecovery,idleOptions,readMfaKey} from './modules/account-settings.mjs';
import {reminderDays,renewalMessage,renewalMailConfig,sendRenewalReminders} from './modules/renewal-mail.mjs';
import {applyBillingEvent,billingDetails,billingStripeConfig,billingTransaction,publicBillingQuote,quoteBilling,reconcileBilling,startBilling} from './modules/billing.mjs';
import {invoiceConfig,invoiceOperation} from './modules/billing-invoices.mjs';
const publicDir=fileURLToPath(new URL('./public/',import.meta.url));
const files={'/superadmin-logo.png':'superadmin-logo.png','/superadmin-logo-white.png':'superadmin-logo-white.png','/dashboard/super-admin/empresas-e-clientes':'index.html','/dashboard/super-admin/planos-e-faturacao/pagamentos-e-subscricoes':'index.html','/entrar':'index.html','/recuperar-palavra-passe':'index.html','/redefinir-palavra-passe':'index.html','/app.js':'app.js','/packaging.mjs':'packaging.mjs','/style.css':'style.css','/logo.webp':'logo.webp','/logo-white.webp':'logo-white.webp','/janela.png':'janela.png','/janela-dark.png':'janela-dark.png'};
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webp:'image/webp',png:'image/png'};
class Failure extends Error{constructor(status,message){super(message);this.status=status;}}
const fail=(s,m)=>{throw new Failure(s,m)};
function text(v,label,max=150,required=true){if(typeof v!=='string')v='';v=v.trim();if((required&&!v)||v.length>max)fail(400,`Verifique o campo ${label}.`);return v;}
function email(v){v=text(v,'email',254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))fail(400,'Email inválido.');return v;}
function bool(v){if(typeof v!=='boolean')fail(400,'Estado inválido.');return v?1:0;}
function validDate(date){return /^\d{4}-\d{2}-\d{2}$/.test(date)&&!date.startsWith('0000')&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;}
function logisticsQuantity(value){
 const amount=text(value,'quantidade',30).replace(',','.');
 if(!/^\d+(\.\d{1,3})?$/.test(amount)||Number(amount)<=0)fail(400,'Indica uma quantidade positiva com até três casas decimais.');
 return amount;
}
function logisticsMilliunits(value){
 const [whole,fraction='']=value.split('.');
 return BigInt(whole+fraction.padEnd(3,'0'));
}
function logisticsDecimal(milliunits){
 const digits=milliunits.toString().padStart(4,'0');
 const fraction=digits.slice(-3).replace(/0+$/,'');
 return digits.slice(0,-3)+(fraction?'.'+fraction:'');
}
function validatePackaging(raw,total,unit){
 if(raw===undefined)return [];
 if(!Array.isArray(raw)||raw.length>30)fail(400,'Pode definir até 30 tipos de embalagem por lote.');
 const parsed=raw.map(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))fail(400,'Embalagem inválida.');
  const name=text(item.name,'tipo de embalagem',100);
  const quantityPerPackage=text(item.quantityPerPackage,'quantidade por embalagem',30).replace(',','.');
  const quantityUnit=text(item.unit,'unidade da embalagem',30);
  const packages=text(item.packages,'número de embalagens',12,false);
  const sourceQuantity=text(item.sourceQuantity,'quantidade retirada do lote',30,false).replace(',','.');
  const entry={name,quantityPerPackage,unit:quantityUnit,packages,sourceQuantity};
  if(item.afterCut){
   entry.afterCut={weight:text(item.afterCut.weight,'peso após o corte',30).replace(',','.'),unit:text(item.afterCut.unit,'unidade do peso',2)};
  }
  for(const amount of [quantityPerPackage,sourceQuantity,entry.afterCut?.weight].filter(Boolean)){
   if(!/^\d+(?:\.\d+)?$/.test(amount))fail(400,'Indica quantidades em formato decimal.');
  }
  if(packages&&!/^\d+$/.test(packages))fail(400,'Indica um número inteiro de embalagens.');
  return entry;
 });
 const balance=packagingBalance(total,unit,parsed);
 if(balance.left<0)fail(400,'A quantidade usada nas embalagens ultrapassa o total do lote.');
 if(!balance.valid)fail(400,'Confere as quantidades e indica quanto foi usado do lote quando as unidades não são convertíveis.');
 return parsed;
}
async function body(req,max=64000){if(!String(req.headers['content-type']).startsWith('application/json'))fail(415,'Formato inválido.');let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>max)fail(413,'Pedido demasiado grande.');}try{return JSON.parse(raw)}catch{fail(400,'Pedido inválido.')}}
const cookieValue=req=>req.headers.cookie?.match(/(?:^|;\s*)azo_session=([a-f0-9]{64})(?:;|$)/)?.[1];
const publicUserCols='id,company_id,name,email,role,permissions,active';
const productionCertifications=['DOP','Agricultura biológica','IGP','Produção integrada'];
const qualityKinds={control:'Controlo',analysis:'Análise'};
const qualityOutcomes={pending:'Pendente',conforming:'Conforme',nonconforming:'Não conforme'};
function moduleFlag(flags,moduleId){
 return flags.find(flag=>flag.module_id===moduleId);
}
const recoveryMailer=process.env.RESEND_API_KEY&&process.env.RECOVERY_FROM?async(email,link)=>{
 const result=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),headers:{
  Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json',
 },body:JSON.stringify({from:process.env.RECOVERY_FROM,to:[email],subject:'Recuperar a palavra-passe do Azotrace',
  text:'Para definir uma nova palavra-passe, abre este link em até 30 minutos:\n'+link+'\n\nSe não pediste a recuperação, ignora esta mensagem.'})});
 if(!result.ok)throw Error('Falha no envio de email de recuperação.');
}:null;
export function createApp(db,{secure=process.env.NODE_ENV==='production',origin=process.env.APP_ORIGIN,publicSiteOrigin=process.env.PUBLIC_SITE_ORIGIN,publicOnly=false,sendRecovery=recoveryMailer,checkout=checkoutConfig(),mfaKey=null,renewalMail=renewalMailConfig(),invoices=invoiceConfig(),billingCheckout=billingStripeConfig()||checkout}={}){
 const checkoutApi=checkoutHandler(db,checkout,{body,email,text,fail,billingEvent:event=>applyBillingEvent(db,event,fail)});
 const publicUrl=publicSiteOrigin?new URL(publicSiteOrigin):null;
 if(publicUrl&&(publicUrl.protocol!=='https:'||publicUrl.username||publicUrl.password||publicUrl.href!==publicUrl.origin+'/'))throw Error('PUBLIC_SITE_ORIGIN tem de ser uma origem HTTPS sem caminho.');
 const attempts=new Map();const cookie=(value,max)=>`azo_session=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${max}${secure?'; Secure':''}`;
 const recoveryAttempts=new Map();
 function recoveryLimit(key,max){
  const time=Date.now();
  for(const [entry,record] of recoveryAttempts)if(record.until<=time)recoveryAttempts.delete(entry);
  const record=recoveryAttempts.get(key)||{count:0,until:time+15*60*1000};
  if(record.count>=max||(!recoveryAttempts.has(key)&&recoveryAttempts.size>=10000))return false;
  record.count++;recoveryAttempts.set(key,record);return true;
 }
 async function recoveryLink(user,recoveryOrigin){
  const value=token();
  await db.run('DELETE FROM password_recovery WHERE expires_at<=?',[now()]);
  await db.run('INSERT INTO password_recovery VALUES(?,?,?,?,?)',[tokenHash(value),user.id,user.email,user.password_hash,new Date(Date.now()+1800000).toISOString()]);
  return recoveryOrigin+'/redefinir-palavra-passe#'+value;
 }
 const audit=(user,company,action,detail)=>db.run('INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),company||null,user.name,action,detail,now()]);
 const idleDeadline=row=>row.idle_minutes?(row.last_activity?Date.parse(row.last_activity):Date.parse(row.expires_at)-43200000)+row.idle_minutes*60000:null;
 async function auth(req){
  const value=cookieValue(req);
  if(!value)fail(401,'Inicie sessão.');
  const session_hash=tokenHash(value);
  const u=await db.get(`SELECT u.*,s.last_activity,s.expires_at,p.idle_minutes,f.id AS factor_id
   FROM sessions s JOIN users u ON u.id=s.user_id LEFT JOIN companies c ON c.id=u.company_id
   LEFT JOIN session_preferences p ON p.user_id=u.id LEFT JOIN mfa_factors f ON f.user_id=u.id
   WHERE s.token_hash=? AND s.expires_at>? AND u.active=1 AND (u.company_id IS NULL OR c.active=1)
   AND (f.id IS NULL OR s.mfa_id=f.id)`,[session_hash,now()]);
  if(!u)fail(401,'Sessão expirada.');
  const deadline=idleDeadline(u);
  if(deadline&&deadline<=Date.now())fail(401,'A sessão terminou por inatividade.');
  return {...safeUser(u),password_hash:u.password_hash,session_hash,idleMinutes:u.idle_minutes,
   idleDeadline:deadline,lastActivity:u.last_activity,mfa:u.factor_id!==null};
 }
 const permit=(u,p)=>{if(!allowed(u,p))fail(403,'Não tem permissão para esta ação.');};
 async function scope(u,cid,required=true){if(u.role!=='superadmin'){if(cid&&cid!==u.company_id)fail(403,'Acesso a outra empresa não autorizado.');cid=u.company_id;}if(!cid){if(required)fail(400,'Selecione uma empresa.');return null;}const c=await db.get('SELECT * FROM companies WHERE id=?',[cid]);if(!c)fail(404,'Empresa não encontrada.');return c;}
 async function dispatch(req,res,url){const path=url.pathname,method=req.method;const reply=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
 const publicOrigin=publicUrl?.origin||(origin?new URL(origin).origin:`http://127.0.0.1:${req.socket.localPort}`);
 if(method==='GET'&&/^\/website\/(?:lot\.css|template-[123]\.css|template-[23]\.svg|template-[123]-preview\.webp|jspdf\.umd\.min\.js|recipe-pdf\.js|receipt\.(?:css|js))$/.test(path)){
  res.writeHead(200,{'Content-Type':path.endsWith('.svg')?'image/svg+xml':mime[path.split('.').pop()]});
  res.end(await readFile(publicDir+path.slice(1)));return;
 }
 const publishedPath=/^\/lote\/([a-f0-9-]{36})(\/qr\.svg)?$/.exec(path);
 if(method==='GET'&&publishedPath){
  const lot=await db.get(`SELECT w.template_id,w.description,w.content,w.published,q.id AS qr_id,b.company_id,p.name AS product_name,p.certifications,p.dop,
   b.code,b.produced_on,b.quantity,b.unit,c.name AS company_name
   FROM production_batches b JOIN companies c ON c.id=b.company_id
   LEFT JOIN website_publications w ON w.company_id=b.company_id AND w.batch_id=b.id
   LEFT JOIN qr_public_lots q ON q.company_id=b.company_id AND q.batch_id=b.id
   JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
   WHERE (w.id=? OR q.id=?) AND c.active=1`,[publishedPath[1],publishedPath[1]]);
  if(!lot)fail(404,'Página do lote indisponível.');
  const flags=await db.all('SELECT * FROM company_modules WHERE company_id=?',[lot.company_id]);
  const site=lot.published&&flags.some(flag=>flag.module_id==='website'&&flag.authorized&&flag.enabled);
  const basic=lot.qr_id&&flags.some(flag=>flag.module_id==='qr'&&flag.authorized&&flag.enabled);
  if(!(site||basic))fail(404,'Página do lote indisponível.');
  if(publishedPath[2]){
   res.writeHead(200,{'Content-Type':'image/svg+xml','Content-Disposition':'attachment; filename="azotrace-qr-lote.svg"'});
   res.end(renderLotQr(`${publicOrigin}/lote/${publishedPath[1]}`));return;
  }
  res.writeHead(200,{'Content-Type':mime.html});
  res.end(renderLotPage(site?lot:{...lot,template_id:'template-1',description:'',content:'{}',basic:true}));return;
 }
 const receiptPath=/^\/receber\/([a-f0-9]{64})(?:\/comprovativos\/([1-9]\d*))?(\/qr\.svg|\/comprovativo\.pdf)?$/.exec(path);
 if(receiptPath&&(method==='GET'||(method==='POST'&&!receiptPath[2]&&!receiptPath[3]))){
  const shipment=await db.get(`SELECT s.id,s.company_id,s.reference,s.origin,s.destination,r.quantity,r.unit,b.code AS batch_code,p.name AS product_name
   FROM logistics_receipt_links r JOIN logistics_shipments s ON s.company_id=r.company_id AND s.id=r.shipment_id
   JOIN company_modules m ON m.company_id=s.company_id AND m.module_id='logistica' AND m.authorized=1 AND m.enabled=1
   JOIN companies c ON c.id=s.company_id AND c.active=1
   LEFT JOIN production_batches b ON b.company_id=s.company_id AND b.id=s.batch_id
   LEFT JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id WHERE r.code=?`,[receiptPath[1]]);
  if(!shipment)fail(404,'Envio indisponível.');
  if(receiptPath[3]==='/qr.svg'&&!receiptPath[2]){
   res.writeHead(200,{'Content-Type':'image/svg+xml','Content-Disposition':'attachment; filename="azotrace-qr-transporte.svg"'});
   res.end(renderLotQr(`${publicOrigin}/receber/${receiptPath[1]}`));return;
  }
  const events=await db.all('SELECT revision,status,occurred_on,receipt_data FROM logistics_events WHERE company_id=? AND shipment_id=? ORDER BY revision DESC',[shipment.company_id,shipment.id]);
  const latest=events[0];
  const received=events.find(event=>event.status==='received'&&(!receiptPath[2]||String(event.revision)===receiptPath[2]));
  const proof=received?JSON.parse(received.receipt_data):null;
  if(receiptPath[2]&&!proof?.signature?.length)fail(404,'Comprovativo assinado indisponível.');
  if(receiptPath[3]==='/comprovativo.pdf'){
   if(!proof?.signature?.length)fail(404,'Comprovativo assinado indisponível.');
   const filename=shipment.reference.replace(/[^a-zA-Z0-9_-]+/g,'-');
   const pdf=renderReceiptPdf(shipment,proof);
   res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'no-store',
    'Content-Disposition':`attachment; filename="comprovativo-${filename}${receiptPath[2]?'-'+received.revision:''}.pdf"`});
   res.end(pdf);return;
  }
  const latestReceipt=latest?.status==='received'?JSON.parse(latest.receipt_data):null;
  const partial=latestReceipt?.remaining&&latestReceipt.remaining!=='0';
  const remaining=partial?latestReceipt.remaining:shipment.quantity;
  const canConfirm=!receiptPath[2]&&(partial||logisticsTransitions[latest?.status||'planned'].includes('received'));
  const proofUrl=received?`/receber/${receiptPath[1]}/comprovativos/${received.revision}`:'';
  const receiptPage=(status,heading,message,confirm=false)=>{
   res.writeHead(status,{'Content-Type':mime.html,'Referrer-Policy':'same-origin'});
   res.end(renderReceiptPage(shipment,heading,message,confirm,proof,{remaining,revision:latest?.revision,proofUrl}));
  };
  if(method==='POST'&&canConfirm){
   try{
    const localOrigin=`http://127.0.0.1:${req.socket.localPort}`;
    if(req.headers.origin!==publicOrigin&&req.headers.origin!==localOrigin)fail(403,'Origem não autorizada.');
    if(!String(req.headers['content-type']).startsWith('application/x-www-form-urlencoded'))fail(415,'Formato inválido.');
    let raw='';
    for await(const chunk of req){raw+=chunk;if(raw.length>450000)fail(413,'Assinatura demasiado extensa. Limpa o quadro e tenta novamente.');}
    const fields=new URLSearchParams(raw);
    if(fields.get('revision')!==String(latest.revision))fail(409,'A receção foi atualizada. Confere a quantidade em falta antes de confirmar.');
    const receiver=text(fields.get('receiver'),'nome de quem recebe',120),quantity=logisticsQuantity(fields.get('quantity'));
    const notes=text(fields.get('notes'),'observações',1000,false),signature=receiptSignature(fields.get('signature'),fail);
    if(receiver.length<2)fail(400,'Indica o nome de quem recebe.');
    const outstanding=logisticsMilliunits(remaining)-logisticsMilliunits(quantity);
    if(outstanding<0n)fail(400,'A quantidade recebida não pode exceder a quantidade em falta.');
    if(outstanding>0n&&notes.length<3)fail(400,'Indica nas observações o motivo da receção parcial.');
    const date=new Date().toLocaleDateString('sv-SE',{timeZone:'Atlantic/Azores'});
    if(date<latest.occurred_on)fail(409,'A data da última movimentação é posterior à data da receção.');
    const added=await db.run(`INSERT INTO logistics_events (id,company_id,shipment_id,revision,status,occurred_on,notes,actor,receipt_data)
     VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(company_id,shipment_id,revision) DO NOTHING`,
     [id(),shipment.company_id,shipment.id,latest.revision+1,'received',date,notes,receiver,JSON.stringify({receiver,quantity,unit:shipment.unit,notes,signature,at:now(),remaining:logisticsDecimal(outstanding)})]);
    if(!(added.changes??added.rowCount)){res.writeHead(303,{'Location':path});res.end();return;}
    await db.run('INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),shipment.company_id,receiver,outstanding>0n?'Receção parcial por QR Code':'Receção por QR Code',shipment.reference,now()]);
    res.writeHead(303,{'Location':path});res.end();return;
   }catch(error){
    if(!error.status)throw error;
    return receiptPage(error.status,'Confirmar receção',error.message,true);
   }
  }
  if(receiptPath[2])return receiptPage(200,'Receção registada','Consulta o comprovativo desta entrega.');
  if(partial)return receiptPage(200,'Receção parcial registada','Usa este mesmo QR Code quando chegar o restante.',true);
  if(received||latest?.status==='delivered')return receiptPage(200,'Receção registada','A chegada desta expedição já foi registada.');
  if(canConfirm)return receiptPage(200,'Confirmar receção','Confere o destino e a quantidade, indica o teu nome e assina para registar a receção.',true);
  return receiptPage(200,latest?.status==='cancelled'?'Envio cancelado':'Envio ainda por expedir','A confirmação de receção está indisponível.');
 }
 if(path==='/api/checkout/webhook'&&method==='POST')return checkoutApi(req,path,reply);
 if(publicOnly)fail(404,'Página não encontrada.');
 if(path==='/api/checkout/config'&&method==='GET')return checkoutApi(req,path,reply);
 if(path==='/api/public/platform'&&method==='GET')return reply(await platformSettings(db));
 if(method==='POST'&&/^\/api\/checkout\/(?:start|verify|activate)$/.test(path))return checkoutApi(req,path,reply);
 if(method==='GET'&&/^\/checkout(?:\/success|\/(?:checkout|purchase)\.(?:css|js))?$/.test(path)){
  const file=path==='/checkout'?'checkout/purchase.html':path==='/checkout/success'?'checkout/index.html':path.slice(1);
  res.writeHead(200,{'Content-Type':mime[file.split('.').pop()]});
  res.end(await readFile(publicDir+file));return;
 }
 const landingPage=['/','/landing','/landing/'].includes(path);
 if(method==='GET'&&(landingPage||/^\/landing\/(?:bootstrap\.css|icons\.css|globals\.css|landing\.css|plans\.css|component-styles\.css|landing\.js|assets\/(?:logo\.png|logo_white\.png|logo_white\.webp|logo_janac\.webp))$/.test(path)||/^\/fonts\/bootstrap-icons\.woff2?$/.test(path))){
  const file=landingPage?'landing/index.html':path.slice(1);
  const extension=file.split('.').pop();
  const type=mime[extension]||`font/${extension}`;
  const bytes=await readFile(publicDir+file);
  res.writeHead(200,{'Content-Type':type});
  res.end(bytes);return;
 }
 if(!path.startsWith('/api/')){
  const settingsPage=/^\/dashboard\/(?:super-admin\/controlo-e-sistema|administracao)\/configuracoes(?:\/(?:preferencias|multifator|plataforma|emails|integracoes))?$/.test(path);
  const file=files[path]||(settingsPage?'index.html':null);
  if(method!=='GET'||!file)fail(404,'Página não encontrada.');
  res.writeHead(200,{'Content-Type':mime[file.split('.').pop()]});res.end(await readFile(publicDir+file));return;
 }
 if(method!=='GET'&&req.headers.origin){const expected=origin||`${secure?'https':'http'}://${req.headers.host}`;if(req.headers.origin!==expected)fail(403,'Origem não autorizada.');}
 const recoveryOrigin=origin?new URL(origin).origin:`http://127.0.0.1:${req.socket.localPort}`;
 if(path==='/api/recovery/status'&&method==='GET')return reply({email:!!sendRecovery&&recoveryOrigin.startsWith('https:')});
 if(path==='/api/recovery/request'&&method==='POST'){
  if(!sendRecovery||!recoveryOrigin.startsWith('https:'))fail(503,'O envio de recuperação por email ainda não está configurado. Contacta o administrador.');
  const b=await body(req),address=email(b?.email);
  if(recoveryLimit('ip:'+req.socket.remoteAddress,25)&&recoveryLimit('email:'+address,3)){
   const user=await db.get('SELECT u.id,u.email,u.password_hash FROM users u LEFT JOIN companies c ON c.id=u.company_id WHERE u.email=? AND u.active=1 AND (u.company_id IS NULL OR c.active=1)',[address]);
   if(user)void recoveryLink(user,recoveryOrigin).then(link=>sendRecovery(address,link)).catch(()=>console.error('Falha no envio de recuperação.'));
  }
  return reply({ok:true});
 }
 if(path==='/api/recovery/reset'&&method==='POST'){
  if(!recoveryLimit('reset:'+req.socket.remoteAddress,25))fail(429,'Demasiadas tentativas. Tenta novamente mais tarde.');
  const b=await body(req);
  if(!validPassword(b?.password))fail(400,'Utiliza entre 12 e 200 caracteres.');
  if(typeof b.token!=='string'||!/^([a-f0-9]{64})$/.test(b.token))fail(400,'Link inválido ou expirado.');
  const key=tokenHash(b.token);
  const recovery=await db.get('SELECT user_id FROM password_recovery WHERE token_hash=? AND expires_at>?',[key,now()]);
  if(!recovery)fail(400,'Link inválido ou expirado.');
  const changed=await db.run(`UPDATE users SET password_hash=? WHERE id=? AND active=1
   AND (company_id IS NULL OR EXISTS (SELECT 1 FROM companies c WHERE c.id=users.company_id AND c.active=1))
   AND EXISTS (SELECT 1 FROM password_recovery r WHERE r.token_hash=? AND r.user_id=users.id AND r.email=users.email
    AND r.password_hash=users.password_hash AND r.expires_at>?)`,[hashPassword(b.password),recovery.user_id,key,now()]);
  if(!(changed.changes??changed.rowCount))fail(400,'Link inválido ou expirado.');
  await db.run('DELETE FROM sessions WHERE user_id=?',[recovery.user_id]);
  await db.run('DELETE FROM password_recovery WHERE user_id=?',[recovery.user_id]);
  res.setHeader('Set-Cookie',cookie('',0));return reply({ok:true});
 }
 if(path==='/api/login'&&method==='POST'){
 const b=await body(req),address=email(b.email),password=typeof b.password==='string'&&b.password.length<=200?b.password:'';const key=`${req.socket.remoteAddress}:${address}`,time=Date.now(); for(const [k,v] of attempts)if(v.until<time)attempts.delete(k);const a=attempts.get(key)||{count:0,until:time+15*60*1000};if(a.count>=8)fail(429,'Demasiadas tentativas. Tente mais tarde.');
 const u=await db.get('SELECT u.* FROM users u LEFT JOIN companies c ON c.id=u.company_id WHERE u.email=? AND u.active=1 AND (u.company_id IS NULL OR c.active=1)',[address]);const verified=verifyPassword(password,u?.password_hash||'00000000000000000000000000000000:'+('00'.repeat(64)));if(!u||!verified){a.count++;if(attempts.size<10000||attempts.has(key))attempts.set(key,a);fail(401,'Email ou palavra-passe incorretos.');}
 const factor=await db.get('SELECT id,secret FROM mfa_factors WHERE user_id=?',[u.id]);
 let recovered=false;
 if(factor){
  if(!mfaKey)fail(503,'A autenticação multifator está temporariamente indisponível.');
  if(!b.code)return reply({mfaRequired:true});
  recovered=await consumeAssistedRecovery(db,u,factor,b.code);
  if(!recovered&&!await checkMfa(db,mfaKey,u.id,factor,b.code)){
   a.count++;if(attempts.size<10000||attempts.has(key))attempts.set(key,a);
   fail(401,'Código inválido, expirado ou já utilizado.');
  }
 }
 attempts.delete(key);const value=token();await db.run('DELETE FROM sessions WHERE expires_at<=?',[now()]);
 await db.run('INSERT INTO sessions (token_hash,user_id,expires_at,last_activity,mfa_id) VALUES(?,?,?,?,?)',
  [tokenHash(value),u.id,new Date(time+12*3600*1000).toISOString(),new Date(time).toISOString(),recovered?'':factor?.id||'']);
 res.setHeader('Set-Cookie',cookie(value,43200));return reply({user:safeUser(u)});}
 const u=await auth(req);
 if(path.startsWith('/api/superadmin/billing/')){
  if(u.role!=='superadmin')fail(403,'Área reservada ao Super Admin.');
  if(method==='GET'&&path==='/api/superadmin/billing/details'){
   const details=await billingDetails(db,text(url.searchParams.get('order'),'compra',36),fail);
   return reply({...details,checkoutAvailable:!!billingCheckout,canReconcile:!!billingCheckout?.readSession,
    invoiceServices:{available:invoices.available,canIssue:invoices.canIssue,canEmail:invoices.canEmail,mailTo:invoices.mailTo||''}});
  }
  if(method==='GET'&&path==='/api/superadmin/billing/document'){
   const orderId=text(url.searchParams.get('order'),'compra',36);
   const transactionId=text(url.searchParams.get('transaction'),'pagamento',36);
   if(url.searchParams.get('format')==='pdf'){
    try{
     const pdf=await invoiceOperation(db,invoices,u,{orderId,transactionId,action:'pdf'},fail);
     res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="azotrace-fatura-demonstracao.pdf"'});
     res.end(pdf);return;
    }catch(error){if(error.status)throw error;fail(502,error.message);}
   }
   return reply(await billingTransaction(db,orderId,transactionId,fail));
  }
  if(method==='POST'){
   const input=(await body(req,4000))||{};
   input.orderId=text(input.orderId,'compra',36);
   if(path==='/api/superadmin/billing/quote')return reply(publicBillingQuote(await quoteBilling(db,input,fail)));
   if(path==='/api/superadmin/billing/start')return reply(await startBilling(db,billingCheckout,u,input,fail),201);
   if(path==='/api/superadmin/billing/reconcile')return reply(await reconcileBilling(db,billingCheckout,input.orderId,fail));
   if(path==='/api/superadmin/billing/invoice'){
    input.transactionId=text(input.transactionId,'pagamento',36);
    if(!['issue','link','email'].includes(input.action))fail(400,'Operação de faturação inválida.');
    try{return reply(await invoiceOperation(db,invoices,u,input,fail));}
    catch(error){if(error.status)throw error;fail(502,error.message);}
   }
  }
  fail(404,'Operação de faturação desconhecida.');
 }
 if(path==='/api/account/preferences'&&method==='GET'){
  return reply({minutes:u.idleMinutes,options:idleOptions,deadline:u.idleDeadline});
 }
 if(path==='/api/account/preferences'&&method==='POST'){
  const {minutes}=(await body(req,4000))||{};
  if(!idleOptions.includes(minutes))fail(400,'Escolha um dos tempos disponíveis.');
  const stamp=now();
  await db.claimAndRun(
   [`INSERT INTO session_preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET idle_minutes=excluded.idle_minutes`,[u.id,minutes]],
   [['UPDATE sessions SET last_activity=? WHERE token_hash=?',[stamp,u.session_hash]]],
  );
  return reply({minutes,options:idleOptions,deadline:Date.parse(stamp)+minutes*60000});
 }
 if(path==='/api/account/activity'&&method==='POST'){
  const time=Date.now();
  const previous=Date.parse(u.lastActivity);
  if(u.idleMinutes&&(!Number.isFinite(previous)||time-previous>=15000)){
   await db.run('UPDATE sessions SET last_activity=? WHERE token_hash=?',[new Date(time).toISOString(),u.session_hash]);
   return reply({minutes:u.idleMinutes,deadline:time+u.idleMinutes*60000});
  }
  return reply({minutes:u.idleMinutes,deadline:u.idleDeadline});
 }
 if(path==='/api/account/mfa'&&method==='GET'){
  const factor=await db.get('SELECT id,created_at FROM mfa_factors WHERE user_id=?',[u.id]);
  const remaining=factor?await db.get('SELECT COUNT(*) AS quantity FROM mfa_recovery WHERE factor_id=?',[factor.id]):null;
  return reply({available:!!mfaKey,active:!!factor,activatedAt:factor?.created_at||null,recoveryCodes:Number(remaining?.quantity||0)});
 }
 if(path==='/api/account/mfa'&&method==='POST'){
  if(!mfaKey)fail(503,'Configure a chave de proteção do multifator.');
  if(!recoveryLimit('mfa:'+u.id,10))fail(429,'Demasiadas tentativas. Tente novamente mais tarde.');
  const input=(await body(req,4000))||{};
  if(typeof input.password!=='string'||input.password.length>200||!verifyPassword(input.password,u.password_hash))fail(400,'Palavra-passe atual incorreta.');
  const factor=await db.get('SELECT id,secret FROM mfa_factors WHERE user_id=?',[u.id]);
  if(input.action==='start'&&!factor)return reply(await beginMfa(db,mfaKey,u));
  if(input.action==='enable'&&!factor){
   const codes=await enableMfa(db,mfaKey,u,input.code,u.session_hash);
   if(!codes)fail(400,'Código inválido ou configuração expirada.');
   await audit(u,u.company_id,'Multifator ativado','Aplicação autenticadora');
   return reply({active:true,codes});
  }
  if(input.action==='disable'&&factor){
   if(!input.code||!await checkMfa(db,mfaKey,u.id,factor,input.code))fail(400,'Código inválido, expirado ou já utilizado.');
   const disabled=await db.claimAndRun(['DELETE FROM mfa_factors WHERE user_id=? AND id=?',[u.id,factor.id]],[
    ['DELETE FROM sessions WHERE user_id=? AND token_hash<>?',[u.id,u.session_hash]],
    ["UPDATE sessions SET mfa_id='' WHERE token_hash=?",[u.session_hash]],
    ['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),u.company_id,u.name,'Multifator desativado','Configurações da conta',now()]],
   ]);
   if(!disabled)fail(409,'A configuração foi alterada. Atualize e tente novamente.');
   return reply({active:false});
  }
  fail(400,'Operação incompatível com o estado do multifator.');
 }
 if(path==='/api/superadmin/mfa-recovery'&&(method==='GET'||method==='POST')){
  if(u.role!=='superadmin'||!u.mfa||!mfaKey)fail(403,'A recuperação assistida requer um Super Admin com multifator ativo.');
  if(method==='GET')return reply({clients:await db.all(`SELECT u.id,u.name,u.email,c.name AS company
   FROM users u JOIN mfa_factors f ON f.user_id=u.id JOIN companies c ON c.id=u.company_id
   WHERE u.role<>'superadmin' AND u.active=1 AND c.active=1 ORDER BY c.name,u.name,u.id`)});
  const input=(await body(req,4000))||{};
  if(!recoveryLimit('assisted-mfa:'+u.id,6))fail(429,'Limite de tentativas atingido. Tente novamente mais tarde.');
  if(typeof input.password!=='string'||input.password.length>200||!verifyPassword(input.password,u.password_hash))fail(400,'Palavra-passe atual incorreta.');
  const reason=text(input.reason,'motivo',500);
  if(input.identityChecked!==true||reason.length<10)fail(400,'Confirme a identidade do cliente e indique como foi verificada.');
  const target=await db.get(`SELECT u.email,u.company_id,f.id AS factor_id FROM users u JOIN mfa_factors f ON f.user_id=u.id
   JOIN companies c ON c.id=u.company_id WHERE u.id=? AND u.role<>'superadmin' AND u.active=1 AND c.active=1`,
  [text(input.userId,'cliente',36)]);
  if(!target)fail(404,'Cliente indisponível para recuperação assistida.');
  if(target.email!==email(input.email))fail(400,'O email indicado não corresponde ao cliente selecionado.');
  const factor=await db.get('SELECT id,secret FROM mfa_factors WHERE user_id=?',[u.id]);
  if(!factor||!/^\d{6}$/.test(input.code||'')||!await checkMfa(db,mfaKey,u.id,factor,input.code))fail(400,'Código do autenticador inválido ou já utilizado.');
  const issued=await issueAssistedRecovery(db,u,target,reason);
  if(!issued)fail(409,'A configuração foi alterada. Atualize e tente novamente.');
  return reply(issued,201);
 }
 if(path==='/api/company-profiles'&&method==='POST'){
  if(!['superadmin','admin'].includes(u.role))fail(403,'A gestão de perfis requer um administrador.');
  const input=(await body(req,8000))||{};
  const company=await scope(u,input.company_id);
  if(!company.active)fail(403,'A empresa está inativa.');
  const name=text(input.name,'nome do perfil',80);
  if(!Array.isArray(input.permissions)||input.permissions.some(p=>p==='users'||!Object.hasOwn(PERMISSIONS,p)))fail(400,'Permissões inválidas.');
  const permissions=JSON.stringify([...new Set(input.permissions)]);
  const profileId=input.id?text(input.id,'perfil',36):id();
  const active=bool(input.active);
  const version=input.version;
  if(input.id&&!Number.isSafeInteger(version))fail(400,'Versão inválida.');
  if(await db.get('SELECT id FROM company_profiles WHERE company_id=? AND name=? AND id<>?',[company.id,name,profileId])){
   fail(409,'Já existe um perfil com esse nome.');
  }
  const claim=input.id?
   ['UPDATE company_profiles SET name=?,permissions=?,version=version+1,active=? WHERE id=? AND company_id=? AND version=?',
    [name,permissions,active,profileId,company.id,version]]:
   ['INSERT INTO company_profiles VALUES(?,?,?,?,1,?) ON CONFLICT(company_id,name) DO NOTHING',[profileId,company.id,name,permissions,active]];
  const saved=await db.claimAndRun(claim,[['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),company.id,u.name,input.id?'Perfil atualizado':'Perfil criado',name,now()]]]);
  if(!saved)fail(409,'O perfil foi alterado. Atualize e tente novamente.');
  return reply({ok:true});
 }
 if(path==='/api/superadmin/settings'&&method==='POST'){
  if(u.role!=='superadmin')fail(403,'Área reservada ao Super Admin.');
  const input=(await body(req,4000))||{};
  const version=input.version;
  if(!Number.isSafeInteger(version)||version<0)fail(400,'Versão inválida.');
  const values=[text(input.site_name,'nome',100),text(input.description,'descrição',500),email(input.contact_email),now()];
  const claim=version===0?
   ["INSERT INTO platform_settings (id,version,site_name,description,contact_email,updated_at) VALUES('platform',1,?,?,?,?) ON CONFLICT(id) DO NOTHING",values]:
   ["UPDATE platform_settings SET version=version+1,site_name=?,description=?,contact_email=?,updated_at=? WHERE id='platform' AND version=?",[...values,version]];
  const updated=await db.claimAndRun(claim,[['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),null,u.name,'Configurações da plataforma atualizadas',values[0],now()]]]);
  if(!updated)fail(409,'As configurações foram alteradas. Atualize e tente novamente.');
  return reply(await platformSettings(db));
 }
 if(path==='/api/superadmin/renewal-test'&&method==='POST'){
  if(u.role!=='superadmin')fail(403,'Área reservada ao Super Admin.');
  const input=(await body(req,4000))||{};
  if(!reminderDays.includes(input.days)||typeof input.send!=='boolean')fail(400,'Escolha um aviso de 15, 10 ou 5 dias.');
  const message=renewalMessage(input.days,new Date(Date.now()+input.days*86400000).toISOString(),true);
  if(!input.send)return reply({preview:true,to:renewalMail.testEmail,...message});
  if(!renewalMail.available||!renewalMail.testEmail)fail(400,'Configure um remetente e um destinatário de teste no servidor.');
  if(!recoveryLimit('renewal-test:'+u.id,4))fail(429,'Limite de emails de teste atingido. Tente novamente mais tarde.');
  const to=email(renewalMail.testEmail);
  const sent=await renewalMail.send(to,message,'azotrace-renewal-test/'+id());
  await audit(u,null,'Email de renovação de teste enviado',String(input.days)+' dias');
  return reply({to,emailId:sent.id});
 }
 if(path==='/api/superadmin/prices'&&method==='POST'){
  if(u.role!=='superadmin')fail(403,'Área reservada ao Super Admin.');
  const {version,base,essential,pro}=(await body(req,4000))||{};
  if(!Number.isSafeInteger(version)||version<0||
   ![base,essential,pro].every(value=>Number.isSafeInteger(value)&&value>=100&&value<=10000000)||
   !(base<essential&&essential<pro))fail(400,'Indique preços anuais válidos e crescentes, de Base até Pro.');
  const current=await readPlanCatalog(db);
  if(current.version!==version)fail(409,'O catálogo foi alterado. Atualize e tente novamente.');
  const claim=version===0?
   ["INSERT INTO checkout_prices VALUES('annual',1,?,?,?) ON CONFLICT(id) DO NOTHING",[base,essential,pro]]:
   ["UPDATE checkout_prices SET version=version+1,base=?,essential=?,pro=? WHERE id='annual' AND version=?",[base,essential,pro,version]];
  const format=value=>(value/100).toFixed(2)+' €';
  const detail=Object.entries({base,essential,pro}).map(([code,value])=>{
   const plan=current.plans[code];
   return plan.name+' '+format(plan.subtotal)+' → '+format(value);
  }).join(' · ');
  const saved=await db.claimAndRun(claim,[['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),null,u.name,'Preços anuais atualizados',detail,now()]]]);
  if(!saved)fail(409,'O catálogo foi alterado. Atualize e tente novamente.');
  return reply(await readPlanCatalog(db));
 }
 if(path==='/api/support/tickets'&&(method==='GET'||method==='POST')){
  const central=u.role==='superadmin';
  const company=await scope(u,url.searchParams.get('company'),!central);
  if(method==='GET'){
   const ticketId=url.searchParams.get('ticket');
   if(ticketId){
    const ticket=await db.get(`SELECT t.*,c.name AS company FROM support_tickets t JOIN companies c ON c.id=t.company_id
     WHERE t.id=? ${company?'AND t.company_id=?':''}`,company?[ticketId,company.id]:[ticketId]);
    if(!ticket)fail(404,'Pedido de suporte não encontrado.');
    const messages=await db.all('SELECT actor,body,created_at FROM support_messages WHERE ticket_id=? ORDER BY created_at,id',[ticketId]);
    return reply({ticket,messages});
   }
   const tickets=await db.all(`SELECT t.*,c.name AS company FROM support_tickets t JOIN companies c ON c.id=t.company_id
    ${company?'WHERE t.company_id=?':''} ORDER BY t.updated_at DESC,t.id DESC LIMIT 100`,company?[company.id]:[]);
   return reply({tickets});
  }
  const input=await body(req,12000),stamp=now();
  const message=text(input.message,'mensagem',4000,!input.ticket);
  if(!input.ticket){
   if(!company?.active)fail(400,'Selecione uma empresa ativa.');
   const subject=text(input.subject,'assunto',150);
   const priority=input.priority;
   if(!['normal','high','urgent'].includes(priority))fail(400,'Prioridade inválida.');
   const ticketId=id();
   await db.claimAndRun(
    ['INSERT INTO support_tickets VALUES(?,?,?,?,?,?,?)',[ticketId,company.id,subject,priority,'open',stamp,stamp]],
    [
     ['INSERT INTO support_messages VALUES(?,?,?,?,?)',[id(),ticketId,u.name,message,stamp]],
     ['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),company.id,u.name,'Pedido de suporte aberto',subject,stamp]],
    ],
   );
   return reply({id:ticketId},201);
  }
  const ticket=await db.get('SELECT * FROM support_tickets WHERE id=?',[text(input.ticket,'pedido',36)]);
  if(!ticket||(company&&ticket.company_id!==company.id))fail(404,'Pedido de suporte não encontrado.');
  if(!central&&ticket.status==='closed')fail(409,'O pedido está fechado.');
  const status=central&&input.status?input.status:ticket.status;
  if(!['open','in_progress','closed'].includes(status)||(!message&&status===ticket.status))fail(400,'Indique uma resposta ou altere o estado.');
  const updated=await db.claimAndRun(
   ['UPDATE support_tickets SET status=?,updated_at=? WHERE id=? AND status=?',[status,stamp,ticket.id,ticket.status]],
   [
    ...(message?[['INSERT INTO support_messages VALUES(?,?,?,?,?)',[id(),ticket.id,u.name,message,stamp]]]:[]),
    ['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),ticket.company_id,u.name,status===ticket.status?'Resposta de suporte registada':'Estado do pedido de suporte alterado',ticket.subject,stamp]],
   ],
  );
  if(!updated)fail(409,'O pedido foi alterado. Atualize e tente novamente.');
  return reply({ok:true});
 }
 if(path.startsWith('/api/superadmin/')&&method==='GET'){
  if(u.role!=='superadmin')fail(403,'Área reservada ao Super Admin.');
  if(path==='/api/superadmin/payments')return reply(await readCheckoutOrders(db,url.searchParams));
  if(path==='/api/superadmin/overview')return reply(await platformOverview(db,url.searchParams.get('year')));
  if(path==='/api/superadmin/companies')return reply(await platformDirectory(db,url.searchParams));
  if(path==='/api/superadmin/company'){
   const detail=await platformCompany(db,text(url.searchParams.get('company'),'empresa',36));
   if(!detail)fail(404,'Empresa não encontrada.');
   return reply(detail);
  }
  if(path==='/api/superadmin/logs')return reply(await platformLogs(db,url.searchParams));
  if(path==='/api/superadmin/settings')return reply({settings:await platformSettings(db),services:{
   storage:db.kind,stripeTest:!!checkout,stripeKey:/^(?:sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY||''),
   stripeWebhook:!!process.env.STRIPE_WEBHOOK_SECRET,resend:!!(process.env.RESEND_API_KEY&&(process.env.CHECKOUT_FROM||process.env.RECOVERY_FROM)),
   recoveryEmail:!!sendRecovery,publicPages:!!publicSiteOrigin,
   sender:renewalMail.sender,testEmail:renewalMail.testEmail,renewalEmail:renewalMail.available,automaticReminders:renewalMail.automatic,
  }});
  fail(404,'Página não encontrada.');
 }
 if(path==='/api/logout'&&method==='POST'){await db.run('DELETE FROM sessions WHERE token_hash=?',[tokenHash(cookieValue(req))]);res.setHeader('Set-Cookie',cookie('',0));return reply({ok:true});}
 if(path==='/api/state'&&method==='GET'){
 const company=await scope(u,url.searchParams.get('company'),false),cid=company?.id;const superadmin=u.role==='superadmin';
 const companies=superadmin?await db.all('SELECT * FROM companies ORDER BY name'):company?[company]:[];
 const businesses=cid?await db.all('SELECT * FROM businesses WHERE company_id=? ORDER BY name',[cid]):[];
 const users=cid&&allowed(u,'users')?(await db.all(`SELECT ${publicUserCols} FROM users WHERE company_id=? ORDER BY name`,[cid])).map(safeUser):[];
 const profiles=cid&&['superadmin','admin'].includes(u.role)?
  (await db.all('SELECT id,name,permissions,version,active FROM company_profiles WHERE company_id=? ORDER BY name',[cid]))
   .map(profile=>({...profile,permissions:JSON.parse(profile.permissions)})):[];
 const flags=cid?await db.all('SELECT * FROM company_modules WHERE company_id=?',[cid]):[];
 const modules=MODULES.map(m=>{
  const flag=moduleFlag(flags,m.id);
  return {...m,authorized:!!flag?.authorized,enabled:!!flag?.enabled,implemented:true};
 });
 const production=company?.active&&flags.some(f=>f.module_id==='producao'&&f.authorized&&f.enabled)?{
  fieldTypes:productionFieldTypes,fieldModes:productionFieldModes,
  products:(await db.all('SELECT id,name,production_type,dop,certifications,business_id,production_config FROM production_products WHERE company_id=? ORDER BY name,id',[cid])).map(({production_config,...product})=>{
   const certifications=new Set(JSON.parse(product.certifications));
   if(product.dop)certifications.add('DOP');
   return {...product,certifications:[...certifications],configuration:JSON.parse(production_config)};
  }),
  entries:(await db.all('SELECT id,batch_id,stage_id,stage_name,occurred_on,field_values,notes,actor FROM production_entries WHERE company_id=? ORDER BY occurred_on DESC,created_at DESC,id',[cid]))
   .map(({field_values,...entry})=>({...entry,values:JSON.parse(field_values)})),
  batches:(await db.all('SELECT id,product_id,code,produced_on,quantity,unit,packaging FROM production_batches WHERE company_id=? ORDER BY produced_on DESC,code',[cid])).map(batch=>{
   const packaging=JSON.parse(batch.packaging);
   return {...batch,packaging,presentation:packagingSummary(batch.quantity,batch.unit,packaging)};
  }),
 }:null;
 const quality=company?.active&&flags.some(f=>f.module_id==='qualidade'&&f.authorized&&f.enabled)?{
  kinds:qualityKinds,outcomes:qualityOutcomes,
  checks:await db.all(`SELECT q.id,q.title,q.kind,q.checked_on,q.outcome,q.notes,q.batch_id,b.code AS batch_code,p.business_id
   FROM quality_checks q LEFT JOIN production_batches b ON b.company_id=q.company_id AND b.id=q.batch_id
   LEFT JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
   WHERE q.company_id=? ORDER BY q.checked_on DESC,q.created_at DESC,q.id`,[cid]),
 }:null;
 const traceability=!!company?.active&&flags.some(f=>f.module_id==='rastreabilidade'&&f.authorized&&f.enabled);
 const logisticsFlag=moduleFlag(flags,'logistica');
 const logistics=company?.active&&logisticsFlag?.authorized&&logisticsFlag.enabled?{
  statuses:logisticsStatuses,transitions:logisticsTransitions,origin:publicOrigin,directions:stockDirections,
  shipments:(await db.all(`SELECT s.id,s.batch_id,s.reference,s.origin,s.destination,s.carrier,s.tracking,s.notes,s.created_at,s.stock_data,
   b.code AS batch_code,b.product_id,p.name AS product,p.business_id
   FROM logistics_shipments s LEFT JOIN production_batches b ON b.company_id=s.company_id AND b.id=s.batch_id
   LEFT JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
   WHERE s.company_id=? ORDER BY s.created_at DESC,s.reference`,[cid])).map(({stock_data,...shipment})=>({...shipment,stock:JSON.parse(stock_data)})),
  events:(await db.all('SELECT shipment_id,revision,status,occurred_on,notes,actor,receipt_data FROM logistics_events WHERE company_id=? ORDER BY shipment_id,revision DESC',[cid])).map(({receipt_data,...event})=>{
   const receipt=JSON.parse(receipt_data);
   const status=event.status==='received'&&receipt.remaining&&receipt.remaining!=='0'?'partially_received':event.status;
   return {...event,status,received_quantity:receipt.quantity||null,received_unit:receipt.unit||null,received_at:receipt.at||null,
    remaining_quantity:receipt.remaining??null,
    has_signature:Array.isArray(receipt.signature)&&receipt.signature.length>0};
  }),
  receiptLinks:allowed(u,'logistics')?await db.all('SELECT code,shipment_id,quantity,unit FROM logistics_receipt_links WHERE company_id=?',[cid]):[],
 }:null;
 const stockFlag=moduleFlag(flags,'stocks');
 const stock=company?.active&&stockFlag?.authorized&&stockFlag.enabled?await readStock(db,cid):null;
 const management=company?.active&&allowed(u,'management')&&flags.some(flag=>flag.module_id==='gestao'&&flag.authorized&&flag.enabled)?await readManagement(db,cid):null;
 const statistics=!!company?.active&&flags.some(flag=>flag.module_id==='estatisticas'&&flag.authorized&&flag.enabled);
 const blockchain=company?.active&&flags.some(flag=>flag.module_id==='blockchain'&&flag.authorized&&flag.enabled)?{
  lots:await db.all(`SELECT b.id,b.code,p.name AS product,p.business_id
   FROM production_batches b JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
   WHERE b.company_id=? ORDER BY b.produced_on DESC,b.code`,[cid]),
 }:null;
 const websiteFlag=moduleFlag(flags,'website');
 const qrFlag=moduleFlag(flags,'qr');
 const websiteEnabled=!!(company?.active&&websiteFlag?.authorized&&websiteFlag.enabled);
 const qrEnabled=!!(company?.active&&qrFlag?.authorized&&qrFlag.enabled);
 const publicLots=websiteEnabled||qrEnabled?await db.all('SELECT b.id,b.code,p.name AS product_name,p.business_id FROM production_batches b JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id WHERE b.company_id=? ORDER BY b.produced_on DESC,b.code',[cid]):[];
 const website=websiteEnabled?{
  templates:websiteTemplates,origin:publicOrigin,lots:publicLots,
  publications:await db.all('SELECT id,batch_id,template_id,description,published FROM website_publications WHERE company_id=?',[cid]),
 }:null;
 const qr=qrEnabled?{
  origin:publicOrigin,qrFormats,lots:publicLots,
  targets:await db.all(`SELECT b.id AS batch_id,COALESCE(q.id,w.id,b.id) AS id,q.id AS active_id,w.published
   FROM production_batches b LEFT JOIN qr_public_lots q ON q.company_id=b.company_id AND q.batch_id=b.id
   LEFT JOIN website_publications w ON w.company_id=b.company_id AND w.batch_id=b.id
   WHERE b.company_id=?`,[cid]),
  qrLabels:await db.all('SELECT batch_id,format,url,saved_at FROM website_qr_labels WHERE company_id=? ORDER BY saved_at DESC,batch_id,format',[cid]),
 }:null;
 const history=allowed(u,'audit')?(cid?await db.all('SELECT * FROM audit WHERE company_id=? ORDER BY created_at DESC LIMIT 50',[cid]):superadmin?await db.all('SELECT * FROM audit ORDER BY created_at DESC LIMIT 50'):[]):[];
 return reply({user:safeUser({...u,permissions:JSON.stringify(u.permissions)}),session:{minutes:u.idleMinutes,deadline:u.idleDeadline},company,companies,businesses,users,profiles,modules,production,productionCertifications,quality,traceability,website,qr,logistics,stock,management,statistics,blockchain,history,permissions:PERMISSIONS,roles:ROLES,database:db.kind});}
 if(path==='/api/blockchain'&&method==='GET'){
  const c=await scope(u,url.searchParams.get('company'));
  if(!c.active||!await db.get("SELECT 1 FROM company_modules WHERE company_id=? AND module_id='blockchain' AND authorized=1 AND enabled=1",[c.id]))fail(403,'O módulo Blockchain tem de estar ativo para esta empresa.');
  const batch=text(url.searchParams.get('batch'),'lote',36),offset=Number(url.searchParams.get('offset')||0);
  if(!Number.isSafeInteger(offset)||offset<0)fail(400,'Página inválida.');
  if(!await db.get('SELECT 1 FROM production_batches WHERE company_id=? AND id=?',[c.id,batch]))fail(404,'Lote não encontrado nesta empresa.');
  const history=await readBlockchain(db,c.id,batch,offset);
  if(!history)fail(409,'O diário foi atualizado. Volta a verificar.');
  return reply(history);
 }
 if(path==='/api/website/publications'&&method==='GET'){
  permit(u,'website');
  const c=await scope(u,url.searchParams.get('company'));
  const flag=moduleFlag(await db.all('SELECT * FROM company_modules WHERE company_id=?',[c.id]),'website');
  if(!c.active||!flag?.authorized||!flag.enabled)fail(403,'O módulo Website tem de estar ativo para esta empresa.');
  const existing=await db.get('SELECT content FROM website_publications WHERE company_id=? AND batch_id=?',[c.id,url.searchParams.get('batch')]);
  return reply({content:JSON.parse(existing?.content||'{}')});
 }
 if(path==='/api/website/qr-labels'&&['GET','POST'].includes(method)){
  const input=method==='POST'?await body(req):Object.fromEntries(url.searchParams);
  if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Pedido inválido.');
  const c=await scope(u,input.company_id);
  const flag=moduleFlag(await db.all('SELECT * FROM company_modules WHERE company_id=?',[c.id]),'qr');
  if(!c.active||!flag?.authorized||!flag.enabled)fail(403,'O módulo Gerar QR Code tem de estar ativo para esta empresa.');
  const format=input.format;
  if(typeof format!=='string'||!Object.hasOwn(qrFormats,format))fail(400,'Formato de etiqueta inválido.');
  const lot=await db.get(`SELECT b.id,b.code,p.name AS product,COALESCE(q.id,w.id,b.id) AS target_id,q.id AS active_id
   FROM production_batches b JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
   LEFT JOIN website_publications w ON w.company_id=b.company_id AND w.batch_id=b.id
   LEFT JOIN qr_public_lots q ON q.company_id=b.company_id AND q.batch_id=b.id
   WHERE b.company_id=? AND b.id=?`,[c.id,text(input.batch_id,'lote',36)]);
  if(!lot)fail(404,'Lote não encontrado nesta empresa.');
  const target=`${publicOrigin}/lote/${lot.target_id}`;
  if(method==='POST'){
   permit(u,'qr');
   if(input.action==='create'){
    const added=await db.run('INSERT INTO qr_public_lots (id,company_id,batch_id) VALUES(?,?,?) ON CONFLICT(company_id,batch_id) DO NOTHING',[lot.target_id,c.id,lot.id]);
    if(added.changes??added.rowCount)await audit(u,c.id,'Ficha de QR ativada',lot.code);
    return reply({ok:true});
   }
   if(!lot.active_id)fail(409,'Cria primeiro o QR Code deste lote.');
   await db.run(`INSERT INTO website_qr_labels (id,company_id,batch_id,format,url,saved_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(company_id,batch_id,format) DO UPDATE SET url=excluded.url,saved_at=excluded.saved_at`,
    [id(),c.id,lot.id,format,target,now()]);
   await audit(u,c.id,'Etiqueta QR guardada',lot.code+' · '+qrFormats[format].name);
   return reply({ok:true});
  }
  const headers={'Content-Type':'image/svg+xml'};
  if(input.download==='1'){
   if(!lot.active_id)fail(409,'Cria primeiro o QR Code deste lote.');
   headers['Content-Disposition']='attachment; filename="azotrace-etiqueta-'+format+'.svg"';
  }
  res.writeHead(200,headers);
  res.end(renderQrLabel(target,format,lot));
  return;
 }
 if(method!=='POST')fail(404,'Operação desconhecida.');
 const websiteRequest=path==='/api/website/publications'||path==='/api/website/preview';
 const b=await body(req,websiteRequest?15000000:path==='/api/production/configuration'?300000:undefined);if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Pedido inválido.');
 if(path==='/api/password'){if(!verifyPassword(String(b.current||'').slice(0,200),u.password_hash))fail(400,'Palavra-passe atual incorreta.');if(!validPassword(b.password))fail(400,'Utilize entre 12 e 200 caracteres.');await db.run('UPDATE users SET password_hash=? WHERE id=?',[hashPassword(b.password),u.id]);await db.run('DELETE FROM sessions WHERE user_id=? AND token_hash<>?',[u.id,tokenHash(cookieValue(req))]);return reply({ok:true});}
 if(path==='/api/companies'){if(u.role!=='superadmin'&&!b.id)fail(403,'Apenas a gestão central pode criar empresas.');const name=text(b.name,'nome'),tax=text(b.tax_id,'NIF',40,false),mail=b.email?email(b.email):'';let cid;
 if(b.id){const c=await scope(u,b.id);permit(u,'settings');cid=c.id;const active=u.role==='superadmin'?bool(b.active):c.active;await db.run('UPDATE companies SET name=?,tax_id=?,email=?,active=? WHERE id=?',[name,tax,mail,active,cid]);}
 else{cid=id();await db.run('INSERT INTO companies VALUES(?,?,?,?,?,?)',[cid,name,tax,mail,1,now()]);}
 await audit(u,cid,b.id?'Empresa atualizada':'Empresa criada',name);return reply({ok:true,id:cid});}
 const c=await scope(u,b.company_id);const cid=c.id;
 if(path==='/api/recovery/link'){
  if(!['superadmin','admin'].includes(u.role)||!c.active)fail(403,'É necessário um administrador da empresa.');
  const user=await db.get('SELECT id,email,password_hash FROM users WHERE company_id=? AND id=? AND active=1',[cid,b.user_id]);
  if(!user)fail(404,'Conta ativa não encontrada nesta empresa.');
  if(!recoveryLimit('admin:'+u.id,20))fail(429,'Demasiados pedidos de recuperação.');
  const link=await recoveryLink(user,recoveryOrigin);
  await audit(u,cid,'Link de recuperação criado',user.email);
  return reply({link});
 }
 if(path==='/api/management/entries'||path==='/api/management/void'){
  permit(u,'management');
  if(!c.active||!await db.get("SELECT 1 FROM company_modules WHERE company_id=? AND module_id='gestao' AND authorized=1 AND enabled=1",[cid]))fail(403,'O módulo Gestão e Rentabilidade tem de estar ativo para esta empresa.');
  const entryId=text(b.id,'registo',36);
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entryId))fail(400,'Identificador do registo inválido.');
  if(path==='/api/management/void'){
   const reason=text(b.reason,'motivo de anulação',1000);
   if(reason.length<3)fail(400,'Indica o motivo da anulação.');
   const existing=await db.get('SELECT title,voided_at FROM management_entries WHERE company_id=? AND id=?',[cid,entryId]);
   if(!existing)fail(404,'Movimento não encontrado nesta empresa.');
   const changed=await db.run('UPDATE management_entries SET voided_at=?,void_reason=? WHERE company_id=? AND id=? AND voided_at IS NULL',[now(),reason,cid,entryId]);
   if(!(changed.changes??changed.rowCount))fail(409,'Este movimento já foi anulado.');
   await audit(u,cid,'Movimento financeiro anulado',existing.title);
   return reply({ok:true});
  }
  const kind=b.kind,date=text(b.occurred_on,'data',10),title=text(b.title,'descrição',180),notes=text(b.notes,'observações',2000,false);
  if(!['sale','cost'].includes(kind))fail(400,'Seleciona custo ou venda.');
  if(!validDate(date))fail(400,'Data do movimento inválida.');
  const cents=parseEuroCents(b.amount);
  if(!cents)fail(400,'Indica um valor positivo em euros com até duas casas decimais.');
  const batch=text(b.batch_id,'lote',36);
  const lot=await db.get(`SELECT b.code,p.business_id FROM production_batches b JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
   WHERE b.company_id=? AND b.id=?`,[cid,batch]);
  if(!lot)fail(404,'Lote não encontrado nesta empresa.');
  if(!lot.business_id)fail(409,'Associa primeiro o produto do lote a um negócio.');
  const added=await db.run(`INSERT INTO management_entries (id,company_id,batch_id,business_id,kind,title,occurred_on,amount_cents,notes,created_by,created_at)
   VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`,[entryId,cid,batch,lot.business_id,kind,title,date,cents,notes,u.name,now()]);
  if(!(added.changes??added.rowCount)){
   const prior=await db.get('SELECT batch_id,kind,title,occurred_on,amount_cents,notes FROM management_entries WHERE company_id=? AND id=?',[cid,entryId]);
   if(!prior||prior.batch_id!==batch||prior.kind!==kind||prior.title!==title||prior.occurred_on!==date||String(prior.amount_cents)!==cents||prior.notes!==notes)fail(409,'O identificador já foi usado noutro movimento.');
   return reply({ok:true});
  }
  await audit(u,cid,kind==='sale'?'Venda registada':'Custo registado',lot.code+' · '+title);
  return reply({ok:true});
 }
 if(path==='/api/logistics/shipments'||path==='/api/logistics/events'||path==='/api/logistics/receipt-links'){
  permit(u,'logistics');
  if(!c.active||!await db.get("SELECT 1 FROM company_modules WHERE company_id=? AND module_id='logistica' AND authorized=1 AND enabled=1",[cid]))fail(403,'O módulo Logística tem de estar ativo para esta empresa.');
  if(path==='/api/logistics/shipments'){
   const reference=text(b.reference,'referência',80),origin=text(b.origin,'origem'),destination=text(b.destination,'destino');
   const carrier=text(b.carrier,'transportadora',150,false),tracking=text(b.tracking,'referência de transporte',120,false);
   const notes=text(b.notes,'observações',2000,false),batch=text(b.batch_id,'lote',36,false)||null;
   const lot=batch?await db.get(`SELECT b.unit,p.business_id FROM production_batches b JOIN company_modules m ON m.company_id=b.company_id
    JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
    WHERE b.company_id=? AND b.id=? AND m.module_id='producao' AND m.authorized=1 AND m.enabled=1`,[cid,batch]):null;
   if(batch&&!lot)fail(404,'Lote de produção indisponível nesta empresa.');
   if(b.business_id!==undefined&&lot?.business_id!==text(b.business_id,'negócio',36))fail(400,'Seleciona um lote do negócio atual.');
   const direction=b.direction??'outbound';
   if(typeof direction!=='string'||!Object.hasOwn(stockDirections,direction))fail(400,'Direção do movimento inválida.');
   const stockFlag=await db.get("SELECT 1 FROM company_modules WHERE company_id=? AND module_id='stocks' AND authorized=1 AND enabled=1",[cid]);
   const quantity=b.quantity||lot&&stockFlag?logisticsQuantity(b.quantity):'';
   const unit=quantity?lot?.unit||text(b.unit,'unidade',30):'';
   const stockData=JSON.stringify({direction,quantity,unit});
   const shipmentId=id();
   const added=await db.run(`INSERT INTO logistics_shipments (id,company_id,batch_id,reference,origin,destination,carrier,tracking,notes,created_at,stock_data)
    VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(company_id,reference) DO NOTHING`,[shipmentId,cid,batch,reference,origin,destination,carrier,tracking,notes,now(),stockData]);
   if(!(added.changes??added.rowCount))fail(409,'Já existe uma expedição com esta referência.');
   await audit(u,cid,'Expedição criada',reference);
   return reply({ok:true,id:shipmentId});
  }
  if(path==='/api/logistics/receipt-links'){
   const shipmentId=text(b.shipment_id,'expedição',36);
   const quantity=logisticsQuantity(b.quantity),unit=text(b.unit,'unidade',30);
   const shipment=await db.get(`SELECT s.reference,s.stock_data,b.unit AS batch_unit FROM logistics_shipments s
    LEFT JOIN production_batches b ON b.company_id=s.company_id AND b.id=s.batch_id
    WHERE s.company_id=? AND s.id=?`,[cid,shipmentId]);
   if(!shipment)fail(404,'Expedição não encontrada nesta empresa.');
   const stockData=JSON.parse(shipment.stock_data);
   if(stockData.quantity&&Number(stockData.quantity)!==Number(quantity))fail(400,'A etiqueta tem de usar a quantidade registada na expedição.');
   const expectedUnit=stockData.unit||shipment.batch_unit;
   if(expectedUnit&&unit.toLowerCase()!==expectedUnit.toLowerCase())fail(400,'A etiqueta tem de usar a unidade registada na expedição ou no lote.');
   const latest=await db.get('SELECT status FROM logistics_events WHERE company_id=? AND shipment_id=? ORDER BY revision DESC LIMIT 1',[cid,shipmentId]);
   if(['received','delivered','cancelled'].includes(latest?.status))fail(409,'A expedição já foi encerrada.');
   const added=await db.run(`INSERT INTO logistics_receipt_links (code,company_id,shipment_id,quantity,unit) VALUES(?,?,?,?,?)
    ON CONFLICT(company_id,shipment_id) DO NOTHING`,[token(),cid,shipmentId,quantity,unit]);
   if(!(added.changes??added.rowCount))fail(409,'Esta expedição já tem uma etiqueta de receção.');
   await audit(u,cid,'QR Code de transporte criado',shipment.reference);
   return reply({ok:true});
  }
  const shipmentId=text(b.shipment_id,'expedição',36),date=text(b.occurred_on,'data',10),notes=text(b.notes,'observações',2000,false);
  if(!validDate(date))fail(400,'Data da movimentação inválida.');
  const shipment=await db.get(`SELECT s.reference,s.stock_data,r.quantity AS label_quantity,r.unit AS label_unit
   FROM logistics_shipments s LEFT JOIN logistics_receipt_links r ON r.company_id=s.company_id AND r.shipment_id=s.id
   WHERE s.company_id=? AND s.id=?`,[cid,shipmentId]);
  if(!shipment)fail(404,'Expedição não encontrada nesta empresa.');
  const previous=await db.get('SELECT revision,status,occurred_on,receipt_data FROM logistics_events WHERE company_id=? AND shipment_id=? ORDER BY revision DESC LIMIT 1',[cid,shipmentId]);
  const revision=previous?.revision??0;
  if(b.revision!==revision)fail(409,'A expedição foi atualizada. Fecha o formulário e abre-o novamente.');
  const remaining=previous?.status==='received'?JSON.parse(previous.receipt_data).remaining:null;
  if(remaining&&remaining!=='0')fail(409,'Confirma a quantidade em falta pelo QR Code.');
  if(shipment.label_quantity&&previous?.status!=='received'&&['received','delivered'].includes(b.status)){
   fail(409,'Confirma a receção pelo QR Code desta expedição.');
  }
  if(!logisticsTransitions[previous?.status||'planned'].includes(b.status))fail(400,'Movimentação incompatível com o estado atual.');
  if(previous&&date<previous.occurred_on)fail(400,'A data não pode ser anterior à última movimentação.');
  const stockData=JSON.parse(shipment.stock_data);
  const expectedQuantity=stockData.quantity||shipment.label_quantity;
  const unit=stockData.unit||shipment.label_unit;
  let receiptData={};
  if(stockData.direction==='inbound'&&expectedQuantity&&['received','delivered'].includes(b.status)&&previous?.status!=='received'){
   const quantity=logisticsQuantity(b.received_quantity);
   if(Number(quantity)>Number(expectedQuantity))fail(400,'A quantidade recebida não pode exceder a quantidade da expedição.');
   if(Number(quantity)!==Number(expectedQuantity)&&notes.length<3)fail(400,'Explica a diferença nas observações.');
   receiptData={quantity,unit};
  }
  const added=await db.run(`INSERT INTO logistics_events (id,company_id,shipment_id,revision,status,occurred_on,notes,actor,receipt_data)
   VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(company_id,shipment_id,revision) DO NOTHING`,[id(),cid,shipmentId,revision+1,b.status,date,notes,u.name,JSON.stringify(receiptData)]);
  if(!(added.changes??added.rowCount))fail(409,'A expedição foi atualizada. Fecha o formulário e abre-o novamente.');
  await audit(u,cid,'Logística · '+logisticsStatuses[b.status],shipment.reference);
  return reply({ok:true});
 }
 if(websiteRequest){
  permit(u,'website');
  const flag=moduleFlag(await db.all('SELECT * FROM company_modules WHERE company_id=?',[cid]),'website');
  if(!c.active||!flag?.authorized||!flag.enabled)fail(403,'O módulo Website tem de estar ativo para esta empresa.');
  const batch=text(b.batch_id,'lote',36),published=bool(b.published);
  const lot=await db.get(`SELECT b.code,b.produced_on,b.quantity,b.unit,p.name AS product_name,p.certifications,p.dop
   FROM production_batches b JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
   WHERE b.company_id=? AND b.id=?`,[cid,batch]);
  if(!lot)fail(404,'Lote não encontrado nesta empresa.');
  if(published){
   if(typeof b.template_id!=='string'||!Object.hasOwn(websiteTemplates,b.template_id))fail(400,'Template inválido.');
   const chosen=await db.get('SELECT template_id FROM website_publications WHERE company_id=? AND batch_id=?',[cid,batch]);
   if(chosen&&chosen.template_id!==b.template_id)fail(409,'O template fica fixo após a primeira publicação.');
   const description=text(b.description,'descrição pública',2000,false);
   const content=b.content===undefined?'{}':JSON.stringify(normalizeWebsiteContent(b.content,fail));
   if(path==='/api/website/preview')return reply({html:renderLotPage({...lot,company_name:c.name,template_id:b.template_id,description,content})});
   const saved=await db.run(`INSERT INTO website_publications (id,company_id,batch_id,template_id,description,published,updated_at,content) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(company_id,batch_id) DO UPDATE SET description=excluded.description,published=excluded.published,updated_at=excluded.updated_at,
    content=CASE WHEN ?=1 THEN excluded.content ELSE website_publications.content END
    WHERE website_publications.template_id=excluded.template_id`,
    [batch,cid,batch,b.template_id,description,1,now(),content,b.content===undefined?0:1]);
   if(!(saved.changes??saved.rowCount))fail(409,'O template fica fixo após a primeira publicação.');
  }else{
   if(path==='/api/website/preview')fail(400,'Pedido de pré-visualização inválido.');
   const existing=await db.get('SELECT id FROM website_publications WHERE company_id=? AND batch_id=?',[cid,batch]);
   if(!existing)fail(404,'Página do lote indisponível.');
   await db.run('UPDATE website_publications SET published=0,updated_at=? WHERE company_id=? AND batch_id=?',[now(),cid,batch]);
  }
  await audit(u,cid,published?'Página de lote publicada':'Página de lote retirada',lot.code);
  return reply({ok:true});
 }
 if(path==='/api/quality/checks'){
  permit(u,'quality');
  if(!c.active||!await db.get("SELECT 1 FROM company_modules WHERE company_id=? AND module_id='qualidade' AND authorized=1 AND enabled=1",[cid]))fail(403,'O módulo Qualidade tem de estar ativo para esta empresa.');
  const title=text(b.title,'designação'),date=text(b.checked_on,'data',10),notes=text(b.notes,'observações',2000,false);
  if(typeof b.kind!=='string'||!Object.hasOwn(qualityKinds,b.kind))fail(400,'Tipo de registo inválido.');
  if(typeof b.outcome!=='string'||!Object.hasOwn(qualityOutcomes,b.outcome))fail(400,'Resultado inválido.');
  if(!validDate(date))fail(400,'Data do controlo ou análise inválida.');
  const batch=text(b.batch_id,'lote',36,false)||null;
  const checkId=b.id===undefined?null:text(b.id,'registo',36);
  const previous=checkId?await db.get('SELECT batch_id FROM quality_checks WHERE company_id=? AND id=?',[cid,checkId]):null;
  if(checkId&&!previous)fail(404,'Registo de qualidade não encontrado.');
  if(b.business_id!==undefined){
   const lot=await db.get(`SELECT p.business_id FROM production_batches b
    JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
    WHERE b.company_id=? AND b.id=?`,[cid,batch]);
   if(lot?.business_id!==text(b.business_id,'negócio',36))fail(400,'Seleciona um lote do negócio atual.');
  }
  if(batch&&batch!==previous?.batch_id){
   if(!await db.get("SELECT 1 FROM production_batches b JOIN company_modules m ON m.company_id=b.company_id WHERE b.company_id=? AND b.id=? AND m.module_id='producao' AND m.authorized=1 AND m.enabled=1",[cid,batch]))fail(404,'Lote de produção indisponível nesta empresa.');
  }
  if(checkId){
   await db.run('UPDATE quality_checks SET title=?,kind=?,checked_on=?,outcome=?,notes=?,batch_id=? WHERE company_id=? AND id=?',[title,b.kind,date,b.outcome,notes,batch,cid,checkId]);
  }else{
   await db.run('INSERT INTO quality_checks (id,company_id,title,kind,checked_on,outcome,notes,batch_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)',[id(),cid,title,b.kind,date,b.outcome,notes,batch,now()]);
  }
  await audit(u,cid,checkId?'Registo de qualidade atualizado':'Registo de qualidade criado',title);
  return reply({ok:true});
 }
 if(['/api/production/products','/api/production/batches','/api/production/packaging','/api/production/configuration','/api/production/entries'].includes(path)){
  permit(u,'production');
  if(!c.active||!await db.get("SELECT 1 FROM company_modules WHERE company_id=? AND module_id='producao' AND authorized=1 AND enabled=1",[cid]))fail(403,'O módulo Produção tem de estar ativo para esta empresa.');
  if(path==='/api/production/configuration'){
   permit(u,'production_setup');
   const productId=text(b.product_id,'produto',36);
   const product=await db.get('SELECT name,production_config FROM production_products WHERE company_id=? AND id=?',[cid,productId]);
   if(!product)fail(404,'Produto não encontrado nesta empresa.');
   const previous=JSON.parse(product.production_config);
   if((b.version??'')!==(previous.version??''))fail(409,'A configuração mudou. Reabre o formulário.');
   const stages=normalizeProductionStages(b.stages,{text,fail});
   const used=await db.all(`SELECT e.stage_id,e.field_values FROM production_entries e JOIN production_batches b
    ON b.company_id=e.company_id AND b.id=e.batch_id WHERE e.company_id=? AND b.product_id=?`,[cid,productId]);
   const stagesById=new Map(stages.map(stage=>[stage.id,stage]));
   for(const entry of used){
    const stage=stagesById.get(entry.stage_id);
    if(!stage)fail(409,'Uma etapa com registos não pode ser retirada.');
    const fields=new Map(stage.fields.map(field=>[field.id,field]));
    for(const recorded of JSON.parse(entry.field_values)){
     const current=fields.get(recorded.id);
     if(!current||current.type!==recorded.type||current.mode!==recorded.mode||current.unit!==recorded.unit){
      fail(409,'Conserva os campos já registados e as respetivas unidades. Se precisares, acrescenta um campo novo.');
     }
    }
   }
   const configuration=JSON.stringify({version:id(),stages});
   const changed=await db.run('UPDATE production_products SET production_config=? WHERE company_id=? AND id=? AND production_config=?',[configuration,cid,productId,product.production_config]);
   if(!(changed.changes??changed.rowCount))fail(409,'A configuração mudou. Reabre o formulário.');
   await audit(u,cid,'Etapas e campos configurados',product.name);
  }else if(path==='/api/production/entries'){
   const batch=text(b.batch_id,'lote',36),stageId=text(b.stage_id,'etapa',36),date=text(b.occurred_on,'data',10);
   const notes=text(b.notes,'observações',2000,false);
   if(!validDate(date))fail(400,'Data do registo inválida.');
   const lot=await db.get(`SELECT b.code,p.production_config FROM production_batches b
    JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id WHERE b.company_id=? AND b.id=?`,[cid,batch]);
   if(!lot)fail(404,'Lote não encontrado nesta empresa.');
   const config=JSON.parse(lot.production_config);
   if(b.version!==config.version)fail(409,'A configuração mudou. Reabre o formulário.');
   const stage=config.stages?.find(item=>item.id===stageId);
   if(!stage)fail(400,'Seleciona uma etapa do produto deste lote.');
   const values=normalizeProductionValues(b.values,stage.fields,{text,validDate,fail});
   const added=await db.run(`INSERT INTO production_entries(id,company_id,batch_id,stage_id,stage_name,occurred_on,field_values,notes,actor,created_at)
    SELECT ?,b.company_id,b.id,?,?,?,?,?,?,? FROM production_batches b
    JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id WHERE b.company_id=? AND b.id=? AND p.production_config=?`,
    [id(),stage.id,stage.name,date,JSON.stringify(values),notes,u.name,now(),cid,batch,lot.production_config]);
   if(!(added.changes??added.rowCount))fail(409,'A configuração mudou. Reabre o formulário.');
   await audit(u,cid,'Etapa de produção registada',lot.code+' · '+stage.name);
  }else if(path==='/api/production/packaging'){
   const batch=await db.get('SELECT id,quantity,unit,code FROM production_batches WHERE company_id=? AND id=?',[cid,b.batch_id]);
   if(!batch)fail(404,'Lote não encontrado nesta empresa.');
   if(b.packaging===undefined)fail(400,'Indica as embalagens do lote.');
   const packaging=validatePackaging(b.packaging,batch.quantity,batch.unit);
   await db.run('UPDATE production_batches SET packaging=? WHERE company_id=? AND id=?',[JSON.stringify(packaging),cid,batch.id]);
   await audit(u,cid,'Apresentação do lote atualizada',batch.code);
  }else if(path==='/api/production/products'){
   const name=text(b.name,'nome do produto');
   const type=text(b.production_type,'tipo de produção',100,false);
   const business=text(b.business_id,'negócio',36);
   const productId=b.id===undefined?null:text(b.id,'produto',36);
   const previous=productId?await db.get('SELECT business_id,production_type FROM production_products WHERE company_id=? AND id=?',[cid,productId]):null;
   if(productId&&!previous)fail(404,'Produto não encontrado nesta empresa.');
   const registered=await db.get('SELECT active FROM businesses WHERE company_id=? AND id=?',[cid,business]);
   if(!registered)fail(404,'Negócio não encontrado nesta empresa.');
   if(!registered.active&&business!==previous?.business_id)fail(400,'Seleciona um negócio ativo.');
   const certifications=b.certifications??(b.dop===true?['DOP']:[]);
   if(!Array.isArray(certifications)||certifications.some(value=>!productionCertifications.includes(value)))fail(400,'Denominação ou certificação inválida.');
   const selected=[...new Set(certifications)];
   const dop=selected.includes('DOP')?1:0;
   if(productId){
    await db.run('UPDATE production_products SET name=?,business_id=?,dop=?,certifications=? WHERE company_id=? AND id=?',[name,business,dop,JSON.stringify(selected),cid,productId]);
   }else{
    await db.run('INSERT INTO production_products (id,company_id,name,production_type,dop,certifications,business_id) VALUES(?,?,?,?,?,?,?)',[id(),cid,name,type,dop,JSON.stringify(selected),business]);
   }
   await audit(u,cid,productId?'Produto atualizado':'Produto registado',name);
  }else{
   const product=text(b.product_id,'produto',36),code=text(b.code,'código do lote',80);
   const date=text(b.produced_on,'data de produção',10),quantity=text(b.quantity,'quantidade',30).replace(',','.'),unit=text(b.unit,'unidade',30);
   if(!validDate(date))fail(400,'Data de produção inválida.');
   if(!/^\d+(\.\d+)?$/.test(quantity)||Number(quantity)<=0)fail(400,'A quantidade tem de ser superior a zero.');
   const chosenProduct=await db.get(`SELECT p.business_id,n.active FROM production_products p LEFT JOIN businesses n
    ON n.company_id=p.company_id AND n.id=p.business_id WHERE p.company_id=? AND p.id=?`,[cid,product]);
   if(!chosenProduct)fail(404,'Produto não encontrado nesta empresa.');
   if(b.business_id!==undefined&&(chosenProduct.business_id!==text(b.business_id,'negócio',36)||!chosenProduct.active)){
    fail(400,'Seleciona um produto do negócio ativo.');
   }
   try{
    const packaging=validatePackaging(b.packaging,quantity,unit);
    await db.run('INSERT INTO production_batches (id,company_id,product_id,code,produced_on,quantity,unit,packaging) VALUES(?,?,?,?,?,?,?,?)',[id(),cid,product,code,date,quantity,unit,JSON.stringify(packaging)]);
   }catch(error){
    if(error.code==='23505'||error.errcode===2067)fail(409,'Já existe um lote com este código na empresa.');
    throw error;
   }
   await audit(u,cid,'Lote de produção registado',code);
  }
  return reply({ok:true});
 }
 if(path==='/api/businesses'){permit(u,'businesses');const name=text(b.name,'nome'),activity=text(b.activity,'atividade',150,false);if(b.id){if(!await db.get('SELECT id FROM businesses WHERE id=? AND company_id=?',[b.id,cid]))fail(404,'Negócio não encontrado.');await db.run('UPDATE businesses SET name=?,activity=?,active=? WHERE id=? AND company_id=?',[name,activity,bool(b.active),b.id,cid]);}else await db.run('INSERT INTO businesses VALUES(?,?,?,?,?,?)',[id(),cid,name,activity,1,now()]);await audit(u,cid,b.id?'Negócio atualizado':'Negócio criado',name);return reply({ok:true});}
 if(path==='/api/users'){permit(u,'users');if(!['superadmin','admin'].includes(u.role))fail(403,'A gestão de contas requer perfil administrador.');const name=text(b.name,'nome'),mail=email(b.email),role=b.role;if(!['admin','operator','viewer'].includes(role))fail(400,'Perfil inválido.');const perms=role==='admin'?defaults(role):role==='viewer'?[]:Array.isArray(b.permissions)?[...new Set(b.permissions.filter(p=>Object.hasOwn(PERMISSIONS,p)&&p!=='users'))]:[];
 const duplicate=await db.get('SELECT id FROM users WHERE email=?',[mail]);if(duplicate&&duplicate.id!==b.id)fail(409,'Já existe uma conta com este email.');
 if(b.id){const old=await db.get('SELECT * FROM users WHERE id=? AND company_id=?',[b.id,cid]);if(!old)fail(404,'Utilizador não encontrado.');const active=bool(b.active);if(u.id===b.id&&(!active||role!==u.role))fail(400,'Não pode desativar nem alterar o seu próprio perfil.');if(b.password&&!validPassword(b.password))fail(400,'A palavra-passe deve ter pelo menos 12 caracteres.');await db.run('UPDATE users SET name=?,email=?,role=?,permissions=?,active=?,password_hash=? WHERE id=? AND company_id=?',[name,mail,role,JSON.stringify(perms),active,b.password?hashPassword(b.password):old.password_hash,b.id,cid]);if(!active||b.password)await db.run('DELETE FROM sessions WHERE user_id=?',[b.id]);}
 else{if(!validPassword(b.password))fail(400,'A palavra-passe deve ter pelo menos 12 caracteres.');await db.run('INSERT INTO users VALUES(?,?,?,?,?,?,?,?,?)',[id(),cid,name,mail,hashPassword(b.password),role,JSON.stringify(perms),1,now()]);}
 await audit(u,cid,b.id?'Utilizador atualizado':'Utilizador criado',name);return reply({ok:true});}
 if(path==='/api/modules'){permit(u,'modules');if(!MODULES.some(m=>m.id===b.module_id))fail(404,'Módulo desconhecido.');const f=moduleFlag(await db.all('SELECT * FROM company_modules WHERE company_id=?',[cid]),b.module_id);let authorized=f?.authorized||0,enabled=f?.enabled||0;if(b.action==='authorize'){if(u.role!=='superadmin')fail(403,'A autorização pertence à gestão central.');authorized=bool(b.value);if(!authorized)enabled=0;}else if(b.action==='enable'){if(!authorized)fail(403,'Módulo não autorizado.');enabled=bool(b.value);}else fail(400,'Ação inválida.');await db.run('INSERT INTO company_modules VALUES(?,?,?,?) ON CONFLICT(company_id,module_id) DO UPDATE SET authorized=excluded.authorized,enabled=excluded.enabled',[cid,b.module_id,authorized,enabled]);await audit(u,cid,'Módulo atualizado',MODULES.find(m=>m.id===b.module_id).name);return reply({ok:true});}
 fail(404,'Operação desconhecida.');}
 return createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");try{await dispatch(req,res,new URL(req.url,'http://localhost'));}catch(e){if(!e.status)console.error(e);if(!res.headersSent)res.writeHead(e.status||500,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:e.status?e.message:'Erro interno. Tente novamente.'}));}});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 for(const name of ['checkout.env','billing.env']){
  const localEnv=fileURLToPath(new URL('./.local-data/'+name,import.meta.url));
  if(existsSync(localEnv))process.loadEnvFile(localEnv);
 }
 const db=await openDB();
 const mfaKey=readMfaKey({directory:fileURLToPath(new URL('./.local-data/',import.meta.url)),production:process.env.NODE_ENV==='production'});
 const renewalMail=renewalMailConfig();
 const server=createApp(db,{mfaKey,renewalMail});
 const port=Number(process.env.PORT||3140),host=process.env.HOST||'127.0.0.1';
 server.listen(port,host,()=>console.log(`Azotrace: http://${host}:${port} (${db.kind})`));
 const servers=[server];
 if(process.env.PUBLIC_PORT){
  if(!process.env.PUBLIC_SITE_ORIGIN)throw Error('Define PUBLIC_SITE_ORIGIN para abrir a porta pública.');
  const publicServer=createApp(db,{publicOnly:true});
  publicServer.listen(Number(process.env.PUBLIC_PORT),'127.0.0.1');
  servers.push(publicServer);
 }
 let sealing=null;
 const journalTimer=setInterval(()=>{
  if(sealing)return;
  sealing=sealPendingBlockchain(db).catch(error=>console.error('Diário Blockchain:',error)).finally(()=>{sealing=null;});
 },10000);
 journalTimer.unref();
 let reminderRun=null;
 const reminderTimer=renewalMail.automatic?setInterval(()=>{
  if(reminderRun)return;
  reminderRun=sendRenewalReminders(db,renewalMail)
   .catch(error=>console.error('Avisos de renovação:',error)).finally(()=>{reminderRun=null;});
 },60*60*1000):null;
 reminderTimer?.unref();
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{
  clearInterval(journalTimer);
  if(reminderTimer)clearInterval(reminderTimer);
  await Promise.all(servers.map(instance=>new Promise(resolve=>instance.close(resolve))));
  await sealing;
  await reminderRun;
  await db.close();
  process.exit(0);
 });
}

