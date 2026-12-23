import {id,now} from '../auth.mjs';
import {annualValidity,plans,readPlanCatalog} from './checkout.mjs';

const dayMs=86400000;
const minimumPayment=50;
const vatGross=cents=>cents+Math.round(cents*16/100);
const paymentEvents=new Set(['checkout.session.completed','checkout.session.async_payment_succeeded']);
const closedEvents=new Set(['checkout.session.expired','checkout.session.async_payment_failed']);
const subscriptionPath='/dashboard/super-admin/planos-e-faturacao/pagamentos-e-subscricoes';
const title={renewal:'Renovação anual',upgrade:'Upgrade proporcional',downgrade:'Downgrade proporcional'};
export function billingStripeConfig(env=process.env,request=fetch){
 const key=env.BILLING_STRIPE_TEST_KEY||env.STRIPE_SECRET_KEY;
 if(!/^(?:sk|rk)_test_/.test(key||''))return null;
 const address=env.BILLING_APP_ORIGIN||env.APP_ORIGIN||(env.NODE_ENV==='production'?'':'http://127.0.0.1:'+(env.PORT||3140));
 if(!address)return null;
 const origin=new URL(address);
 if(origin.href!==origin.origin+'/'||origin.username||origin.password||
  (origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['127.0.0.1','localhost'].includes(origin.hostname))))return null;
 async function stripe(path,options={}){
  const response=await request('https://api.stripe.com/v1/checkout/sessions'+path,{
   ...options,redirect:'error',signal:AbortSignal.timeout(10000),
   headers:{Authorization:'Bearer '+key,...options.headers},
  });
  if(!response.ok)throw Error('O Stripe de teste não confirmou a operação.');
  return response.json();
 }
 return {
  origin:origin.origin,
  createSession:(fields,key)=>stripe('',{method:'POST',
   headers:{'Idempotency-Key':'azotrace-billing-'+key,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields)}),
  readSession:sessionId=>{
   if(!/^cs_test_\w+$/.test(sessionId))throw Error('Referência Stripe de teste inválida.');
   return stripe('/'+encodeURIComponent(sessionId));
  },
 };
}

async function findOrder(db,orderId,fail){
 const order=await db.get(`SELECT o.*,c.name AS linked_company,c.active AS company_active,c.tax_id AS company_tax_id
  FROM checkout_orders o LEFT JOIN companies c ON c.id=o.company_id WHERE o.id=? AND o.paid_at IS NOT NULL`,[orderId]);
 if(!order)fail(404,'Compra paga não encontrada.');
 return order;
}
const activePlan=order=>order.subscription_plan||order.plan;
const effectivePlan=(order,stamp)=>order.subscription_start>stamp&&order.subscription_previous_plan?
 order.subscription_previous_plan:activePlan(order);
const periodStart=order=>order.subscription_start||order.paid_at;
async function balanceFor(db,orderId){
 const {balance}=await db.get("SELECT COALESCE(SUM(credit_delta),0) AS balance FROM billing_operations WHERE order_id=? AND status='applied'",[orderId]);
 return Number(balance);
}
export async function billingDetails(db,orderId,fail){
 const order=await findOrder(db,orderId,fail);
 const [balance,operations,catalog]=await Promise.all([
  balanceFor(db,orderId),
  db.all(`SELECT id,kind,status,from_plan,to_plan,gross,payable,credit_delta,stripe_session_id,checkout_url,created_at,applied_at,to_until
   FROM billing_operations WHERE order_id=? ORDER BY created_at DESC,id DESC`,[orderId]),
  readPlanCatalog(db),
 ]);
 const invoiceRows=await db.all(`SELECT d.transaction_id,d.state,d.provider_reference,d.updated_at FROM billing_invoice_links d
  WHERE d.transaction_id=? OR EXISTS (SELECT 1 FROM billing_operations b WHERE d.transaction_id=b.id AND b.order_id=?)`,[orderId,orderId]);
 const invoices=Object.fromEntries(invoiceRows.map(row=>[row.transaction_id,row]));
 const stamp=now(),scheduled=order.subscription_start>stamp;
 return {orderId,plan:effectivePlan(order,stamp),start:periodStart(order),validUntil:order.subscription_until,
  scheduledPlan:scheduled?activePlan(order):null,
  canManage:!!order.company_id&&!!order.company_active&&Number.isFinite(Date.parse(order.subscription_until)),
  availablePlans:Object.entries(catalog.plans).map(([code,plan])=>({code,name:plan.name})),
  balance,operations:operations.map(({checkout_url,...op})=>({...op,checkoutUrl:op.status==='pending'?checkout_url:null})),invoices};
}

export async function quoteBilling(db,input,fail,time=Date.now()){
 const order=await findOrder(db,input.orderId,fail);
 if(input.expected&&input.expected.revision!==order.billing_revision)fail(409,'A subscrição foi alterada. Volte a calcular a estimativa.');
 if(!order.company_id||!order.company_active)fail(400,'A compra deve estar associada a uma empresa ativa.');
 if(!Object.hasOwn(plans,input.plan))fail(400,'Selecione um plano válido.');
 if(!['renewal','change'].includes(input.kind))fail(400,'Operação de subscrição inválida.');
 if(await db.get("SELECT id FROM billing_operations WHERE order_id=? AND status IN ('creating','pending')",[order.id])){
  fail(409,'Esta subscrição já tem um pagamento de teste pendente.');
 }
 const start=Date.parse(periodStart(order)),end=Date.parse(order.subscription_until);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)fail(409,'O período desta subscrição está por confirmar.');
 const [catalog,balance]=await Promise.all([readPlanCatalog(db),balanceFor(db,order.id)]);
 const current=activePlan(order),target=input.plan;
 if(!Object.hasOwn(catalog.plans,current))fail(409,'O plano atual da subscrição está por confirmar.');
 const annual=vatGross(catalog.plans[target].subtotal);
 let kind,gross,payable,creditDelta,toStart,toUntil;
 if(input.kind==='renewal'){
  if(end-time>15*dayMs)fail(400,'A renovação fica disponível nos últimos 15 dias de validade.');
  kind='renewal';
  gross=annual;
  payable=gross-Math.min(gross,balance);
  if(payable>0&&payable<minimumPayment)payable=minimumPayment;
  creditDelta=payable-gross;
  toStart=new Date(Math.max(end,time)).toISOString();
  toUntil=annualValidity(toStart);
 }else{
  if(time<start||time>=end)fail(400,'A mudança de plano requer uma subscrição dentro do período de validade.');
  if(target===current)fail(400,'Selecione um plano diferente do atual.');
  const difference=(catalog.plans[target].subtotal-catalog.plans[current].subtotal)*1.16*(end-time)/(end-start);
  gross=Math.round(Math.abs(difference));
  kind=difference>0?'upgrade':'downgrade';
  payable=kind==='upgrade'?gross:0;
  creditDelta=kind==='downgrade'?gross:0;
  if(kind==='upgrade'&&payable<minimumPayment)fail(400,'O ajuste é inferior ao mínimo do Stripe. Selecione o novo plano na renovação.');
  toStart=periodStart(order);
  toUntil=order.subscription_until;
 }
 return {order,kind,fromPlan:current,toPlan:target,fromUntil:order.subscription_until,toStart,toUntil,
  gross,payable,creditDelta,balance,balanceAfter:balance+creditDelta,
  revision:order.billing_revision,version:catalog.version};
}

export function publicBillingQuote({order,...quote}){
 return quote;
}
const quoteFields=['kind','fromPlan','toPlan','fromUntil','gross','payable','creditDelta','balance','revision','version'];
function quoteMatches(quote,expected){
 return expected&&quoteFields.every(key=>quote[key]===expected[key]);
}
const insertOperation=`INSERT INTO billing_operations
 (id,order_id,kind,status,from_plan,to_plan,from_until,to_until,to_start,gross,payable,credit_delta,revision,email,actor,created_at,applied_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;

export async function startBilling(db,checkout,user,input,fail){
 const quote=await quoteBilling(db,input,fail);
 if(!quoteMatches(quote,input.expected))fail(409,'A estimativa mudou. Consulte o novo valor antes de confirmar.');
 if(quote.payable&&!checkout)fail(503,'Configure o Stripe em modo de teste para abrir este pagamento.');
 const key=id(),stamp=now(),order=quote.order,status=quote.payable?'creating':'applied';
 const revision=quote.revision+1;
 const claimed=await db.claimAndRun(
  [`UPDATE checkout_orders SET billing_revision=billing_revision+1 WHERE id=? AND billing_revision=?
    AND NOT EXISTS (SELECT 1 FROM billing_operations b WHERE b.order_id=checkout_orders.id AND b.status IN ('creating','pending'))`,
   [order.id,quote.revision]],
  [
   [insertOperation,[key,order.id,quote.kind,status,quote.fromPlan,quote.toPlan,quote.fromUntil,quote.toUntil,quote.toStart,
    quote.gross,quote.payable,quote.creditDelta,revision,order.email,user.name,stamp,status==='applied'?stamp:null]],
   ...(quote.payable?[]:applySteps(order,quote.toPlan,quote.toStart,quote.toUntil,stamp,user.name,quote.kind)),
  ],
 );
 if(!claimed)fail(409,'A subscrição foi alterada. Atualize e tente novamente.');
 if(!quote.payable)return {status:'applied',id:key};
 try{
  const back=checkout.origin+subscriptionPath+'?'+new URLSearchParams({empresa:order.company_id,compra:order.id});
  const session=await checkout.createSession({
   mode:'payment',locale:'pt',customer_email:order.email,client_reference_id:key,
   'payment_method_types[0]':'card',
   expires_at:String(Math.floor(Date.now()/1000)+31*60),
   success_url:back,cancel_url:back,
   'metadata[source]':'azotrace-2-billing','metadata[operation_id]':key,
   'line_items[0][price_data][currency]':'eur',
   'line_items[0][price_data][product_data][name]':title[quote.kind]+' — Azotrace '+plans[quote.toPlan].name,
   'line_items[0][price_data][unit_amount]':String(quote.payable),
   'line_items[0][price_data][tax_behavior]':'inclusive',
   'line_items[0][quantity]':'1',
  },key);
  if(!/^cs_test_\w+$/.test(session?.id||'')||new URL(session.url).origin!=='https://checkout.stripe.com'||
   session.amount_subtotal!==quote.payable||session.amount_total!==quote.payable)throw Error('Sessão de subscrição inválida.');
  await db.run("UPDATE billing_operations SET status='pending',stripe_session_id=?,checkout_url=? WHERE id=? AND status='creating'",
   [session.id,session.url,key]);
  return {status:'pending',id:key,checkoutUrl:session.url};
 }catch{
  await db.run("UPDATE billing_operations SET status='failed' WHERE id=? AND status='creating'",[key]);
  fail(502,'O Stripe de teste não conseguiu abrir o pagamento.');
 }
}

function applySteps(order,plan,start,until,stamp,actor,kind,oldPlan=activePlan(order)){
 return [
  ['UPDATE checkout_orders SET subscription_plan=?,subscription_start=?,subscription_until=?,subscription_previous_plan=? WHERE id=?',
   [plan,start,until,start>stamp?oldPlan:'',order.id]],
  ['INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),order.company_id,actor,title[kind]+' aplicada','Plano '+plans[plan].name,stamp]],
 ];
}

export async function applyBillingEvent(db,event,fail){
 if(!paymentEvents.has(event.type)&&!closedEvents.has(event.type))return;
 const session=event.data.object,operationId=session.metadata.operation_id;
 if(!/^[a-f0-9-]{36}$/.test(operationId||''))fail(400,'Pedido de subscrição inválido.');
 const operation=await db.get(`SELECT b.*,o.company_id FROM billing_operations b
  JOIN checkout_orders o ON o.id=b.order_id WHERE b.id=?`,[operationId]);
 if(!operation||operation.stripe_session_id!==session.id||!session.id.startsWith('cs_test_')||
  session.client_reference_id!==operation.id||session.mode!=='payment')fail(400,'Sessão de subscrição inválida.');
 if(operation.status==='applied'||operation.status==='failed'||operation.status==='expired')return;
 if(closedEvents.has(event.type)){
  if(session.payment_status==='paid')return;
  await db.run("UPDATE billing_operations SET status=? WHERE id=? AND status='pending'",
   [event.type==='checkout.session.expired'?'expired':'failed',operation.id]);
  return;
 }
 if(session.payment_status!=='paid')return;
 if(session.currency!=='eur'||session.amount_subtotal!==operation.payable||session.amount_total!==operation.payable||
  session.customer_details?.email?.toLowerCase()!==operation.email)fail(400,'O pagamento não corresponde ao pedido da subscrição.');
 const stamp=now();
 const applied=await db.claimAndRun(
  [`UPDATE billing_operations SET status='applied',applied_at=? WHERE id=? AND status='pending'
    AND EXISTS (SELECT 1 FROM checkout_orders o WHERE o.id=billing_operations.order_id AND o.billing_revision=billing_operations.revision)`,
   [stamp,operation.id]],
  applySteps({id:operation.order_id,company_id:operation.company_id},operation.to_plan,operation.to_start,operation.to_until,stamp,operation.actor,operation.kind,operation.from_plan),
 );
 if(!applied){
  const latest=await db.get('SELECT status FROM billing_operations WHERE id=?',[operation.id]);
  if(latest?.status!=='applied')fail(409,'O pagamento está por resolver.');
 }
}
export async function reconcileBilling(db,checkout,orderId,fail){
 if(!checkout?.readSession)fail(503,'A consulta ao Stripe de teste ainda não está configurada.');
 const operation=await db.get("SELECT id,stripe_session_id FROM billing_operations WHERE order_id=? AND status='pending'",[orderId]);
 if(!operation)return {pending:false};
 let session;
 try{session=await checkout.readSession(operation.stripe_session_id);}
 catch{fail(502,'Não foi possível consultar a sessão de teste no Stripe.');}
 if(session?.livemode!==false||session?.metadata?.source!=='azotrace-2-billing'||
  session.id!==operation.stripe_session_id||session.metadata.operation_id!==operation.id){
  fail(400,'A sessão devolvida pelo Stripe não corresponde ao pedido.');
 }
 if(session.status==='complete'&&session.payment_status==='paid'){
  await applyBillingEvent(db,{type:'checkout.session.completed',data:{object:session}},fail);
  return {pending:false};
 }
 if(session.status==='expired'&&session.payment_status!=='paid'){
  await applyBillingEvent(db,{type:'checkout.session.expired',data:{object:session}},fail);
  return {pending:false};
 }
 return {pending:true};
}

export async function billingTransaction(db,orderId,transactionId,fail){
 const order=await findOrder(db,orderId,fail);
 const operation=transactionId===orderId?null:await db.get(
  "SELECT * FROM billing_operations WHERE id=? AND order_id=? AND status='applied'",[transactionId,orderId],
 );
 if(transactionId!==orderId&&!operation)fail(404,'Pagamento não encontrado.');
 const billing=JSON.parse(order.billing);
 return {
  orderId,transactionId,companyId:order.company_id,email:order.email,
  name:order.linked_company||order.company_name,taxId:billing.taxId||order.company_tax_id||'',address:billing.address||'',
  reference:operation?.stripe_session_id||order.stripe_session_id||transactionId,
  title:operation?title[operation.kind]+' · '+plans[operation.to_plan].name:'Compra inicial · '+plans[order.plan].name,
  gross:operation?.gross??order.total,paid:operation?.payable??order.total,
  discount:operation?.kind==='renewal'?Math.abs(operation.credit_delta):0,
  credit:operation?.kind==='downgrade'?operation.credit_delta:0,
  datedAt:operation?.applied_at||order.paid_at,
 };
}
