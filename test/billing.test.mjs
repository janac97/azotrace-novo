import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHmac} from 'node:crypto';
import {openDB} from '../db.mjs';
import {createApp} from '../server.mjs';
import {id,now,hashPassword} from '../auth.mjs';
import {invoiceConfig} from '../modules/billing-invoices.mjs';
import {annualValidity} from '../modules/checkout.mjs';

test('Subscrição, créditos, confirmações Stripe e fatura de demonstração',async t=>{
 const date=new Date('2026-12-22T13:00:00.000Z');
 t.mock.timers.enable({apis:['Date'],now:date});
 const db=await openDB({databaseUrl:null,localPath:':memory:'});
 const company=id(),order=id(),another=id(),admin=id(),client=id(),stamp=now();
 const password='palavra-passe-de-teste';
 await db.run('INSERT INTO companies (id,name,tax_id,created_at) VALUES(?,?,?,?)',[company,'Quinta Teste','123456789',stamp]);
 await db.run('INSERT INTO users (id,name,email,password_hash,role,created_at) VALUES(?,?,?,?,?,?)',
  [admin,'Gestão Central','central@example.test',hashPassword(password),'superadmin',stamp]);
 await db.run('INSERT INTO users (id,company_id,name,email,password_hash,role,created_at) VALUES(?,?,?,?,?,?,?)',
  [client,company,'Cliente','cliente@example.test',hashPassword(password),'admin',stamp]);
 const originalUntil=annualValidity(stamp);
 for(const [key,plan,subtotal,total,reference] of [
  [order,'essential',37188,43138,'cs_test_purchase'],
  [another,'pro',85188,98818,'cs_test_second'],
 ]){
  await db.run(`INSERT INTO checkout_orders (id,plan,company_name,email,subtotal,total,stripe_session_id,paid_at,created_at,
   company_id,subscription_until,billing) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
  [key,plan,'Quinta Teste','cliente@example.test',subtotal,total,reference,stamp,stamp,company,originalUntil,
   JSON.stringify({taxId:'123456789',address:'Morada fictícia'})]);
 }
 const opened=[],issued=[],sent=[];
 let doc;
 const invoices=invoiceConfig({
  KEYINVOICE_DEMO_API_KEY:'demo_fixture',KEYINVOICE_DEMO_SERIES:'2',KEYINVOICE_DEMO_ISSUANCE:'true',
  KEYINVOICE_DEMO_PRICES_INCLUDE_VAT:'true',RESEND_API_KEY:'resend_fixture',CHECKOUT_FROM:'no-reply@example.test',
  BILLING_TEST_EMAIL:'faturas@example.test',
 },async (url,options)=>{
  const input=JSON.parse(options.body);
  if(url==='https://api.resend.com/emails'){
   sent.push(input);
   return Response.json({id:'simulado'});
  }
  assert.equal(url,'https://login.keyinvoice.com/API5.php');
  if(input.method==='authenticate'){
   assert.equal(options.headers.Apikey,'demo_fixture');
   return Response.json({Status:1,Sid:'teste'});
  }
  assert.equal(options.headers.Sid,'teste');
  if(input.method==='getTaxes')return Response.json({Status:1,Data:{Taxes:[{Id:3,Value:16}]}});
  if(input.method==='listDocumentSeries')return Response.json({Status:1,Data:{Series:[{IdSerie:2,Info1:'Current APIKey series = true'}]}});
  if(input.method==='getProduct')return Response.json({Status:1,Data:{IdProduct:'SUB-AZO'}});
  if(input.method==='clientExists')return Response.json({Status:1,Data:{Id:20}});
  if(input.method==='insertDocument'){
   issued.push(input);
   doc={DocType:34,DocSeries:'2',DocNum:'11',Reference:input.DocReference,VATIN:'123456789',
    GrossTotal:431.38,NetTotal:371.88,TaxTotal:59.50};
   return Response.json({Status:1,Data:doc});
  }
  if(input.method==='getDocument')return Response.json({Status:1,Data:doc});
  assert.equal(input.method,'getDocumentPDF');
  return Response.json({Status:1,Data:{DocumentBinary:Buffer.from('%PDF-1.4\n% teste simulado').toString('base64')}});
 });
 const checkout={
  origin:'https://azotrace.example.test',webhookSecret:'whsec_billing_fixture',
  createSession:async fields=>{
   const stripeID='cs_test_billing_'+opened.length;
   opened.push({id:stripeID,fields});
   const amount=Number(fields['line_items[0][price_data][unit_amount]']);
   return {id:stripeID,url:'https://checkout.stripe.com/c/pay/'+stripeID,amount_subtotal:amount,amount_total:amount};
  },
 };
 const server=createApp(db,{checkout,invoices,publicSiteOrigin:''});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.close();});
 const base='http://127.0.0.1:'+server.address().port;
 const call=(path,data,cookie='',headers={})=>fetch(base+path,{
  method:data===undefined?'GET':'POST',
  headers:{cookie,...(data===undefined?{}:{'content-type':'application/json'}),...headers},
  body:data===undefined?undefined:JSON.stringify(data),
 });
 const login=async email=>(await call('/api/login',{email,password})).headers.get('set-cookie').split(';')[0];
 let central=await login('central@example.test');
 const customer=await login('cliente@example.test');
 const route='/api/superadmin/billing/';
 const getDetails=async(orderId=order)=>(await call(route+'details?order='+orderId,undefined,central)).json();
 const getQuote=async(kind,plan,orderId=order)=>{
  const response=await call(route+'quote',{orderId,kind,plan},central);
  assert.equal(response.status,200);
  return response.json();
 };
 const start=(kind,plan,expected,orderId=order)=>call(route+'start',{orderId,kind,plan,expected},central);
 const webhook=(type,session,changes={})=>{
  const amount=Number(session.fields['line_items[0][price_data][unit_amount]']);
  const payload={type,livemode:false,data:{object:{
   id:session.id,mode:'payment',metadata:{source:'azotrace-2-billing',operation_id:session.fields.client_reference_id},
   client_reference_id:session.fields.client_reference_id,currency:'eur',amount_subtotal:amount,amount_total:amount,
   payment_status:'paid',customer_details:{email:'cliente@example.test'},...changes,
  }}};
  const time=Math.floor(Date.now()/1000);
  const mac=createHmac('sha256',checkout.webhookSecret).update(time+'.'+JSON.stringify(payload)).digest('hex');
  return call('/api/checkout/webhook',payload,'',{'stripe-signature':'t='+time+',v1='+mac});
 };
 assert.equal((await call(route+'details?order='+order,undefined,customer)).status,403);
 assert.equal((await call(route+'quote',{orderId:order,kind:'renewal',plan:'base'},central)).status,400);
 const delta=await getQuote('change','base');
 assert.equal(delta.creditDelta,15312);
 assert.equal((await start('change','base',{...delta,creditDelta:99999})).status,409);
 const concurrent=await Promise.all([start('change','base',delta),start('change','base',delta)]);
 assert.deepEqual(concurrent.map(response=>response.status).sort(),[201,409]);
 assert.equal((await getDetails()).balance,15312);
 assert.equal((await getDetails()).plan,'base');

 const upgrade=await getQuote('change','essential');
 const first=await start('change','essential',upgrade);
 assert.equal(first.status,201);
 assert.equal((await first.json()).status,'pending');
 assert.equal((await getDetails()).plan,'base');
 assert.equal((await call(route+'quote',{orderId:order,kind:'change',plan:'pro'},central)).status,409);
 assert.equal((await webhook('checkout.session.completed',opened[0],{amount_total:1})).status,400);
 assert.equal((await webhook('checkout.session.completed',opened[0],{payment_status:'unpaid'})).status,200);
 assert.equal((await getDetails()).plan,'base');
 assert.equal((await webhook('checkout.session.expired',opened[0],{payment_status:'unpaid'})).status,200);
 const newQuote=await getQuote('change','essential');
 assert.equal((await start('change','essential',newQuote)).status,201);
 assert.equal((await webhook('checkout.session.completed',opened[1])).status,200);
 assert.equal((await webhook('checkout.session.completed',opened[1])).status,200);
 assert.equal((await getDetails()).plan,'essential');
 assert.equal((await getDetails()).balance,15312);

 const full=await getQuote('change','base',another);
 assert.ok(full.creditDelta>27826);
 assert.equal((await start('change','base',full,another)).status,201);
 t.mock.timers.setTime(Date.parse(originalUntil)-10*86400000);
 central=await login('central@example.test');
 const partial=await getQuote('renewal','pro');
 assert.ok(partial.payable>0);
 assert.equal((await start('renewal','pro',partial)).status,201);
 assert.equal((await getDetails()).balance,15312);
 assert.equal((await webhook('checkout.session.completed',opened[2])).status,200);
 assert.equal((await webhook('checkout.session.completed',opened[2])).status,200);
 const active=await getDetails();
 assert.equal(active.balance,0);
 assert.equal(active.plan,'essential');
 assert.equal(active.scheduledPlan,'pro');
 assert.equal(active.validUntil,annualValidity(originalUntil));
 const free=await getQuote('renewal','base',another);
 assert.equal(free.payable,0);
 const freeResponse=await start('renewal','base',free,another);
 assert.equal((await freeResponse.json()).status,'applied');
 assert.equal(opened.length,3);
 assert.equal((await getDetails(another)).balance,full.creditDelta-27826);
 t.mock.timers.setTime(Date.parse(originalUntil)+1000);
 central=await login('central@example.test');
 assert.equal((await getDetails()).plan,'pro');

 const invoice=(action,fields={})=>call(route+'invoice',{action,orderId:order,transactionId:order,...fields},central);
 assert.equal((await invoice('issue')).status,200);
 assert.equal(issued.length,1);
 assert.equal((await invoice('issue')).status,409);
 const pdf=await call(route+'document?order='+order+'&transaction='+order+'&format=pdf',undefined,central);
 assert.equal(pdf.status,200);
 assert.equal(pdf.headers.get('content-type'),'application/pdf');
 assert.match(await pdf.text(),/^%PDF-/);
 assert.equal((await invoice('email')).status,200);
 assert.equal(sent[0].to[0],'faturas@example.test');
 assert.notEqual(sent[0].to[0],'cliente@example.test');
 assert.equal((await getDetails()).invoices[order].state,'verified');
});
