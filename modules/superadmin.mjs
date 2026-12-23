import {now} from '../auth.mjs';

const zone='Atlantic/Azores';
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit'});
const counts=row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,Number(value)]));
export async function platformSettings(db){
 return await db.get("SELECT version,site_name,description,contact_email,updated_at FROM platform_settings WHERE id='platform'")||{
  version:0,site_name:'Azotrace',description:'Gestão da produção e rastreabilidade.',contact_email:'geral@azotrace.pt',updated_at:'',
 };
}

export async function platformOverview(db,requestedYear){
 const current=calendar.format(new Date());
 const year=/^20\d\d$/.test(requestedYear||'')?Number(requestedYear):Number(current.slice(0,4));
 const start=`${year-1}-12-30`,end=`${year+1}-01-02`;
 const [head,payments,companies,production,renewals,clients]=await Promise.all([
  db.get(`SELECT (SELECT COUNT(*) FROM companies) AS companies,
   (SELECT COUNT(*) FROM companies WHERE active=1) AS active_companies,
   (SELECT COUNT(*) FROM users WHERE company_id IS NOT NULL AND active=1) AS active_users,
   (SELECT COUNT(*) FROM production_batches) AS lots,
   (SELECT COUNT(*) FROM logistics_shipments) AS shipments,
   (SELECT COUNT(*) FROM website_publications WHERE published=1) AS sites`),
  db.all(`SELECT paid_at,total FROM checkout_orders WHERE paid_at>=? AND paid_at<?
   UNION ALL SELECT applied_at AS paid_at,payable AS total FROM billing_operations
   WHERE status='applied' AND payable>0 AND applied_at>=? AND applied_at<?`,[start,end,start,end]),
  db.all('SELECT created_at FROM companies WHERE created_at>=? AND created_at<?',[start,end]),
  db.all('SELECT created_at FROM production_entries WHERE created_at>=? AND created_at<?',[start,end]),
  db.get('SELECT COUNT(*) AS count FROM checkout_orders WHERE company_id IS NOT NULL AND subscription_until>? AND subscription_until<=?',
   [now(),new Date(Date.now()+15*86400000).toISOString()]),
  db.all(`SELECT c.id,c.name,c.active,c.created_at,
   CASE WHEN o.subscription_start>? AND o.subscription_previous_plan<>'' THEN o.subscription_previous_plan ELSE COALESCE(NULLIF(o.subscription_plan,''),o.plan) END AS plan,
   o.subscription_until FROM companies c
   LEFT JOIN checkout_orders o ON o.id=(SELECT p.id FROM checkout_orders p
    WHERE p.company_id=c.id AND p.paid_at IS NOT NULL ORDER BY p.paid_at DESC,p.id DESC LIMIT 1)
   ORDER BY c.created_at DESC,c.id DESC LIMIT 10`,[now()]),
 ]);
 const months=Array.from({length:12},(_,i)=>({month:`${year}-${String(i+1).padStart(2,'0')}`,payments:0,cents:0,companies:0,production:0}));
 const index=new Map(months.map(month=>[month.month,month]));
 for(const payment of payments){
  const month=index.get(calendar.format(new Date(payment.paid_at)));
  if(month){month.payments++;month.cents+=Number(payment.total);}
 }
 for(const row of companies){
  const month=index.get(calendar.format(new Date(row.created_at)));
  if(month)month.companies++;
 }
 for(const row of production){
  const month=index.get(calendar.format(new Date(row.created_at)));
  if(month)month.production++;
 }
 return {year,totals:counts(head),renewals:Number(renewals.count),months,clients,
  newClients:clients.filter(row=>calendar.format(new Date(row.created_at))===current),
  monthCents:index.get(current)?.cents||0,yearCents:months.reduce((sum,month)=>sum+month.cents,0),generatedAt:now()};
}

export async function platformDirectory(db,filters){
 const search=(filters.get('q')||'').trim().toLowerCase().slice(0,120),state=filters.get('state');
 const where=[],args=[];
 if(search){
  where.push(`(LOWER(c.name) LIKE ? ESCAPE '!' OR LOWER(c.email) LIKE ? ESCAPE '!' OR c.tax_id LIKE ? ESCAPE '!')`);
  const pattern='%'+search.replace(/[!%_]/g,'!$&')+'%';
  args.push(pattern,pattern,pattern);
 }
 const business="EXISTS (SELECT 1 FROM businesses b WHERE b.company_id=c.id AND b.active=1)";
 if(state==='active')where.push('c.active=1 AND '+business);
 if(state==='inactive')where.push('c.active=0');
 if(state==='onboarding')where.push('c.active=1 AND NOT '+business);
 const reason=where.length?'WHERE '+where.join(' AND '):'';
 const offset=Number(filters.get('offset'))||0;
 const pageSize=25,start=Number.isSafeInteger(offset)&&offset>0?offset:0;
 const [total,rows,summary]=await Promise.all([
  db.get(`SELECT COUNT(*) AS count FROM companies c ${reason}`,args),
  db.all(`SELECT c.id,c.name,c.email,c.tax_id,c.active,c.created_at,
   CASE WHEN c.active=0 THEN 'inactive' WHEN ${business} THEN 'active' ELSE 'onboarding' END AS state,
   (SELECT COUNT(*) FROM businesses b WHERE b.company_id=c.id) AS businesses,
   (SELECT COUNT(*) FROM users u WHERE u.company_id=c.id) AS users,
   a.name AS administrator,a.email AS administrator_email,a.id AS administrator_id
   FROM companies c LEFT JOIN users a ON a.id=(SELECT u.id FROM users u
    WHERE u.company_id=c.id AND u.role='admin' ORDER BY u.active DESC,u.created_at,u.id LIMIT 1)
   ${reason} ORDER BY LOWER(c.name),c.id LIMIT ? OFFSET ?`,[...args,pageSize,start]),
  db.get(`SELECT COUNT(*) AS companies,
   COUNT(CASE WHEN c.active=1 AND ${business} THEN 1 END) AS active,
   COUNT(CASE WHEN c.active=0 THEN 1 END) AS inactive,
   COUNT(CASE WHEN c.active=1 AND NOT ${business} THEN 1 END) AS onboarding FROM companies c`),
 ]);
 return {total:Number(total.count),rows,summary:counts(summary),offset:start,pageSize};
}

export async function platformCompany(db,id){
 const company=await db.get('SELECT id,name,email,tax_id,active,created_at FROM companies WHERE id=?',[id]);
 if(!company)return null;
 const [businesses,users,subscription]=await Promise.all([
  db.all('SELECT id,name,activity,active,created_at FROM businesses WHERE company_id=? ORDER BY name,id',[id]),
  db.all('SELECT id,name,email,role,active,created_at FROM users WHERE company_id=? ORDER BY name,id',[id]),
  db.get(`SELECT CASE WHEN subscription_start>? AND subscription_previous_plan<>'' THEN subscription_previous_plan
   ELSE COALESCE(NULLIF(subscription_plan,''),plan) END AS plan FROM checkout_orders
   WHERE company_id=? AND paid_at IS NOT NULL ORDER BY paid_at DESC,id DESC LIMIT 1`,[now(),id]),
 ]);
 return {company,businesses,users,subscription:subscription?.plan||null,
  state:!company.active?'inactive':businesses.some(item=>item.active)?'active':'onboarding'};
}

export async function platformLogs(db,filters){
 const q=(filters.get('q')||'').trim().toLowerCase().slice(0,120);
 const days=[1,7,30,90].includes(Number(filters.get('days')))?Number(filters.get('days')):30;
 const clauses=['a.created_at>=?'],args=[new Date(Date.now()-days*86400000).toISOString()];
 const scope=filters.get('scope');
 if(scope==='central')clauses.push('a.company_id IS NULL');
 if(scope==='companies')clauses.push('a.company_id IS NOT NULL');
 if(q){
  clauses.push(`LOWER(a.action || ' ' || a.actor || ' ' || a.detail || ' ' || COALESCE(c.name,'')) LIKE ? ESCAPE '!'`);
  args.push('%'+q.replace(/[!%_]/g,'!$&')+'%');
 }
 const start=Number(filters.get('offset'))||0,offset=Number.isSafeInteger(start)&&start>0?start:0,pageSize=25;
 const from=`FROM audit a LEFT JOIN companies c ON c.id=a.company_id WHERE ${clauses.join(' AND ')}`;
 const [total,rows]=await Promise.all([
  db.get(`SELECT COUNT(*) AS count ${from}`,args),
  db.all(`SELECT a.id,a.actor,a.action,a.detail,a.created_at,c.name AS company ${from}
   ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?`,[...args,pageSize,offset]),
 ]);
 return {total:Number(total.count),rows,offset,pageSize};
}
