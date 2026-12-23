const find=id=>document.getElementById(id);
const form=find('purchase-form');
const pay=find('pay');
const status=find('payment-status');
const email=find('email');
const confirmEmail=find('confirm-email');
const commercial=find('commercial');
const setup=find('setup');
const nif=find('nif');
const companyNif=find('company-nif');
let config,planCode,submitting=false;

async function checkoutApi(action,values){
 const options=values?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)}:{};
 const response=await fetch('/api/checkout/'+action,options);
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'Não foi possível iniciar o pagamento.');
 return data;
}

function checkEmail(){
 const mismatch=Boolean(confirmEmail.value&&email.value.trim().toLowerCase()!==confirmEmail.value.trim().toLowerCase());
 confirmEmail.setCustomValidity(mismatch?'Os emails não coincidem':'');
 for(const input of [email,confirmEmail])input.setAttribute('aria-invalid',String(mismatch));
 find('email-error').hidden=find('email-reminder').hidden=!mismatch;
 pay.disabled=!config?.available||mismatch||submitting;
}

function showCompany(){
 const isCommercial=commercial.checked;
 find('company-fields').hidden=!isCommercial;
 find('company-fields').disabled=!isCommercial;
 find('personal-address').hidden=isCommercial;
 find('address').disabled=isCommercial;
 find('company').required=find('company-address').required=isCommercial;
 find('nif-label').textContent=isCommercial?'NIF pessoal':'NIF *';
 nif.required=!isCommercial||!companyNif.value;
 companyNif.required=isCommercial&&!nif.value;
}

function showTotal(){
 if(!config)return;
 const annual=config.plans[planCode].subtotal;
 const tax=cents=>Math.round(cents*config.vat/100);
 const euro=cents=>(cents/100).toFixed(2)+'€';
 const extra=setup.checked?config.setupPrice:0;
 find('annual').textContent=euro(annual);
 find('annual-vat').textContent=euro(tax(annual));
 find('setup-subtotal').textContent=euro(config.setupPrice);
 find('setup-vat').textContent=euro(tax(config.setupPrice));
 find('setup-summary').hidden=!setup.checked;
 find('total').textContent=euro(annual+tax(annual)+extra+tax(extra));
 find('setup-price').textContent='+€'+((config.setupPrice+tax(config.setupPrice))/100).toFixed(2)+' (Valor com IVA incluído)';
}

for(const input of [email,confirmEmail])input.addEventListener('input',checkEmail);
for(const input of [find('phone'),nif,companyNif])input.addEventListener('input',()=>{
 input.value=input.value.replace(/\D/g,'').slice(0,9);
 showCompany();
});
commercial.addEventListener('change',showCompany);
setup.addEventListener('change',showTotal);
showCompany();

checkoutApi('config').then(data=>{
 config=data;
 const requested=new URLSearchParams(location.search).get('plan');
 planCode=Object.hasOwn(data.plans,requested)?requested:'essential';
 const plan=data.plans[planCode];
 find('selected-plan').textContent=find('plan-name').textContent=plan.name;
 find('plan-features').replaceChildren(...plan.features.map(feature=>{
  const item=document.createElement('li');
  item.textContent=feature;
  return item;
 }));
 for(const id of ['vat','setup-vat-rate','note-vat'])find(id).textContent=data.vat;
 showTotal();
 checkEmail();
 if(!data.available)status.textContent='O pagamento de teste ainda não está configurado.';
}).catch(error=>{status.textContent=error.message;});

form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(pay.disabled)return;
 submitting=true;
 checkEmail();
 pay.textContent='A processar...';
 status.textContent='';
 try{
  const values=Object.fromEntries(new FormData(form));
  const result=await checkoutApi('start',{...values,plan:planCode,catalogVersion:config.version,commercial:commercial.checked,includeSetup:setup.checked});
  location.assign(result.url);
 }catch(error){
  status.textContent=error.message;
  submitting=false;
  checkEmail();
  pay.textContent='Pagar Agora';
 }
});
