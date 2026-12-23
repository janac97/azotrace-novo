import test from 'node:test';
import assert from 'node:assert/strict';
import {openDB} from '../db.mjs';
import {createApp} from '../server.mjs';
import {id,now,hashPassword} from '../auth.mjs';

test('Núcleo multiempresa, autenticação, módulos e permissões',async t=>{
 const db=await openDB({localPath:':memory:'});const admin=id();await db.run('INSERT INTO users(id,name,email,password_hash,role,permissions,active,created_at) VALUES(?,?,?,?,?,?,?,?)',[admin,'Teste central','admin@example.test',hashPassword('test-password-1234'),'superadmin','[]',1,now()]);
 const server=createApp(db,{publicSiteOrigin:''});await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;t.after(async()=>{await new Promise(r=>server.close(r));await db.close()});
 async function call(path,body,cookie=''){const r=await fetch(base+'/api/'+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
 assert.equal((await call('state')).status,401);assert.equal((await call('login',{email:'admin@example.test',password:'incorrect'})).status,401);
 const central=await call('login',{email:'admin@example.test',password:'test-password-1234'});assert.equal(central.status,200);assert.ok(central.cookie);const auth=central.cookie;
 const co1=(await call('companies',{name:'Quinta A',tax_id:'123',email:'',active:true},auth)).data.id;const co2=(await call('companies',{name:'Quinta B',tax_id:'',email:'',active:true},auth)).data.id;assert.ok(co1&&co2);
 assert.equal((await call('businesses',{name:'Agricultura',activity:'Agrícola',company_id:co1},auth)).status,200);
 assert.equal((await call('users',{company_id:co1,name:'Admin A',email:'a@example.test',role:'admin',password:'test-password-1234'},auth)).status,200);
 assert.equal((await call('users',{company_id:co1,name:'Consulta',email:'v@example.test',role:'viewer',password:'test-password-1234'},auth)).status,200);
 const a=(await call('login',{email:'a@example.test',password:'test-password-1234'})).cookie;const v=(await call('login',{email:'v@example.test',password:'test-password-1234'})).cookie;
 const directory=await call('superadmin/companies?q=Quinta%20A',undefined,auth);
 assert.equal(directory.status,200);
 assert.equal(directory.data.total,1);
 assert.equal(directory.data.rows[0].administrator,'Admin A');
 assert.equal(Number(directory.data.rows[0].businesses),1);
 const report=await call('superadmin/overview',undefined,auth);
 assert.equal(report.status,200);
 assert.equal(report.data.totals.companies,2);
 assert.equal(report.data.months.length,12);
 assert.equal((await call('superadmin/logs?q=Quinta',undefined,auth)).status,200);
 assert.equal((await call('superadmin/overview',undefined,a)).status,403);
 assert.equal((await call('superadmin/companies',undefined,v)).status,403);
 const catalog=await call('checkout/config');
 assert.equal(catalog.data.version,0);
 const prices={version:0,base:24900,essential:37900,pro:85900};
 assert.equal((await call('superadmin/prices',prices,a)).status,403);
 assert.equal((await call('superadmin/prices',{...prices,base:90000},auth)).status,400);
 assert.equal((await call('superadmin/prices',prices,auth)).status,200);
 assert.equal((await call('checkout/config')).data.plans.base.subtotal,24900);
 assert.equal((await call('superadmin/prices',prices,auth)).status,409);
 const platform={version:0,site_name:'Azotrace de teste',description:'Metadados de teste',contact_email:'contacto@example.test'};
 assert.equal((await call('superadmin/settings',platform,a)).status,403);
 assert.equal((await call('superadmin/settings',platform,auth)).status,200);
 assert.equal((await call('public/platform')).data.site_name,platform.site_name);
 assert.equal((await call('superadmin/settings',platform,auth)).status,409);
 const profile={company_id:co1,name:'Operador de produção',permissions:['production'],active:true};
 assert.equal((await call('company-profiles',profile,v)).status,403);
 assert.equal((await call('company-profiles',{...profile,permissions:['users']},a)).status,400);
 assert.equal((await call('company-profiles',profile,a)).status,200);
 const profileState=await call('state',undefined,a);
 assert.equal(profileState.data.profiles[0].name,profile.name);
 assert.deepEqual(profileState.data.profiles[0].permissions,['production']);
 assert.equal((await call('state',undefined,v)).data.profiles.length,0);
 const ticket=await call('support/tickets',{subject:'Teste privado',message:'Mensagem da empresa A',priority:'high'},a);
 assert.equal(ticket.status,201);
 const ticketPath='support/tickets?ticket='+ticket.data.id;
 assert.equal((await call('users',{company_id:co2,name:'Conta B',email:'support-b@example.test',role:'viewer',password:'test-password-1234'},auth)).status,200);
 const other=(await call('login',{email:'support-b@example.test',password:'test-password-1234'})).cookie;
 assert.equal((await call(ticketPath,undefined,other)).status,404);
 assert.equal((await call('support/tickets',{ticket:ticket.data.id,message:'Outra empresa'},other)).status,404);
 assert.equal((await call(ticketPath,undefined,auth)).data.messages.length,1);
 assert.equal((await call('support/tickets',{ticket:ticket.data.id,message:'Resposta central',status:'closed'},auth)).status,200);
 const conversation=await call(ticketPath,undefined,a);
 assert.equal(conversation.data.ticket.status,'closed');
 assert.deepEqual(conversation.data.messages.map(message=>message.body),['Mensagem da empresa A','Resposta central']);
 assert.equal((await call('support/tickets',{ticket:ticket.data.id,message:'Tentativa depois de fechar'},a)).status,409);
 assert.equal((await call('state?company='+co2,undefined,a)).status,403);assert.equal((await call('businesses',{company_id:co2,name:'Invasão'},a)).status,403);
 assert.equal((await call('businesses',{company_id:co1,name:'Sem permissão'},v)).status,403);
 assert.equal((await call('modules',{company_id:co1,module_id:'producao',action:'enable',value:true},a)).status,403);
 assert.equal((await call('modules',{company_id:co1,module_id:'producao',action:'authorize',value:true},a)).status,403);
 assert.equal((await call('modules',{company_id:co1,module_id:'producao',action:'authorize',value:true},auth)).status,200);
 assert.equal((await call('modules',{company_id:co1,module_id:'producao',action:'enable',value:true},a)).status,200);
 let result=await call('state',undefined,a);assert.equal(result.data.modules.find(m=>m.id==='producao').enabled,true);assert.equal(result.data.businesses.length,1);assert.equal(result.data.users.length,2);assert.ok(!JSON.stringify(result.data).includes('password_hash'));
 const businessId=result.data.businesses[0].id;
 assert.equal((await call('businesses',{name:'Negócio de outra empresa',company_id:co2},auth)).status,200);
 const externalBusiness=(await call('state?company='+co2,undefined,auth)).data.businesses[0].id;
 const product={name:'Azeite',business_id:businessId,production_type:'Olivicultura',dop:true};
 assert.equal((await call('production/products',product,v)).status,403);
 assert.equal((await call('production/products',{...product,business_id:null},a)).status,400);
 assert.equal((await call('production/products',{...product,business_id:externalBusiness},a)).status,404);
 assert.equal((await call('production/products',product,a)).status,200);
 const [savedProduct]=(await call('state',undefined,a)).data.production.products;
 assert.equal(savedProduct.production_type,'Olivicultura');
 assert.equal(savedProduct.dop,1);
 assert.equal(savedProduct.business_id,businessId);
 assert.deepEqual(savedProduct.certifications,['DOP']);
 assert.equal((await call('production/products',{name:'Queijo',business_id:businessId,certifications:['IGP','Agricultura biológica']},a)).status,200);
 assert.equal((await call('production/products',{name:'Queijo',business_id:businessId,certifications:['Inválida']},a)).status,400);
 assert.deepEqual((await call('state',undefined,a)).data.production.products.find(p=>p.name==='Queijo').certifications,['IGP','Agricultura biológica']);
 const batch={product_id:savedProduct.id,code:'LOTE-01',produced_on:'2026-02-28',quantity:'12,5',unit:'L'};
 assert.equal((await call('production/batches',{...batch,produced_on:'2026-02-30'},a)).status,400);
 assert.equal((await call('production/batches',batch,a)).status,200);
 assert.equal((await call('production/batches',batch,a)).status,409);
 assert.equal((await call('state',undefined,v)).data.production.batches[0].quantity,'12.5');
 for(const action of ['authorize','enable']){
  assert.equal((await call('modules',{company_id:co2,module_id:'producao',action,value:true},auth)).status,200);
 }
 assert.equal((await call('production/batches',{...batch,company_id:co2},auth)).status,404);
 const otherProduction=(await call('state?company='+co2,undefined,auth)).data.production;
 assert.deepEqual(otherProduction.products,[]);
 assert.deepEqual(otherProduction.batches,[]);
 assert.deepEqual(otherProduction.entries,[]);
 const quality={title:'Verificação visual',kind:'control',checked_on:'2026-03-01',outcome:'pending',notes:'A aguardar avaliação.'};
 assert.equal((await call('quality/checks',quality,a)).status,403);
 for(const company_id of [co1,co2]){
  for(const action of ['authorize','enable']){
   assert.equal((await call('modules',{company_id,module_id:'qualidade',action,value:true},auth)).status,200);
  }
 }
 assert.equal((await call('quality/checks',quality,v)).status,403);
 assert.equal((await call('quality/checks',quality,a)).status,200);
 const batchId=(await call('state',undefined,a)).data.production.batches[0].id;
 assert.equal((await call('quality/checks',{...quality,kind:'analysis',batch_id:batchId},a)).status,200);
 assert.equal((await call('quality/checks',{...quality,company_id:co2,batch_id:batchId},auth)).status,404);
 const linked=(await call('state',undefined,v)).data.quality.checks.find(check=>check.batch_id===batchId);
 assert.equal(linked.batch_code,'LOTE-01');
 assert.equal((await call('quality/checks',{...quality,id:linked.id,batch_id:batchId,outcome:'conforming'},a)).status,200);
 assert.equal((await call('state',undefined,v)).data.quality.checks.find(check=>check.id===linked.id).outcome,'conforming');
 assert.deepEqual((await call('state?company='+co2,undefined,auth)).data.quality.checks,[]);
 assert.equal((await call('state',undefined,a)).data.traceability,false);
 for(const action of ['authorize','enable']){
  assert.equal((await call('modules',{company_id:co1,module_id:'rastreabilidade',action,value:true},auth)).status,200);
 }
 const traceState=(await call('state',undefined,v)).data;
 assert.equal(traceState.traceability,true);
 assert.ok(traceState.production.batches.some(item=>item.id===batchId));
 assert.ok(traceState.quality.checks.some(item=>item.batch_id===batchId));
 assert.equal((await call('state?company='+co2,undefined,auth)).data.traceability,false);
 const shipment={reference:'EXP-001',batch_id:batchId,origin:'Quinta A',destination:'Armazém',carrier:'Transportadora',tracking:'REF123'};
 assert.equal((await call('logistics/shipments',shipment,a)).status,403);
 for(const company_id of [co1,co2]){
  for(const action of ['authorize','enable']){
   assert.equal((await call('modules',{company_id,module_id:'logistica',action,value:true},auth)).status,200);
  }
 }
 assert.equal((await call('logistics/shipments',shipment,v)).status,403);
 assert.equal((await call('logistics/shipments',{...shipment,company_id:co2},auth)).status,404);
 const created=await call('logistics/shipments',shipment,a);
 assert.equal(created.status,200);
 assert.equal((await call('logistics/shipments',shipment,a)).status,409);
 assert.equal((await call('logistics/shipments',{...shipment,reference:'EXP-002',batch_id:''},a)).status,200);
 const event={shipment_id:created.data.id,occurred_on:'2026-03-01',revision:0,notes:'Recolha confirmada'};
 assert.equal((await call('logistics/events',{...event,status:'delivered'},a)).status,400);
 assert.equal((await call('logistics/events',{...event,company_id:co2,status:'dispatched'},auth)).status,404);
 const simultaneous=await Promise.all([
  call('logistics/events',{...event,status:'dispatched'},a),
  call('logistics/events',{...event,status:'dispatched'},a),
 ]);
 assert.deepEqual(simultaneous.map(item=>item.status).sort(),[200,409]);
 assert.equal((await call('logistics/events',{...event,revision:1,status:'in_transit',occurred_on:'2026-02-28'},a)).status,400);
 assert.equal((await call('logistics/events',{...event,revision:1,status:'in_transit'},a)).status,200);
 assert.equal((await call('logistics/events',{...event,revision:2,status:'received'},a)).status,200);
 assert.equal((await call('logistics/events',{...event,revision:3,status:'delivered'},a)).status,200);
 assert.equal((await call('logistics/events',{...event,revision:4,status:'cancelled'},a)).status,400);
 const logistics=(await call('state',undefined,v)).data.logistics;
 assert.equal(logistics.shipments.find(item=>item.id===created.data.id).batch_code,'LOTE-01');
 assert.deepEqual(logistics.events.map(item=>item.status),['delivered','received','in_transit','dispatched']);
 assert.deepEqual((await call('state?company='+co2,undefined,auth)).data.logistics.shipments,[]);
 await db.run('INSERT INTO company_modules VALUES(?,?,?,?)',[co1,'qr',1,1]);
 const publicModule=(await call('state',undefined,a)).data.modules;
 assert.equal(publicModule.find(item=>item.id==='qr').enabled,true);
 assert.equal(publicModule.find(item=>item.id==='website').enabled,false);
 const pageData={batch_id:batchId,template_id:'template-2',description:'<script>teste</script>',published:true};
 assert.equal((await call('website/publications',pageData,a)).status,403);
 const labelPath=base+'/api/website/qr-labels?batch_id='+batchId+'&format=';
 const standalone=base+'/lote/'+batchId;
 assert.equal((await fetch(standalone)).status,404);
 assert.equal((await fetch(labelPath+'product',{headers:{cookie:a}})).status,200);
 assert.equal((await fetch(labelPath+'product&download=1',{headers:{cookie:a}})).status,409);
 assert.equal((await call('website/qr-labels',{batch_id:batchId,format:'product',action:'create'},a)).status,200);
 const simple=await (await fetch(standalone)).text();
 assert.match(simple,/LOTE-01/);
 assert.doesNotMatch(simple,/Quantidade do lote/);
 const expectedLabels=[['product',50,42,1],['small',30,30,1],['box',75,55,1],['a4',210,297,18]];
 for(const [format,width,height,count] of expectedLabels){
  const label=await fetch(labelPath+format+'&download=1',{headers:{cookie:a}});
  assert.equal(label.status,200);
  assert.match(label.headers.get('content-disposition'),/attachment/);
  const svg=await label.text();
  assert.match(svg,new RegExp(`width="${width}mm" height="${height}mm"`));
  assert.equal((svg.match(/<path /g)||[]).length,count);
 }
 assert.equal((await fetch(labelPath+'product')).status,401);
 assert.equal((await call('website/qr-labels',{batch_id:batchId,format:'a4'},v)).status,403);
 assert.equal((await call('website/qr-labels',{batch_id:batchId,format:'a4',company_id:co2},a)).status,403);
 assert.equal((await fetch(labelPath+'invalido',{headers:{cookie:a}})).status,400);
 assert.equal((await call('website/qr-labels',{batch_id:batchId,format:'a4'},a)).status,200);
 assert.equal((await call('website/qr-labels',{batch_id:batchId,format:'a4'},a)).status,200);
 const savedLabels=(await call('state',undefined,a)).data.qr.qrLabels;
 assert.equal(savedLabels.length,1);
 assert.equal(savedLabels[0].url,base+'/lote/'+batchId);
 assert.equal((await fetch(savedLabels[0].url)).status,200);
 for(const action of ['authorize','enable']){
  assert.equal((await call('modules',{company_id:co1,module_id:'website',action,value:true},auth)).status,200);
 }
 assert.equal((await call('website/publications',pageData,v)).status,403);
 assert.equal((await call('website/publications',{...pageData,template_id:'desconhecido'},a)).status,400);
 assert.equal((await call('website/publications',{...pageData,company_id:co2},a)).status,403);
 assert.equal((await call('website/publications',pageData,a)).status,200);
 const [publication]=(await call('state',undefined,a)).data.website.publications;
 const lotUrl=base+'/lote/'+publication.id;
 assert.equal(lotUrl,savedLabels[0].url);
 const publicLot=await fetch(lotUrl);
 assert.equal(publicLot.status,200);
 const lotHtml=await publicLot.text();
 assert.match(lotHtml,/LOTE-01/);
 assert.match(lotHtml,/template-2\.css/);
 assert.match(lotHtml,/&lt;script&gt;teste/);
 assert.doesNotMatch(lotHtml,/A aguardar avaliação/);
 const qr=await fetch(lotUrl+'/qr.svg');
 assert.equal(qr.status,200);
 assert.match(qr.headers.get('content-disposition'),/attachment/);
 assert.match(await qr.text(),/<svg[^>]*viewBox=/);
 assert.equal((await fetch(base+'/website/template-2.css')).status,200);
 assert.equal((await call('website/publications',{...pageData,published:false},a)).status,200);
 assert.match(await (await fetch(lotUrl)).text(),/template-1\.css/);
 assert.equal((await fetch(lotUrl+'/qr.svg')).status,200);
 assert.equal((await call('website/publications',{...pageData,template_id:'template-3'},a)).status,409);
 assert.equal((await call('website/publications',pageData,a)).status,200);
 assert.match(await (await fetch(lotUrl)).text(),/template-2\.css/);
 const cover='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=';
 const customized={...pageData,content:{title:'Queijo da Quinta',cover,coverAlt:'Queijo',lotLabel:'Dados do lote',
  gallery:[{image:cover,alt:'Imagem da quinta'}],sections:[{label:'A quinta',title:'Visitar a quinta',text:'Visitas por marcação.'}],
  history:{title:'História da quinta',text:'História pública.',image:cover,highlights:[{title:'Fundação',text:'Origem familiar.'}]},
  recipes:[{title:'Tosta de queijo',category:'Entrada',ingredients:'Pão\nQueijo',preparation:'Cortar o pão\nTostar',image:cover}],
  stages:[{title:'Maturação',text:'Acompanhamento do produto.'}],contact:{email:'publico@example.test'},
 }};
 const preview=await call('website/preview',customized,a);
 assert.equal(preview.status,200);
 assert.equal((await call('website/preview',{...customized,template_id:'template-3'},a)).status,409);
 assert.match(preview.data.html,/História da quinta/);
 assert.doesNotMatch(await (await fetch(lotUrl)).text(),/História da quinta/);
 assert.equal((await call('website/publications',{...customized,content:{cover:'data:image/svg+xml;base64,AAAA'}},a)).status,400);
 assert.equal((await call('website/publications',customized,a)).status,200);
 const publishedHtml=await (await fetch(lotUrl)).text();
 assert.match(publishedHtml,/Queijo da Quinta/);
 assert.match(publishedHtml,/href="#secao-1">A quinta/);
 assert.match(publishedHtml,/alt="Imagem da quinta"/);
 assert.match(publishedHtml,/Dados do lote/);
 assert.match(publishedHtml,/href="#historia">História/);
 assert.match(publishedHtml,/href="#receitas">Receitas/);
 assert.match(publishedHtml,/<li>Queijo<\/li>/);
 assert.match(publishedHtml,/<li>Tostar<\/li>/);
 assert.match(publishedHtml,/data-recipe-download/);
 assert.match(publishedHtml,/publico@example\.test/);
 assert.equal((await fetch(base+'/website/recipe-pdf.js')).status,200);
 assert.equal((await fetch(base+'/website/jspdf.umd.min.js')).status,200);
 const editorPath='website/publications?batch='+batchId;
 assert.equal((await call(editorPath,undefined,v)).status,403);
 assert.equal((await call(editorPath,undefined,a)).data.content.cover,cover);
 const publicServer=createApp(db,{publicOnly:true,publicSiteOrigin:'https://lot.example.test'});
 await new Promise(resolve=>publicServer.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>publicServer.close(resolve)));
 const publicBase=`http://127.0.0.1:${publicServer.address().port}`;
 assert.equal((await fetch(publicBase+'/')).status,404);
 assert.equal((await fetch(publicBase+'/api/state')).status,404);
 assert.equal((await fetch(publicBase+'/api/login',{method:'POST'})).status,404);
 assert.equal((await fetch(publicBase+'/lote/'+publication.id)).status,200);
 assert.equal((await fetch(publicBase+'/lote/'+publication.id+'/qr.svg')).status,200);
 const transport=(await call('logistics/shipments',{...shipment,reference:'EXP-QR',direction:'inbound'},a)).data.id;
 const labelData={shipment_id:transport,quantity:'12.5',unit:'L'};
 assert.equal((await call('logistics/receipt-links',labelData,v)).status,403);
 assert.equal((await call('logistics/receipt-links',{...labelData,company_id:co2},auth)).status,404);
 assert.equal((await call('logistics/receipt-links',labelData,a)).status,200);
 assert.equal((await call('logistics/receipt-links',labelData,a)).status,409);
 const [receiptLink]=(await call('state',undefined,a)).data.logistics.receiptLinks;
 assert.deepEqual((await call('state',undefined,v)).data.logistics.receiptLinks,[]);
 const receiptUrl=publicBase+'/receber/'+receiptLink.code;
 assert.match(await (await fetch(receiptUrl)).text(),/ainda por expedir/);
 assert.equal((await call('logistics/events',{shipment_id:transport,revision:0,status:'dispatched',occurred_on:'2026-03-01'},a)).status,200);
 const receiptPage=await fetch(receiptUrl);
 assert.equal(receiptPage.headers.get('referrer-policy'),'same-origin');
 assert.match(await receiptPage.text(),/name="signature"/);
 const transportQr=await fetch(receiptUrl+'/qr.svg');
 assert.equal(transportQr.status,200);
 assert.match(await transportQr.text(),/<svg/);
 const receiptForm=new URLSearchParams({revision:'1',receiver:'Pessoa no destino',quantity:'12',signature:'[[[10,20],[30,40]]]'});
 const submitReceipt=(origin=publicBase)=>fetch(receiptUrl,{method:'POST',headers:{origin},body:receiptForm,redirect:'manual'});
 assert.equal((await submitReceipt('https://other.example.test')).status,403);
 assert.equal((await submitReceipt()).status,400);
 receiptForm.set('notes','Diferença conferida no destino.');
 assert.equal((await submitReceipt()).status,303);
 const partialReceipt=await (await fetch(receiptUrl)).text();
 assert.match(partialReceipt,/Comprovativo da receção/);
 assert.match(partialReceipt,/max="0\.5"/);
 assert.equal((await submitReceipt()).status,409);
 const partialEvents=(await call('state',undefined,a)).data.logistics.events.filter(item=>item.shipment_id===transport);
 assert.deepEqual(partialEvents.map(item=>item.status),['partially_received','dispatched']);
 assert.equal(partialEvents[0].remaining_quantity,'0.5');
 assert.equal((await call('logistics/events',{shipment_id:transport,revision:2,status:'delivered',occurred_on:'2026-03-01'},a)).status,409);
 const firstProof=receiptUrl+'/comprovativos/2';
 assert.match(await (await fetch(firstProof)).text(),/10,20 30,40/);
 assert.equal((await fetch(firstProof+'/comprovativo.pdf')).headers.get('content-type'),'application/pdf');
 assert.equal((await call('state',undefined,a)).data.stock,null);
 for(const action of ['authorize','enable']){
  assert.equal((await call('modules',{company_id:co1,module_id:'stocks',action,value:true},auth)).status,200);
 }
 const transportStock=async()=> (await call('state',undefined,a)).data.stock.find(item=>item.id===batchId)
  .movements.filter(move=>move.shipmentId===transport).map(move=>move.quantity);
 assert.deepEqual(await transportStock(),['12']);
 receiptForm.set('revision','2');
 receiptForm.set('quantity','0.501');
 assert.equal((await submitReceipt()).status,400);
 receiptForm.set('quantity','0.5');
 receiptForm.set('signature','[[[50,60],[70,80]]]');
 const finalAttempts=await Promise.all([submitReceipt(),submitReceipt()]);
 assert.ok(finalAttempts.some(result=>result.status===303));
 assert.ok(finalAttempts.every(result=>[200,303].includes(result.status)));
 assert.doesNotMatch(await (await fetch(receiptUrl)).text(),/name="signature"/);
 const receiptEvents=(await call('state',undefined,a)).data.logistics.events.filter(item=>item.shipment_id===transport);
 assert.deepEqual(receiptEvents.map(item=>item.status),['received','partially_received','dispatched']);
 assert.equal(receiptEvents[0].received_quantity,'0.5');
 assert.equal(receiptEvents[0].received_unit,'L');
 assert.deepEqual(await transportStock(),['12','0.5']);
 assert.match(await (await fetch(receiptUrl+'/comprovativos/3')).text(),/50,60 70,80/);
 assert.match(await (await fetch(firstProof)).text(),/10,20 30,40/);
 const finalPdf=await fetch(receiptUrl+'/comprovativos/3/comprovativo.pdf');
 assert.match(finalPdf.headers.get('content-disposition'),/comprovativo-EXP-QR-3\.pdf/);
 assert.equal((await finalPdf.text()).slice(0,5),'%PDF-');
 assert.equal((await call('production/batches',{...batch,code:'STOCK-LOTE',quantity:'0.3'},a)).status,200);
 const stockBatch=(await call('state',undefined,a)).data.stock.find(item=>item.code==='STOCK-LOTE');
 assert.equal(stockBatch.balance,'0.3');
 const stockShipment={...shipment,batch_id:stockBatch.id,reference:'STOCK-OUT'};
 assert.equal((await call('logistics/shipments',stockShipment,a)).status,400);
 const outbound=(await call('logistics/shipments',{...stockShipment,direction:'outbound',quantity:'0.1'},a)).data.id;
 const inbound=(await call('logistics/shipments',{...stockShipment,reference:'STOCK-IN',direction:'inbound',quantity:'0.2'},a)).data.id;
 const stockEvent={revision:0,status:'dispatched',occurred_on:'2026-03-01'};
 for(const shipment_id of [outbound,inbound]){
  assert.equal((await call('logistics/events',{...stockEvent,shipment_id},a)).status,200);
 }
 assert.equal((await call('state',undefined,v)).data.stock.find(item=>item.id===stockBatch.id).balance,'0.2');
 const arrived={...stockEvent,shipment_id:inbound,revision:1,status:'received',received_quantity:'0.15'};
 assert.equal((await call('logistics/events',arrived,a)).status,400);
 assert.equal((await call('logistics/events',{...arrived,notes:'Quantidade conferida no destino.'},a)).status,200);
 assert.equal((await call('logistics/events',{...arrived,revision:2,status:'delivered'},a)).status,200);
 const stockAfter=(await call('state',undefined,a)).data.stock;
 const checked=stockAfter.find(item=>item.id===stockBatch.id);
 assert.equal(checked.balance,'0.35');
 assert.equal(checked.movements.length,3);
 assert.equal(stockAfter.find(item=>item.id===batchId).unquantified[0].reference,'EXP-001');
 const packaging={batch_id:batchId,packaging:[{name:'saco',packages:'3',quantityPerPackage:'100',unit:'cL'}]};
 assert.equal((await call('production/packaging',packaging,v)).status,403);
 assert.equal((await call('production/packaging',{...packaging,company_id:co2},auth)).status,404);
 assert.equal((await call('production/packaging',packaging,a)).status,200);
 const packaged=(await call('state',undefined,a)).data.production.batches.find(item=>item.id===batchId);
 assert.match(packaged.presentation,/3 sacos de 100 cL/);
 assert.match(packaged.presentation,/9,5 L/);
 assert.equal((await call('production/packaging',{...packaging,packaging:[{...packaging.packaging[0],packages:'30'}]},a)).status,400);
 assert.equal((await call('production/batches',{...batch,code:'À-PEÇA',quantity:'15',unit:'unidade',
  packaging:[{name:'saco',quantityPerPackage:'250',unit:'g',sourceQuantity:'5',afterCut:{weight:'1.1',unit:'kg'}}]},a)).status,200);
 const pieces=(await call('state',undefined,a)).data.stock.find(item=>item.code==='À-PEÇA');
 assert.match(pieces.presentation,/4 sacos de 250 g/);
 assert.match(pieces.presentation,/100 g de produto cortado por embalar/);
 assert.match(pieces.presentation,/Disponível à peça: 10 unidade/);
 assert.equal(pieces.balance,'15');
 assert.equal((await call('state?company='+co2,undefined,auth)).data.stock,null);
 const sale={id:id(),batch_id:batchId,kind:'sale',occurred_on:'2026-03-01',title:'Venda por lote',amount:'1.234,56'};
 assert.equal((await call('management/entries',sale,a)).status,403);
 for(const action of ['authorize','enable']){
  assert.equal((await call('modules',{company_id:co1,module_id:'gestao',action,value:true},auth)).status,200);
  assert.equal((await call('modules',{company_id:co2,module_id:'gestao',action,value:true},auth)).status,200);
 }
 assert.equal((await call('management/entries',sale,v)).status,403);
 assert.equal((await call('state',undefined,v)).data.management,null);
 assert.equal((await call('management/entries',{...sale,company_id:co2},auth)).status,404);
 assert.equal((await call('management/entries',{...sale,amount:'1,001'},a)).status,400);
 assert.equal((await call('management/entries',sale,a)).status,200);
 assert.equal((await call('management/entries',sale,a)).status,200);
 assert.equal((await call('management/entries',{...sale,amount:'10'},a)).status,409);
 const cost={...sale,id:id(),kind:'cost',title:'Embalagens',amount:'40,25'};
 assert.equal((await call('management/entries',cost,a)).status,200);
 const movements=(await call('state',undefined,a)).data.management.entries;
 assert.equal(movements.length,2);
 assert.equal(movements.find(item=>item.id===sale.id).amount_cents,'123456');
 assert.equal(movements.find(item=>item.id===cost.id).amount_cents,'4025');
 assert.ok(movements.every(item=>item.business_id===businessId));
 assert.equal((await call('management/void',{id:cost.id,reason:'Lançamento duplicado'},a)).status,200);
 const voided=(await call('state',undefined,a)).data.management.entries.find(item=>item.id===cost.id);
 assert.ok(voided.voided_at);
 assert.equal(voided.void_reason,'Lançamento duplicado');
 assert.deepEqual((await call('state?company='+co2,undefined,auth)).data.management.entries,[]);
 assert.equal((await call('state',undefined,a)).data.statistics,false);
 for(const action of ['authorize','enable']){
  assert.equal((await call('modules',{company_id:co1,module_id:'estatisticas',action,value:true},auth)).status,200);
 }
 const reportState=(await call('state',undefined,a)).data;
 assert.equal(reportState.statistics,true);
 assert.ok(reportState.production.batches.some(item=>item.id===batchId));
 assert.ok(reportState.stock.some(item=>item.id===batchId));
 assert.ok(reportState.logistics.events.length>0);
 assert.ok(reportState.management.entries.length>0);
 const reportViewer=(await call('state',undefined,v)).data;
 assert.equal(reportViewer.statistics,true);
 assert.equal(reportViewer.management,null);
 assert.equal((await call('state?company='+co2,undefined,auth)).data.statistics,false);
 const measurements=[
  {id:id(),name:'Temperatura',type:'number',required:true,unit:'°C',mode:'measurement'},
  {id:id(),name:'Produção na etapa',type:'number',required:false,unit:'L',mode:'production'},
  {id:id(),name:'Resultado visual',type:'choice',required:false,options:['Aprovado','Rever']},
 ];
 const phase={id:id(),name:'Preparação',fields:measurements};
 const configuration={product_id:savedProduct.id,version:'',stages:[phase]};
 assert.equal((await call('production/configuration',configuration,v)).status,403);
 assert.equal((await call('production/configuration',{...configuration,company_id:co2},auth)).status,404);
 assert.equal((await call('production/configuration',configuration,a)).status,200);
 const configured=(await call('state',undefined,a)).data.production.products.find(item=>item.id===savedProduct.id).configuration;
 const productionRecord={batch_id:batchId,stage_id:phase.id,version:configured.version,occurred_on:'2026-03-01',
  values:{[measurements[0].id]:'12,5',[measurements[1].id]:'3',[measurements[2].id]:'Aprovado'}};
 assert.equal((await call('production/entries',productionRecord,v)).status,403);
 assert.equal((await call('production/entries',{...productionRecord,values:{}},a)).status,400);
 assert.equal((await call('production/entries',{...productionRecord,values:{...productionRecord.values,[measurements[2].id]:'Inválido'}},a)).status,400);
 assert.equal((await call('production/entries',{...productionRecord,company_id:co2},auth)).status,404);
 assert.equal((await call('production/entries',productionRecord,a)).status,200);
 assert.equal((await call('production/entries',{...productionRecord,occurred_on:'2026-03-02',values:{[measurements[0].id]:'15.5',[measurements[1].id]:'2'}},a)).status,200);
 assert.equal((await call('production/configuration',{...configuration,version:configured.version,stages:[]},a)).status,409);
 assert.equal((await call('production/configuration',{...configuration,version:configured.version,stages:[{...phase,name:'Preparação inicial'}]},a)).status,200);
 assert.equal((await call('production/entries',productionRecord,a)).status,409);
 const stageState=(await call('state',undefined,v)).data;
 assert.equal(stageState.traceability,true);
 assert.equal(stageState.statistics,true);
 assert.equal(stageState.production.entries.length,2);
 assert.equal(stageState.production.entries[1].stage_name,'Preparação');
 assert.equal(stageState.production.entries[1].values[0].value,'12.5');
 const chainPath='blockchain?batch='+batchId;
 assert.equal((await call(chainPath,undefined,a)).status,403);
 for(const action of ['authorize','enable']){
  assert.equal((await call('modules',{company_id:co1,module_id:'blockchain',action,value:true},auth)).status,200);
  assert.equal((await call('modules',{company_id:co2,module_id:'blockchain',action,value:true},auth)).status,200);
 }
 assert.equal((await call(chainPath,undefined)).status,401);
 assert.equal((await call(chainPath+'&company='+co2,undefined,auth)).status,404);
 const chain=await call(chainPath,undefined,a);
 assert.equal(chain.status,200);
 assert.equal(chain.data.valid,true);
 assert.deepEqual(new Set(chain.data.events.map(entry=>entry.source)),new Set(['production','quality','logistics']));
 assert.equal(chain.data.events[0].seq,chain.data.total);
 assert.equal(chain.data.events[0].hash,chain.data.hash);
 assert.ok(chain.data.events.some(entry=>entry.payload.quantidade_recebida==='12'));
 assert.ok(chain.data.events.some(entry=>entry.operation==='Etapa de produção registada'&&entry.payload.campos.some(field=>field.name==='Temperatura'&&field.value==='12.5')));
 for(const [index,entry] of chain.data.events.slice(0,-1).entries()){
  assert.equal(entry.previous_hash,chain.data.events[index+1].hash);
 }
 const checkAgain=await call(chainPath,undefined,a);
 assert.equal(checkAgain.data.hash,chain.data.hash);
 assert.equal(checkAgain.data.total,chain.data.total);
 await db.run("UPDATE blockchain_events SET hash='invalid-test-value' WHERE company_id=? AND batch_id=? AND seq=?",[co1,batchId,1]);
 const broken=await call(chainPath,undefined,a);
 assert.equal(broken.data.valid,false);
 assert.equal(broken.data.brokenAt,1);
 assert.equal((await call('modules',{company_id:co1,module_id:'producao',action:'authorize',value:false},auth)).status,200);result=await call('state',undefined,a);assert.equal(result.data.modules.find(m=>m.id==='producao').enabled,false);
 assert.equal(result.data.production,null);
 assert.equal((await call('production/products',product,a)).status,403);
 const recoveryUser=(await call('state',undefined,a)).data.users.find(item=>item.email==='v@example.test');
 const recovery=await call('recovery/link',{user_id:recoveryUser.id},a);
 assert.equal(recovery.status,200);
 const resetUrl=new URL(recovery.data.link);
 assert.equal(resetUrl.pathname,'/redefinir-palavra-passe');
 assert.equal((await fetch(resetUrl)).status,200);
 const reset={token:resetUrl.hash.slice(1),password:'new-test-password'};
 assert.equal((await call('recovery/reset',reset)).status,200);
 assert.equal((await call('state',undefined,v)).status,401);
 assert.equal((await call('recovery/reset',reset)).status,400);
 assert.equal((await call('login',{email:'v@example.test',password:reset.password})).status,200);
 assert.equal((await call('companies',{id:co1,name:'Quinta A',tax_id:'',email:'',active:false},auth)).status,200);assert.equal((await call('state',undefined,a)).status,401);assert.equal((await call('logout',{},auth)).status,200);assert.equal((await call('state',undefined,auth)).status,401);
 const homepage=await fetch(base);assert.equal(homepage.status,200);assert.match(await homepage.text(),/Azotrace/);
});
