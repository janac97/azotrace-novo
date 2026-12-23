const find=id=>document.getElementById(id);
const status=find('status');
const readForm=form=>Object.fromEntries(new FormData(form));
let activationKey='';

async function api(action,input){
const options=input===undefined?{}:{
 method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
};
const response=await fetch('/api/checkout/'+action,options);
const data=await response.json();
if(!response.ok)throw Error(data.error||'Não foi possível concluir o pedido.');
return data;
}

function submit(form,action){
form.addEventListener('submit',async event=>{
 event.preventDefault();
 const button=form.querySelector('button:not([type="button"])');
 button.disabled=true;
 status.textContent='';
 try{await action(readForm(form));}
 catch(error){status.textContent=error.message;}
 finally{button.disabled=false;}
});
}

find('activation').hidden=false;
const verifyForm=find('verify-form'),accountForm=find('account-form');
submit(verifyForm,async values=>{
 const account=await api('verify',values);
 activationKey=values.key;
 verifyForm.reset();
 verifyForm.hidden=true;
 find('account-email').textContent=account.company+' · '+account.email;
 accountForm.hidden=false;
 find('name').focus();
});
submit(accountForm,async values=>{
 await api('activate',{...values,key:activationKey});
 activationKey='';
 accountForm.reset();
 find('activation').hidden=true;
 status.textContent='Conta criada. Já podes entrar com o teu email e a palavra-passe que definiste.';
 find('login').hidden=false;
 find('login').focus();
});
find('toggle-password').addEventListener('click',event=>{
 const password=find('password');
 const visible=password.type==='password';
 password.type=visible?'text':'password';
 event.currentTarget.textContent=visible?'Ocultar':'Mostrar';
 event.currentTarget.setAttribute('aria-pressed',String(visible));
});
