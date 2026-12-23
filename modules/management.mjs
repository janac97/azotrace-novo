export function parseEuroCents(raw){
 if(typeof raw!=='string')return null;
 const value=raw.trim();
 const amount=value.includes(',')?value.replace(/^(\d{1,3}(?:[.\s]\d{3})+)(?=,)/,part=>part.replace(/[.\s]/g,'')):value;
 const match=/^(\d{1,10})(?:[,.](\d{1,2}))?$/.exec(amount);
 if(!match)return null;
 const cents=BigInt(match[1])*100n+BigInt((match[2]||'').padEnd(2,'0'));
 return cents>0n?cents.toString():null;
}

export async function readManagement(db,companyId){
 const lots=await db.all(`SELECT b.id,b.code,b.product_id,p.name AS product,p.business_id
  FROM production_batches b JOIN production_products p ON p.company_id=b.company_id AND p.id=b.product_id
  WHERE b.company_id=? ORDER BY b.produced_on DESC,b.code`,[companyId]);
 const entries=await db.all(`SELECT id,batch_id,business_id,kind,title,occurred_on,amount_cents,notes,created_by,voided_at,void_reason
  FROM management_entries WHERE company_id=? ORDER BY occurred_on DESC,created_at DESC,id`,[companyId]);
 return {lots,entries:entries.map(entry=>({...entry,amount_cents:String(entry.amount_cents)}))};
}
