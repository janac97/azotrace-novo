import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {once} from 'node:events';
import {openDB} from '../db.mjs';
import {createApp} from '../server.mjs';
import {annualValidity,checkoutConfig} from '../modules/checkout.mjs';
import {id as newId,now,hashPassword} from '../auth.mjs';

const env={
 STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',
 STRIPE_CHECKOUT_TAX_RATE:'txr_fixture',CHECKOUT_ACTIVATION_SECRET:'checkout-fixture-secret-with-32-characters',
 APP_ORIGIN:'https://azotrace.example.test',RESEND_API_KEY:'resend_fixture',CHECKOUT_FROM:'Azotrace <ativacao@example.test>',
};

test('Stripe em modo de teste, chave por email e entrada na conta nova',async t=>{
 const db=await openDB({databaseUrl:null,localPath:':memory:'});
 const sent=[],sessions=[];
 let mailUnavailable=true;
 const config=checkoutConfig(env,async(url,request)=>{
  if(url==='https://api.stripe.com/v1/checkout/sessions'){
   assert.equal(request.headers.Authorization,'Bearer sk_test_fixture');
   const fields=Object.fromEntries(request.body);
   const id='cs_test_checkout'+sessions.length;
   sessions.push({id,fields});
   return Response.json({id,url:'https://checkout.stripe.com/c/pay/'+id,amount_subtotal:47188,amount_total:54738});
  }
  assert.equal(url,'https://api.resend.com/emails');
  if(mailUnavailable)return new Response(null,{status:503});
  sent.push({message:JSON.parse(request.body),idempotencyKey:request.headers['Idempotency-Key']});
  return Response.json({id:'simulated-email'});
 });
 const server=createApp(db,{checkout:config,publicSiteOrigin:''});
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(async()=>{
  await new Promise(resolve=>server.close(resolve));
  await db.close();
 });
 const base='http://127.0.0.1:'+server.address().port;
 const call=(path,input,headers={})=>fetch(base+path,{
  method:input===undefined?'GET':'POST',
  headers:{'content-type':'application/json',...headers},
  body:input===undefined?undefined:JSON.stringify(input),
 });
 const landing=await (await call('/')).text();
 for(const plan of ['base','essential','pro'])assert.ok(landing.includes('href="/checkout?plan='+plan+'"'));
 const checkoutPage=await call('/checkout?plan=essential');
 assert.equal(checkoutPage.status,200);
 assert.match(await checkoutPage.text(),/Dados Pessoais[\s\S]*Resumo do Plano e Extra/);
 assert.equal((await call('/checkout/success')).status,200);
 assert.equal((await call('/checkout/checkout.js')).status,200);
 assert.equal((await call('/api/checkout/start',{plan:'invalid'})).status,400);
 const buyer={plan:'essential',commercial:true,company:'Quinta de Teste',email:'Produtor@example.test',
  confirmEmail:'produtor@example.test',name:'Produtora Teste',phone:'912345678',companyAddress:'Rua de Teste',
  nif:'123456789',companyNif:'987654321',includeSetup:true};
 assert.equal((await call('/api/checkout/start',{...buyer,confirmEmail:'outro@example.test'})).status,400);
 assert.equal((await call('/api/checkout/start',{...buyer,companyNif:'012345678'})).status,400);
 const started=await call('/api/checkout/start',buyer);
 assert.equal(started.status,201);
 const {id,fields}=sessions[0];
 const orderId=fields.client_reference_id;
 assert.equal((await started.json()).url,'https://checkout.stripe.com/c/pay/'+id);
 assert.equal(fields.mode,'payment');
 assert.equal(fields['line_items[0][price_data][unit_amount]'],'37188');
 assert.equal(fields['line_items[0][tax_rates][0]'],'txr_fixture');
 assert.equal(fields['line_items[1][price_data][unit_amount]'],'10000');
 assert.equal(fields['line_items[1][tax_rates][0]'],'txr_fixture');
 assert.equal(fields.success_url,'https://azotrace.example.test/checkout/success');
 assert.equal(fields.cancel_url,'https://azotrace.example.test/checkout?plan=essential');
 assert.equal(await db.get('SELECT id FROM users'),undefined);
 const adminPassword='senha-de-teste-central';
 await db.run('INSERT INTO users (id,name,email,password_hash,role,created_at) VALUES(?,?,?,?,?,?)',
  [newId(),'Gestão Central','central@example.test',hashPassword(adminPassword),'superadmin',now()]);
 const paymentsPath='/api/superadmin/payments';
 assert.equal((await call(paymentsPath)).status,401);
 const centralLogin=await call('/api/login',{email:'central@example.test',password:adminPassword});
 assert.equal(centralLogin.status,200);
 const centralHeaders={cookie:centralLogin.headers.get('set-cookie').split(';')[0]};
 const paymentList=async suffix=>{
  const response=await call(paymentsPath+(suffix||''),undefined,centralHeaders);
  assert.equal(response.status,200);
  return response.json();
 };
 let centralPayments=await paymentList('?payment=pending');
 assert.deepEqual(centralPayments.summary,{purchases:1,paid:0,keys_sent:0,accounts_created:0,active:0,
  renewal15:0,renewal10:0,renewal5:0,expired:0,review:1});
 assert.equal(centralPayments.orders[0].company_id,null);
 const session={
  id,client_reference_id:orderId,metadata:{source:'azotrace-2',plan:'essential',order_id:orderId},
  payment_status:'paid',mode:'payment',currency:'eur',amount_subtotal:47188,amount_total:54738,
  customer_details:{email:'produtor@example.test'},
 };
 const event={type:'checkout.session.completed',livemode:false,data:{object:session}};
 function webhook(payload,signature,age=0){
  const time=Math.floor(Date.now()/1000)-age;
  const digest=signature||createHmac('sha256',env.STRIPE_WEBHOOK_SECRET)
   .update(time+'.'+JSON.stringify(payload)).digest('hex');
  return call('/api/checkout/webhook',payload,{'stripe-signature':'t='+time+',v1='+digest});
 }
 assert.equal((await webhook(event,'0'.repeat(64))).status,400);
 assert.equal((await webhook(event,null,600)).status,400);
 assert.equal((await webhook({...event,livemode:true})).status,200);
 assert.equal((await webhook({...event,data:{object:{...session,payment_status:'unpaid'}}})).status,200);
 assert.equal((await webhook({...event,data:{object:{...session,amount_total:100}}})).status,400);
 assert.equal((await db.get('SELECT paid_at FROM checkout_orders WHERE id=?',[orderId])).paid_at,null);
 const expectedKey=orderId+'.'+createHmac('sha256',env.CHECKOUT_ACTIVATION_SECRET)
  .update('azotrace-checkout:'+orderId).digest('base64url');
 const verify=key=>call('/api/checkout/verify',{key});
 assert.equal((await verify(expectedKey)).status,400);

 const errors=[];
 t.mock.method(console,'error',error=>errors.push(error));
 assert.equal((await webhook(event)).status,500);
 assert.match(String(errors[0]),/enviar a chave/);
 assert.equal(sent.length,0);
 centralPayments=await paymentList('?payment=paid');
 assert.equal(centralPayments.total,1);
 assert.ok(centralPayments.orders[0].paid_at);
 assert.equal(centralPayments.orders[0].email_sent_at,null);
 assert.ok(centralPayments.orders[0].email_error_at);
 mailUnavailable=false;
 assert.equal((await webhook(event)).status,200);
 assert.equal((await webhook(event)).status,200);
 assert.equal(sent.length,1);
 assert.equal(sent[0].idempotencyKey,'azotrace-activation/'+orderId);
 assert.deepEqual(sent[0].message.to,['produtor@example.test']);
 const key=sent[0].message.text.match(/Chave: (\S+)/)[1];
 assert.equal(key,expectedKey);
 centralPayments=await paymentList();
 assert.ok(centralPayments.orders[0].email_sent_at);
 assert.equal(centralPayments.orders[0].email_error_at,'');
 assert.equal(centralPayments.orders[0].consumed_at,null);
 assert.ok(!JSON.stringify(centralPayments).includes(expectedKey));
 assert.deepEqual(await (await verify(key)).json(),{email:'produtor@example.test',company:'Quinta de Teste'});
 assert.equal((await verify(key+'a')).status,400);
 const expiry=(await db.get('SELECT expires_at FROM checkout_orders WHERE id=?',[orderId])).expires_at;
 await db.run('UPDATE checkout_orders SET expires_at=? WHERE id=?',['2000-01-01T00:00:00.000Z',orderId]);
 assert.equal((await verify(key)).status,400);
 await db.run('UPDATE checkout_orders SET expires_at=? WHERE id=?',[expiry,orderId]);
 const activate=password=>call('/api/checkout/activate',{key,name:'Produtora Teste',password});
 assert.equal((await activate('curta')).status,400);
 const password='palavra-passe-de-teste';
 const results=await Promise.all([activate(password),activate(password)]);
 assert.deepEqual(results.map(response=>response.status).sort(),[201,400]);
 assert.equal((await verify(key)).status,400);
 const users=await db.all("SELECT role,email,company_id FROM users WHERE role<>'superadmin'");
 assert.equal(users.length,1);
 assert.equal(users[0].role,'admin');
 assert.equal((await db.get('SELECT name FROM companies WHERE id=?',[users[0].company_id])).name,'Quinta de Teste');
 assert.equal((await db.get('SELECT tax_id FROM companies WHERE id=?',[users[0].company_id])).tax_id,'987654321');
 centralPayments=await paymentList('?company='+users[0].company_id+'&q='+encodeURIComponent('Quinta de Teste'));
 assert.deepEqual(centralPayments.summary,{purchases:1,paid:1,keys_sent:1,accounts_created:1,active:1,
  renewal15:0,renewal10:0,renewal5:0,expired:0,review:0});
 assert.equal(centralPayments.orders[0].company_id,users[0].company_id);
 assert.equal(centralPayments.orders[0].linked_company,'Quinta de Teste');
 assert.ok(centralPayments.orders[0].consumed_at);
 assert.equal(centralPayments.orders[0].subscription,'active');
 assert.equal(centralPayments.orders[0].subscription_until,annualValidity(centralPayments.orders[0].paid_at));
 assert.equal(centralPayments.orders[0].billing.taxId,'987654321');
 assert.equal((await paymentList('?view=subscriptions&plan=base')).total,0);
 const upcoming=new Date(Date.now()+8*86400000).toISOString();
 await db.run('UPDATE checkout_orders SET subscription_until=? WHERE id=?',[upcoming,orderId]);
 const renewals=await paymentList('?view=subscriptions&subscription=10');
 assert.equal(renewals.total,1);
 assert.equal(renewals.summary.renewal15,1);
 assert.equal(renewals.summary.renewal10,1);
 assert.equal(renewals.summary.renewal5,0);
 assert.equal((await paymentList('?view=subscriptions&subscription=5')).total,0);
 await db.run('UPDATE checkout_orders SET subscription_until=? WHERE id=?',['2000-01-01T00:00:00.000Z',orderId]);
 const expired=await paymentList('?view=subscriptions&subscription=expired');
 assert.equal(expired.orders[0].subscription,'expired');
 assert.equal(expired.summary.expired,1);
 assert.equal((await paymentList('?company='+newId())).total,0);
 assert.equal((await paymentList('?q=%25')).total,0);
 const login=await call('/api/login',{email:'produtor@example.test',password});
 assert.equal(login.status,200);
 assert.equal((await call(paymentsPath,undefined,{cookie:login.headers.get('set-cookie').split(';')[0]})).status,403);
 const state=await call('/api/state',undefined,{cookie:login.headers.get('set-cookie').split(';')[0]});
 assert.equal(state.status,200);
 assert.ok((await state.json()).modules.some(module=>module.id==='producao'&&module.authorized));
});

test('Configuração do checkout exclui credenciais Stripe de produção',()=>{
 assert.equal(checkoutConfig({...env,STRIPE_SECRET_KEY:'sk_live_fixture'}),null);
 assert.equal(checkoutConfig({...env,STRIPE_WEBHOOK_SECRET:''}),null);
});

test('Validade anual conserva a hora e ajusta o dia em anos comuns',()=>{
 assert.equal(annualValidity('2028-02-29T19:30:00.000Z'),'2029-02-28T19:30:00.000Z');
});
