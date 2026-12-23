import {createHmac,timingSafeEqual} from 'node:crypto';
import {id,now,hashPassword,validPassword} from '../auth.mjs';
import {MODULES,defaults} from './catalog.mjs';

const commonFeatures=['Registo das etapas e histórico dos lotes','Página pública com QR code e gráficos','Três templates para a página pública'];
const plan=(name,subtotal,businesses,users,database,storage,reports,priority,days)=>({name,subtotal,features:[
 businesses===1?'1 negócio por empresa':businesses+' negócios por empresa',
 'Até '+users+' utilizadores',database+' para dados de produção',storage+' GB para imagens e documentos',
 ...commonFeatures,reports,'Tickets com prioridade '+priority,
 'Primeira resposta até '+days+(days===1?' dia útil':' dias úteis'),
]});
export const plans=Object.freeze({
 base:plan('Base',23988,1,2,'100 MB',1,'Relatórios básicos','normal',3),
 essential:plan('Essential',37188,3,5,'500 MB',5,'Comparação de etapas e lotes','elevada',2),
 pro:plan('Pro',85188,10,15,'2 GB',20,'Análise global dos negócios','máxima',1),
});
export async function readPlanCatalog(db){
 const stored=await db.get("SELECT version,base,essential,pro FROM checkout_prices WHERE id='annual'");
 return {
  version:stored?.version||0,
  plans:Object.fromEntries(Object.entries(plans).map(([code,plan])=>[code,{...plan,subtotal:stored?.[code]??plan.subtotal}])),
 };
}
export function annualValidity(paidAt){
 const date=new Date(paidAt);
 const day=date.getUTCDate(),month=date.getUTCMonth();
 date.setUTCDate(1);
 date.setUTCFullYear(date.getUTCFullYear()+1);
 const lastDay=new Date(Date.UTC(date.getUTCFullYear(),month+1,0)).getUTCDate();
 date.setUTCDate(Math.min(day,lastDay));
 return date.toISOString();
}

const subscriptionFilters={
 active:"o.company_id IS NOT NULL AND o.subscription_until>?",
 expired:"o.company_id IS NOT NULL AND o.subscription_until<>'' AND o.subscription_until<=?",
 unassociated:"o.paid_at IS NOT NULL AND o.company_id IS NULL",
 review:`((o.stripe_session_id IS NOT NULL AND o.paid_at IS NULL) OR
  (o.paid_at IS NOT NULL AND (o.email_error_at<>'' OR o.company_id IS NULL)) OR
  EXISTS (SELECT 1 FROM billing_operations pending WHERE pending.order_id=o.id AND pending.status IN ('creating','pending')))`,
};
export async function readCheckoutOrders(db,filters){
 const company=filters.get('company')||'';
 const term=(filters.get('q')||'').trim().slice(0,120).toLowerCase();
 const payment=filters.get('payment')||'';
 const subscription=filters.get('subscription')||'';
 const planFilter=filters.get('plan')||'';
 const view=filters.get('view')||'';
 const current=now();
 const effectivePlan="CASE WHEN o.subscription_start>? AND o.subscription_previous_plan<>'' THEN o.subscription_previous_plan ELSE COALESCE(NULLIF(o.subscription_plan,''),o.plan) END";
 const horizon=days=>new Date(Date.parse(current)+days*86400000).toISOString();
 const offset=Number(filters.get('offset'));
 const start=Number.isSafeInteger(offset)&&offset>=0?offset:0;
 const size=25;
 const scope=company?'WHERE o.company_id=?':'';
 const companyArgs=company?[company]:[];
 const where=[...(company?['o.company_id=?']:[])],args=[...companyArgs];
 if(term){
  where.push(`(LOWER(o.company_name) LIKE ? ESCAPE '!' OR LOWER(o.email) LIKE ? ESCAPE '!'
   OR LOWER(COALESCE(c.name,'')) LIKE ? ESCAPE '!' OR COALESCE(c.tax_id,'') LIKE ? ESCAPE '!')`);
  const search='%'+term.replace(/[!%_]/g,'!$&')+'%';
  args.push(search,search,search,search);
 }
 if(payment==='paid')where.push('o.paid_at IS NOT NULL');
 if(payment==='pending')where.push('o.paid_at IS NULL');
 if(Object.hasOwn(plans,planFilter)){
  where.push(view==='subscriptions'?effectivePlan+'=?':'o.plan=?');
  if(view==='subscriptions')args.push(current);
  args.push(planFilter);
 }
 if(view==='subscriptions'&&subscription!=='review')where.push('o.paid_at IS NOT NULL');
 if(Object.hasOwn(subscriptionFilters,subscription)){
  where.push(subscriptionFilters[subscription]);
  if(subscription==='active'||subscription==='expired')args.push(current);
 }
 if(['5','10','15'].includes(subscription)){
  where.push(subscriptionFilters.active+' AND o.subscription_until<=?');
  args.push(current,horizon(Number(subscription)));
 }
 const criteria=where.length?'WHERE '+where.join(' AND '):'';
 const from='FROM checkout_orders o LEFT JOIN companies c ON c.id=o.company_id';
 const [summary,count,orders]=await Promise.all([
  db.get(`SELECT COUNT(*) AS purchases,COUNT(o.paid_at) AS paid,COUNT(o.email_sent_at) AS keys_sent,
   COUNT(o.consumed_at) AS accounts_created,
   COUNT(CASE WHEN ${subscriptionFilters.active} THEN 1 END) AS active,
   COUNT(CASE WHEN ${subscriptionFilters.active} AND o.subscription_until<=? THEN 1 END) AS renewal15,
   COUNT(CASE WHEN ${subscriptionFilters.active} AND o.subscription_until<=? THEN 1 END) AS renewal10,
   COUNT(CASE WHEN ${subscriptionFilters.active} AND o.subscription_until<=? THEN 1 END) AS renewal5,
   COUNT(CASE WHEN ${subscriptionFilters.expired} THEN 1 END) AS expired,
   COUNT(CASE WHEN ${subscriptionFilters.review} THEN 1 END) AS review
   ${from} ${scope}`,[current,current,horizon(15),current,horizon(10),current,horizon(5),current,...companyArgs]),
  db.get(`SELECT COUNT(*) AS total ${from} ${criteria}`,args),
  db.all(`SELECT o.id,o.company_id,c.name AS linked_company,c.active AS company_active,o.company_name,o.email,
   o.plan,o.total,o.stripe_session_id,o.paid_at,o.email_sent_at,o.email_error_at,o.expires_at,o.consumed_at,o.created_at,
   o.subscription_until,o.subscription_start,${effectivePlan} AS effective_plan,o.billing,c.tax_id AS company_tax_id
   ${from} ${criteria} ORDER BY o.created_at DESC,o.id DESC LIMIT ? OFFSET ?`,[current,...args,size,start]),
 ]);
 return {
  summary:Object.fromEntries(Object.entries(summary).map(([key,value])=>[key,Number(value)])),
  orders:orders.map(({billing,company_tax_id,...order})=>{
   const details=JSON.parse(billing);
   const activePlan=order.effective_plan||order.plan;
   return {...order,plan:plans[order.plan]?.name||order.plan,activePlan:plans[activePlan]?.name||activePlan,
    subscription:!order.paid_at?'unconfirmed':!order.company_id?'unassociated':
     !order.subscription_until?'unknown':order.subscription_until<=current?'expired':'active',
    billing:{name:details.name||'',taxId:details.taxId||company_tax_id||'',address:details.address||''},
   };
  }),
  total:Number(count.total),offset:start,pageSize:size,
 };
}
const setupPrice=10000;
const vat=16;
const withVat=cents=>cents+Math.round(cents*vat/100);

const activationPeriod=7*24*60*60*1000;
const orderIdPattern=/^[a-f0-9-]{36}$/;
const keyPattern=/^([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/;
const events=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded']);

export function checkoutConfig(env=process.env,request=fetch){
 const {STRIPE_SECRET_KEY,STRIPE_WEBHOOK_SECRET,STRIPE_CHECKOUT_TAX_RATE,
  APP_ORIGIN,CHECKOUT_ACTIVATION_SECRET,RESEND_API_KEY}=env;
 const from=env.CHECKOUT_FROM||env.RECOVERY_FROM;
 if(!/^(?:sk|rk)_test_/.test(STRIPE_SECRET_KEY||'')||!STRIPE_WEBHOOK_SECRET?.startsWith('whsec_')||
    !/^txr_\w+$/.test(STRIPE_CHECKOUT_TAX_RATE||'')||!APP_ORIGIN||
    (CHECKOUT_ACTIVATION_SECRET?.length||0)<32||!RESEND_API_KEY||!from)return null;
 const url=new URL(APP_ORIGIN);
 if(url.href!==url.origin+'/'||url.username||url.password||
   (url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)))){
  throw Error('APP_ORIGIN inválida para o Stripe Checkout.');
 }
 return {
  origin:url.origin,
  taxRate:STRIPE_CHECKOUT_TAX_RATE,
  webhookSecret:STRIPE_WEBHOOK_SECRET,
  activationSecret:CHECKOUT_ACTIVATION_SECRET,
  async createSession(params,orderId){
   const response=await request('https://api.stripe.com/v1/checkout/sessions',{
    method:'POST',signal:AbortSignal.timeout(10000),headers:{
     Authorization:'Bearer '+STRIPE_SECRET_KEY,
     'Idempotency-Key':'azotrace-checkout-'+orderId,
     'Content-Type':'application/x-www-form-urlencoded',
    },body:new URLSearchParams(params),
   });
   if(!response.ok)throw Error('O Stripe não criou a sessão.');
   return response.json();
  },
  async sendKey(email,key,order){
   const response=await request('https://api.resend.com/emails',{
    method:'POST',signal:AbortSignal.timeout(8000),headers:{
     Authorization:'Bearer '+RESEND_API_KEY,
     'Content-Type':'application/json',
     'Idempotency-Key':'azotrace-activation/'+order.id,
    },body:JSON.stringify({from,to:[email],subject:'Chave de ativação do Azotrace',
     text:'Plano '+plans[order.plan].name+' do Azotrace.\n\nChave: '+key+'\n\nValida a chave e cria a tua conta em '+url.origin+'/checkout/success. A chave é válida durante 7 dias.'}),
   });
   if(!response.ok)throw Error('Não foi possível enviar a chave de ativação.');
  },
 };
}

function signatureValid(bytes,header,secret){
 const fields=String(header||'').split(',');
 const timestamp=fields.find(field=>field.startsWith('t='))?.slice(2);
 if(!/^\d{1,12}$/.test(timestamp||'')||Math.abs(Date.now()/1000-Number(timestamp))>300)return false;
 const expected=createHmac('sha256',secret).update(timestamp+'.').update(bytes).digest();
 return fields.some(field=>/^v1=[a-f0-9]{64}$/.test(field)&&timingSafeEqual(expected,Buffer.from(field.slice(3),'hex')));
}

function activationKey(orderId,config){
 const signature=createHmac('sha256',config.activationSecret).update('azotrace-checkout:'+orderId).digest('base64url');
 return orderId+'.'+signature;
}

export function checkoutHandler(db,config,{body,email,text,fail,billingEvent}){
 const attempts=new Map();
 function rateLimit(req){
  const time=Date.now();
  for(const [key,value] of attempts)if(value.until<=time)attempts.delete(key);
  const key=req.socket.remoteAddress;
  const entry=attempts.get(key)||{count:0,until:time+10*60*1000};
  if(entry.count>=30||(!attempts.has(key)&&attempts.size>=10000))fail(429,'Demasiados pedidos. Tenta novamente mais tarde.');
  entry.count++;
  attempts.set(key,entry);
 }
 async function validOrder(value){
  const match=typeof value==='string'&&keyPattern.exec(value.trim());
  if(!match||!timingSafeEqual(Buffer.from(match[0]),Buffer.from(activationKey(match[1],config)))){
   fail(400,'Chave inválida, expirada ou já utilizada.');
  }
  const order=await db.get('SELECT * FROM checkout_orders WHERE id=? AND paid_at IS NOT NULL AND expires_at>? AND consumed_at IS NULL',[match[1],now()]);
  if(!order)fail(400,'Chave inválida, expirada ou já utilizada.');
  return order;
 }
 return async function api(req,path,reply){
  if(path==='/api/checkout/config')return reply({available:!!config,...await readPlanCatalog(db),setupPrice,vat});
  if(!config)fail(503,'O pagamento de teste ainda não está configurado.');
  if(path==='/api/checkout/webhook'){
   const chunks=[];
   let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    if(size>256000)fail(413,'Pedido demasiado grande.');
    chunks.push(chunk);
   }
   const raw=Buffer.concat(chunks);
   if(!signatureValid(raw,req.headers['stripe-signature'],config.webhookSecret))fail(400,'Assinatura Stripe inválida.');
   let event;
   try{event=JSON.parse(raw);}catch{fail(400,'Evento Stripe inválido.');}
   const session=event?.data?.object;
   if(event?.livemode===false&&session?.metadata?.source==='azotrace-2-billing'){
    await billingEvent?.(event);
    return reply({received:true});
   }
   if(event?.livemode!==false||!events.has(event?.type)||session?.metadata?.source!=='azotrace-2'||
      session.payment_status!=='paid')return reply({received:true});
   const orderId=session.metadata.order_id;
   if(!orderIdPattern.test(orderId||''))fail(400,'Pedido de compra inválido.');
   const order=await db.get('SELECT * FROM checkout_orders WHERE id=?',[orderId]);
   if(!order||session.client_reference_id!==order.id||session.metadata.plan!==order.plan||
      session.id!==order.stripe_session_id||session.mode!=='payment'||session.currency!=='eur'||
      session.amount_subtotal!==order.subtotal||session.amount_total!==order.total||
      session.customer_details?.email?.toLowerCase()!==order.email)fail(400,'O pagamento não corresponde ao pedido.');
   const paidAt=now();
   await db.run('UPDATE checkout_orders SET paid_at=?,expires_at=?,subscription_until=? WHERE id=? AND paid_at IS NULL',[
    paidAt,new Date(Date.parse(paidAt)+activationPeriod).toISOString(),annualValidity(paidAt),order.id,
   ]);
   if(!order.email_sent_at){
    try{
     await config.sendKey(order.email,activationKey(order.id,config),order);
    }catch(error){
     await db.run('UPDATE checkout_orders SET email_error_at=? WHERE id=? AND email_sent_at IS NULL',[now(),order.id]);
     throw error;
    }
    await db.run("UPDATE checkout_orders SET email_sent_at=?,email_error_at='' WHERE id=? AND email_sent_at IS NULL",[now(),order.id]);
   }
   return reply({received:true});
  }
  const input=await body(req,4000);
  if(path==='/api/checkout/start'){
   rateLimit(req);
   if(typeof input?.plan!=='string'||!Object.hasOwn(plans,input.plan))fail(400,'Seleciona um plano válido.');
   const catalog=await readPlanCatalog(db);
   if(input.catalogVersion!==undefined&&input.catalogVersion!==catalog.version)fail(409,'Os preços foram atualizados. Recarregue a página para confirmar o novo valor.');
   const plan=catalog.plans[input.plan],orderId=id(),address=email(input.email);
   const name=text(input.name,'nome completo');
   if(email(input.confirmEmail)!==address)fail(400,'Os emails não coincidem.');
   const phone=text(input.phone,'telefone',9);
   if(!/^\d{9}$/.test(phone))fail(400,'O número de telemóvel deve ter 9 dígitos.');
   const commercial=input.commercial===true;
   const company=commercial?text(input.company,'nome da empresa'):name;
   const addressLine=text(commercial?input.companyAddress:input.address,'morada',300);
   const personalNif=text(input.nif,'NIF pessoal',9,false);
   const companyNif=commercial?text(input.companyNif,'NIF da empresa',9,false):'';
   if(!personalNif&&!companyNif)fail(400,'Preencha pelo menos um NIF.');
   if([personalNif,companyNif].filter(Boolean).some(value=>!/^[1-9]\d{8}$/.test(value)))fail(400,'O NIF deve ter 9 dígitos e não pode começar por zero.');
   const setup=input.includeSetup===true;
   const subtotal=plan.subtotal+(setup?setupPrice:0);
   const total=withVat(plan.subtotal)+(setup?withVat(setupPrice):0);
   if(await db.get('SELECT id FROM users WHERE email=?',[address]))fail(409,'Já existe uma conta com este email. Entra no Azotrace ou usa outro endereço para a nova empresa.');
   await db.run('INSERT INTO checkout_orders (id,plan,company_name,email,subtotal,total,created_at,billing) VALUES(?,?,?,?,?,?,?,?)',[
    orderId,input.plan,company,address,subtotal,total,now(),
    JSON.stringify({name,phone,address:addressLine,commercial,taxId:companyNif||personalNif,setup}),
   ]);
   const session=await config.createSession({
    mode:'payment',locale:'pt',customer_email:address,client_reference_id:orderId,
    billing_address_collection:'required',
    success_url:config.origin+'/checkout/success',
    cancel_url:config.origin+'/checkout?plan='+input.plan,
    'metadata[source]':'azotrace-2','metadata[plan]':input.plan,'metadata[order_id]':orderId,
    'line_items[0][price_data][currency]':'eur',
    'line_items[0][price_data][product_data][name]':'Plano '+plan.name+' — Azotrace',
    'line_items[0][price_data][unit_amount]':String(plan.subtotal),
    'line_items[0][price_data][tax_behavior]':'exclusive',
    'line_items[0][tax_rates][0]':config.taxRate,
    'line_items[0][quantity]':'1',
    ...(setup?{
     'line_items[1][price_data][currency]':'eur',
     'line_items[1][price_data][product_data][name]':'Formação e apoio na configuração',
     'line_items[1][price_data][unit_amount]':String(setupPrice),
     'line_items[1][price_data][tax_behavior]':'exclusive',
     'line_items[1][tax_rates][0]':config.taxRate,
     'line_items[1][quantity]':'1',
    }:{}),
   },orderId);
   if(!/^cs_test_\w+$/.test(session?.id||'')||new URL(session.url).origin!=='https://checkout.stripe.com'||
      session.amount_subtotal!==subtotal||session.amount_total!==total){
    throw Error('A sessão Stripe de teste não apresentou o total esperado.');
   }
   await db.run('UPDATE checkout_orders SET stripe_session_id=? WHERE id=?',[session.id,orderId]);
   return reply({url:session.url},201);
  }
  if(path==='/api/checkout/verify'){
   const order=await validOrder(input?.key);
   return reply({email:order.email,company:order.company_name});
  }
  if(path==='/api/checkout/activate'){
   rateLimit(req);
   const order=await validOrder(input?.key),name=text(input.name,'nome');
   if(!validPassword(input.password))fail(400,'A palavra-passe deve ter entre 12 e 200 caracteres.');
   if(await db.get('SELECT id FROM users WHERE email=?',[order.email]))fail(409,'Já existe uma conta com este email. Contacta o suporte para associar a compra.');
   const stamp=now(),companyId=id(),userId=id();
   let claimed;
   try{
    claimed=await db.claimAndRun(
     ['UPDATE checkout_orders SET consumed_at=? WHERE id=? AND paid_at IS NOT NULL AND expires_at>? AND consumed_at IS NULL',[stamp,order.id,stamp]],
     [
      ['INSERT INTO companies (id,name,tax_id,email,created_at) VALUES(?,?,?,?,?)',[companyId,order.company_name,JSON.parse(order.billing).taxId||'',order.email,stamp]],
      ['INSERT INTO users (id,company_id,name,email,password_hash,role,permissions,created_at) VALUES(?,?,?,?,?,?,?,?)',
       [userId,companyId,name,order.email,hashPassword(input.password),'admin',JSON.stringify(defaults('admin')),stamp]],
      ['UPDATE checkout_orders SET company_id=? WHERE id=?',[companyId,order.id]],
      ...MODULES.map(module=>['INSERT INTO company_modules VALUES(?,?,1,0)',[companyId,module.id]]),
      ['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),companyId,name,'Conta ativada através do Stripe','Plano '+plans[order.plan].name,stamp]],
     ],
    );
   }catch(error){
    if(await db.get('SELECT id FROM users WHERE email=?',[order.email]))fail(409,'Já existe uma conta com este email. Contacta o suporte para associar a compra.');
    throw error;
   }
   if(!claimed)fail(400,'Chave inválida, expirada ou já utilizada.');
   return reply({ok:true},201);
  }
 };
}
