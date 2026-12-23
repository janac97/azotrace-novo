import {mkdirSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {installBlockchain,installProductionJournal} from './modules/blockchain.mjs';
import {annualValidity} from './modules/checkout.mjs';
const schema = [
 `CREATE TABLE IF NOT EXISTS checkout_orders (
  id TEXT PRIMARY KEY, plan TEXT NOT NULL, company_name TEXT NOT NULL,
  email TEXT NOT NULL, subtotal INTEGER NOT NULL, total INTEGER NOT NULL,
  stripe_session_id TEXT UNIQUE, paid_at TEXT, expires_at TEXT,
  email_sent_at TEXT, consumed_at TEXT, created_at TEXT NOT NULL
 )`,
 `CREATE TABLE IF NOT EXISTS app_migrations (name TEXT PRIMARY KEY)`,
 `CREATE TABLE IF NOT EXISTS checkout_prices (
  id TEXT PRIMARY KEY, version INTEGER NOT NULL, base INTEGER NOT NULL, essential INTEGER NOT NULL, pro INTEGER NOT NULL
 )`,
 `CREATE TABLE IF NOT EXISTS billing_operations (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES checkout_orders(id), kind TEXT NOT NULL,
  status TEXT NOT NULL, from_plan TEXT NOT NULL, to_plan TEXT NOT NULL, from_until TEXT NOT NULL,
  to_until TEXT NOT NULL, to_start TEXT NOT NULL, gross INTEGER NOT NULL, payable INTEGER NOT NULL,
  credit_delta INTEGER NOT NULL, revision INTEGER NOT NULL, stripe_session_id TEXT UNIQUE,
  checkout_url TEXT, email TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL, applied_at TEXT
 )`,
 `CREATE UNIQUE INDEX IF NOT EXISTS billing_one_pending ON billing_operations(order_id)
  WHERE status IN ('creating','pending')`,
 `CREATE INDEX IF NOT EXISTS billing_operations_order_idx ON billing_operations(order_id,created_at)`,
 `CREATE TABLE IF NOT EXISTS billing_invoice_links (
  transaction_id TEXT PRIMARY KEY, reference TEXT NOT NULL, state TEXT NOT NULL,
  provider_reference TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
 )`,
 `CREATE TABLE IF NOT EXISTS renewal_notices (
  order_id TEXT NOT NULL REFERENCES checkout_orders(id), validity TEXT NOT NULL, days INTEGER NOT NULL,
  sent_at TEXT NOT NULL, PRIMARY KEY(order_id,validity,days)
 )`,
 `CREATE TABLE IF NOT EXISTS platform_settings (
  id TEXT PRIMARY KEY, version INTEGER NOT NULL, site_name TEXT NOT NULL, description TEXT NOT NULL, contact_email TEXT NOT NULL
 )`,
 `CREATE TABLE IF NOT EXISTS companies (id TEXT PRIMARY KEY, name TEXT NOT NULL, tax_id TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS businesses (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), name TEXT NOT NULL, activity TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, company_id TEXT REFERENCES companies(id), name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL, permissions TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS company_modules (company_id TEXT NOT NULL REFERENCES companies(id), module_id TEXT NOT NULL, authorized INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(company_id,module_id))`,
 `CREATE TABLE IF NOT EXISTS company_profiles (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL, permissions TEXT NOT NULL, version INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(company_id,name))`,
 `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS session_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id), idle_minutes INTEGER NOT NULL CHECK(idle_minutes IN (5,10,15,30,60))
 )`,
 `CREATE TABLE IF NOT EXISTS mfa_enrollments (
  user_id TEXT PRIMARY KEY REFERENCES users(id), secret TEXT NOT NULL, expires_at TEXT NOT NULL
 )`,
 `CREATE TABLE IF NOT EXISTS mfa_factors (
  user_id TEXT PRIMARY KEY REFERENCES users(id), id TEXT NOT NULL UNIQUE, secret TEXT NOT NULL,
  last_step BIGINT NOT NULL, created_at TEXT NOT NULL
 )`,
 `CREATE TABLE IF NOT EXISTS mfa_recovery (
  factor_id TEXT NOT NULL REFERENCES mfa_factors(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL, PRIMARY KEY(factor_id,code_hash)
 )`,
 `CREATE TABLE IF NOT EXISTS mfa_assisted_recovery (
  factor_id TEXT PRIMARY KEY REFERENCES mfa_factors(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL, expires_at TEXT NOT NULL
 )`,
 `CREATE TABLE IF NOT EXISTS support_tickets (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id),
  subject TEXT NOT NULL, priority TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS support_messages (id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES support_tickets(id),
  actor TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS support_ticket_company_idx ON support_tickets(company_id,updated_at)`,
 `CREATE INDEX IF NOT EXISTS support_message_ticket_idx ON support_messages(ticket_id,created_at)`,
 `CREATE TABLE IF NOT EXISTS password_recovery (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), email TEXT NOT NULL, password_hash TEXT NOT NULL, expires_at TEXT NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, company_id TEXT REFERENCES companies(id), actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL, created_at TEXT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS audit_company_idx ON audit(company_id,created_at)`,
 `CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)`,
 `CREATE TABLE IF NOT EXISTS production_products (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), name TEXT NOT NULL, production_type TEXT NOT NULL, dop INTEGER NOT NULL CHECK (dop IN (0,1)), UNIQUE(company_id,id))`,
 `CREATE TABLE IF NOT EXISTS production_batches (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, product_id TEXT NOT NULL, code TEXT NOT NULL, produced_on TEXT NOT NULL, quantity TEXT NOT NULL, unit TEXT NOT NULL, UNIQUE(company_id,code), FOREIGN KEY(company_id,product_id) REFERENCES production_products(company_id,id))`,
 `CREATE UNIQUE INDEX IF NOT EXISTS production_batches_company_id_idx ON production_batches(company_id,id)`,
 `CREATE TABLE IF NOT EXISTS production_entries (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, batch_id TEXT NOT NULL, stage_id TEXT NOT NULL, stage_name TEXT NOT NULL, occurred_on TEXT NOT NULL, field_values TEXT NOT NULL, notes TEXT NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL, FOREIGN KEY(company_id,batch_id) REFERENCES production_batches(company_id,id))`,
 `CREATE INDEX IF NOT EXISTS production_entries_lot_idx ON production_entries(company_id,batch_id,occurred_on)`,
 `CREATE TABLE IF NOT EXISTS quality_checks (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), batch_id TEXT, title TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('control','analysis')), checked_on TEXT NOT NULL, outcome TEXT NOT NULL CHECK (outcome IN ('conforming','nonconforming','pending')), notes TEXT NOT NULL, created_at TEXT NOT NULL, FOREIGN KEY(company_id,batch_id) REFERENCES production_batches(company_id,id))`,
 `CREATE INDEX IF NOT EXISTS quality_checks_company_date_idx ON quality_checks(company_id,checked_on)`,
 `CREATE TABLE IF NOT EXISTS website_publications (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, batch_id TEXT NOT NULL, template_id TEXT NOT NULL CHECK(template_id IN ('template-1','template-2','template-3')), description TEXT NOT NULL, published INTEGER NOT NULL CHECK(published IN (0,1)), updated_at TEXT NOT NULL, UNIQUE(company_id,batch_id), FOREIGN KEY(company_id,batch_id) REFERENCES production_batches(company_id,id))`,
 `CREATE TABLE IF NOT EXISTS website_qr_labels (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, batch_id TEXT NOT NULL, format TEXT NOT NULL CHECK(format IN ('product','small','box','a4')), url TEXT NOT NULL, saved_at TEXT NOT NULL, UNIQUE(company_id,batch_id,format), FOREIGN KEY(company_id,batch_id) REFERENCES production_batches(company_id,id))`,
 `CREATE TABLE IF NOT EXISTS qr_public_lots (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, batch_id TEXT NOT NULL, UNIQUE(company_id,batch_id), FOREIGN KEY(company_id,batch_id) REFERENCES production_batches(company_id,id))`,
 `CREATE TABLE IF NOT EXISTS logistics_shipments (id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), batch_id TEXT, reference TEXT NOT NULL, origin TEXT NOT NULL, destination TEXT NOT NULL, carrier TEXT NOT NULL, tracking TEXT NOT NULL, notes TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(company_id,id), UNIQUE(company_id,reference), FOREIGN KEY(company_id,batch_id) REFERENCES production_batches(company_id,id))`,
 `CREATE TABLE IF NOT EXISTS logistics_events (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, shipment_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0), status TEXT NOT NULL CHECK(status IN ('dispatched','in_transit','received','delivered','cancelled')), occurred_on TEXT NOT NULL, notes TEXT NOT NULL, actor TEXT NOT NULL, UNIQUE(company_id,shipment_id,revision), FOREIGN KEY(company_id,shipment_id) REFERENCES logistics_shipments(company_id,id))`,
 `CREATE TABLE IF NOT EXISTS logistics_receipt_links (code TEXT PRIMARY KEY, company_id TEXT NOT NULL, shipment_id TEXT NOT NULL, quantity TEXT NOT NULL, unit TEXT NOT NULL, UNIQUE(company_id,shipment_id), FOREIGN KEY(company_id,shipment_id) REFERENCES logistics_shipments(company_id,id))`,
 `CREATE TABLE IF NOT EXISTS management_entries (id TEXT PRIMARY KEY, company_id TEXT NOT NULL, batch_id TEXT NOT NULL, business_id TEXT NOT NULL REFERENCES businesses(id), kind TEXT NOT NULL CHECK(kind IN ('cost','sale')), title TEXT NOT NULL, occurred_on TEXT NOT NULL, amount_cents BIGINT NOT NULL CHECK(amount_cents>0), notes TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL, voided_at TEXT, void_reason TEXT NOT NULL DEFAULT '', FOREIGN KEY(company_id,batch_id) REFERENCES production_batches(company_id,id))`,
 `CREATE INDEX IF NOT EXISTS management_entries_company_date_idx ON management_entries(company_id,occurred_on)`,
];
export async function openDB({databaseUrl=process.env.DATABASE_URL,localPath=process.env.LOCAL_DB||'.local-data/azotrace.sqlite',production=process.env.NODE_ENV==='production'}={}){
 let db;
 if(databaseUrl){const {Pool}=await import('pg'); const pool=new Pool({connectionString:databaseUrl});
 const query=async(sql,args=[])=>{let i=0;return pool.query(sql.replace(/\?/g,()=>`$${++i}`),args)};
 db={kind:'postgresql',all:async(s,a)=>(await query(s,a)).rows,get:async(s,a)=>(await query(s,a)).rows[0],run:query,close:()=>pool.end()};
 db.claimAndRun=async([claim,args],steps)=>{
  const client=await pool.connect();
  const run=(sql,values)=>{let i=0;return client.query(sql.replace(/\?/g,()=>`$${++i}`),values);};
  try{
   await client.query('BEGIN');
   const claimed=(await run(claim,args)).rowCount===1;
   if(claimed)for(const [sql,values] of steps)await run(sql,values);
   await client.query('COMMIT');
   return claimed;
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
 };
 }else{if(production)throw Error('DATABASE_URL é obrigatória em produção.'); const {DatabaseSync}=await import('node:sqlite'); if(localPath!==':memory:')mkdirSync(dirname(resolve(localPath)),{recursive:true}); const conn=new DatabaseSync(localPath); conn.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
 db={kind:'sqlite-local',all:async(s,a=[])=>conn.prepare(s).all(...a),get:async(s,a=[])=>conn.prepare(s).get(...a),run:async(s,a=[])=>conn.prepare(s).run(...a),close:async()=>conn.close()};
 db.claimAndRun=([claim,args],steps)=>{
  conn.exec('BEGIN IMMEDIATE');
  try{
   const claimed=conn.prepare(claim).run(...args).changes===1;
   if(claimed)for(const [sql,values] of steps)conn.prepare(sql).run(...values);
   conn.exec('COMMIT');
   return claimed;
  }catch(error){conn.exec('ROLLBACK');throw error;}
 };
 }
 for(const sql of schema)await db.run(sql);
 if(db.kind==='postgresql'){
  await db.run('ALTER TABLE checkout_orders ADD COLUMN IF NOT EXISTS company_id TEXT REFERENCES companies(id)');
 }else if(!(await db.all('PRAGMA table_info(checkout_orders)')).some(column=>column.name==='company_id')){
  await db.run('ALTER TABLE checkout_orders ADD COLUMN company_id TEXT REFERENCES companies(id)');
 }
 await db.run('CREATE INDEX IF NOT EXISTS checkout_orders_company_idx ON checkout_orders(company_id,created_at)');
 if(!await db.get("SELECT name FROM app_migrations WHERE name='checkout_company_link'")){
  const activationCompany=`FROM users u JOIN companies c ON c.id=u.company_id
   WHERE u.email=checkout_orders.email AND u.role='admin' AND u.created_at=checkout_orders.consumed_at
    AND c.created_at=checkout_orders.consumed_at
    AND EXISTS (SELECT 1 FROM audit a WHERE a.company_id=c.id AND a.created_at=checkout_orders.consumed_at
     AND a.action='Conta ativada através do Stripe')`;
  await db.run(`UPDATE checkout_orders SET company_id=(SELECT c.id ${activationCompany})
   WHERE company_id IS NULL AND consumed_at IS NOT NULL AND (SELECT COUNT(*) ${activationCompany})=1`);
  await db.run("INSERT INTO app_migrations (name) VALUES ('checkout_company_link') ON CONFLICT(name) DO NOTHING");
 }
 for(const [table,column,defaultValue] of [['platform_settings','updated_at',''],['sessions','last_activity',''],['sessions','mfa_id',''],['checkout_orders','billing','{}'],['checkout_orders','email_error_at',''],['checkout_orders','subscription_until',''],['production_products','certifications','[]'],['production_products','production_config','{}'],['production_batches','packaging','[]'],['website_publications','content','{}'],['logistics_events','receipt_data','{}'],['logistics_shipments','stock_data','{}']]){
  if(db.kind==='postgresql'){
   await db.run(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} TEXT NOT NULL DEFAULT '${defaultValue}'`);
  }else if(!(await db.all(`PRAGMA table_info(${table})`)).some(item=>item.name===column)){
   await db.run(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT NOT NULL DEFAULT '${defaultValue}'`);
  }
 }
 for(const [column,definition] of [
  ['subscription_plan',"TEXT NOT NULL DEFAULT ''"],
  ['subscription_previous_plan',"TEXT NOT NULL DEFAULT ''"],
  ['subscription_start',"TEXT NOT NULL DEFAULT ''"],
  ['billing_revision','INTEGER NOT NULL DEFAULT 0'],
 ]){
  if(db.kind==='postgresql'){
   await db.run(`ALTER TABLE checkout_orders ADD COLUMN IF NOT EXISTS ${column} ${definition}`);
  }else if(!(await db.all('PRAGMA table_info(checkout_orders)')).some(item=>item.name===column)){
   await db.run(`ALTER TABLE checkout_orders ADD COLUMN ${column} ${definition}`);
  }
 }
 for(const order of await db.all("SELECT id,paid_at FROM checkout_orders WHERE paid_at IS NOT NULL AND subscription_until=''")){
  if(Number.isFinite(Date.parse(order.paid_at))){
   await db.run("UPDATE checkout_orders SET subscription_until=? WHERE id=? AND subscription_until=''",[
    annualValidity(order.paid_at),order.id,
   ]);
  }
 }
 if(db.kind==='postgresql'){
  await db.run('ALTER TABLE production_products ADD COLUMN IF NOT EXISTS business_id TEXT REFERENCES businesses(id)');
 }else if(!(await db.all('PRAGMA table_info(production_products)')).some(column=>column.name==='business_id')){
  await db.run('ALTER TABLE production_products ADD COLUMN business_id TEXT REFERENCES businesses(id)');
 }
 await db.run(`INSERT INTO businesses (id,company_id,name,activity,active,created_at)
  SELECT c.id,c.id,c.name,'',1,? FROM companies c
  WHERE EXISTS (SELECT 1 FROM production_products p WHERE p.company_id=c.id AND p.business_id IS NULL)
  AND NOT EXISTS (SELECT 1 FROM businesses b WHERE b.company_id=c.id)
  ON CONFLICT(id) DO NOTHING`,[new Date().toISOString()]);
 await db.run(`UPDATE production_products SET business_id=(SELECT MIN(b.id) FROM businesses b WHERE b.company_id=production_products.company_id)
  WHERE business_id IS NULL AND (SELECT COUNT(*) FROM businesses b WHERE b.company_id=production_products.company_id)=1`);
 if(!await db.get("SELECT name FROM app_migrations WHERE name='separate_qr_website'")){
  await db.run(`INSERT INTO company_modules (company_id,module_id,authorized,enabled)
   SELECT m.company_id,'website',m.authorized,m.enabled FROM company_modules m WHERE m.module_id='qr'
    AND EXISTS (SELECT 1 FROM website_publications w WHERE w.company_id=m.company_id)
   ON CONFLICT(company_id,module_id) DO NOTHING`);
  await db.run(`INSERT INTO company_modules (company_id,module_id,authorized,enabled)
   SELECT company_id,'qr',authorized,enabled FROM company_modules WHERE module_id='website'
   ON CONFLICT(company_id,module_id) DO NOTHING`);
  await db.run(`INSERT INTO qr_public_lots (id,company_id,batch_id)
   SELECT COALESCE(w.id,b.id),l.company_id,l.batch_id FROM website_qr_labels l
   JOIN production_batches b ON b.company_id=l.company_id AND b.id=l.batch_id
   JOIN website_publications w ON w.company_id=l.company_id AND w.batch_id=l.batch_id AND w.published=1
   GROUP BY w.id,b.id,l.company_id,l.batch_id ON CONFLICT(company_id,batch_id) DO NOTHING`);
  await db.run("INSERT INTO app_migrations (name) VALUES ('separate_qr_website') ON CONFLICT(name) DO NOTHING");
 }
 await installBlockchain(db);
 await installProductionJournal(db);
 return db;
}
