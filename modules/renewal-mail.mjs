import {now,tokenHash} from '../auth.mjs';

export const reminderDays=[15,10,5];
const dayMs=86400000;
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Atlantic/Azores',year:'numeric',month:'2-digit',day:'2-digit'});
const dateLabel=new Intl.DateTimeFormat('pt-PT',{timeZone:'Atlantic/Azores',dateStyle:'long'});

export function renewalMailConfig(env=process.env,request=fetch){
 const sender=env.RENEWAL_EMAIL_FROM||env.CHECKOUT_FROM||env.RECOVERY_FROM||'';
 const testEmail=env.RENEWAL_TEST_EMAIL||'';
 const available=!!(sender&&env.RESEND_API_KEY);
 const automatic=available&&env.RENEWAL_EMAIL_ENABLED==='true'&&/^https:\/\/[^/]+\/?$/.test(env.APP_ORIGIN||'');
 return {sender,testEmail,available,automatic,
  async send(to,message,key){
   const response=await request('https://api.resend.com/emails',{
    method:'POST',signal:AbortSignal.timeout(8000),headers:{
     Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key,
    },body:JSON.stringify({from:sender,to:[to],...message}),
   });
   if(!response.ok)throw Error('O Resend não aceitou o envio.');
   return response.json();
  },
 };
}
export function renewalMessage(days,expiresAt,example=false){
 const subject=`${example?'[Teste] ':''}Azotrace · Subscrição termina em ${days} dias`;
 return {subject,text:`Olá,\n\n${example?'Este é um aviso de teste do Azotrace.\n\n':''}A validade anual da subscrição termina a ${dateLabel.format(new Date(expiresAt))}. Faltam ${days} dias.\n\nConsulte o estado da subscrição no Azotrace.\n\nEquipa Azotrace`};
}
export async function sendRenewalReminders(db,mailer,at=new Date()){
 if(!mailer.automatic)return 0;
 const today=Date.parse(calendar.format(at)+'T00:00:00Z');
 const candidates=await db.all(`SELECT o.id,o.company_id,o.email,o.subscription_until
  FROM checkout_orders o JOIN companies c ON c.id=o.company_id
  WHERE o.paid_at IS NOT NULL AND c.active=1 AND o.subscription_until>? AND o.subscription_until<=?
  AND NOT EXISTS (SELECT 1 FROM checkout_orders newer WHERE newer.company_id=o.company_id
   AND (newer.paid_at>o.paid_at OR (newer.paid_at=o.paid_at AND newer.id>o.id)))`,
 [at.toISOString(),new Date(at.getTime()+16*dayMs).toISOString()]);
 let sent=0;
 for(const row of candidates){
  const days=(Date.parse(calendar.format(new Date(row.subscription_until))+'T00:00:00Z')-today)/dayMs;
  if(!reminderDays.includes(days))continue;
  if(await db.get('SELECT sent_at FROM renewal_notices WHERE order_id=? AND validity=? AND days=?',
   [row.id,row.subscription_until,days]))continue;
  const key='azotrace-renewal/'+tokenHash([row.id,row.subscription_until,days].join(':'));
  try{
   await mailer.send(row.email,renewalMessage(days,row.subscription_until),key);
   await db.run('INSERT INTO renewal_notices VALUES(?,?,?,?) ON CONFLICT DO NOTHING',
    [row.id,row.subscription_until,days,now()]);
   sent++;
  }catch{console.error('Falha no envio de um aviso de renovação.');}
 }
 return sent;
}
