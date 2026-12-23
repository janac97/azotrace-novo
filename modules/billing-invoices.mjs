import {createHash} from 'node:crypto';
import {id,now} from '../auth.mjs';
import {billingTransaction} from './billing.mjs';

const endpoint='https://login.keyinvoice.com/API5.php';
const digits=value=>/^[1-9]\d*$/.test(String(value||''));
const providerPattern=/^(4|34):([1-9]\d*):([1-9]\d*)$/;
const cents=value=>value===undefined||value===null||String(value).trim()===''?NaN:Math.round(Number(String(value).replace(',','.'))*100);

function providerReference(reference){
 if(!/^cs_test_\w+$/.test(reference))return reference;
 const hash=createHash('sha256').update('azotrace-purchase-v1:'+reference).digest('hex').slice(0,24).toUpperCase();
 return 'AZO-'+hash.match(/.{8}/g).join('-');
}
function assertDocument(reply,reference,transaction,documents){
 const doc=reply.Data;
 if(reply.Status!==1||!doc||String(doc.DocType)!==documents[1]||String(doc.DocSeries)!==documents[2]||
  String(doc.DocNum)!==documents[3]||![reference,transaction.reference].includes(doc.Reference)||
  !/^\d{9}$/.test(transaction.taxId)||String(doc.VATIN||'').replace(/\s/g,'')!==transaction.taxId||
  Number(doc.Voided||0)!==0||cents(doc.GrossTotal)!==transaction.paid||cents(doc.NetTotal)+cents(doc.TaxTotal)!==transaction.paid){
  throw Error('O documento KeyInvoice não coincide com a referência, o NIF ou o valor do pagamento.');
 }
 return doc;
}

export function invoiceConfig(env=process.env,request=fetch){
 const key=env.KEYINVOICE_DEMO_API_KEY?.trim(),receiptSeries=env.KEYINVOICE_DEMO_RECEIPT_SERIES?.trim();
 const available=!!key;
 const inclusive=env.KEYINVOICE_DEMO_PRICES_INCLUDE_VAT==='true';
 const canIssue=available&&env.KEYINVOICE_DEMO_ISSUANCE==='true'&&(!receiptSeries||digits(receiptSeries))&&
  ['true','false'].includes(env.KEYINVOICE_DEMO_PRICES_INCLUDE_VAT);
 const product=env.KEYINVOICE_PRODUCT_ID||'SUB-AZO';
 const sender=env.CHECKOUT_FROM||env.RECOVERY_FROM;
 const mailTo=env.BILLING_TEST_EMAIL||env.RENEWAL_TEST_EMAIL;
 async function provider(body,sid){
  const response=await request(endpoint,{method:'POST',signal:AbortSignal.timeout(10000),redirect:'error',
   headers:{'Content-Type':'application/json',...(sid?{Sid:sid}:{Apikey:key})},body:JSON.stringify(body)});
  if(!response.ok)throw Error('O KeyInvoice de demonstração não respondeu ao pedido.');
  return response.json();
 }
 async function login(){
  const result=await provider({method:'authenticate'});
  if(result.Status!==1||typeof result.Sid!=='string'||!result.Sid)throw Error('Não foi possível autenticar no KeyInvoice de demonstração.');
  return result.Sid;
 }
 async function validatedDocument(transaction,value,sid){
  const matches=providerPattern.exec(value);
  if(!matches)throw Error('Referência KeyInvoice inválida.');
  const params={DocType:Number(matches[1]),DocSeries:matches[2],DocNum:matches[3]};
  const reply=await provider({method:'getDocument',...params},sid);
  assertDocument(reply,providerReference(transaction.reference),transaction,matches);
  return params;
 }
 return {
  available,canIssue,canEmail:!!(env.RESEND_API_KEY&&sender&&mailTo),mailTo,
  async verify(transaction,value){await validatedDocument(transaction,value,await login());},
  async issue(transaction,beforeSend){
   const sid=await login();
   const [taxes,catalog,lookup,seriesList]=await Promise.all([
    provider({method:'getTaxes'},sid),
    provider({method:'getProduct',IdProduct:product},sid),
    provider({method:'clientExists',VATIN:transaction.taxId},sid),
    provider({method:'listDocumentSeries',DocType:34},sid),
   ]);
   const candidates=seriesList.Status===1&&Array.isArray(seriesList.Data?.Series)?seriesList.Data.Series:[];
   const current=candidates.filter(item=>/current apikey series\s*=\s*true/i.test(item.Info1||''));
   const chosen=receiptSeries?candidates.find(item=>String(item.IdSerie)===receiptSeries):
    current.length===1?current[0]:candidates.length===1?candidates[0]:null;
   const series=String(chosen?.IdSerie||'');
   const tax=taxes.Data?.Taxes?.find(item=>Number(item.Value)===16&&!item.ExemptionReasonCode);
   if(taxes.Status!==1||!digits(tax?.Id)||catalog.Status!==1||String(catalog.Data?.IdProduct)!==product||!digits(series)){
    throw Error('Valide a série de fatura-recibo, a taxa de IVA e o produto no KeyInvoice de demonstração.');
   }
   const client=lookup.Status===1?lookup:
    typeof lookup.ErrorMessage==='string'&&/não existe/i.test(lookup.ErrorMessage)?
     await provider({method:'insertClient',VATIN:transaction.taxId,Name:transaction.name,Address:transaction.address,CountryCode:'PT'},sid):lookup;
   if(client.Status!==1||!digits(client.Data?.Id))throw Error('O cliente não foi confirmado no KeyInvoice de demonstração.');
   const reference=providerReference(transaction.reference);
   const discount=Number((transaction.discount/transaction.gross*100).toFixed(4));
   if(Math.round(transaction.gross*(1-discount/100))!==transaction.paid)throw Error('O desconto não é representável na precisão do KeyInvoice.');
   const price=inclusive?transaction.gross/100:Number((transaction.gross/116).toFixed(6));
   await beforeSend();
   const data=await provider({method:'insertDocument',DocType:34,DocSeries:series,IdClient:client.Data.Id,
    DocReference:reference,Comments:'Azotrace · demonstração',Discount:0,DocLines:[
     {IdProduct:product,ProductName:transaction.title,Qty:1,Price:price,IdTax:tax.Id,Discount:discount},
    ]},sid);
   const document=data.Data,providerId='34:'+document?.DocSeries+':'+document?.DocNum;
   if(data.Status!==1||String(document?.DocType)!=='34'||String(document.DocSeries)!==series||!providerPattern.test(providerId)){
    throw Error('O KeyInvoice não confirmou a emissão. Verifique o documento no painel antes de repetir.');
   }
   await validatedDocument(transaction,providerId,sid);
   return providerId;
  },
  async pdf(transaction,providerId){
   const sid=await login();
   const params=await validatedDocument(transaction,providerId,sid);
   const result=await provider({method:'getDocumentPDF',...params,Format:'A4'},sid);
   const encoded=result.Data?.DocumentBinary;
   if(result.Status!==1||typeof encoded!=='string'||encoded.length>12*1024*1024||!/^[a-z0-9+/\s]*={0,2}$/i.test(encoded)){
    throw Error('PDF da fatura indisponível.');
   }
   const bytes=Buffer.from(encoded,'base64');
   if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('O KeyInvoice devolveu um ficheiro inválido.');
   return bytes;
  },
  async send(transaction,bytes){
   const response=await request('https://api.resend.com/emails',{
    method:'POST',signal:AbortSignal.timeout(10000),redirect:'error',
    headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json',
     'Idempotency-Key':'azotrace-invoice-test/'+transaction.transactionId},
    body:JSON.stringify({from:sender,to:[mailTo],subject:'[Teste] Azotrace · Fatura de demonstração',
     text:'Segue o documento da subscrição no ambiente de demonstração.',
     attachments:[{filename:'azotrace-fatura-demonstracao.pdf',content:bytes.toString('base64')}]}),
   });
   if(!response.ok)throw Error('O Resend não aceitou o email de teste.');
  },
 };
}

export async function invoiceOperation(db,config,user,input,fail){
 const transaction=await billingTransaction(db,input.orderId,input.transactionId,fail);
 if(!transaction.paid)fail(400,'Este movimento não tem um pagamento a faturar.');
 if(!config.available)fail(503,'Configure o KeyInvoice de demonstração para consultar faturas.');
 const key=transaction.transactionId,stamp=now();
 function log(action,detail){
  return db.run('INSERT INTO audit VALUES(?,?,?,?,?,?)',[id(),transaction.companyId,user.name,action,detail,now()]);
 }
 if(input.action==='link'){
  const reference=typeof input.reference==='string'?input.reference.trim():'';
  if(!providerPattern.test(reference))fail(400,'Indique a referência no formato tipo:série:número.');
  await config.verify(transaction,reference);
  const saved=await db.run(`INSERT INTO billing_invoice_links VALUES(?,?,'verified',?,?,?)
   ON CONFLICT(transaction_id) DO UPDATE SET state='verified',provider_reference=excluded.provider_reference,updated_at=excluded.updated_at
   WHERE billing_invoice_links.state='review' OR (billing_invoice_links.state='issuing' AND billing_invoice_links.updated_at<?)`,
   [key,transaction.reference,reference,stamp,stamp,new Date(Date.now()-120000).toISOString()]);
  if(!(saved.changes??saved.rowCount))fail(409,'Já existe uma fatura ligada ou uma emissão em curso.');
  await log('Fatura de demonstração associada',reference);
  return {state:'verified',reference};
 }
 if(input.action==='issue'){
  if(!config.canIssue)fail(503,'A emissão de demonstração ainda não está configurada.');
  if(!/^\d{9}$/.test(transaction.taxId))fail(400,'Indique um NIF na ficha da empresa antes de emitir.');
  if(await db.get('SELECT transaction_id FROM billing_invoice_links WHERE transaction_id=?',[key])){
   fail(409,'Já existe uma fatura ligada ou uma tentativa de emissão para este registo.');
  }
  let reserved=false;
  try{
   const reference=await config.issue(transaction,async()=>{
    const written=await db.run("INSERT INTO billing_invoice_links VALUES(?,?,'issuing',NULL,?,?) ON CONFLICT(transaction_id) DO NOTHING",
     [key,transaction.reference,now(),now()]);
    if(!(written.changes??written.rowCount))fail(409,'Já existe uma fatura ligada ou uma emissão em curso.');
    reserved=true;
   });
   await db.run("UPDATE billing_invoice_links SET state='verified',provider_reference=?,updated_at=? WHERE transaction_id=? AND state='issuing'",
    [reference,now(),key]);
   await log('Fatura de demonstração emitida',reference);
   return {state:'verified',reference};
  }catch(error){
   if(reserved)await db.run("UPDATE billing_invoice_links SET state='review',updated_at=? WHERE transaction_id=? AND state='issuing'",[now(),key]);
   throw error;
  }
 }
 const link=await db.get("SELECT provider_reference FROM billing_invoice_links WHERE transaction_id=? AND state='verified'",[key]);
 if(!link)fail(404,'Ainda não existe uma fatura verificada para este pagamento.');
 if(input.action==='pdf')return config.pdf(transaction,link.provider_reference);
 if(input.action==='email'){
  if(!config.canEmail)fail(400,'Configure um destinatário de teste para enviar faturas.');
  const bytes=await config.pdf(transaction,link.provider_reference);
  await config.send(transaction,bytes);
  await log('Email de fatura de demonstração enviado',link.provider_reference);
  return {sent:true,to:config.mailTo};
 }
 fail(400,'Operação de faturação inválida.');
}
