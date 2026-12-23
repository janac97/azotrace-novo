import {createHash} from 'node:crypto';

const startHash='0'.repeat(64);
const digest=(entry,sequence,previous)=>createHash('sha256').update(JSON.stringify([
 1,entry.company_id,entry.batch_id,String(sequence),String(entry.queue_id),entry.source,entry.entity_id,entry.operation,entry.recorded_at,entry.payload,previous,
])).digest('hex');

export async function installBlockchain(db){
 const pg=db.kind==='postgresql';
 await db.run(`CREATE TABLE IF NOT EXISTS blockchain_queue (
  queue_id ${pg?'BIGSERIAL PRIMARY KEY':'INTEGER PRIMARY KEY AUTOINCREMENT'}, company_id TEXT NOT NULL, batch_id TEXT NOT NULL,
  source TEXT NOT NULL, entity_id TEXT NOT NULL, operation TEXT NOT NULL, recorded_at TEXT NOT NULL, payload TEXT NOT NULL)`);
 await db.run(`CREATE TABLE IF NOT EXISTS blockchain_events (
  queue_id BIGINT PRIMARY KEY REFERENCES blockchain_queue(queue_id), company_id TEXT NOT NULL, batch_id TEXT NOT NULL,
  seq INTEGER NOT NULL, previous_hash TEXT NOT NULL, hash TEXT NOT NULL, UNIQUE(company_id,batch_id,seq))`);
 await db.run('CREATE INDEX IF NOT EXISTS blockchain_queue_lot_idx ON blockchain_queue(company_id,batch_id,queue_id)');
 await db.run("CREATE UNIQUE INDEX IF NOT EXISTS blockchain_seed_once_idx ON blockchain_queue(company_id,batch_id,source,entity_id) WHERE operation='Registo inicial'");
 if(await db.get("SELECT name FROM app_migrations WHERE name='blockchain_v1'"))return;

 const recorded=pg?`to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`:"strftime('%Y-%m-%dT%H:%M:%fZ','now')";
 const json=fields=>(pg?'CAST(json_build_object(':'json_object(')+Object.entries(fields).map(([label,value])=>`'${label}',${value}`).join(',')+(pg?') AS TEXT)':')');
 const batchFields={codigo:'NEW.code',data:'NEW.produced_on',quantidade:'NEW.quantity',unidade:'NEW.unit',apresentacao:'NEW.packaging'};
 const qualityFields={designacao:'NEW.title',tipo:'NEW.kind',data:'NEW.checked_on',resultado:'NEW.outcome',observacoes:'NEW.notes'};
 const receiptQuantity=column=>pg?`CAST(${column} AS JSON)->>'quantity'`:`json_extract(${column},'$.quantity')`;
 const logisticsFields={referencia:'s.reference',estado:'NEW.status',data:'NEW.occurred_on',quantidade_recebida:receiptQuantity('NEW.receipt_data')};
 const target='blockchain_queue (company_id,batch_id,source,entity_id,operation,recorded_at,payload)';
 const enqueue=(source,operation,fields,batch='NEW.batch_id',tail='')=>
  `INSERT INTO ${target} SELECT NEW.company_id,${batch},'${source}',NEW.id,'${operation}',${recorded},${json(fields)} ${tail}`;
 const tracked=[
  ['lot_add','production_batches','INSERT',enqueue('production','Lote criado',batchFields,'NEW.id')],
  ['lot_pack','production_batches','UPDATE OF packaging',enqueue('production','Apresentação atualizada',batchFields,'NEW.id','WHERE OLD.packaging<>NEW.packaging')],
  ['quality_add','quality_checks','INSERT',enqueue('quality','Controlo ou análise registado',qualityFields,'NEW.batch_id','WHERE NEW.batch_id IS NOT NULL')],
  ['quality_update','quality_checks','UPDATE',enqueue('quality','Registo de qualidade atualizado',qualityFields,'NEW.batch_id','WHERE NEW.batch_id IS NOT NULL')],
  ['quality_detach','quality_checks','UPDATE OF batch_id',enqueue('quality','Registo de qualidade retirado do lote',qualityFields,'OLD.batch_id','WHERE OLD.batch_id IS NOT NULL AND COALESCE(NEW.batch_id,\'\')<>OLD.batch_id')],
  ['shipment_add','logistics_shipments','INSERT',enqueue('logistics','Expedição criada',{referencia:'NEW.reference',origem:'NEW.origin',destino:'NEW.destination',movimento:'NEW.stock_data'},'NEW.batch_id','WHERE NEW.batch_id IS NOT NULL')],
  ['shipment_event','logistics_events','INSERT',enqueue('logistics','Movimentação registada',logisticsFields,'s.batch_id','FROM logistics_shipments s WHERE s.company_id=NEW.company_id AND s.id=NEW.shipment_id AND s.batch_id IS NOT NULL')],
 ];
 for(const [name,table,when,statement] of tracked){
  if(pg){
   await db.run(`CREATE OR REPLACE FUNCTION azt_chain_${name}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN ${statement}; RETURN NEW; END; $$`);
   await db.run(`CREATE OR REPLACE TRIGGER azt_chain_${name} AFTER ${when} ON ${table} FOR EACH ROW EXECUTE FUNCTION azt_chain_${name}()`);
  }else{
   await db.run(`CREATE TRIGGER IF NOT EXISTS azt_chain_${name} AFTER ${when} ON ${table} FOR EACH ROW BEGIN ${statement}; END`);
  }
 }

 const seed=(source,table,alias,entity,batch,fields,filter='')=>db.run(`INSERT INTO ${target}
  SELECT ${alias}.company_id,${batch},'${source}',${entity},'Registo inicial',${recorded},${json(fields)}
  FROM ${table} WHERE ${batch} IS NOT NULL ${filter}
  AND NOT EXISTS (SELECT 1 FROM blockchain_queue q WHERE q.source='${source}' AND q.company_id=${alias}.company_id AND q.batch_id=${batch} AND q.entity_id=${entity})
  ON CONFLICT DO NOTHING`);
 await seed('production','production_batches b','b','b.id','b.id',
  {codigo:'b.code',data:'b.produced_on',quantidade:'b.quantity',unidade:'b.unit',apresentacao:'b.packaging'});
 await seed('quality','quality_checks k','k','k.id','k.batch_id',
  {designacao:'k.title',tipo:'k.kind',data:'k.checked_on',resultado:'k.outcome',observacoes:'k.notes'});
 await seed('logistics','logistics_shipments s','s','s.id','s.batch_id',
  {referencia:'s.reference',origem:'s.origin',destino:'s.destination',movimento:'s.stock_data'});
 await seed('logistics','logistics_events e JOIN logistics_shipments s ON s.company_id=e.company_id AND s.id=e.shipment_id','e','e.id','s.batch_id',
  {referencia:'s.reference',estado:'e.status',data:'e.occurred_on',quantidade_recebida:receiptQuantity('e.receipt_data')});
 await db.run("INSERT INTO app_migrations (name) VALUES ('blockchain_v1') ON CONFLICT(name) DO NOTHING");
}

export async function readBlockchain(db,companyId,batchId,offset=0){
 for(let attempt=0;attempt<5;attempt++){
  const rows=await db.all(`SELECT e.seq,e.previous_hash,e.hash,e.queue_id,e.company_id,e.batch_id,
   q.source,q.entity_id,q.operation,q.recorded_at,q.payload,q.company_id AS source_company,q.batch_id AS source_batch
   FROM blockchain_events e LEFT JOIN blockchain_queue q ON q.queue_id=e.queue_id
   WHERE e.company_id=? AND e.batch_id=? ORDER BY e.seq`,[companyId,batchId]);
  let previous=startHash;
  for(const [index,row] of rows.entries()){
   if(row.source_company!==companyId||row.source_batch!==batchId||row.seq!==index+1||row.previous_hash!==previous||row.hash!==digest(row,index+1,previous)){
    return {valid:false,brokenAt:index+1,total:rows.length,events:[],hasMore:false};
   }
   previous=row.hash;
  }
  const pending=await db.all(`SELECT q.* FROM blockchain_queue q
   WHERE q.company_id=? AND q.batch_id=? AND NOT EXISTS (SELECT 1 FROM blockchain_events e WHERE e.queue_id=q.queue_id)
   ORDER BY q.queue_id`,[companyId,batchId]);
  let conflict=false;
  for(const entry of pending){
   const sequence=rows.length+1;
   const hash=digest(entry,sequence,previous);
   const changed=await db.run(`INSERT INTO blockchain_events (queue_id,company_id,batch_id,seq,previous_hash,hash)
    VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING`,[entry.queue_id,companyId,batchId,sequence,previous,hash]);
   if(!(changed.changes??changed.rowCount)){conflict=true;break;}
   rows.push({...entry,seq:sequence,previous_hash:previous,hash});
   previous=hash;
  }
  if(conflict)continue;
  return {valid:true,brokenAt:null,total:rows.length,hash:rows.length?previous:null,
   events:rows.slice().reverse().slice(offset,offset+30).map(row=>({seq:row.seq,source:row.source,operation:row.operation,
    recorded_at:row.recorded_at,payload:JSON.parse(row.payload),hash:row.hash,previous_hash:row.previous_hash})),
   hasMore:offset+30<rows.length};
 }
 return null;
}

export async function sealPendingBlockchain(db){
 const lots=await db.all(`SELECT DISTINCT q.company_id,q.batch_id FROM blockchain_queue q
  JOIN company_modules m ON m.company_id=q.company_id AND m.module_id='blockchain' AND m.authorized=1 AND m.enabled=1
  JOIN companies c ON c.id=q.company_id AND c.active=1
  WHERE NOT EXISTS (SELECT 1 FROM blockchain_events e WHERE e.queue_id=q.queue_id)
  ORDER BY q.company_id,q.batch_id LIMIT 10`);
 for(const lot of lots)await readBlockchain(db,lot.company_id,lot.batch_id);
}

export async function installProductionJournal(db){
 if(await db.get("SELECT name FROM app_migrations WHERE name='production_stage_chain_v1'"))return;
 const pg=db.kind==='postgresql';
 const values=pg?
  "CAST(json_build_object('etapa',NEW.stage_name,'data',NEW.occurred_on,'campos',CAST(NEW.field_values AS JSON),'observacoes',NEW.notes,'registado_por',NEW.actor) AS TEXT)":
  "json_object('etapa',NEW.stage_name,'data',NEW.occurred_on,'campos',json(NEW.field_values),'observacoes',NEW.notes,'registado_por',NEW.actor)";
 const statement=`INSERT INTO blockchain_queue (company_id,batch_id,source,entity_id,operation,recorded_at,payload)
  VALUES (NEW.company_id,NEW.batch_id,'production',NEW.id,'Etapa de produção registada',NEW.created_at,${values})`;
 if(pg){
  await db.run(`CREATE OR REPLACE FUNCTION azt_chain_production_entry() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN ${statement}; RETURN NEW; END; $$`);
  await db.run('CREATE OR REPLACE TRIGGER azt_chain_production_entry AFTER INSERT ON production_entries FOR EACH ROW EXECUTE FUNCTION azt_chain_production_entry()');
 }else{
  await db.run(`CREATE TRIGGER IF NOT EXISTS azt_chain_production_entry AFTER INSERT ON production_entries FOR EACH ROW BEGIN ${statement}; END`);
 }
 await db.run("INSERT INTO app_migrations (name) VALUES ('production_stage_chain_v1') ON CONFLICT(name) DO NOTHING");
}
