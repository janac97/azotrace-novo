import {packagingSummary} from '../public/packaging.mjs';

export const stockDirections={outbound:'Saída',inbound:'Entrada'};
const precision=30;
const decimalPattern=/^\d+(?:\.\d{1,30})?$/;

function scaled(value){
 const [whole,fraction='']=value.split('.');
 return BigInt(whole+fraction.padEnd(precision,'0'));
}

function quantity(value){
 const digits=(value<0n?-value:value).toString().padStart(precision+1,'0');
 const fraction=digits.slice(-precision).replace(/0+$/,'');
 return (value<0n?'-':'')+digits.slice(0,-precision)+(fraction?'.'+fraction:'');
}

export async function readStock(db,companyId){
 const batches=await db.all(`SELECT b.id,b.code,b.product_id,b.quantity,b.unit,b.produced_on,b.packaging,p.name AS product,p.business_id
  FROM production_batches b JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
  WHERE b.company_id=? ORDER BY b.produced_on DESC,b.code`,[companyId]);
 const byBatch=new Map(batches.map(batch=>[batch.id,{...batch,movements:[
  {date:batch.produced_on,source:'Produção',reference:batch.code,quantity:batch.quantity,direction:'inbound'},
 ],unquantified:[]}]));
 const rows=await db.all(`SELECT s.id,s.batch_id,s.reference,s.stock_data,r.quantity AS label_quantity,r.unit AS label_unit,
  e.status,e.occurred_on,e.receipt_data
  FROM logistics_shipments s JOIN logistics_events e ON e.company_id=s.company_id AND e.shipment_id=s.id
  LEFT JOIN logistics_receipt_links r ON r.company_id=s.company_id AND r.shipment_id=s.id
  WHERE s.company_id=? AND s.batch_id IS NOT NULL AND e.status IN ('dispatched','received','delivered')
  ORDER BY s.id,e.revision`,[companyId]);
 const counted=new Set();
 for(const row of rows){
  const batch=byBatch.get(row.batch_id);
  if(!batch||counted.has(row.id))continue;
  const movement=JSON.parse(row.stock_data);
  const direction=movement.direction||'outbound';
  if(direction==='outbound'?row.status!=='dispatched':row.status==='dispatched')continue;
  const receipt=direction==='inbound'?JSON.parse(row.receipt_data):{};
  if(!receipt.remaining||receipt.remaining==='0')counted.add(row.id);
  const amount=receipt.quantity||movement.quantity||row.label_quantity;
  const unit=receipt.unit||movement.unit||row.label_unit;
  if(!amount||!decimalPattern.test(amount)||!unit||unit.toLowerCase()!==batch.unit.toLowerCase()){
   batch.unquantified.push({reference:row.reference,shipmentId:row.id,date:row.occurred_on});
   continue;
  }
  batch.movements.push({date:row.occurred_on,source:'Logística',reference:row.reference,shipmentId:row.id,quantity:amount,direction});
 }
 return batches.map(({id})=>{
  const batch=byBatch.get(id);
  let stock=0n;
  for(const entry of batch.movements){
   stock+=(entry.direction==='inbound'?1n:-1n)*scaled(entry.quantity);
  }
  batch.movements.sort((a,b)=>a.date.localeCompare(b.date)||a.source.localeCompare(b.source)||a.reference.localeCompare(b.reference));
  const {packaging,...result}=batch;
  return {...result,balance:quantity(stock),presentation:packagingSummary(batch.quantity,batch.unit,JSON.parse(packaging))};
 });
}
