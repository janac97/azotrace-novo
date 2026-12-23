const header=document.querySelector('.landing-navigation');
const mobile=header.querySelector('#landing-mobile');
const menu=header.querySelector('.hamburger');
const themeButton=header.querySelector('[data-landing-theme]');
const root=document.documentElement;

function setTheme(dark){
 const theme=dark?'dark':'light';
 root.dataset.theme=theme;
 root.classList.toggle('dark',dark);
 themeButton.querySelector('[data-sun]').hidden=!dark;
 themeButton.querySelector('[data-moon]').hidden=dark;
 themeButton.title=dark?'Modo claro':'Modo escuro';
 themeButton.setAttribute('aria-label',themeButton.title);
}
try{setTheme(sessionStorage.getItem('azotrace:theme')==='dark');}catch{setTheme(false);}
themeButton.addEventListener('click',()=>{
 setTheme(root.dataset.theme!=='dark');
 try{sessionStorage.setItem('azotrace:theme',root.dataset.theme);}catch{/* The page still keeps the selected theme. */}
});
function openMenu(open){
 mobile.hidden=!open;
 menu.setAttribute('aria-expanded',String(open));
}
menu.addEventListener('click',()=>openMenu(mobile.hidden));
mobile.addEventListener('click',event=>{if(event.target.closest('a'))openMenu(false);});
header.addEventListener('keydown',event=>{if(event.key==='Escape'&&!mobile.hidden){openMenu(false);menu.focus();}});

for(const button of document.querySelectorAll('[data-landing-faq]')){
 button.addEventListener('click',()=>{
  const open=button.getAttribute('aria-expanded')!=='true';
  const group=button.parentElement.parentElement;
  for(const item of group.querySelectorAll('[data-landing-faq]')){
   const expanded=open&&item===button;
   item.setAttribute('aria-expanded',String(expanded));
   item.lastElementChild.textContent=expanded?'▲':'▼';
   item.nextElementSibling.hidden=!expanded;
  }
 });
}
for(const link of document.querySelectorAll('a[href^="#"]')){
 const section=document.getElementById(link.getAttribute('href').slice(1));
 if(!section)continue;
 link.addEventListener('click',event=>{
  event.preventDefault();
  window.scrollTo({top:Math.max(0,section.getBoundingClientRect().top+window.scrollY-80),behavior:'smooth'});
 });
}
fetch('/api/checkout/config').then(response=>{
 if(!response.ok)throw Error('Catálogo indisponível.');
 return response.json();
}).then(({plans})=>{
 const money=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
 for(const card of document.querySelectorAll('.plan-v7-card')){
  const link=card.querySelector('a[href^="/checkout?plan="]');
  if(!link)continue;
  const code=new URL(link.href).searchParams.get('plan');
  if(!Object.hasOwn(plans,code))continue;
  const plan=plans[code],price=card.querySelector('.plan-v7-price');
  price.firstChild.textContent=money.format(plan.subtotal/100);
  card.querySelector('.plan-v7-monthly').textContent='Equivalente a '+money.format(plan.subtotal/1200)+' / mês · pagamento anual';
 }
}).catch(()=>{});
fetch('/api/public/platform').then(response=>{
 if(!response.ok)throw Error('Configurações indisponíveis.');
 return response.json();
}).then(settings=>{
 if(!settings.version)return;
 document.title=settings.site_name+' · '+settings.description;
 document.querySelector('meta[name="description"]')?.setAttribute('content',settings.description);
 const contact=[...document.querySelectorAll('footer p')].find(paragraph=>paragraph.textContent.trim()==='geral@azotrace.pt');
 if(contact&&contact.lastChild)contact.lastChild.textContent=settings.contact_email;
}).catch(()=>{});
