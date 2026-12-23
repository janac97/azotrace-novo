const billingPath='/dashboard/super-admin/planos-e-faturacao/pagamentos-e-subscricoes';
const directoryPath='/dashboard/super-admin/empresas-e-clientes';
const centralSettingsPath='/dashboard/super-admin/controlo-e-sistema/configuracoes';
const personalSettingsPath='/dashboard/administracao/configuracoes';
const settingsSections={
 preferencias:['Preferências','Defina o tempo de inatividade da sua sessão.','theme'],
 multifator:['Autenticação multifator','Ative e faça a gestão da proteção adicional da sua conta.','settings'],
 plataforma:['Dados da plataforma','Nome, descrição e email institucional da Azotrace.','companies'],
 emails:['Emails e notificações','Avisos de renovação de 15, 10 e 5 dias e testes de envio.','users'],
 integracoes:['Integrações','Estado dos serviços ligados à Azotrace.','settings'],
};
const settingsRoute=location.pathname.startsWith(centralSettingsPath)||location.pathname.startsWith(personalSettingsPath);
const settingsSlug=location.pathname.split('/').at(-1);
let settingsSection=Object.hasOwn(settingsSections,settingsSlug)?settingsSlug:settingsRoute?'multifator':'plataforma';
const initialPage=location.pathname===billingPath?'payments':location.pathname===directoryPath?'companies':settingsRoute?'platformSettings':'dashboard';
const initialParams=new URLSearchParams(location.search);
const app=document.querySelector('#app'),modal=document.querySelector('#modal');let state=null,page=initialParams.get('vista')||initialPage,company=initialParams.get('empresa')||'',toastTimer,traceBatch='',logisticsSelection='',stockBatch='',websiteQrBatch='',websiteQrFormat='product',blockchainBusiness='',blockchainLot='',blockchainView=null,productionStageLot='',managementFilters={year:'',business:'',batch:''},statisticsFilters={year:'',month:'',business:'',product:'',batch:''};
let billingView=initialParams.get('aba')==='compras'?'payments':'subscriptions';
let companyDetailTab=['businesses','users'].includes(initialParams.get('separador'))?initialParams.get('separador'):'overview';
let centralPinned=localStorage.getItem('azotrace:central-menu')==='expanded';
let idleTimer=null,idleMinutes=null,lastActivityRequest=0,idleRequest=false;
function scheduleIdle(session){
 clearTimeout(idleTimer);
 idleMinutes=session?.minutes||null;
 if(!session?.deadline)return;
 idleTimer=setTimeout(async()=>{
  try{scheduleIdle(await api('account/preferences'));}
  catch(error){
   if(error.status===401)login('A sessão terminou por inatividade.');
   else idleTimer=setTimeout(()=>scheduleIdle(session),15000);
  }
 },Math.max(100,session.deadline-Date.now()+100));
}
async function trackActivity(event){
 if(!state||!idleMinutes||!event.isTrusted||idleRequest||Date.now()-lastActivityRequest<30000)return;
 idleRequest=true;
 lastActivityRequest=Date.now();
 try{scheduleIdle(await api('account/activity',{}));}
 catch(error){if(error.status===401)login('A sessão terminou por inatividade.');}
 finally{idleRequest=false;}
}
document.addEventListener('pointerdown',trackActivity,{passive:true});
document.addEventListener('keydown',trackActivity,{passive:true});
function rememberPage(){
 const url=new URL(location.href);
 url.pathname=page==='payments'?billingPath:page==='companies'?directoryPath:
  page==='platformSettings'?(superadmin()?centralSettingsPath:personalSettingsPath)+'/'+settingsSection:'/entrar';
 url.searchParams.delete('vista');
 if(!['dashboard','payments','companies','platformSettings'].includes(page))url.searchParams.set('vista',page);
 if(company&&superadmin())url.searchParams.set('empresa',company);
 else url.searchParams.delete('empresa');
 if(page==='payments'&&billingView==='payments')url.searchParams.set('aba','compras');
 else url.searchParams.delete('aba');
 if(page!=='payments')url.searchParams.delete('compra');
 if(page==='companies'&&company&&companyDetailTab!=='overview')url.searchParams.set('separador',companyDetailTab);
 else url.searchParams.delete('separador');
 if(url.href!==location.href)window.history.replaceState(null,'',url);
}
const icons={dashboard:'▦',companies:'▤',businesses:'▥',users:'♙',modules:'▧',audit:'◷',settings:'⚙',production:'◈',quality:'✓',trace:'⇄',qr:'▩',truck:'⇥',chain:'↔',box:'▣',wallet:'€',chart:'▥',globe:'◎',logout:'↪',menu:'☰',theme:'◐',plus:'+',arrow:'›'};
const icon=k=>`<span class="icon" aria-hidden="true">${icons[k]||'◇'}</span>`;
const centralGlyphs={
 dashboard:'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
 companies:'<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-2M10 6h4m-4 4h4m-4 4h4m-4 4h4"/>',
 wallet:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/>',
 users:'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2m1-18a4 4 0 0 1 0 8m5 10v-2a7 7 0 0 0-4-6"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="8"/>',
 arrow:'<path d="m9 6 6 6-6 6"/>',back:'<path d="m15 6-6 6 6 6"/>',
 logout:'<path d="M10 17l5-5-5-5m5 5H3m14-8h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-2"/>',
 theme:'<path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
 edit:'<path d="m14 5 5 5M3 21l4-.8L20 7a2.1 2.1 0 1 0-3-3L4 17l-1 4Z"/>',
};
function centralIcon(key){
 return centralGlyphs[key]?`<svg class="central-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${centralGlyphs[key]}</svg>`:icon(key);
}
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brand=()=>`<div class="brand"><img class="logo-light" src="/logo.webp" alt="Azotrace"><img class="logo-dark" src="/logo-white.webp" alt="Azotrace"></div>`;
const can=p=>state.user.role==='superadmin'||state.user.role==='admin'||state.user.permissions.includes(p);
const superadmin=()=>state.user.role==='superadmin';
const activeTag=v=>`<span class="badge ${v?'':'off'}">${v?'Ativo':'Inativo'}</span>`;
function theme(t){document.documentElement.dataset.theme=t;localStorage.setItem('azo-theme',t)}theme(localStorage.getItem('azo-theme')||'light');
async function api(path,data,signal){const options=data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)};const r=await fetch('/api/'+path,{...options,signal});const result=await r.json();if(!r.ok){const e=new Error(result.error||'Erro na operação.');e.status=r.status;throw e;}return result;}
function toast(msg){const el=document.querySelector('#toast');el.textContent=msg;el.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.style.display='none',4500);}
function login(message=''){state=null;scheduleIdle(null);lastActivityRequest=0;app.innerHTML=`<div class="login"><section class="login-art">${brand()}<h1>Da origem ao consumidor.</h1><p>Gestão da produção e rastreabilidade num só lugar.</p></section><main class="login-main"><form class="login-form" id="login"><h1>Iniciar sessão</h1><p>Aceda à sua conta Azotrace.</p><label>Email<input type="email" name="email" autocomplete="username" required autofocus></label><label>Palavra-passe${passwordControl('password','current-password')}</label><label id="login-mfa" hidden>Código de autenticação ou de recuperação<input name="code" autocomplete="one-time-code" maxlength="40"></label><div class="error" role="alert">${esc(message)}</div><button class="primary" type="submit">Entrar ${icon('arrow')}</button><a class="recovery-link" href="/recuperar-palavra-passe">Esqueci-me da palavra-passe</a><img class="janela logo-light" src="/janela.png" alt="Janela Activa"><img class="janela logo-dark" src="/janela-dark.png" alt="Janela Activa"></form></main></div>`;document.querySelector('#login').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,button=f.querySelector('button');button.disabled=true;f.querySelector('.error').textContent='';try{const result=await api('login',Object.fromEntries(new FormData(f)));if(result.mfaRequired){const challenge=f.querySelector('#login-mfa');challenge.hidden=false;challenge.querySelector('input').required=true;challenge.querySelector('input').focus();return;}company='';page=initialPage;await load();}catch(err){f.querySelector('.error').textContent=err.message;}finally{button.disabled=false;}};}
async function load(){try{state=await api('state'+(company?'?company='+encodeURIComponent(company):''));company=state.company?.id||'';scheduleIdle(state.session);render();}catch(e){if(e.status===401){login();return;}if(company&&(e.status===403||e.status===404)){company='';return load();}app.innerHTML=`<div class="loading">${esc(e.message)} <button data-act="retry">Tentar novamente</button></div>`;}}
const titles={dashboard:'Dashboard',reports:'Relatórios e Indicadores',platformLogs:'Logs e Métricas',platformSettings:'Configurações da Plataforma',plans:'Planos',profiles:'Perfis e Permissões',support:'Suporte',companies:'Empresas',payments:'Pagamentos e Subscrições',businesses:'Negócios',users:'Utilizadores',modules:'Módulos',audit:'Histórico',settings:'Configurações'};
function nav(key,label,ico=key){const active=page===key;return `<button class="${active?'active':''}" data-page="${esc(key)}" aria-label="${esc(label)}">${superadmin()?centralIcon(ico):icon(ico)}<span class="nav-text">${esc(label)}</span></button>`;}
const adminPages=['users','profiles','modules','audit','settings'];
function sideMenu(key,label,ico,items,active){
 const id='menu-'+key;
 return `<button type="button" class="submenu-trigger ${active?'active':''}" popovertarget="${id}" aria-label="${esc(label)}" title="${esc(label)}">${superadmin()?centralIcon(ico):icon(ico)}<span class="nav-text">${esc(label)}</span><span class="submenu-arrow" aria-hidden="true">›</span></button>
 <div popover class="side-popover" id="${id}" aria-label="${esc(label)}"><strong>${esc(label)}</strong><div class="submenu-items">${items}</div></div>`;
}
function centralMenus(){
 return sideMenu('central-overview','Visão geral','dashboard',
  nav('dashboard','Dashboard')+nav('reports','Relatórios e indicadores','chart'),['dashboard','reports'].includes(page))+
  sideMenu('central-clients','Empresas e clientes','companies',
   nav('companies','Diretório de empresas')+(state.company?nav('users','Utilizadores')+nav('profiles','Perfis e permissões','users'):''),['companies','users','profiles'].includes(page))+
  sideMenu('central-billing','Planos e faturação','wallet',
   nav('payments','Pagamentos e Subscrições','wallet')+nav('plans','Planos','modules'),['payments','plans'].includes(page))+
  sideMenu('central-support','Apoio','users',nav('support','Tickets','users'),page==='support')+
  sideMenu('central-system','Controlo e sistema','settings',
   nav('platformLogs','Logs e métricas','audit')+nav('platformSettings','Configurações','settings'),['platformLogs','platformSettings'].includes(page));
}
function adminMenu(company){
 const items=(company&&can('users')?nav('users','Utilizadores')+nav('profiles','Perfis e permissões','users'):'')+
  (company&&can('modules')?nav('modules','Gestor de módulos'):'')+
  (can('audit')?nav('audit','Histórico'):'')+nav('settings','Conta e empresa')+nav('platformSettings','Configurações','settings');
 return sideMenu('administration','Administração','settings',items,adminPages.includes(page));
}
function workspaceMenu(){
 const modules=state.modules.filter(module=>module.enabled);
 const items=modules.length
  ?modules.map(module=>nav('mod:'+module.id,module.name,module.icon)).join('')
  :'<p class="muted">Sem módulos ativos.</p>';
 return sideMenu('workspace','Módulos','modules',items,page.startsWith('mod:'));
}
function positionSideMenu(event){
 if(event.newState!=='open'||!event.target.matches('.side-popover'))return;
 const menu=event.target;
 const trigger=menu.previousElementSibling;
 const bounds=trigger.getBoundingClientRect();
 const sidebar=trigger.closest('.sidebar').getBoundingClientRect();
 const viewportWidth=document.documentElement.clientWidth;
 const viewportHeight=document.documentElement.clientHeight;
 const width=Math.min(viewportWidth-16,viewportWidth>=650?390:290);
 menu.style.width=width+'px';
 menu.style.left=Math.max(8,Math.min(sidebar.right+8,viewportWidth-width-8))+'px';
 menu.style.top=Math.max(8,bounds.top)+'px';
 menu.style.maxHeight=Math.max(64,viewportHeight-16)+'px';
 requestAnimationFrame(()=>{
  if(menu.matches(':popover-open'))menu.style.top=Math.max(8,Math.min(bounds.top,viewportHeight-menu.offsetHeight-8))+'px';
 });
}
document.addEventListener('beforetoggle',positionSideMenu,true);
window.addEventListener('resize',()=>document.querySelector('.side-popover:popover-open')?.hidePopover());
function render(){
 const u=state.user,co=state.company,mod=state.modules.find(module=>'mod:'+module.id===page);
 if((!titles[page]&&!mod)||(page==='profiles'&&(!co||!can('users')))||
  (['payments','reports','platformLogs','plans','companies'].includes(page)&&!superadmin()))page='dashboard';
 if(page==='platformSettings'&&!superadmin()&&!['preferencias','multifator'].includes(settingsSection))settingsSection='preferencias';
 rememberPage();
 const content=page==='dashboard'?(superadmin()&&!co?platformPage(false):dashboard()):
  page==='companies'?directoryPage():page==='reports'?platformPage(true):page==='platformLogs'?platformLogsPage():
  page==='platformSettings'?centralSettingsPage():page==='plans'?centralPlansPage():page==='support'?supportPage():
  page==='payments'?paymentsPage():page==='businesses'?businesses():page==='users'?users():
  page==='profiles'?profilesPage():page==='modules'?modules():page==='audit'?audit():page==='settings'?settings():modulePage(mod);
 if(superadmin())app.innerHTML=centralShell(u,co,content);
 else app.innerHTML=`<div class="shell"><aside class="sidebar">${brand()}
  <nav class="nav">${nav('dashboard','Dashboard')}${co?nav('businesses','Negócios')+workspaceMenu():''}${nav('support','Suporte','users')}${adminMenu(co)}</nav>
  <div class="side-bottom"><button class="ghost" data-act="logout">${icon('logout')}Terminar sessão</button>
   <img class="janela logo-light" src="/janela.png" alt="Janela Activa"><img class="janela logo-dark" src="/janela-dark.png" alt="Janela Activa">
   <div class="version">Azotrace 0.1.0</div></div></aside>
  <main class="main"><header class="topbar"><div class="crumb"><button class="ghost menu-toggle" data-act="menu" aria-label="Menu">${icon('menu')}</button>
   <span>Azotrace</span><span>›</span><strong>${esc(titles[page]||mod?.name)}</strong></div>
   <div class="top-actions">${businessContext()}<button class="ghost" data-act="theme" aria-label="Alternar modo claro e escuro">${icon('theme')}</button>
    <div class="avatar">${esc(u.name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase())}</div>
    <div class="user-info"><strong>${esc(u.name)}</strong><small>${esc(state.roles[u.role])}</small></div></div>
  </header><div class="content">${content}</div></main></div>`;
 if(page==='payments')bindPayments();
 if(page==='support')bindSupport();
 if(page==='platformSettings')bindSettingsPage();
 if(superadmin())bindCentralPage();
}
function centralShell(user,selectedCompany,content){
 const pinLabel=centralPinned?'Recolher menu':'Expandir menu';
 const themeLabel=document.documentElement.dataset.theme==='dark'?'Modo claro':'Modo escuro';
 return `<div class="shell central-shell${centralPinned?' central-pinned':''}">
  <button class="central-mobile-menu" data-act="menu" aria-label="Abrir menu">${icon('menu')}</button>
  <aside class="sidebar central-sidebar" id="central-sidebar">
   <div class="central-brand"><a href="/" title="Página inicial" aria-label="Página inicial do Azotrace">
    <img class="logo-light" src="/superadmin-logo.png" alt="Azotrace"><img class="logo-dark" src="/superadmin-logo-white.png" alt="Azotrace"></a>
    <span class="central-expanded" title="${esc(selectedCompany?.name||'Plataforma Azotrace')}">${esc(selectedCompany?.name||'Plataforma Azotrace')}</span>
   </div>
   <nav class="nav central-nav" aria-label="Super Admin">${centralMenus()}
    ${selectedCompany?nav('businesses','Negócios')+workspaceMenu()+adminMenu(selectedCompany):''}
   </nav>
   <div class="central-footer">
    <div class="central-account central-expanded"><span class="avatar">${esc(user.name.trim().charAt(0).toUpperCase())}</span>
     <div><strong>${esc(user.name)}</strong><small>Super Admin</small></div></div>
    <button class="central-pin" data-act="central-pin" title="${pinLabel}" aria-label="${pinLabel}" aria-controls="central-sidebar" aria-expanded="${centralPinned}">
     ${centralIcon(centralPinned?'back':'arrow')}<span class="central-expanded">${centralPinned?'Recolher':'Expandir'}</span>
    </button>
    <button data-act="theme" title="${themeLabel}" aria-label="${themeLabel}">${centralIcon('theme')}<span class="central-expanded">${themeLabel}</span></button>
    ${selectedCompany?`<button data-act="central-home" title="Voltar à gestão central" aria-label="Voltar à gestão central">${centralIcon('back')}<span class="central-expanded">Gestão central</span></button>`:''}
    <button class="central-signout" data-act="logout" title="Sair" aria-label="Sair">${centralIcon('logout')}<span class="central-expanded">Sair</span></button>
   </div>
  </aside>
  <main class="main"><div class="content">${selectedCompany?`<div class="central-business-context">${businessContext()}</div>`:''}${content}</div></main></div>`;
}
function businessContextKey(){return 'azotrace:business:'+state.user.id+':'+state.company.id;}
function selectedBusiness(businesses){
 const current=sessionStorage.getItem(businessContextKey());
 if(current==='all')return '';
 return businesses.some(business=>business.id===current)?current:businesses.length===1?businesses[0].id:'';
}
function currentBusiness(){
 if(!state.company)return null;
 const active=state.businesses.filter(business=>business.active);
 return active.find(business=>business.id===selectedBusiness(active))||null;
}
function businessRecords(records){
 const current=currentBusiness();
 return current?records.filter(record=>record.business_id===current.id):records;
}
function businessProduction(){
 if(!state.production)return null;
 const business=currentBusiness();
 if(!business)return {...state.production,business:null};
 const products=state.production.products.filter(product=>product.business_id===business.id);
 const ids=new Set(products.map(product=>product.id));
 return {products,batches:state.production.batches.filter(batch=>ids.has(batch.product_id)),
  business};
}
function setSelectedBusiness(id){
 if(!state?.company||(id!=='all'&&!state.businesses.some(business=>business.active&&business.id===id)))return;
 sessionStorage.setItem(businessContextKey(),id);
 const control=document.querySelector('#active-business');
 if(control)control.value=id;
}
function businessContext(){
 if(!state.company)return '';
 const businesses=state.businesses.filter(business=>business.active);
 if(!businesses.length)return '';
 const selected=selectedBusiness(businesses);
 return `<label class="business-context" for="active-business"><span>Negócio atual</span>
   <select id="active-business" aria-label="Negócio atual">
    <option value="all" ${selected?'':'selected'}>Toda a empresa</option>
    ${businesses.map(business=>`<option value="${esc(business.id)}" ${business.id===selected?'selected':''}>${esc(business.name)}</option>`).join('')}
   </select></label>`;
}
document.addEventListener('change',event=>{
 if(event.target.id!=='active-business')return;
 setSelectedBusiness(event.target.value);
 traceBatch='';logisticsSelection='';stockBatch='';
 blockchainBusiness='';blockchainLot='';blockchainView=null;websiteQrBatch='';
 managementFilters={year:'',business:'',batch:''};statisticsFilters={year:'',month:'',business:'',product:'',batch:''};
 if(['dashboard','mod:producao','mod:qualidade','mod:rastreabilidade','mod:logistica','mod:stocks','mod:gestao','mod:estatisticas','mod:blockchain','mod:website','mod:qr'].includes(page)){
  render();
  document.querySelector('#active-business')?.focus();
 }
});
function heading(title,sub,action=''){return `<div class="heading"><div><h1>${title}</h1>${sub?`<p>${sub}</p>`:''}</div>${action}</div>`;}
function btn(label,action,id='',primary=true){return `<button class="${primary?'primary':''}" data-act="${action}" data-id="${esc(id)}">${primary?icon('plus'):''}${label}</button>`;}
function empty(ico,title,desc,action=''){return `<div class="empty">${icon(ico)}<h3>${title}</h3><p>${desc}</p>${action}</div>`;}
function stat(title,n,ico,sub){return `<div class="stat"><div class="stat-top"><span>${title}</span>${icon(ico)}</div><strong>${n}</strong><small class="muted">${sub}</small></div>`;}
function step(title,desc,ico,action,done,next=false){return `<div class="step${next?' step-next':''}">${icon(ico)}<div>${next?'<span class="step-next-label">Próximo passo</span>':''}<strong>${title}</strong><p>${desc}</p></div>${done?'<span class="badge">Concluído</span>':action}</div>`;}
function setupSteps(){
 if(!state.company)return step('Criar empresa','Regista a empresa para começar.','companies',btn('Criar','company-new','',false),false);
 const production=businessProduction(),products=production?.products.length||0,batches=production?.batches.length||0;
 const businesses=state.businesses.filter(item=>item.active);
 const hasLabel=hasBusinessLabel(production);
 const module=state.modules.find(item=>item.id==='producao');
 const steps=[
  ['Criar negócio','Regista a atividade da empresa antes de criar produtos.','businesses',can('businesses')?btn('Novo negócio','business-new'):'',businesses.length>0],
  ...(!production&&businesses.length?[['Ativar Produção',module?.authorized||superadmin()
   ?'Ativa a Produção para poder criar o primeiro produto.':'A Produção aguarda autorização da gestão central.','modules',
   can('modules')?'<button class="primary" data-page="modules">Gestor de módulos</button>':'',false]]:[]),
  ['Criar produto','Associa o primeiro produto ao negócio e escolhe as certificações.','production',
   production&&can('production')?btn('Criar produto','production-product',production.business?.id||''):'',products>0],
  ['Registar lote','Escolhe o produto e regista o primeiro lote.','box',products&&can('production')?btn('Novo lote','production-batch'):'',batches>0],
  ['Gerar QR Code','Prepara e guarda a etiqueta do lote para impressão.','qr',state.qr?'<button class="primary" data-page="mod:qr">Gerar QR Code</button>':
   can('modules')?'<button class="primary" data-page="modules">Gestor de módulos</button>':'',hasLabel],
 ];
 const next=steps.findIndex(item=>!item[4]);
 if(next===-1)return [
  step('Negócios','Consulta ou cria outro negócio.','businesses','<button data-page="businesses">Consultar</button>',false),
  step('Produtos','Consulta ou regista produtos.','production',btn('Consultar','production-list','products',false),false),
  step('Lotes','Consulta ou regista lotes.','box',btn('Consultar','production-list','batches',false),false),
  step('Gerar QR Code','Consulta ou imprime as etiquetas.','qr','<button data-page="mod:qr">Abrir</button>',false),
  state.website?step('Website','Publica ou atualiza a página do lote.','globe','<button data-page="mod:website">Abrir</button>',false):'',
 ].join('');
 return steps.map(([title,desc,ico,action,done],index)=>step(title,desc,ico,index===next?action:'',done,index===next)).join('');
}
function dashboard(){
 const {company}=state,production=businessProduction();
 const counters=company?
  stat('Negócios',state.businesses.length,'businesses','Registados')+
  stat('Produtos',production?.products.length??'—','production',production?'Registados':'Produção indisponível')+
  stat('Lotes',production?.batches.length??'—','box',production?'Registados':'Produção indisponível'):
  stat('Empresas',state.companies.length,'companies','Registadas')+
  stat('Ativos',state.companies.filter(item=>item.active).length,'quality','Empresas ativas');
 return heading('Dashboard',company?esc(company.name):'Gestão central do Azotrace',!company&&superadmin()?btn('Nova empresa','company-new'):'')+
  `<div class="stats ${company?'company-stats':''}">${counters}${stat('Utilizadores',company&&can('users')?state.users.length:'—','users',company?'Contas da empresa':'Selecione uma empresa')}
  ${stat('Módulos ativos',company?state.modules.filter(module=>module.enabled).length:'—','modules',company?'Nesta empresa':'Selecione uma empresa')}</div>
  <div class="dashboard-grid"><section class="panel"><div class="panel-title"><h2>${production?.products.length&&production?.batches.length&&hasBusinessLabel(production)?'Continuar a trabalhar':'Primeiros passos'}</h2></div><div class="steps">${setupSteps()}</div></section>
  <section class="panel"><div class="panel-title"><h2>Atividade recente</h2>${can('audit')?'<button class="ghost" data-page="audit">Ver histórico ›</button>':''}</div>${renderAuditEntries(state.history.slice(0,5))}</section></div>`;
}
function hasBusinessLabel(production){
 return state.qr?.qrLabels.some(label=>production?.batches.some(batch=>batch.id===label.batch_id))||false;
}
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;}
function businesses(){
 const rows=state.businesses.map(business=>{
  const count=state.production?.products.filter(product=>product.business_id===business.id).length??'—';
  const create=business.active&&state.production&&can('production')?btn('Novo produto','production-product',business.id,false):'';
  const edit=can('businesses')?btn('Editar','business-edit',business.id,false):'';
  return `<tr><td><strong>${esc(business.name)}</strong></td><td>${esc(business.activity||'—')}</td><td>${activeTag(business.active)}</td><td>${count}</td><td>${edit} ${create}</td></tr>`;
 });
 return heading('Negócios','Atividades e unidades de negócio de '+esc(state.company?.name||''),can('businesses')?btn('Novo negócio','business-new'):'')+
  `<section class="panel">${rows.length?table(['Negócio','Atividade','Estado','Produtos','Ações'],rows):empty('businesses','Sem negócios registados','Cria um negócio antes de registar o primeiro produto.')}</section>`;
}
function users(){return heading('Utilizadores','Contas e permissões da empresa.',can('users')?btn('Novo utilizador','user-new'):'')+`<section class="panel">${state.users.length?table(['Nome','Email','Perfil','Estado','Ações'],state.users.map(u=>`<tr><td><strong>${esc(u.name)}</strong></td><td>${esc(u.email)}</td><td>${esc(state.roles[u.role])}</td><td>${activeTag(u.active)}</td><td>${btn('Editar','user-edit',u.id,false)} ${u.active&&['superadmin','admin'].includes(state.user.role)?btn('Link de recuperação','recovery-link',u.id,false):''}</td></tr>`)):empty('users','Sem utilizadores','Crie uma conta para a empresa.',btn('Novo utilizador','user-new'))}</section>`;}
function modules(){return heading('Gestor de módulos','Autorizar e ativar funcionalidades para '+esc(state.company?.name||''))+`<div class="module-grid">${state.modules.map(m=>`<article class="module-card"><div class="module-top">${icon(m.icon)}<span class="badge ${m.enabled?'':'off'}">${m.enabled?'Ativo':m.authorized?'Autorizado':'Não autorizado'}</span></div><h3>${esc(m.name)}</h3><p>${esc(m.description)}</p><div class="module-actions">${superadmin()?btn(m.authorized?'Revogar':'Autorizar','authorize',m.id,false):''}<button data-act="enable" data-id="${esc(m.id)}" ${m.authorized?'':'disabled'}>${m.enabled?'Desativar':'Ativar'}</button></div></article>`).join('')}</div>`;}
function modulePage(m){if(m.id==='producao'&&state.production)return productionPage();if(m.id==='qualidade'&&state.quality)return qualityPage();if(m.id==='rastreabilidade'&&state.traceability)return traceabilityPage();if(m.id==='website'&&state.website)return websitePage();if(m.id==='qr'&&state.qr)return websiteLabelsPage();if(m.id==='logistica'&&state.logistics)return logisticsPage();if(m.id==='stocks'&&state.stock)return stockPage();if(m.id==='estatisticas'&&state.statistics)return statisticsPage();if(m.id==='blockchain'&&state.blockchain)return blockchainPage();if(m.id==='gestao')return state.management?managementPage():heading('Gestão e Rentabilidade','Área reservada a utilizadores com permissão para consultar custos e vendas.');return heading(esc(m.name),esc(m.description))+`<section class="panel">${empty(m.icon,'Módulo em preparação','A autorização e ativação estão disponíveis. As funcionalidades deste módulo serão implementadas numa fase posterior.')}</section>`;}
function renderAuditEntries(items){return items.length?`<div class="audit-list">${items.map(a=>`<div class="audit-entry">${icon('audit')}<div><strong>${esc(a.action)}</strong><p>${esc(a.detail)} · ${esc(a.actor)}</p></div><time>${esc(new Date(a.created_at).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Atlantic/Azores'}))}</time></div>`).join('')}</div>`:empty('audit','Sem atividade registada','Os registos de gestão aparecem aqui.');}
function profilesPage(){
 return heading('Perfis e permissões','Modelos de permissões a aplicar ao criar ou editar operadores.',btn('Novo perfil','profile-new'))+
  `<section class="panel">${state.profiles.length?table(['Perfil','Permissões','Estado','Ações'],
   state.profiles.map(profile=>`<tr><td>${esc(profile.name)}</td><td>${profile.permissions.length}</td>
    <td>${activeTag(profile.active)}</td><td>${btn('Editar','profile-edit',profile.id,false)}</td></tr>`)):
    empty('users','Ainda não existem perfis.','')}</section>`;
}
function profileForm(profile){
 const choices=Object.entries(state.permissions).filter(([key])=>key!=='users');
 form(profile?'Editar perfil':'Novo perfil',field('Nome','name',profile?.name,'text',true)+(profile?status(profile.active):'')+
  `<div class="checks">${choices.map(([key,label])=>`<label class="check"><input type="checkbox" name="permission" value="${esc(key)}"
   ${profile?.permissions.includes(key)?'checked':''}>${esc(label)}</label>`).join('')}</div>`,
  (values,element)=>api('company-profiles',{...values,company_id:company,id:profile?.id,version:profile?.version,
   active:values.active??true,permissions:new FormData(element).getAll('permission')}));
}
function directoryPage(){
 if(company)return `<div class="directory-v7"><div id="central-company-detail" aria-live="polite">A carregar os dados da empresa…</div></div>`;
 return `<div class="directory-v7"><header class="directory-top">
   <div><h1>Empresas e clientes</h1><p>Empresas, negócios e acessos à plataforma.</p></div>${btn('Nova empresa','company-new')}
  </header><div class="directory-stats" id="directory-stats" aria-label="Resumo das empresas"></div>
  <section class="panel directory-panel"><h2>Diretório de empresas</h2>
   <form id="central-filter" class="directory-tools">
    <label class="directory-search">Pesquisar empresa<span>${centralIcon('search')}<input type="search" name="q" maxlength="120" placeholder="Nome, NIF ou email"></span></label>
    <label>Estado da empresa<select name="state"><option value="">Todos os estados</option><option value="active">Ativa</option><option value="inactive">Suspensa</option><option value="onboarding">Em onboarding</option></select></label>
   </form><p id="directory-result-count" class="directory-caption" role="status"></p><div id="central-results"></div>
   <p class="directory-caption">Ativa: empresa habilitada com pelo menos um negócio ativo. Em onboarding: ainda sem um negócio ativo. O estado da subscrição é consultado nos pagamentos.</p>
  </section></div>`;
}
const directoryState={active:'Ativa',inactive:'Suspensa',onboarding:'Em onboarding'};
function directoryBadge(stateName){
 return `<span class="directory-badge directory-${esc(stateName)}">${directoryState[stateName]}</span>`;
}
function directoryAction(label,action,value,graphic){
 return `<button type="button" class="directory-icon-button" data-act="${action}" data-id="${esc(value)}"
  title="${esc(label)}" aria-label="${esc(label)}">${centralIcon(graphic)}</button>`;
}
function bindCompanyCard(){
 const target=document.querySelector('#central-company-detail');
 api('superadmin/company?company='+encodeURIComponent(company)).then(data=>{
  if(!target.isConnected)return;
  const record=data.company;
  const tabs=[['overview','Visão geral'],['businesses',`Negócios (${data.businesses.length})`],['users',`Clientes (${data.users.length})`]];
  const date=value=>value?subscriptionDate.format(new Date(value)):'—';
  const labelPlan={base:'Base',essential:'Essential',pro:'Pro'};
  const values=(label,value)=>`<div><dt>${label}</dt><dd>${esc(value||'—')}</dd></div>`;
  function show(){
   const overview=`<div class="directory-detail-grid">
    <section class="panel directory-panel"><div class="panel-title"><h2>Dados da empresa</h2>${btn('Editar dados','company-edit',record.id,false)}</div>
     <dl class="directory-fields">${values('Nome',record.name)}${values('NIF',record.tax_id)}${values('Email',record.email)}${values('Estado',directoryState[data.state])}</dl>
    </section>
    <section class="panel directory-panel directory-summary"><h2>Na plataforma</h2>
     <div><strong>${data.businesses.length}</strong><span>negócios associados</span></div>
     <div><strong>${data.users.length}</strong><span>utilizadores associados</span></div>
     <p class="directory-caption">Último plano registado<br><b>${labelPlan[data.subscription]||'Sem subscrição associada'}</b></p>
     ${btn('Ver pagamentos e subscrição','company-payments',record.id)}${btn('Abrir área da empresa','company-open',record.id,false)}
    </section>
    <section class="panel directory-panel"><div class="panel-title"><h2>Módulos</h2><button data-page="modules">Gerir módulos</button></div>
     <div class="directory-modules">${state.modules.filter(module=>module.authorized).map(module=>`<span class="badge${module.enabled?'':' off'}">${esc(module.name)}</span>`).join('')||'<span class="muted">Sem módulos autorizados.</span>'}</div>
    </section>
   </div>`;
   const business=()=>`<section class="panel directory-panel"><h2>Negócios da empresa</h2><div class="directory-scroll">${data.businesses.length?
    table(['Negócio','Atividade','Estado','Criado em'],data.businesses.map(item=>`<tr><td>${esc(item.name)}</td><td>${esc(item.activity||'—')}</td><td>${activeTag(item.active)}</td><td>${date(item.created_at)}</td></tr>`)):
    empty('businesses','O cliente ainda não configurou o primeiro negócio.','')}</div></section>`;
   const users=()=>`<section class="panel directory-panel"><div class="panel-title"><h2>Clientes da empresa</h2><button data-page="users">Gerir utilizadores</button></div>
    <div class="directory-scroll">${data.users.length?
     table(['Cliente','Perfil','Acesso','Associado em'],data.users.map(item=>`<tr><td>${esc(item.name)}<small>${esc(item.email)}</small></td>
     <td>${esc(state.roles[item.role])}</td><td>${activeTag(item.active)}</td><td>${date(item.created_at)}</td></tr>`)):
     empty('users','Sem clientes associados a esta empresa.','')}</div></section>`;
   target.innerHTML=`<header class="directory-top"><div><button class="directory-back" data-act="company-directory">${centralIcon('back')} Todas as empresas</button>
    <h1>${esc(record.name)}</h1><p>Dados da empresa, negócios e utilizadores associados.</p></div></header>
    <div class="directory-meta">${directoryBadge(data.state)}<span>Cliente desde ${date(record.created_at)}</span></div>
    <div class="directory-tabs" role="tablist" aria-label="Ficha da empresa">
     ${tabs.map(([key,label])=>`<button role="tab" id="company-tab-${key}" aria-controls="company-detail-panel" data-company-tab="${key}"
      aria-selected="${companyDetailTab===key}" tabindex="${companyDetailTab===key?0:-1}">${label}</button>`).join('')}
    </div>
    <div id="company-detail-panel" role="tabpanel" aria-labelledby="company-tab-${companyDetailTab}">
     ${companyDetailTab==='businesses'?business():companyDetailTab==='users'?users():overview}</div>`;
  }
  function selectTab(key){
   companyDetailTab=key;
   rememberPage();
   show();
   target.querySelector('[data-company-tab="'+key+'"]').focus();
  }
  target.addEventListener('click',event=>{
   const tab=event.target.closest('button[data-company-tab]');
   if(tab)selectTab(tab.dataset.companyTab);
  });
  target.addEventListener('keydown',event=>{
   if(!event.target.matches('button[data-company-tab]'))return;
   const current=tabs.findIndex(([key])=>key===companyDetailTab);
   const choices={Home:0,End:tabs.length-1,ArrowLeft:(current+tabs.length-1)%tabs.length,ArrowRight:(current+1)%tabs.length};
   if(!Object.hasOwn(choices,event.key))return;
   event.preventDefault();
   selectTab(tabs[choices[event.key]][0]);
  });
  show();
 }).catch(error=>{if(target.isConnected)target.textContent=error.message;});
}
function platformPage(report){
 const currentYear=new Date().getFullYear();
 if(!report)return `<div class="platform-v7"><header><span class="platform-eyebrow">GESTÃO AZOTRACE</span>
  <h1>Gestão da plataforma</h1><p>Utilizadores, pagamentos e renovações num só lugar.</p></header>
  <div id="central-results" aria-live="polite"></div></div>`;
 return heading(report?'Relatórios e indicadores':'Gestão da plataforma',
  report?'Recebimentos, adesões e registos de produção.':'Empresas, utilização, pagamentos e renovações.')+
  `<div id="central-results" aria-live="polite"></div>
  <section class="panel"><div class="panel-title"><h2>${report?'Evolução mensal':'Pagamentos da plataforma'}</h2></div>
   <form id="central-filter" class="payments-filters">
    <label>Ano<input name="year" type="number" min="2000" max="2099" value="${currentYear}" required></label>
    <button>Consultar</button>${report?'<button type="button" id="central-export" disabled>Exportar CSV</button>':''}
   </form><div id="central-months"></div></section>`;
}
function platformLogsPage(){
 return heading('Logs e métricas','Registos de operações na gestão central e nas empresas.')+
  `<section class="panel"><div class="panel-title"><h2>Registos administrativos</h2></div>
  <form id="central-filter" class="payments-filters">
   <label>Pesquisar<input type="search" name="q" maxlength="120" placeholder="Ação, utilizador, empresa ou descrição"></label>
   <label>Período<select name="days"><option value="1">Últimas 24 horas</option><option value="7">Últimos 7 dias</option><option value="30" selected>Últimos 30 dias</option><option value="90">Últimos 90 dias</option></select></label>
   <label>Área<select name="scope"><option value="">Todas</option><option value="central">Gestão central</option><option value="companies">Empresas</option></select></label>
   <button>Pesquisar</button>
  </form><div id="central-results" aria-live="polite"></div></section>`;
}
function centralPlansPage(){
 return heading('Planos','Os preços anuais são apresentados na landing page e no checkout.')+`<div id="central-results" aria-live="polite"></div>`;
}
function centralSettingsPage(){
 const personal=['preferencias','multifator'];
 const current=settingsSections[settingsSection];
 const tabs=Object.entries(settingsSections).filter(([key])=>superadmin()||personal.includes(key));
 return `<div class="settings-v7"><header class="settings-heading"><div><h1>${current[0]}</h1><p>${current[1]}</p></div>
  ${['preferencias','plataforma','integracoes'].includes(settingsSection)?`<span class="settings-scope">${personal.includes(settingsSection)?'A sua conta':'Plataforma'}</span>`:''}</header>
  <nav class="settings-section-nav" aria-label="Separadores de configurações">
  ${tabs.map(([key,[title]])=>`<button type="button" data-settings-section="${key}" aria-current="${settingsSection===key?'page':'false'}">${title}</button>`).join('')}</nav>
  <section class="panel settings-content"><span class="settings-section-icon">${centralIcon(current[2])}</span>
   <div id="central-settings-result" aria-live="polite"><p>A carregar configuração…</p></div>
  </section></div>`;
}
const settingsFact=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
const settingsStatus=enabled=>paymentBadge(enabled?'Configurado':'Configuração em falta',enabled);

async function bindSettingsPage(){
 const result=document.querySelector('#central-settings-result');
 const nav=document.querySelector('.settings-section-nav');
 nav.onclick=event=>{
  const button=event.target.closest('button[data-settings-section]');
  if(!button||button.dataset.settingsSection===settingsSection)return;
  settingsSection=button.dataset.settingsSection;
  render();
  document.querySelector('[data-settings-section="'+settingsSection+'"]').focus();
 };
 const section=settingsSection;
 try{
  const path=section==='preferencias'?'account/preferences':section==='multifator'?'account/mfa':'superadmin/settings';
  const data=await api(path);
  if(!result.isConnected)return;
  if(section==='preferencias')showPreferences(result,data);
  if(section==='multifator')showMfa(result,data);
  if(section==='plataforma')showPlatformSettings(result,data.settings);
  if(section==='emails')showRenewalSettings(result,data.services);
  if(section==='integracoes')showIntegrations(result,data.services);
 }catch(error){if(result.isConnected)result.textContent=error.message;}
}
function settingsSubmit(form,callback){
 form.onsubmit=async event=>{
  event.preventDefault();
  const status=form.querySelector('[role=status]');
  const buttons=[...form.querySelectorAll('button[type=submit],button:not([type])')];
  for(const button of buttons)button.disabled=true;
  status.textContent='';
  try{await callback(Object.fromEntries(new FormData(form)),event.submitter);}
  catch(error){status.textContent=error.message;}
  finally{for(const button of buttons)button.disabled=false;}
 };
}
function showPreferences(result,data){
 result.innerHTML=`<h2>Tempo de inatividade</h2><p>Escolha quanto tempo pode ficar sem utilizar a aplicação antes de a sessão terminar. Esta preferência aplica-se apenas à sua conta.</p>
  <form class="settings-form"><label>Terminar sessão após<select name="minutes">${data.options.map(value=>
   `<option value="${value}" ${value===(data.minutes||15)?'selected':''}>${value} minutos${value===15?' (predefinido)':''}</option>`).join('')}</select></label>
   <p class="muted">${data.minutes?'Preferência atual · '+data.minutes+' minutos.':'Guarde a preferência para ativar o limite por inatividade.'} Atualizar a página não reinicia a contagem.</p>
   <button class="primary">Guardar preferência</button><p class="settings-feedback" role="status"></p></form>`;
 const form=result.querySelector('form');
 settingsSubmit(form,async values=>{
  const saved=await api('account/preferences',{minutes:Number(values.minutes)});
  scheduleIdle(saved);
  showPreferences(result,saved);
  result.querySelector('[role=status]').textContent='Guardado. A sessão termina após '+saved.minutes+' minutos sem atividade.';
 });
}
function showMfa(result,data){
 result.innerHTML=`<div class="settings-block-heading"><div><h2>Aplicação autenticadora</h2><p>Use uma aplicação de autenticação para confirmar a entrada com um código de seis dígitos.</p></div>
  ${paymentBadge(data.active?'Ativa':'Desativada',data.active)}</div>
  ${!data.available?'<p role="status">A chave de proteção do multifator ainda não está configurada neste servidor.</p>':
   `<form class="settings-form">
    <label>Palavra-passe atual<input type="password" name="password" autocomplete="current-password" maxlength="200" required></label>
    ${data.active?'<label>Código de autenticação ou de recuperação<input name="code" autocomplete="one-time-code" maxlength="24" required></label>':''}
    <button class="primary">${data.active?'Desativar multifator':'Configurar multifator'}</button>
    <p class="settings-feedback" role="status"></p>
   </form>`}
  ${data.active?`<dl class="settings-facts">${settingsFact('Ativado em',paymentsDate.format(new Date(data.activatedAt)))}
   ${settingsFact('Códigos de recuperação disponíveis',esc(data.recoveryCodes))}</dl>`:''}
  <section class="settings-divider"><h2>Recuperação do acesso</h2>
   <p>Se perder o acesso à aplicação autenticadora, utilize um dos códigos de recuperação guardados quando ativou o multifator.</p>
  </section>
  ${superadmin()?'<section class="settings-divider" id="assisted-mfa"><h2>Recuperação assistida do MFA dos clientes</h2></section>':''}`;
 if(superadmin())bindAssistedMfa(result.querySelector('#assisted-mfa'),data.active);
 const form=result.querySelector('form');
 if(!form)return;
 settingsSubmit(form,async values=>{
  const response=await api('account/mfa',{...values,action:data.active?'disable':'start'});
  if(data.active){await bindSettingsPage();return;}
  result.innerHTML=`<h2>Configurar aplicação autenticadora</h2>
   <p>Leia o QR Code ou introduza a chave na aplicação. Depois confirme com o código gerado.</p>
   <img class="settings-mfa-qr" width="190" height="190" src="${esc(response.qr)}" alt="QR Code para configurar a aplicação autenticadora">
   <p>Chave manual <code>${esc(response.manual)}</code></p>
   <form class="settings-form"><label>Palavra-passe atual<input type="password" name="password" autocomplete="current-password" maxlength="200" required></label>
    <label>Código de seis dígitos<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required></label>
    <button class="primary">Ativar multifator</button><p class="settings-feedback" role="status"></p>
   </form>`;
  settingsSubmit(result.querySelector('form'),async fields=>{
   const enrolled=await api('account/mfa',{...fields,action:'enable'});
   result.innerHTML=`<h2>Multifator ativado</h2><p>Guarde estes códigos num local seguro. Cada código pode ser utilizado uma vez e só é apresentado agora.</p>
    <ul class="settings-codes">${enrolled.codes.map(code=>`<li><code>${esc(code)}</code></li>`).join('')}</ul>
    <button type="button" id="mfa-done">Concluir</button>`;
   result.querySelector('#mfa-done').onclick=()=>bindSettingsPage();
  });
 });
}
async function bindAssistedMfa(section,active){
 if(!active){
  section.insertAdjacentHTML('beforeend','<p>Ative o multifator na sua conta de Super Admin para emitir códigos de recuperação a clientes.</p>');
  return;
 }
 try{
  const {clients}=await api('superadmin/mfa-recovery');
  if(!section.isConnected)return;
  if(!clients.length){
   section.insertAdjacentHTML('beforeend','<p>Não existem clientes ativos com multifator configurado.</p>');
   return;
  }
  section.insertAdjacentHTML('beforeend',`<p>Confirme o pedido e a identidade do titular através de um contacto já conhecido. O cliente utiliza o código depois de introduzir a sua palavra-passe.</p>
   <form class="settings-form">
    <label>Cliente<select name="userId" required><option value="">Selecionar cliente</option>${clients.map(client=>
     `<option value="${esc(client.id)}">${esc(client.company+' · '+client.name+' · '+client.email)}</option>`).join('')}</select></label>
    <label>Email do cliente para confirmar<input type="email" name="email" maxlength="254" required autocomplete="off"></label>
    <label>Motivo e forma de verificação da identidade<textarea name="reason" minlength="10" maxlength="500" rows="3" required></textarea></label>
    <label class="check"><input type="checkbox" name="identityChecked" required> Confirmei a identidade e o pedido do cliente.</label>
    <label>A sua palavra-passe<input type="password" name="password" maxlength="200" required autocomplete="current-password"></label>
    <label>Código do seu autenticador<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></label>
    <button>Gerar código de recuperação</button><p class="settings-feedback" role="status"></p>
   </form><div id="assisted-code-result"></div>`);
  const form=section.querySelector('form'),display=section.querySelector('#assisted-code-result');
  settingsSubmit(form,async values=>{
   display.replaceChildren();
   const issued=await api('superadmin/mfa-recovery',{...values,identityChecked:values.identityChecked==='on'});
   form.reset();
   display.innerHTML=`<label>Código de recuperação do cliente<input readonly value="${esc(issued.code)}" autocomplete="off"></label>
    <p>Disponível uma vez, até às ${paymentsDate.format(new Date(issued.expiresAt))}. Entregue-o apenas ao titular.</p>
    <button type="button">Ocultar código</button>`;
   display.querySelector('button').onclick=()=>display.replaceChildren();
  });
 }catch(error){if(section.isConnected){const message=document.createElement('p');message.textContent=error.message;section.append(message);}}
}
function showPlatformSettings(result,settings){
 result.innerHTML=`<p>Dados institucionais da plataforma. O email de contacto é independente do email da sua conta.</p>
  <form class="settings-form">
   <label>Nome da plataforma<input name="site_name" value="${esc(settings.site_name)}" maxlength="100" required></label>
   <label>Descrição<textarea name="description" rows="3" maxlength="500" required>${esc(settings.description)}</textarea></label>
   <label>Email institucional de contacto<input name="contact_email" type="email" value="${esc(settings.contact_email)}" maxlength="254" required></label>
   ${settings.updated_at?`<small>Última gravação · ${paymentsDate.format(new Date(settings.updated_at))}</small>`:''}
   <button class="primary">Guardar dados da plataforma</button><p class="settings-feedback" role="status"></p>
  </form>`;
 const form=result.querySelector('form');
 settingsSubmit(form,async values=>{
  const saved=await api('superadmin/settings',{...values,version:settings.version});
  showPlatformSettings(result,saved);
  result.querySelector('[role=status]').textContent='Dados guardados.';
 });
}
function showRenewalSettings(result,services){
 result.innerHTML=`<h2>Avisos de renovação</h2><p>Acompanhe a configuração do envio e teste os avisos.</p>
  <div class="settings-reminders">${[15,10,5].map(days=>`<article><strong>${days}</strong><span>dias antes de terminar</span></article>`).join('')}</div>
  <dl class="settings-facts">${settingsFact('Serviço de envio',settingsStatus(services.renewalEmail))}
   ${settingsFact('Remetente dos testes e avisos',esc(services.sender||'Não configurado'))}
   ${settingsFact('Agendamento automático',paymentBadge(services.automaticReminders?'Ativo':'Desativado',services.automaticReminders))}
   ${settingsFact('Clientes e renovações','<button type="button" data-act="company-payments">Consultar pagamentos e subscrições →</button>')}
  </dl>
  <section class="settings-divider"><h2>Testar um aviso</h2>
   <p>Destinatário de teste <strong>${esc(services.testEmail||'Não configurado')}</strong></p>
   <form class="settings-form"><label>Aviso de renovação a testar<select name="days"><option value="15">15 dias</option><option value="10">10 dias</option><option value="5">5 dias</option></select></label>
    <div class="settings-buttons"><button name="operation" value="preview">Pré-visualizar sem enviar</button>
     ${services.renewalEmail&&services.testEmail?'<button name="operation" value="send" class="primary">Enviar email de teste</button>':''}</div>
    <p class="settings-feedback" role="status"></p>
   </form><div id="renewal-preview" hidden></div></section>`;
 const form=result.querySelector('form'),preview=result.querySelector('#renewal-preview');
 form.elements.days.onchange=()=>{preview.hidden=true;preview.replaceChildren();};
 settingsSubmit(form,async (values,button)=>{
  preview.hidden=true;
  const response=await api('superadmin/renewal-test',{days:Number(values.days),send:button?.value==='send'});
  if(response.preview){
   preview.innerHTML=`<h3>${esc(response.subject)}</h3><p>Para ${esc(response.to||'Destinatário de teste por configurar')}</p><pre>${esc(response.text)}</pre>`;
   preview.hidden=false;
  }else form.querySelector('[role=status]').textContent='Email de teste aceite pelo Resend para '+response.to+'.';
 });
}
function showIntegrations(result,services){
 const items=[
  ['Stripe','Criação de sessões de pagamento em modo de teste.',services.stripeKey,'https://dashboard.stripe.com/','wallet'],
  ['Webhook Stripe','Credencial de validação das confirmações de pagamento.',services.stripeWebhook,'https://dashboard.stripe.com/webhooks','wallet'],
  ['Checkout de teste','Disponibilidade do fluxo completo de pagamento e ativação.',services.stripeTest,'','wallet'],
  ['Resend','Envio de chaves de ativação e registos de entrega.',services.resend,'https://resend.com/emails','users'],
  ['Recuperação de palavra-passe','Envio de links de recuperação por email.',services.recoveryEmail,'','users'],
  ['Suporte por email — envio','Envio de respostas dos tickets para o email do cliente.',false,'','users'],
  ['Suporte por email — receção','Associação de respostas recebidas aos tickets.',false,'','users'],
  ['AZOIA','Ligação ao serviço de pesquisa e chatbot.',false,'','settings'],
  ['Base de dados',services.storage==='postgresql'?'PostgreSQL':'SQLite local',true,'','companies'],
  ['Páginas públicas','Endereço público para páginas de lote e receções.',services.publicPages,'','settings'],
  ['Avisos de renovação','Agendamento automático no servidor.',services.automaticReminders,'','audit'],
 ];
 result.innerHTML=`<h2>Serviços da plataforma</h2><p>Consulte a configuração dos serviços e abra os respetivos painéis.</p>
  <div class="settings-services">${items.map(([name,description,enabled,href,iconName])=>`<article>
   <span class="settings-service-icon">${centralIcon(iconName)}</span><div><h3>${name}</h3><p>${description}</p>${settingsStatus(enabled)}</div>
   ${href?`<a class="button" href="${href}" target="_blank" rel="noopener noreferrer">Abrir painel ↗</a>`:''}
  </article>`).join('')}</div><p class="muted">Os estados indicam a configuração no servidor. As credenciais privadas permanecem no servidor.</p>`;
}
function showCentralPlans(result,data,refresh){
 result.innerHTML=`<form id="plan-prices"><div class="module-grid">${Object.entries(data.plans).map(([code,plan])=>`<article class="module-card"><h2>${esc(plan.name)}</h2>
  <label>Preço anual sem IVA (€)<input type="number" step="0.01" min="1" max="100000" name="${esc(code)}" value="${(plan.subtotal/100).toFixed(2)}" required></label>
  <ul>${plan.features.map(feature=>`<li>${esc(feature)}</li>`).join('')}</ul></article>`).join('')}</div>
  <div class="actions"><button type="submit">Guardar preços</button></div><p role="status" class="error"></p></form>`;
 const form=result.querySelector('form');
 form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button'),status=form.querySelector('[role=status]');
  const amounts=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Math.round(Number(value)*100)]));
  button.disabled=true;
  try{
   await api('superadmin/prices',{version:data.version,...amounts});
   await refresh();
   toast('Preços atualizados.');
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
 };
}
const supportStatuses={open:'Aberto',in_progress:'Em tratamento',closed:'Fechado'};
const supportPriorities={normal:'Normal',high:'Elevada',urgent:'Máxima'};
function supportPage(){
 return heading('Suporte','Pedidos e conversas com a equipa Azotrace.',
  state.company?btn('Novo pedido','support-new'):'')+
  '<section class="panel"><div class="panel-title"><h2>Tickets</h2></div><div id="support-list" aria-live="polite"></div></section>'+
  '<section class="panel" id="support-details" tabindex="-1" hidden></section>';
}
function supportUrl(ticket=''){
 const query=new URLSearchParams();
 if(company)query.set('company',company);
 if(ticket)query.set('ticket',ticket);
 return 'support/tickets'+(query.size?'?'+query:'');
}
async function bindSupport(){
 const target=document.querySelector('#support-list');
 try{
  const {tickets}=await api(supportUrl());
  if(!target.isConnected)return;
  target.innerHTML=tickets.length?table(['Assunto','Empresa','Prioridade','Estado','Última atividade','Consulta'],
   tickets.map(ticket=>`<tr><td>${esc(ticket.subject)}</td><td>${esc(ticket.company)}</td>
    <td>${supportPriorities[ticket.priority]}</td><td>${supportStatuses[ticket.status]}</td><td>${paymentsDate.format(new Date(ticket.updated_at))}</td>
    <td>${btn('Ver conversa','support-open',ticket.id,false)}</td></tr>`)):empty('users','Sem pedidos de suporte.','');
 }catch(error){if(target.isConnected)target.textContent=error.message;}
}
async function openSupport(ticketId){
 const target=document.querySelector('#support-details');
 const {ticket,messages}=await api(supportUrl(ticketId));
 if(!target?.isConnected)return;
 target.innerHTML=`<div class="panel-title"><div><h2>${esc(ticket.subject)}</h2>
  <p class="muted">${esc(ticket.company)} · ${supportStatuses[ticket.status]}</p></div></div>
  <div class="support-messages">${messages.map(message=>`<article><strong>${esc(message.actor)}</strong>
   <time class="muted">${paymentsDate.format(new Date(message.created_at))}</time><p>${esc(message.body)}</p></article>`).join('')}</div>
  ${ticket.status==='closed'&&!superadmin()?'':`<form id="support-reply">
    ${superadmin()?`<label>Estado<select name="status">${Object.entries(supportStatuses).map(([key,label])=>
     `<option value="${key}" ${key===ticket.status?'selected':''}>${label}</option>`).join('')}</select></label>`:''}
    <label>Resposta<textarea name="message" maxlength="4000" rows="4" ${superadmin()?'':'required'}></textarea></label>
    <button>Guardar</button><p class="error" role="status"></p></form>`}`;
 target.hidden=false;
 target.focus();
 const reply=target.querySelector('#support-reply');
 if(reply)reply.onsubmit=async event=>{
  event.preventDefault();
  const button=reply.querySelector('button');
  button.disabled=true;
  try{
   await api(supportUrl(),{...Object.fromEntries(new FormData(reply)),ticket:ticketId});
   await Promise.all([bindSupport(),openSupport(ticketId)]);
  }catch(error){reply.querySelector('.error').textContent=error.message;}
  finally{button.disabled=false;}
 };
}
function supportForm(){
 return form('Novo pedido de suporte',
  field('Assunto','subject','','text',true)+
  '<label>Prioridade<select name="priority"><option value="normal">Normal</option><option value="high">Elevada</option><option value="urgent">Máxima</option></select></label>'+
  '<label>Mensagem<textarea name="message" rows="5" maxlength="4000" required></textarea></label>',
  values=>api(supportUrl(),values));
}
function centralRows(kind,rows){
 if(kind==='companies')return table(['Empresa','Administrador','Negócios','Utilizadores','Estado','Ações'],rows.map(c=>`<tr>
  <td><strong>${esc(c.name)}</strong><small>NIF · ${esc(c.tax_id||'Não registado')}</small></td>
  <td><strong>${esc(c.administrator||'Administrador por definir')}</strong><small>${esc(c.administrator_email||'—')}</small></td>
  <td class="directory-number">${Number(c.businesses)}</td><td class="directory-number">${Number(c.users)}</td><td>${directoryBadge(c.state)}</td>
  <td><div class="directory-actions">${directoryAction('Ver empresa '+c.name,'company-card',c.id,'eye')}
   ${c.administrator_id?directoryAction('Editar administrador','company-admin',c.id+':'+c.administrator_id,'edit'):''}
   ${directoryAction('Abrir área da empresa','company-open',c.id,'users')}</div></td></tr>`));
 return table(['Data','Utilizador','Empresa','Ação','Detalhes'],rows.map(entry=>`<tr>
  <td>${esc(paymentsDate.format(new Date(entry.created_at)))}</td><td>${esc(entry.actor)}</td><td>${esc(entry.company||'Gestão central')}</td>
  <td>${esc(entry.action)}</td><td class="central-log-detail">${esc(entry.detail)}</td></tr>`));
}
function showPlatformOverview(data,result,months,report){
 const {totals}=data;
 if(!report){
  const maximum=Math.max(1,...data.months.map(month=>month.cents));
  const shortMonth=new Intl.DateTimeFormat('pt-PT',{month:'short',timeZone:'UTC'});
  const date=value=>value?subscriptionDate.format(new Date(value)):'—';
  const plan={base:'Base',essential:'Essential',pro:'Pro'};
  const metric=(label,value,graphic,detail='',action='')=>`<article class="platform-metric">
   <div>${label}<span>${centralIcon(graphic)}</span></div><strong>${value}</strong>
   ${detail?`<small>${detail}</small>`:''}${action}</article>`;
  result.innerHTML=`<div class="platform-metrics">
   ${metric('Empresas e clientes',totals.companies,'companies',`${totals.active_companies} empresas habilitadas`,'<button data-act="company-directory">Empresas e clientes →</button>')}
   ${metric('Novas empresas',data.months.find(month=>month.month===new Intl.DateTimeFormat('sv-SE',{
    year:'numeric',month:'2-digit',timeZone:'Atlantic/Azores',
   }).format(new Date()))?.companies||0,'users')}
   ${metric('Recebido este mês',esc(paymentsMoney.format(data.monthCents/100)),'wallet','Pagamentos confirmados · IVA incluído')}
   ${metric('Próximas renovações',data.renewals,'audit','Nos próximos 15 dias','<button data-page="payments">Pagamentos e subscrições →</button>')}
  </div>
  <div class="platform-columns">
   <section class="panel platform-panel"><div class="panel-title"><div><h2>Pagamentos da plataforma</h2><p>${data.year} · valores brutos em euros</p></div>${centralIcon('wallet')}</div>
    <strong class="platform-total">${esc(paymentsMoney.format(data.yearCents/100))}</strong><p class="muted">Recebido no ano</p>
    <div class="platform-bars">${data.months.map(month=>`<div><span>${shortMonth.format(new Date(month.month+'-15T12:00:00Z'))}</span>
     <meter min="0" max="${maximum}" value="${month.cents}" aria-hidden="true"></meter><strong>${esc(paymentsMoney.format(month.cents/100))}</strong></div>`).join('')}</div>
    <p class="platform-note">Valores confirmados em modo de teste, com IVA incluído.</p>
   </section>
   <section class="panel platform-panel"><div class="panel-title"><h2>Novas empresas</h2>${centralIcon('users')}</div>
    ${data.newClients.length?`<div class="platform-clients">${data.newClients.map(row=>`<article><span class="avatar">${esc(row.name.charAt(0).toUpperCase())}</span>
     <div><strong>${esc(row.name)}</strong><small>Registo em ${date(row.created_at)}</small></div><span class="badge off">${plan[row.plan]||'Sem plano'}</span></article>`).join('')}</div>`:
     '<p class="muted">Ainda não foram registadas novas empresas este mês.</p>'}
   </section>
  </div>
  <section class="panel platform-panel"><div class="panel-title"><div><h2>Clientes da plataforma</h2><p>Plano, estado e próxima data de validade</p></div>
   <button data-act="company-directory">Ver diretório</button></div>
   ${data.clients.length?table(['Empresa','Plano','Subscrição','Validade','Registo'],data.clients.map(row=>`<tr>
    <td><strong>${esc(row.name)}</strong>${row.active?'':'<small class="muted payments-email">Empresa inativa</small>'}</td>
    <td>${plan[row.plan]||'—'}</td><td>${row.subscription_until?
     paymentBadge(row.subscription_until>data.generatedAt?'Ativa':'Expirada',row.subscription_until>data.generatedAt):paymentBadge('Sem subscrição',false)}</td>
    <td>${date(row.subscription_until)}</td><td>${date(row.created_at)}</td></tr>`)):
    '<p class="muted">Ainda não existem empresas clientes registadas.</p>'}</section>
  <p class="platform-note">Última atualização · ${paymentsDate.format(new Date(data.generatedAt))}</p>`;
  return;
 }
 result.innerHTML=`<div class="stats">${stat('Empresas ativas',totals.active_companies,'companies',`de ${totals.companies} registadas`)}${stat('Utilizadores ativos',totals.active_users,'users','Contas de empresas')}${stat('Recebido no ano',esc(paymentsMoney.format(data.yearCents/100)),'wallet',String(data.year))}${stat('A renovar em 15 dias',data.renewals,'audit','Subscrições ativas')}</div>`+
  (report?`<div class="stats">${stat('Lotes',totals.lots,'production','Na plataforma')}${stat('Expedições',totals.shipments,'truck','Na plataforma')}${stat('Páginas publicadas',totals.sites,'globe','Na plataforma')}</div>`:'');
 const maximum=Math.max(1,...data.months.map(month=>month.cents));
 const label=new Intl.DateTimeFormat('pt-PT',{month:'long',timeZone:'UTC'});
 months.innerHTML=table(['Mês','Recebimentos','Pagamentos',...(report?['Novas empresas','Registos de produção']:[])],data.months.map(month=>`<tr>
  <td>${label.format(new Date(month.month+'-01T00:00:00Z'))}</td><td class="central-amount">
  <meter min="0" max="${maximum}" value="${month.cents}" aria-hidden="true"></meter>${esc(paymentsMoney.format(month.cents/100))}</td>
  <td>${month.payments}</td>${report?`<td>${month.companies}</td><td>${month.production}</td>`:''}</tr>`));
}
function bindCentralPage(){
 if(page==='companies'&&company){bindCompanyCard();return;}
 const kind=page==='dashboard'&&!company||page==='reports'?'overview':page==='companies'?'companies':page==='platformLogs'?'logs':page==='plans'?'plans':'';
 if(!kind)return;
 const result=document.querySelector('#central-results'),form=document.querySelector('#central-filter');
 const months=document.querySelector('#central-months'),report=page==='reports';
 let request;
 async function refresh(offset=0){
  request?.abort();
  const current=new AbortController();
  request=current;
  const params=new URLSearchParams(form?new FormData(form):undefined);
  params.set('offset',String(offset));
  result.innerHTML='<p class="muted">A carregar…</p>';
  try{
   const data=await api(kind==='plans'?'checkout/config':'superadmin/'+kind+'?'+params,undefined,current.signal);
   if(!result.isConnected||current.signal.aborted)return;
   if(kind==='overview'){
    showPlatformOverview(data,result,months,report);
    const csv=document.querySelector('#central-export');
    if(csv){
     csv.disabled=false;
     csv.onclick=()=>{
      const rows=[['Mês','Recebimentos (EUR)','Pagamentos','Novas empresas','Registos de produção'],
       ...data.months.map(item=>[item.month,(item.cents/100).toFixed(2).replace('.',','),item.payments,item.companies,item.production])];
      const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(row=>row.join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
      const link=document.createElement('a');
      link.href=url;link.download=`azotrace-relatorio-${data.year}.csv`;link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
     };
    }
    return;
   }
   if(kind==='plans'){
    showCentralPlans(result,data,refresh);
    return;
   }
   if(kind==='companies'){
    const summary=data.summary;
    const cards=[['Total de empresas',summary.companies],['Empresas ativas',summary.active],
     ['Empresas suspensas',summary.inactive],['Onboarding por concluir',summary.onboarding]];
    document.querySelector('#directory-stats').innerHTML=cards.map(([label,count])=>
     `<div><span>${label}</span><strong>${count}</strong></div>`).join('');
    document.querySelector('#directory-result-count').textContent=
     `${data.total} ${data.total===1?'empresa':'empresas'}${data.total!==summary.companies?' de '+summary.companies:''}`;
   }
   result.innerHTML=data.rows.length?centralRows(kind,data.rows):empty(kind==='logs'?'audit':'companies',
    kind==='companies'?'Nenhuma empresa corresponde aos filtros.':'Sem registos para estes filtros.','');
   if(data.total>data.pageSize)result.insertAdjacentHTML('beforeend',`<nav class="payments-pager" aria-label="Paginação">
    <button type="button" data-central-offset="${Math.max(0,offset-data.pageSize)}" ${offset===0?'disabled':''}>Anterior</button>
    <button type="button" data-central-offset="${offset+data.pageSize}" ${offset+data.pageSize>=data.total?'disabled':''}>Seguinte</button>
   </nav>`);
  }catch(error){
   if(!result.isConnected||current.signal.aborted)return;
   if(error.status===401){login();return;}
   result.textContent=error.message;
  }
 }
 if(form)form.onsubmit=event=>{event.preventDefault();refresh();};
 if(kind==='companies'){
  let searchTimer;
  form.elements.q.oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(form.isConnected)refresh();},200);};
  form.elements.state.onchange=()=>{clearTimeout(searchTimer);refresh();};
 }
 result.addEventListener('click',event=>{
  const button=event.target.closest('button[data-central-offset]');
  if(button)refresh(Number(button.dataset.centralOffset));
 });
 refresh();
}
function audit(){return heading('Histórico','Alterações administrativas registadas pelo sistema.')+`<section class="panel">${renderAuditEntries(state.history)}</section>`;}
function paymentsPage(){
 return `<div class="billing-v7">`+
  heading('Pagamentos e subscrições','Consulta das subscrições, pagamentos e ativações das empresas.')+
  (state.company?`<div class="payment-scope"><span>Empresa <strong>${esc(state.company.name)}</strong></span>${btn('Ver todas as empresas','company-payments','',false)}</div>`:'')+
  `<div id="payments-summary" class="billing-stats" aria-label="Resumo das subscrições"></div>
  <section class="panel payments-panel">
   <div class="panel-title"><h2 id="payments-table-title">Empresas e subscrições</h2><button type="button" class="ghost" id="payments-refresh">Atualizar</button></div>
   <div id="billing-views" class="billing-tabs" role="group" aria-label="Consulta de clientes">
    <button type="button" data-billing-view="subscriptions" aria-pressed="true">Subscrições</button>
    <button type="button" data-billing-view="payments" aria-pressed="false">Compras e ativações</button>
   </div>
   <form id="payments-filters" class="payments-filters">
    <label>Pesquisar empresa<input name="q" type="search" maxlength="120" placeholder="Nome, NIF ou email"></label>
    <label>Plano<select name="plan"><option value="">Todos os planos</option><option value="base">Base</option><option value="essential">Essential</option><option value="pro">Pro</option></select></label>
    <label id="subscription-filter">Estado<select name="subscription"><option value="">Todos os estados</option><option value="active">Ativa</option><option value="expired">Expirada</option><option value="unassociated">Por associar</option></select></label>
    <label id="payment-filter" hidden>Estado do pagamento<select name="payment" disabled><option value="">Todos os estados</option><option value="paid">Confirmado</option><option value="pending">Por confirmar</option></select></label>
    <button type="submit">Pesquisar</button>
    <button type="button" id="clear-billing-summary" hidden>Limpar seleção do resumo</button>
   </form>
   <p role="status" id="payments-status" class="muted"></p>
   <div id="payments-results"></div>
  </section>
  <section class="panel payments-details" id="payments-details" tabindex="-1" hidden></section>
  <p class="muted billing-updated" id="billing-updated"></p></div>`;
}
const paymentsMoney=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
const paymentsDate=new Intl.DateTimeFormat('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Atlantic/Azores'});
const subscriptionDate=new Intl.DateTimeFormat('pt-PT',{dateStyle:'short',timeZone:'Atlantic/Azores'});
const subscriptionLabels={active:'Ativa',expired:'Expirada',unassociated:'Por associar',unconfirmed:'Por confirmar',unknown:'Por verificar'};
function paymentBadge(label,completed){
 return `<span class="badge${completed?'':' off'}">${label}</span>`;
}
function paymentStates(order){
 const expired=order.expires_at&&Date.parse(order.expires_at)<=Date.now();
 return {
  payment:paymentBadge(order.paid_at?'Confirmado':order.stripe_session_id?'Por confirmar':'Sem sessão Stripe',order.paid_at),
  key:paymentBadge(order.email_sent_at?'Enviada':order.email_error_at?'Falha no envio':order.paid_at?'Por enviar':'A aguardar pagamento',order.email_sent_at),
  account:paymentBadge(order.consumed_at?'Criada':expired?'Chave expirada':order.paid_at?'A aguardar ativação':'Por criar',order.consumed_at),
 };
}
const billingOperationNames={renewal:'Renovação anual',upgrade:'Upgrade proporcional',downgrade:'Downgrade proporcional'};
const billingOperationStatuses={creating:'A preparar',pending:'A aguardar pagamento',applied:'Aplicado',expired:'Expirado',failed:'Falhou'};
const billingEuro=cents=>esc(paymentsMoney.format(cents/100));
function paymentDetails(order,reload,section='details'){
 const details=document.querySelector('#payments-details'),states=paymentStates(order);
 details.dataset.order=order.id;
 const date=value=>value?paymentsDate.format(new Date(value)):'—';
 const detail=(label,value)=>`<dt>${label}</dt><dd>${value}</dd>`;
 const movements=[
  [order.created_at,'Compra registada'],[order.paid_at,'Pagamento confirmado'],
  [order.email_error_at,'Falha no envio da chave'],[order.email_sent_at,'Chave enviada'],
  [order.consumed_at,'Conta criada'],
 ].filter(([stamp])=>stamp).sort(([a],[b])=>b.localeCompare(a));
 details.innerHTML=`<div class="panel-title"><div><h2>${esc(order.linked_company||order.company_name)}</h2>
  <p class="muted">Dados e movimentos registados para esta empresa.</p></div><div class="billing-detail-actions">
  ${order.company_id?btn('Ver ficha da empresa','company-open',order.company_id,false):''}
  <button type="button" id="billing-close-details">Fechar</button></div></div>
  <div class="billing-detail-grid">
   <div><h3>Subscrição selecionada</h3><dl>
    ${detail('Plano',esc(order.activePlan||order.plan))}
    ${detail('Estado',esc(subscriptionLabels[order.subscription]))}
    ${detail('Início do período faturado',order.paid_at?subscriptionDate.format(new Date(order.subscription_start||order.paid_at)):'—')}
    ${detail('Validade',order.subscription_until?subscriptionDate.format(new Date(order.subscription_until)):'—')}
    ${detail('Chave de ativação',states.key+' '+date(order.email_sent_at||order.email_error_at))}
    ${detail('Criação da conta',states.account+' '+date(order.consumed_at))}
   </dl></div>
   <div><h3>Dados de faturação</h3><dl>
    ${detail('Nome',esc(order.billing.name||order.company_name))}
    ${detail('Email',esc(order.email))}
    ${detail('NIF',esc(order.billing.taxId||'—'))}
    ${detail('Morada',esc(order.billing.address||'—'))}
   </dl></div>
  </div>
  <div id="billing-services"></div>
  <div class="billing-tabs" role="group" aria-label="Movimentos da empresa">
   <button type="button" id="billing-payment-tab" aria-pressed="true">Pagamentos e pedidos</button>
   <button type="button" id="billing-history-tab" aria-pressed="false">Histórico de alterações</button>
  </div>
  <div id="billing-payment-panel">${table(['Data','Plano','Valor','Estado do pagamento','Referência Stripe'],[
   `<tr><td>${date(order.paid_at||order.created_at)}</td><td>${esc(order.plan)}</td>
    <td>${esc(paymentsMoney.format(order.total/100))}</td><td>${states.payment}</td><td>${esc(order.stripe_session_id||'—')}</td></tr>`,
  ])}</div>
  <div id="billing-history-panel" hidden>${table(['Data','Movimento'],
   movements.map(([stamp,label])=>`<tr><td>${date(stamp)}</td><td>${label}</td></tr>`))}</div>`;
 const paymentTab=details.querySelector('#billing-payment-tab'),historyTab=details.querySelector('#billing-history-tab');
 function showHistory(show){
  paymentTab.setAttribute('aria-pressed',String(!show));
  historyTab.setAttribute('aria-pressed',String(show));
  details.querySelector('#billing-payment-panel').hidden=show;
  details.querySelector('#billing-history-panel').hidden=!show;
 }
 paymentTab.onclick=()=>showHistory(false);
 historyTab.onclick=()=>showHistory(true);
 const trigger=document.activeElement;
 details.querySelector('#billing-close-details').onclick=()=>{details.hidden=true;trigger?.focus();};
 details.hidden=false;
 details.focus();
 if(order.paid_at)loadBillingServices(details,order,reload,section,movements);
}
async function loadBillingServices(details,order,reload,section,movements){
 const result=details.querySelector('#billing-services');
 result.innerHTML='<p class="muted">A carregar renovação, saldo e faturação…</p>';
 try{
  const data=await api('superadmin/billing/details?order='+encodeURIComponent(order.id));
  if(!result.isConnected||details.dataset.order!==order.id||details.hidden)return;
  const pending=data.operations.some(item=>['creating','pending'].includes(item.status));
  const pendingLinks=data.operations.filter(item=>item.checkoutUrl);
  const options=data.availablePlans.map(plan=>`<option value="${esc(plan.code)}" ${plan.code===data.plan?'selected':''}>${esc(plan.name)}</option>`).join('');
  const date=value=>value?paymentsDate.format(new Date(value)):'—';
  const paidMovements=[
   {id:order.id,title:'Compra inicial · '+order.plan,paid:order.total},
   ...data.operations.filter(item=>item.status==='applied'&&item.payable)
    .map(item=>({id:item.id,title:billingOperationNames[item.kind]+' · '+billingPlanName(data,item.to_plan),paid:item.payable})),
  ];
  result.innerHTML=`<div class="billing-tools">
   <section id="billing-credit"><h3>Saldo e créditos</h3><strong class="billing-credit-value">${billingEuro(data.balance)}</strong>
    <p class="muted">Crédito comercial disponível para a próxima renovação.</p>
    ${data.operations.some(item=>item.status==='applied'&&item.credit_delta)?table(['Data','Movimento','Crédito'],data.operations.filter(item=>item.status==='applied'&&item.credit_delta)
     .map(item=>`<tr><td>${date(item.applied_at)}</td><td>${billingOperationNames[item.kind]}</td><td>${item.credit_delta>0?'+':''}${billingEuro(item.credit_delta)}</td></tr>`)):'<p class="muted">Sem movimentos de crédito.</p>'}
   </section>
   <section><h3>Renovação e mudança de plano</h3>
    ${data.scheduledPlan?`<p class="notice">Próximo período · plano ${esc(billingPlanName(data,data.scheduledPlan))} a partir de ${subscriptionDate.format(new Date(data.start))}.</p>`:''}
    ${data.canManage&&!pending?`<form class="billing-quote-form">
     <label>Operação<select name="kind"><option value="renewal">Renovação anual</option><option value="change">Mudar de plano</option></select></label>
     <label>Plano<select name="plan">${options}</select></label>
     <button>Calcular</button><p class="billing-status" role="status"></p></form><div class="billing-estimate"></div>`:
     `<p class="muted">${pending?'Já existe um pedido de pagamento de teste por confirmar.':'A gestão fica disponível quando a compra estiver associada a uma empresa ativa.'}</p>`}
    ${pendingLinks.map(item=>`<a class="button" href="${esc(item.checkoutUrl)}" target="_blank" rel="noopener noreferrer">Abrir pagamento de teste ↗</a>`).join('')}
    ${pending&&data.canReconcile?'<button type="button" id="billing-reconcile">Atualizar pagamento</button><p role="status" id="billing-reconcile-status"></p>':''}
   </section>
  </div>
  <section id="billing-invoices" class="billing-invoices"><h3>Faturação</h3>
   <p class="muted">${data.invoiceServices.available?'KeyInvoice de demonstração.':'Consulta dos dados de pagamento. O KeyInvoice de demonstração ainda não está configurado.'}</p>
   <label>Pagamento<select id="billing-invoice-transaction">${paidMovements.map(item=>
    `<option value="${esc(item.id)}">${esc(item.title)} · ${billingEuro(item.paid)}</option>`).join('')}</select></label>
   <div id="billing-invoice-detail"></div></section>`;
  const paymentPanel=details.querySelector('#billing-payment-panel');
  if(data.operations.length){
   paymentPanel.insertAdjacentHTML('beforeend',table(['Data','Movimento','Plano','Valor a pagar','Estado'],
    data.operations.map(item=>`<tr><td>${date(item.created_at)}</td><td>${billingOperationNames[item.kind]}</td>
     <td>${esc(billingPlanName(data,item.to_plan))}</td><td>${billingEuro(item.payable)}</td><td>${billingOperationStatuses[item.status]}</td></tr>`)));
   details.querySelector('#billing-history-panel').innerHTML=table(['Data','Movimento'],[
    ...movements,...data.operations.filter(item=>item.applied_at).map(item=>[
     item.applied_at,billingOperationNames[item.kind]+' · '+billingPlanName(data,item.from_plan)+' → '+billingPlanName(data,item.to_plan),
    ]),
   ].sort(([a],[b])=>b.localeCompare(a)).map(([stamp,label])=>`<tr><td>${date(stamp)}</td><td>${esc(label)}</td></tr>`));
  }
  bindBillingQuote(result,order,data,reload);
  bindBillingInvoice(result,order,data,reload);
  const reconcile=result.querySelector('#billing-reconcile');
  if(reconcile)reconcile.onclick=async()=>{
   const status=result.querySelector('#billing-reconcile-status');
   reconcile.disabled=true;
   try{
    const updated=await api('superadmin/billing/reconcile',{orderId:order.id});
    if(updated.pending)status.textContent='O Stripe ainda não confirmou o pagamento de teste.';
    else await reload(order.id);
   }catch(error){status.textContent=error.message;}
   finally{reconcile.disabled=false;}
  };
  if(section!=='details')result.querySelector(section==='invoice'?'#billing-invoices':'#billing-credit').scrollIntoView({block:'start'});
 }catch(error){if(result.isConnected)result.textContent=error.message;}
}
function billingPlanName(data,code){return data.availablePlans.find(plan=>plan.code===code)?.name||code;}
function bindBillingQuote(result,order,data,reload){
 const form=result.querySelector('.billing-quote-form');
 if(!form)return;
 const estimate=result.querySelector('.billing-estimate');
 const status=form.querySelector('[role=status]');
 form.onchange=()=>{estimate.replaceChildren();status.textContent='';};
 form.onsubmit=async event=>{
  event.preventDefault();
  const button=form.querySelector('button');
  const values={...Object.fromEntries(new FormData(form)),orderId:order.id};
  button.disabled=true;
  estimate.replaceChildren();
  status.textContent='';
  try{
   const quote=await api('superadmin/billing/quote',values);
   if(!form.isConnected||form.elements.plan.value!==values.plan||form.elements.kind.value!==values.kind)return;
   estimate.innerHTML=`<div class="billing-estimate-card"><h4>${billingOperationNames[quote.kind]} · ${esc(billingPlanName(data,quote.toPlan))}</h4>
    <dl><dt>Valor antes do crédito</dt><dd>${billingEuro(quote.gross)}</dd>
    <dt>${quote.creditDelta>0?'Crédito a atribuir':'Crédito a utilizar'}</dt><dd>${billingEuro(Math.abs(quote.creditDelta))}</dd>
    <dt>Valor a pagar</dt><dd>${billingEuro(quote.payable)}</dd>
    <dt>Saldo resultante</dt><dd>${billingEuro(quote.balanceAfter)}</dd>
    <dt>Validade</dt><dd>${subscriptionDate.format(new Date(quote.toUntil))}</dd></dl>
    ${quote.payable&&!data.checkoutAvailable?'<p class="muted">O Stripe de teste ainda não está configurado.</p>':
     `<button type="button" class="primary">${quote.payable?'Preparar pagamento de teste':'Confirmar movimento'}</button>`}
    </div>`;
   const confirm=estimate.querySelector('button');
   if(confirm)confirm.onclick=async()=>{
    confirm.disabled=true;
    try{
     const response=await api('superadmin/billing/start',{...values,expected:quote});
     if(response.checkoutUrl)toast('Pedido de teste criado. A ligação está nos detalhes da subscrição.');
     else toast('Movimento registado.');
     await reload(order.id);
    }catch(error){status.textContent=error.message;confirm.disabled=false;}
   };
  }catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
 };
}
function bindBillingInvoice(result,order,data,reload){
 const select=result.querySelector('#billing-invoice-transaction');
 const panel=result.querySelector('#billing-invoice-detail');
 function renderInvoice(){
  const transactionId=select.value;
  const state=data.invoices[transactionId];
  const service=data.invoiceServices;
  const query=new URLSearchParams({order:order.id,transaction:transactionId});
  const verified=state?.state==='verified';
  panel.innerHTML=`<div class="billing-invoice-actions">
   <button type="button" data-invoice="preview">Dados do pagamento</button>
   ${verified?`<a class="button" href="/api/superadmin/billing/document?${esc(query)}&amp;format=pdf">Descarregar PDF</a>`:''}
   ${verified&&service.canEmail?`<button type="button" data-invoice="email">Enviar teste para ${esc(service.mailTo)}</button>`:''}
   ${!state&&service.canIssue?'<button type="button" data-invoice="issue">Emitir fatura de demonstração</button>':''}</div>
   ${state?`<p class="muted">${verified?'Documento verificado · '+esc(state.provider_reference):
    'Emissão por confirmar. Consulte o KeyInvoice e associe a referência do documento emitido.'}</p>`:''}
   ${service.available&&!verified&&(state?.state!=='issuing'||Date.now()-Date.parse(state.updated_at)>120000)?`<form class="billing-link-invoice">
    <label>Referência de fatura já emitida<input name="reference" placeholder="34:série:número" maxlength="40" required></label>
    <button>Associar fatura</button></form>`:''}
   <p role="status" class="billing-status"></p><div class="billing-document-preview"></div>`;
  const status=panel.querySelector('[role=status]');
  panel.onclick=async event=>{
   const button=event.target.closest('button[data-invoice]');
   if(!button)return;
   const action=button.dataset.invoice;
   button.disabled=true;
   status.textContent='';
   try{
    if(action==='preview'){
     const tx=await api('superadmin/billing/document?'+query);
     if(select.value!==transactionId)return;
     panel.querySelector('.billing-document-preview').innerHTML=`<div class="billing-estimate-card"><h4>${esc(tx.title)}</h4><dl>
      <dt>Cliente</dt><dd>${esc(tx.name)}</dd><dt>Total</dt><dd>${billingEuro(tx.gross)}</dd>
      <dt>Crédito utilizado</dt><dd>${billingEuro(tx.discount)}</dd><dt>Montante pago</dt><dd>${billingEuro(tx.paid)}</dd>
      <dt>Referência</dt><dd>${esc(tx.reference)}</dd></dl><p class="muted">Resumo interno do pagamento.</p></div>`;
    }else{
     const response=await api('superadmin/billing/invoice',{action,orderId:order.id,transactionId});
     if(action==='email')status.textContent='Email de teste aceite para '+response.to+'.';
     else await reload(order.id,'invoice');
    }
   }catch(error){status.textContent=error.message;}
   finally{button.disabled=false;}
  };
  const linkForm=panel.querySelector('form');
  if(linkForm)linkForm.onsubmit=async event=>{
   event.preventDefault();
   const button=linkForm.querySelector('button');
   button.disabled=true;
   try{
    await api('superadmin/billing/invoice',{action:'link',orderId:order.id,transactionId,reference:linkForm.elements.reference.value});
    await reload(order.id,'invoice');
   }catch(error){status.textContent=error.message;}
   finally{button.disabled=false;}
  };
 }
 select.onchange=renderInvoice;
 renderInvoice();
}
function bindPayments(){
 const form=document.querySelector('#payments-filters'),results=document.querySelector('#payments-results');
 const summary=document.querySelector('#payments-summary'),status=document.querySelector('#payments-status');
 const views=document.querySelector('#billing-views'),clear=document.querySelector('#clear-billing-summary');
 let offset=0,request=null,orders=[],view=billingView,summaryFilter='';
 async function refresh(next=0,selectedId='',section='details'){
  request?.abort();
  const current=new AbortController();
  request=current;
  const params=new URLSearchParams(new FormData(form));
  if(company)params.set('company',company);
  params.set('view',view);
  if(summaryFilter)params.set('subscription',summaryFilter);
  params.set('offset',String(next));
  status.textContent='A carregar compras…';
  document.querySelector('#payments-details').hidden=true;
  try{
   const data=await api('superadmin/payments?'+params,undefined,current.signal);
   if(current.signal.aborted||!form.isConnected)return;
   if(!data.orders.length&&next>0)return refresh(0);
   offset=data.offset;
   orders=data.orders;
   const totals=data.summary;
   const cards=[
    ['active','Subscrições ativas',totals.active],['15','A renovar em até 15 dias',totals.renewal15],
    ['10','A renovar em até 10 dias',totals.renewal10],['5','A renovar em até 5 dias',totals.renewal5],
    ['expired','Subscrições expiradas',totals.expired],['review','Pagamentos por resolver',totals.review],
   ];
   summary.innerHTML=cards.map(([key,label,count])=>`<button type="button" class="billing-stat" data-billing-summary="${key}" aria-pressed="${key===summaryFilter}"><span>${label}</span><strong>${count}</strong><small>Consultar</small></button>`).join('');
   const isPayments=view==='payments';
   status.textContent=data.total?`${offset+1}–${offset+orders.length} de ${data.total} ${isPayments?'compras':'subscrições'}`:'';
   document.querySelector('#billing-updated').textContent='Última consulta · '+paymentsDate.format(new Date());
   if(!orders.length){
    results.innerHTML=empty('wallet',isPayments?'Sem compras para mostrar':'Não existem subscrições para estes filtros.','');
    return;
   }
   const rows=orders.map(order=>{
    const states=paymentStates(order);
    const validity=order.subscription_until?subscriptionDate.format(new Date(order.subscription_until)):'—';
    const cells=isPayments?`<td>${esc(paymentsMoney.format(order.total/100))}</td><td>${states.payment}</td><td>${states.key}</td><td>${states.account}</td>`:
     `<td>${paymentBadge(esc(subscriptionLabels[order.subscription]),order.subscription==='active')}</td><td>${validity}</td>`;
    return `<tr><td><strong>${esc(order.linked_company||order.company_name)}</strong><small class="muted payments-email">${esc(order.email)}</small></td>
     <td>${esc(isPayments?order.plan:order.activePlan)}</td>${cells}
     <td><div class="billing-row-actions">
      <button type="button" data-payment-detail="${esc(order.id)}">Ver detalhes</button>
      ${order.paid_at?`<button type="button" data-payment-detail="${esc(order.id)}" data-payment-section="invoice">Faturação</button>
      <button type="button" data-payment-detail="${esc(order.id)}" data-payment-section="credit">Saldo</button>`:''}</div></td></tr>`;
   });
   results.innerHTML=table(isPayments?['Cliente','Plano','Total','Pagamento','Chave','Conta','Consulta']:
    ['Empresa','Plano','Estado','Validade','Consulta'],rows)+
    (data.total>data.pageSize?`<nav class="payments-pager" aria-label="Paginação das compras">
      <button type="button" data-payment-offset="${Math.max(0,offset-data.pageSize)}" ${offset===0?'disabled':''}>Anterior</button>
      <button type="button" data-payment-offset="${offset+data.pageSize}" ${offset+data.pageSize>=data.total?'disabled':''}>Seguinte</button>
     </nav>`:'');
   const selected=orders.find(order=>order.id===selectedId);
   if(selected)paymentDetails(selected,(orderId,nextSection)=>refresh(offset,orderId,nextSection),section);
  }catch(error){
   if(current.signal.aborted||!form.isConnected)return;
   if(error.status===401){login();return;}
   results.replaceChildren();
   status.textContent=error.message;
  }
 }
 function selectView(next){
  view=billingView=next;
  rememberPage();
  const isPayments=view==='payments';
  document.querySelector('#payments-table-title').textContent=isPayments?'Compras e ativações':'Empresas e subscrições';
  views.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.billingView===view)));
  document.querySelector('#subscription-filter').hidden=isPayments;
  document.querySelector('#payment-filter').hidden=!isPayments;
  form.elements.subscription.disabled=isPayments;
  form.elements.payment.disabled=!isPayments;
  clear.hidden=!summaryFilter;
 }
 views.onclick=event=>{
  const target=event.target.closest('button[data-billing-view]');
  if(!target)return;
  summaryFilter='';
  selectView(target.dataset.billingView);
  refresh();
 };
 summary.onclick=event=>{
  const target=event.target.closest('button[data-billing-summary]');
  if(!target)return;
  const key=target.dataset.billingSummary;
  summaryFilter=summaryFilter===key?'':key;
  form.elements.subscription.value='';
  form.elements.payment.value='';
  selectView(key==='review'&&summaryFilter?'payments':'subscriptions');
  refresh();
 };
 clear.onclick=()=>{summaryFilter='';selectView(view);refresh();};
 form.onsubmit=event=>{event.preventDefault();summaryFilter='';selectView(view);refresh();};
 document.querySelector('#payments-refresh').onclick=()=>refresh(offset);
 results.onclick=event=>{
  const detail=event.target.closest('button[data-payment-detail]');
  const pager=event.target.closest('button[data-payment-offset]');
  if(detail){
   const order=orders.find(item=>item.id===detail.dataset.paymentDetail);
   if(order)paymentDetails(order,(orderId,section)=>refresh(offset,orderId,section),detail.dataset.paymentSection);
  }
  if(pager)refresh(Number(pager.dataset.paymentOffset));
 };
 selectView(view);
 refresh(0,new URLSearchParams(location.search).get('compra')||'');
}
function settings(){return heading('Configurações','Conta, empresa e preferências.')+`<section class="panel"><div class="panel-title"><h2>Minha conta</h2>${btn('Alterar palavra-passe','password','',false)}</div><p><strong>${esc(state.user.name)}</strong> · ${esc(state.user.email)}</p></section>${state.company&&can('settings')?`<section class="panel"><div class="panel-title"><h2>Empresa</h2>${btn('Editar','company-edit',state.company.id,false)}</div><p>${esc(state.company.name)}</p></section>`:''}<section class="panel"><div class="panel-title"><h2>Aparência</h2><button data-act="theme">Alternar tema</button></div><p class="muted">Modo ${document.documentElement.dataset.theme==='dark'?'escuro':'claro'}</p></section>`;}
const field=(label,name,value='',type='text',required=false)=>`<label>${label}<input type="${type}" name="${name}" value="${esc(value)}" ${required?'required':''} ${type==='password'?'minlength="12" autocomplete="new-password"':''}></label>`;
const select=(label,name,opts,value)=>`<label>${label}<select name="${name}">${opts.map(([k,v])=>`<option value="${esc(k)}" ${String(value)===String(k)?'selected':''}>${esc(v)}</option>`).join('')}</select></label>`;
const status=v=>select('Estado','active',[['1','Ativo'],['0','Inativo']],v?'1':'0');
function form(title,content,submit,afterSave){modal.innerHTML=`<div class="dialog-head"><h2>${title}</h2><button type="button" class="ghost" data-act="close" aria-label="Fechar">×</button></div><form>${content}<div class="error" role="alert"></div><div class="actions"><button type="button" data-act="close">Cancelar</button><button type="submit" class="primary">Guardar</button></div></form>`;modal.showModal();const f=modal.querySelector('form');f.onsubmit=async e=>{e.preventDefault();const button=f.querySelector('[type=submit]');button.disabled=true;const values=Object.fromEntries(new FormData(f));if('active'in values)values.active=values.active==='1';try{await submit(values,f);modal.close();await load();toast('Alterações guardadas.');await afterSave?.();}catch(err){f.querySelector('.error').textContent=err.message;}finally{button.disabled=false;}};}
function companyForm(c){form(c?'Editar empresa':'Nova empresa',field('Nome da empresa','name',c?.name,'text',true)+field('NIF','tax_id',c?.tax_id)+field('Email','email',c?.email,'email')+(c&&superadmin()?status(c.active):''),async v=>{const r=await api('companies',{...v,id:c?.id,active:v.active??true});if(!c){company=r.id;page='dashboard';}});}
function businessForm(b){
 const first=!b&&!state.businesses.some(business=>business.active);
 const existing=new Set(state.businesses.map(business=>business.id));
 const source=company;
 form(b?'Editar negócio':'Novo negócio',
  field('Nome do negócio','name',b?.name,'text',true)+field('Atividade','activity',b?.activity)+(b?status(b.active):''),
  async values=>{
   await api('businesses',{...values,id:b?.id,company_id:company});
   if(first)page='dashboard';
  },
  first?()=>{
   if(!state||company!==source||!state.production||state.production.products.length||!can('production'))return;
   const added=state.businesses.filter(business=>business.active&&!existing.has(business.id));
   if(added.length===1)return productionForm('production-product',added[0].id);
  }:undefined);
}
function userForm(u){form(u?'Editar utilizador':'Novo utilizador',field('Nome','name',u?.name,'text',true)+field('Email','email',u?.email,'email',true)+select('Perfil','role',[['admin','Administrador'],['operator','Operador'],['viewer','Consulta']],u?.role||'operator')+field(u?'Nova palavra-passe (opcional)':'Palavra-passe (mínimo 12 caracteres)','password','','password',!u)+(u?status(u.active):'')+`<div id="permissions">${state.profiles.some(profile=>profile.active)?select('Aplicar perfil','profile-template',[['','Escolher perfil'],...state.profiles.filter(profile=>profile.active).map(profile=>[profile.id,profile.name])],''):''}<label>Permissões adicionais do operador</label><div class="checks">${Object.entries(state.permissions).filter(([k])=>k!=='users').map(([k,v])=>`<label class="check"><input type="checkbox" name="permission" value="${esc(k)}" ${u?.permissions.includes(k)?'checked':''}>${esc(v)}</label>`).join('')}</div></div>`,(v,f)=>api('users',{...v,id:u?.id,company_id:company,permissions:new FormData(f).getAll('permission')}));const role=modal.querySelector('[name=role]'),sync=()=>{modal.querySelector('#permissions').hidden=role.value!=='operator'};role.onchange=sync;sync();const template=modal.querySelector('[name="profile-template"]');if(template)template.onchange=()=>{const profile=state.profiles.find(item=>item.id===template.value);if(profile)modal.querySelectorAll('[name="permission"]').forEach(input=>{input.checked=profile.permissions.includes(input.value);});};}
async function action(a,id){if(a==='central-pin'){centralPinned=!centralPinned;localStorage.setItem('azotrace:central-menu',centralPinned?'expanded':'compact');render();document.querySelector('.central-pin')?.focus();return;}if(a==='central-home'){company='';page='dashboard';return load();}if(a==='company-card'||a==='company-directory'){company=id||'';companyDetailTab='overview';page='companies';return load();}if(a==='company-admin'){const [companyId,userId]=id.split(':');company=companyId;page='users';await load();const user=state.users.find(item=>item.id===userId);if(user)userForm(user);return;}if(a==='profile-new')return profileForm();if(a==='profile-edit')return profileForm(state.profiles.find(profile=>profile.id===id));if(a==='support-new')return supportForm();if(a==='support-open')return openSupport(id);if(a==='production-product'||a==='production-product-edit'||a==='production-batch')return productionForm(a,id);if(a==='production-list'&&state.production){page='mod:producao';render();document.getElementById('production-'+id)?.focus();return;}if(a==='production-packaging')return productionPackagingForm(id);if(a==='quality-new')return qualityForm();if(a==='quality-edit')return qualityForm(state.quality.checks.find(check=>check.id===id));if(a==='trace-batch'&&state.traceability){traceBatch=id;page='mod:rastreabilidade';render();return;}if(a==='website-edit')return websiteForm(id);if(a==='qr-associate-site'&&state.website){page='mod:website';render();return websiteForm(id);}if(a==='website-qr-saved'){[websiteQrBatch,websiteQrFormat]=id.split(':');render();return;}if(a==='website-qr-png')return downloadLabelPng();if(a==='website-qr-print')return printLabel();if(a==='website-qr-save'||a==='website-qr-create'){const create=a==='website-qr-create';await api('website/qr-labels',{company_id:company,batch_id:id,format:websiteQrFormat,action:create?'create':'save'});await load();toast(create?'QR Code criado.':'Etiqueta QR guardada.');return;}if(a==='website-unpublish'){await api('website/publications',{company_id:company,batch_id:id,published:false});await load();toast('Página retirada.');return;}if(a==='logistics-new')return logisticsForm();if(a==='logistics-event')return logisticsEventForm(id);if(a==='logistics-qr')return logisticsReceiptForm(id);if(a==='logistics-open'&&state.logistics){logisticsSelection=id;page='mod:logistica';render();document.querySelector('#logistics-details')?.focus();return;}if(a==='stock-open'&&state.stock){stockBatch=id;page='mod:stocks';render();document.querySelector('#stock-details')?.focus();return;}if(a==='management-new')return managementForm(id);if(a==='management-void')return managementVoidForm(id);if(a==='blockchain-verify')return loadBlockchain(0);if(a==='blockchain-page')return loadBlockchain(Number(id));if(a==='blockchain-lot'){blockchainBusiness='';blockchainLot=id;page='mod:blockchain';render();return loadBlockchain(0);}if(a==='production-config')return productionConfigForm(id);if(a==='production-stage-entry')return productionStageForm(id);if(a==='production-stage-history'){productionStageLot=id;page='mod:producao';render();document.querySelector('#production-stage-history')?.focus();return;}if(a==='recovery-link')return adminRecoveryLink(id);if(a==='retry')return load();if(a==='menu'){document.querySelector('.shell')?.classList.toggle('open');return;}if(a==='theme'){theme(document.documentElement.dataset.theme==='dark'?'light':'dark');if(state)render();return;}if(a==='close'){modal.close();return;}if(a==='logout'){await api('logout',{});window.history.replaceState(null,'','/entrar');page='dashboard';company='';billingView='subscriptions';login();return;}if(a==='company-new')return companyForm();if(a==='company-edit')return companyForm(state.companies.find(c=>c.id===id)||state.company);if(a==='company-open'||a==='company-payments'){company=id;page=a==='company-payments'?'payments':'dashboard';return load();}if(a==='business-new')return businessForm();if(a==='business-edit')return businessForm(state.businesses.find(b=>b.id===id));if(a==='user-new')return userForm();if(a==='user-edit')return userForm(state.users.find(u=>u.id===id));if(a==='password')return form('Alterar palavra-passe',field('Palavra-passe atual','current','','password',true)+field('Nova palavra-passe','password','','password',true),v=>api('password',v));if(a==='authorize'||a==='enable'){const m=state.modules.find(m=>m.id===id);await api('modules',{company_id:company,module_id:id,action:a,value:!(a==='authorize'?m.authorized:m.enabled)});await load();toast('Módulo atualizado.');}}
document.addEventListener('click',async e=>{const el=e.target.closest('button[data-page],button[data-act]');if(!el)return;if(el.dataset.page){page=el.dataset.page;render();return;}try{await action(el.dataset.act,el.dataset.id);}catch(err){if(err.status===401)login();else toast(err.message);}});
document.addEventListener('change',e=>{if(['website-qr-batch','website-qr-format'].includes(e.target.name)){const field=e.target.name;if(field==='website-qr-batch')websiteQrBatch=e.target.value;else websiteQrFormat=e.target.value;render();document.querySelector('[name='+field+']')?.focus();return;}if(e.target.id==='trace-batch-select'){traceBatch=e.target.value;render();document.querySelector('#trace-batch-select')?.focus();return;}if(e.target.name==='blockchain-business'||e.target.name==='blockchain-lot'){const name=e.target.name;if(name==='blockchain-business'){blockchainBusiness=e.target.value;blockchainLot='';}else blockchainLot=e.target.value;blockchainView=null;render();document.querySelector('[name='+name+']')?.focus();return;}if(e.target.name?.startsWith('statistics-filter-')){const name=e.target.name,key=name.slice('statistics-filter-'.length);statisticsFilters[key]=e.target.value;if(key==='year')statisticsFilters.month='';if(key==='business'||key==='product')statisticsFilters.batch='';if(key==='business')statisticsFilters.product='';render();document.querySelector('[name='+name+']')?.focus();return;}if(e.target.name?.startsWith('management-filter-')){const key=e.target.name.slice('management-filter-'.length);managementFilters[key]=e.target.value;if(key==='business')managementFilters.batch='';render();document.querySelector('[name='+e.target.name+']')?.focus();return;}if(e.target.id==='company-select'){blockchainBusiness='';blockchainLot='';blockchainView=null;managementFilters={year:'',business:'',batch:''},statisticsFilters={year:'',month:'',business:'',product:'',batch:''};company=e.target.value;page='dashboard';load();}});if(location.pathname.startsWith('/recuperar-palavra-passe')||location.pathname.startsWith('/redefinir-palavra-passe'))recoveryPage();else load();


function productionPage(){
 const {products,batches,business}=businessProduction();
 const canWrite=can('production');
 const hasBusiness=state.businesses.some(business=>business.active);
 const businessNames=new Map(state.businesses.map(business=>[business.id,business.name]));
 const productNames=new Map(products.map(product=>[product.id,product.name]));const batchColumns=['Código','Produto','Data de produção','Quantidade','Apresentação'];if(state.traceability)batchColumns.push('Rastreabilidade');
 const productColumns=['Produto','Negócio','Denominações e certificações','Etapas'];
 if(canWrite)productColumns.push('Ações');
 const productRows=products.map(product=>`<tr><td>${esc(product.name)}</td><td>${esc(businessNames.get(product.business_id)||'Por associar')}</td><td>${esc(product.certifications.join(', ')||'—')}</td><td>${product.configuration?.stages?.length||0}</td>${canWrite?`<td>${btn('Editar','production-product-edit',product.id,false)} ${can('production_setup')?btn('Configurar etapas','production-config',product.id,false):''}</td>`:''}</tr>`);
 const createProduct=!canWrite?'':hasBusiness?btn('Novo produto','production-product'):can('businesses')?btn('Novo negócio','business-new'):'';
 batchColumns.push('Registos de etapa');
 const batchRows=batches.map(batch=>`<tr><td>${esc(batch.code)}</td><td>${esc(productNames.get(batch.product_id))}</td><td>${esc(batch.produced_on.split('-').reverse().join('/'))}</td><td>${esc(batch.quantity.replace('.',','))} ${esc(batch.unit)}</td><td>${esc(batch.presentation||'—')} ${canWrite?btn('Editar apresentação','production-packaging',batch.id,false):''}</td>${state.traceability?`<td>${btn('Consultar','trace-batch',batch.id,false)}</td>`:''}
  <td>${btn('Ver registos','production-stage-history',batch.id,false)} ${canWrite&&products.find(item=>item.id===batch.product_id)?.configuration?.stages?.length?btn('Registar etapa','production-stage-entry',batch.id,false):''}</td></tr>`);
 return heading('Produção',business?'Produtos e lotes de '+esc(business.name):'Produtos e lotes da empresa. Seleciona um negócio no topo para filtrar.')+
  `<section class="panel" id="production-products" tabindex="-1"><div class="panel-title"><h2>Produtos</h2>${createProduct}</div>${products.length?table(productColumns,productRows):empty('production','Sem produtos',hasBusiness?'Regista o produto antes de criar lotes.':'Cria primeiro um negócio para associar aos produtos.')}</section>`+
  `<section class="panel" id="production-batches" tabindex="-1"><div class="panel-title"><h2>Lotes</h2>${canWrite&&products.length?btn('Novo lote','production-batch'):''}</div>${batches.length?table(batchColumns,batchRows):empty('production','Sem lotes','Os lotes registados aparecem aqui.')}</section>`+
  (batches.some(batch=>batch.id===productionStageLot)?productionStageHistory(batches.find(batch=>batch.id===productionStageLot)):'');
}
async function productionForm(action,target){
 if(action!=='production-batch'){
  const product=action==='production-product-edit'?state.production.products.find(item=>item.id===target):null;
  const businesses=state.businesses.filter(business=>business.active||business.id===product?.business_id);
  if(!businesses.length){
   if(can('businesses'))return businessForm();
   toast('É necessário um negócio ativo antes de criar produtos.');
   return;
  }
  const explicit=businesses.some(business=>business.id===target);
  const selected=product?.business_id||(explicit?target:selectedBusiness(businesses));
  if(!product&&explicit)setSelectedBusiness(target);
  form(product?'Editar produto':'Novo produto',
   select('Negócio','business_id',[['','Selecionar negócio'],...businesses.map(business=>[business.id,business.name])],selected)+
   field('Produto','name',product?.name,'text',true)+
   `<fieldset><legend>Denominações e certificações</legend><div class="checks">${state.productionCertifications.map(value=>`<label class="check"><input type="checkbox" name="certification" value="${esc(value)}" ${product?.certifications.includes(value)?'checked':''}>${esc(value)}</label>`).join('')}</div></fieldset>`,
   async (values,element)=>{
    await api('production/products',{id:product?.id,name:values.name,business_id:values.business_id,certifications:new FormData(element).getAll('certification'),company_id:company});
    if(!product)setSelectedBusiness(values.business_id);
   });
  modal.querySelector('[name="business_id"]').required=true;
  return;
 }
 const {business,products}=businessProduction();
 if(!business){toast('Seleciona o negócio no topo antes de criar um lote.');document.querySelector('#active-business')?.focus();return;}
 if(!products.length){toast('Cria primeiro um produto neste negócio.');return;}
 const options=products.map(product=>[product.id,product.name]);
 const packaging=await import('/packaging.mjs');
 const units=['g','kg','t','mL','cL','dL','L','hL','m³','unidade','dúzia','embalagem','saco','caixa','garrafa','frasco','lata','bidão','palete'];
 const unitField=`<label>Unidade<input name="unit" list="production-units" maxlength="30" required></label><datalist id="production-units">${units.map(unit=>`<option value="${esc(unit)}"></option>`).join('')}</datalist>`;
 form('Novo lote',
  `<p class="muted">Negócio · <strong>${esc(business.name)}</strong></p>`+
  select('Produto','product_id',options,options[0][0])+field('Código do lote','code','','text',true)+
  field('Data de produção','produced_on','','date',true)+field('Quantidade','quantity','','text',true)+
  unitField+packagingEditor(),
  (values,element)=>api('production/batches',{...values,business_id:business.id,packaging:readPackaging(element),company_id:company}));
 bindPackaging(modal.querySelector('form'),packaging);
}
function packagingEditor(){
 return `<details class="website-section" data-packaging-editor><summary>Como vai vender este lote?</summary>
  <p>Prepara parte do lote em sacos, caixas ou outras embalagens. O restante fica à peça ou a granel, conforme a unidade do lote.</p>
  <div data-pack-list></div><div class="actions"><button type="button" data-add-pack>Adicionar embalagem</button>
  <button type="button" data-add-cut hidden>Preparar produto cortado</button></div><p role="status" data-pack-total></p></details>`;
}
function readPackaging(element){
 return [...element.querySelectorAll('[data-pack-row]')].map(row=>{
  const value=name=>row.querySelector(`[name="${name}"]`).value.trim();
  const item={name:value('pack-name'),packages:value('pack-count'),quantityPerPackage:value('pack-amount'),unit:value('pack-unit'),sourceQuantity:value('pack-source')};
  if(row.dataset.packRow==='cut')item.afterCut={weight:value('cut-weight'),unit:value('cut-unit')};
  return item;
 });
}
function bindPackaging(element,helpers,existing,initial=[]){
 const editor=element.querySelector('[data-packaging-editor]');
 const list=editor.querySelector('[data-pack-list]');
 const add=editor.querySelector('[data-add-pack]'),cut=editor.querySelector('[data-add-cut]');
 const total=()=>existing?.quantity||element.elements.quantity.value;
 const unit=()=>existing?.unit||element.elements.unit.value.trim();
 const info=editor.querySelector('[data-pack-total]');
 function append(item={}){
  const isCut=!!item.afterCut;
  const defaultUnit=item.unit||(isCut?'g':unit());
  const choices=[...new Set([defaultUnit,unit(),...helpers.packagingUnits].filter(Boolean))].map(value=>[value,value]);
  list.insertAdjacentHTML('beforeend',`<fieldset class="website-section" data-pack-row="${isCut?'cut':'pack'}"><legend>${isCut?'Produto cortado':'Embalagem'}</legend>
   ${field('Tipo de embalagem','pack-name',item.name,'text',true)}
   ${isCut?`<input type="hidden" name="pack-count" value="">${field('Peso após o corte','cut-weight',item.afterCut.weight,'text',true)}
    ${select('Unidade do peso','cut-unit',[['kg','kg'],['g','g']],item.afterCut.unit)}`:field('Número de embalagens','pack-count',item.packages,'number',true)}
   ${field('Quantidade por embalagem','pack-amount',item.quantityPerPackage,'text',true)}
   ${select('Unidade por embalagem','pack-unit',isCut?[['g','g'],['kg','kg']]:choices,defaultUnit)}
   <div data-pack-source>${field('Quantidade retirada do lote','pack-source',item.sourceQuantity)}</div>
   <p role="status" data-pack-result></p><button type="button" data-drop-pack>Retirar preparação</button></fieldset>`);
 }
 function refresh(){
  const measure=unit();
  const entries=readPackaging(element);
  const balance=helpers.packagingBalance(total(),measure,entries);
  cut.hidden=helpers.convertQuantity(1,measure,'unidade')===undefined;
  add.disabled=cut.disabled=entries.length>=30||Number(total().replace(',','.'))<=0||!measure;
  [...list.children].forEach((row,index)=>{
   const entry=entries[index],result=balance.items[index];
   const manual=entry.afterCut||helpers.convertQuantity(1,entry.unit,measure)===undefined;
   const source=row.querySelector('[data-pack-source]');
   source.hidden=!manual;
   source.querySelector('input').required=!!manual;
   if(!manual)source.querySelector('input').value='';
   row.querySelector('[data-pack-result]').textContent=result.label||'Preenche as quantidades para calcular a apresentação.';
  });
  info.textContent=balance.left<0?'As embalagens ultrapassam a quantidade total do lote.':
   balance.items.some(item=>!item.valid)?'Completa as embalagens para calcular o restante.':
   measure&&Number(total().replace(',','.'))>0?`Preparado: ${balance.allocated} ${measure} · ${balance.looseLabel}: ${balance.left} ${measure}`:'Indica a quantidade e a unidade do lote.';
 }
 for(const item of initial)append(item);
 editor.open=initial.length>0||!!existing;
 editor.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(button===add)append({name:'saco'});
  else if(button===cut)append({name:'couvete',afterCut:{weight:'',unit:'kg'}});
  else if(button?.hasAttribute('data-drop-pack'))button.closest('[data-pack-row]').remove();
  else return;
  refresh();
 });
 element.addEventListener('input',refresh);
 element.addEventListener('change',refresh);
 refresh();
}
async function productionPackagingForm(batchId){
 const batch=state.production.batches.find(item=>item.id===batchId);
 if(!batch)return;
 const helpers=await import('/packaging.mjs');
 form('Apresentação do lote '+esc(batch.code),`<p>Quantidade do lote: <strong>${esc(batch.quantity.replace('.',','))} ${esc(batch.unit)}</strong></p>`+packagingEditor(),
  (values,element)=>api('production/packaging',{batch_id:batchId,company_id:company,packaging:readPackaging(element)}));
 bindPackaging(modal.querySelector('form'),helpers,batch,batch.packaging);
}

function qualityPage(){
 const {kinds,outcomes}=state.quality;
 const checks=businessRecords(state.quality.checks),business=currentBusiness();
 const writable=can('quality');
 const create=writable?btn('Novo registo','quality-new'):'';
 const rows=checks.map(check=>{
  const date=check.checked_on.split('-').reverse().join('/');
  return `<tr><td><strong>${esc(check.title)}</strong></td><td>${esc(kinds[check.kind])}</td><td>${esc(date)}</td><td>${esc(check.batch_code||'—')}</td><td><span class="badge ${check.outcome==='conforming'?'':'off'}">${esc(outcomes[check.outcome])}</span></td><td>${esc(check.notes||'—')}</td>${writable?`<td>${btn('Editar','quality-edit',check.id,false)}</td>`:''}</tr>`;
 });
 const columns=['Registo','Tipo','Data','Lote','Resultado','Observações'];
 if(writable)columns.push('Ações');
 return heading('Qualidade',business?'Controlos e análises de '+esc(business.name):'Controlos e análises da empresa',create)+
  `<section class="panel">${checks.length?table(columns,rows):empty('quality','Sem registos de qualidade','Adiciona um controlo ou uma análise para acompanhar os resultados.')}</section>`;
}
function qualityForm(check){
 const {kinds,outcomes}=state.quality;
 const business=currentBusiness(),lots=businessProduction()?.batches||[];
 if(business&&!lots.length&&!check?.batch_id){toast('Regista primeiro um lote neste negócio.');return;}
 const options=[[ '',business?'Selecionar lote':'Sem lote'],...lots.map(batch=>[batch.id,batch.code])];
 if(check?.batch_id&&!options.some(([id])=>id===check.batch_id)){
  options.push([check.batch_id,check.batch_code]);
 }
 const notes=`<label>Observações<textarea name="notes" rows="4" maxlength="2000">${esc(check?.notes)}</textarea></label>`;
 form(check?'Editar registo de qualidade':'Novo registo de qualidade',
  field('Designação','title',check?.title,'text',true)+
  select('Tipo','kind',Object.entries(kinds),check?.kind||'control')+
  field('Data','checked_on',check?.checked_on,'date',true)+
  select('Resultado','outcome',Object.entries(outcomes),check?.outcome||'pending')+
  select('Lote','batch_id',options,check?.batch_id||'')+notes,
  values=>api('quality/checks',{...values,id:check?.id,company_id:company,business_id:business?.id}));
 if(business)modal.querySelector('[name="batch_id"]').required=true;
}

function traceabilityPage(){
 const header=heading('Rastreabilidade','Consulta a produção, a qualidade e os movimentos por lote.');
 const production=businessProduction();
 if(!production)return header+`<section class="panel">${empty('trace','Produção indisponível','Ativa Produção para consultar os lotes desta empresa.')}</section>`;
 if(!production.batches.length)return header+`<section class="panel">${empty('trace','Sem lotes','Regista um lote em Produção para consultar a sua rastreabilidade.','<button data-page="mod:producao">Abrir Produção</button>')}</section>`;
 const products=new Map(production.products.map(product=>[product.id,product]));
 const batch=production.batches.find(item=>item.id===traceBatch)||production.batches[0];
 const product=products.get(batch.product_id);
 const options=production.batches.map(item=>[item.id,item.code+' · '+products.get(item.product_id).name]);
 const date=batch.produced_on.split('-').reverse().join('/');
 const infoRows=[['Produto',product.name],['Data de produção',date],
  ['Quantidade',batch.quantity.replace('.',',')+' '+batch.unit],
  ['Denominações e certificações',product.certifications.join(', ')||'—']];
 let checks='<p class="muted">Ativa Qualidade para consultar os controlos e análises associados ao lote.</p>';
 if(state.quality){
  const {kinds,outcomes}=state.quality;
  const rows=state.quality.checks.filter(item=>item.batch_id===batch.id).map(check=>
   `<tr><td>${esc(check.checked_on.split('-').reverse().join('/'))}</td><td>${esc(check.title)}</td><td>${esc(kinds[check.kind])}</td><td>${esc(outcomes[check.outcome])}</td><td>${esc(check.notes||'—')}</td></tr>`);
  checks=rows.length?table(['Data','Registo','Tipo','Resultado','Observações'],rows):'<p class="muted">Este lote ainda não tem registos de qualidade associados.</p>';
 }
 return header+
  `<section class="panel"><label>Lote<select id="trace-batch-select">${options.map(([id,label])=>`<option value="${esc(id)}" ${id===batch.id?'selected':''}>${esc(label)}</option>`).join('')}</select></label></section>`+
  `<section class="panel"><div class="panel-title"><h2>Produção do lote ${esc(batch.code)}</h2></div>${table(['Campo','Informação'],infoRows.map(([label,value])=>`<tr><th scope="row">${esc(label)}</th><td>${esc(value)}</td></tr>`))}</section>`+
  `<section class="panel"><div class="panel-title"><h2>Qualidade do lote</h2></div>${checks}</section>`+
  productionStageHistory(batch)+(state.logistics?traceLogistics(batch.id):'')+
  (state.stock?.some(item=>item.id===batch.id)?`<section class="panel">${btn('Ver stock do lote','stock-open',batch.id,false)}</section>`:'')+
  (state.blockchain?`<section class="panel">${btn('Ver diário Blockchain','blockchain-lot',batch.id,false)}</section>`:'');
}

function websitePage(){
 const {publications,origin}=state.website;
 const lots=businessRecords(state.website.lots);
 const byLot=new Map(publications.map(item=>[item.batch_id,item]));
 const local=new URL(origin).hostname==='127.0.0.1';
 const temporary=new URL(origin).hostname.endsWith('.trycloudflare.com');
 const rows=lots.map(lot=>{
  const item=byLot.get(lot.id);
  const path=item?.published?'/lote/'+item.id:'';
  const actions=path?`<a href="${esc(path)}" target="_blank" rel="noopener">Ver página</a>`:'';
  const edit=can('website')?btn(item?.published?'Editar':item?'Republicar':'Publicar','website-edit',lot.id,false):'';
  const withdraw=can('website')&&path?btn('Retirar','website-unpublish',lot.id,false):'';
  return `<tr><td>${esc(lot.code)}</td><td>${esc(lot.product_name)}</td><td><span class="badge ${path?'':'off'}">${path?'Publicada':'Por publicar'}</span></td><td>${actions} ${edit} ${withdraw}</td></tr>`;
 });
 return heading('Website','Publica uma página personalizada para cada lote.')+
  (local?'<div class="notice">As páginas publicadas estão acessíveis apenas neste computador.</div>':
   temporary?'<div class="notice">O site usa um endereço temporário de teste.</div>':'')+
  `<section class="panel">${rows.length?table(['Lote','Produto','Página','Ações'],rows):empty('globe','Sem lotes','Regista um lote em Produção para poder publicar a sua página.')}</section>`;
}
function websiteLabelsPage(){
 const {targets,origin,qrFormats,qrLabels}=state.qr;
 const lots=businessRecords(state.qr.lots);
 const header=heading('Gerar QR Code','Cria e imprime etiquetas para os teus lotes.');
 if(!lots.length)return header+`<section class="panel">${empty('qr','Sem lotes','Regista um lote em Produção para criar etiquetas.')}</section>`;
 const lot=lots.find(item=>item.id===websiteQrBatch)||lots[0];
 const format=qrFormats[websiteQrFormat];
 const destination=targets.find(item=>item.batch_id===lot.id);
 const active=!!destination?.active_id;
 const published=!!(state.website&&destination?.published);
 const dateOptions={dateStyle:'short',timeStyle:'short',timeZone:'Atlantic/Azores'};
 const query=new URLSearchParams({batch_id:lot.id,company_id:company,format:websiteQrFormat});
 const image='/api/website/qr-labels?'+query;
 const target=origin+'/lote/'+(destination?.id||lot.id);
 const saved=qrLabels.map(label=>{
  const savedLot=lots.find(item=>item.id===label.batch_id);
  if(!savedLot)return '';
  return `<tr><td>${esc(new Date(label.saved_at).toLocaleString('pt-PT',dateOptions))}</td><td>${esc(savedLot.product_name)}</td><td>${esc(savedLot.code)}</td>
   <td>${esc(qrFormats[label.format].name)}</td><td><a href="${esc(label.url)}" target="_blank" rel="noopener">Abrir página</a></td>
   <td>${btn('Selecionar','website-qr-saved',label.batch_id+':'+label.format,false)}</td></tr>`;
 });
 const status=active||published?`<p><a href="${esc(target)}" target="_blank" rel="noopener">${published?'Abrir site publicado':'Abrir ficha pública do lote'}</a></p>`:
  '<p class="notice">Ao criar o QR Code, disponibilizas uma ficha pública com o produto, o lote, a data e as certificações.</p>';
 const siteAction=state.website&&can('website')?btn(published?'Editar site associado':'Associar a um site','qr-associate-site',lot.id,false):
  !state.website&&can('modules')?'<p class="muted">Opcional: ativa o módulo Website para publicar um site neste mesmo QR Code.</p>':'';
 const labelActions=active?`<button data-act="website-qr-png">Descarregar PNG</button>
  <a class="button" href="${esc(image)}&amp;download=1" download>Descarregar SVG</a>
  <button data-act="website-qr-print">Imprimir</button>
  ${can('qr')?btn('Guardar QR','website-qr-save',lot.id,false):''}`:
  can('qr')?btn('Criar QR Code','website-qr-create',lot.id):'';
 const host=new URL(origin).hostname;
 const localNote=host==='127.0.0.1'?'<p class="notice">O endereço atual é local. Para abrir no telemóvel fora deste computador, configura um endereço público.</p>':
  host.endsWith('.trycloudflare.com')?'<p class="notice">O QR usa o endereço temporário de teste. Se o endereço mudar, volta a gerar a etiqueta.</p>':'';
 return header+
  `<div class="dashboard-grid"><section class="panel"><div class="panel-title"><h2>Configurar etiqueta</h2></div>
  ${select('Lote','website-qr-batch',lots.map(item=>[item.id,item.code+' · '+item.product_name]),lot.id)}
  ${select('Formato de etiqueta','website-qr-format',Object.entries(qrFormats).map(([key,value])=>[key,value.name]),websiteQrFormat)}
  <p>${format.width} × ${format.height} mm${format.rows>1?' · '+format.rows*format.columns+' etiquetas':''}</p>
  <p class="qr-destination">${esc(target)}</p>${status}${localNote}${siteAction}
  </section><section class="panel"><div class="panel-title"><h2>Pré-visualização</h2></div>
   <img id="website-qr-preview" class="qr-label-preview" src="${esc(image)}" alt="Etiqueta QR do lote ${esc(lot.code)}" data-width="${format.width}" data-height="${format.height}">
   <div class="qr-label-actions">${labelActions}</div></section></div>
  <section class="panel"><div class="panel-title"><h2>QR Codes guardados</h2></div>
  ${saved.length?table(['Data','Produto','Lote','Formato','Endereço','Ações'],saved):'<p class="muted">Ainda não há etiquetas guardadas.</p>'}</section>`;
}
async function downloadLabelPng(){
 const image=document.querySelector('#website-qr-preview');
 await image.decode();
 const canvas=document.createElement('canvas');
 canvas.width=Math.round(Number(image.dataset.width)*300/25.4);
 canvas.height=Math.round(Number(image.dataset.height)*300/25.4);
 const context=canvas.getContext('2d');
 context.fillStyle='white';
 context.fillRect(0,0,canvas.width,canvas.height);
 context.drawImage(image,0,0,canvas.width,canvas.height);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 if(!blob)throw new Error('Não foi possível gerar a etiqueta PNG.');
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;
 link.download='azotrace-etiqueta-'+websiteQrFormat+'.png';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function printLabel(){
 const preview=document.querySelector('#website-qr-preview');
 await preview.decode();
 const sheet=document.createElement('div');
 sheet.id='qr-print-sheet';
 const image=new Image();
 image.src=preview.src;
 image.style.width=preview.dataset.width+'mm';
 image.style.height=preview.dataset.height+'mm';
 sheet.append(image);
 document.body.append(sheet);
 try{
  await image.decode();
  window.print();
 }finally{sheet.remove();}
}
const websiteText=(label,name,value='',limit=2000)=>`<label>${label}<textarea name="${name}" rows="4" maxlength="${limit}">${esc(value)}</textarea></label>`;
function websiteImageSlot(key,label,item){
 return `<fieldset class="website-image"><legend>${label}</legend>
  ${item?.image?`<img src="${esc(item.image)}" alt="" class="website-image-preview">`:''}
  <label>Escolher imagem<input type="file" name="${key}" accept="image/jpeg,image/png,image/webp"></label>
  ${field('Texto alternativo',key+'-alt',item?.alt)}
  ${item?.image?`<label class="check"><input type="checkbox" name="${key}-remove">Retirar imagem atual</label>`:''}</fieldset>`;
}
function websiteSection(section={}){
 return `<fieldset class="website-section" data-custom-section><legend>Secção personalizada</legend>
  ${field('Nome no menu','section-label',section.label)}
  ${field('Título da secção','section-title',section.title)}
  ${websiteText('Texto','section-text',section.text,4000)}
  <button type="button" class="ghost" data-section-remove>Retirar secção</button>
 </fieldset>`;
}
function websiteItems(label,limit,items,render){
 return Array.from({length:limit},(_,index)=>{
  const item=items?.[index]||{};
  return `<details class="website-section"><summary>${label} ${index+1}${item.title||item.label?' · '+esc(item.title||item.label):''}</summary>${render(index,item)}</details>`;
 }).join('');
}
async function websiteImage(values,key,current){
 const file=values.get(key);
 if(file?.size){
  if(file.size>524288)throw new Error('Cada imagem pode ter até 512 KB.');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Escolhe uma imagem JPG, PNG ou WebP.');
  return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));
   reader.readAsDataURL(file);
  });
 }
 return values.has(key+'-remove')?'':current||'';
}
async function websiteForm(batchId){
 const {lots,publications,templates}=state.website;
 const lot=businessRecords(lots).find(item=>item.id===batchId);
 if(!lot)return;
 const existing=publications.find(item=>item.batch_id===batchId);
 const response=existing?await api('website/publications?'+new URLSearchParams({company,batch:batchId})):null;
 const content=response?.content||{};
 const gallery=content.gallery||[];
 const history=content.history||{};
 const contact=content.contact||{};
 const editorCompany=company;
 const groups=[
  ['model','Modelo',existing?`<p>O template ficou fixo na primeira publicação. Podes atualizar o conteúdo nos outros separadores.</p>
   <input type="hidden" name="template_id" value="${esc(existing.template_id)}"><div class="website-template-options">
    <figure class="website-fixed-template"><img src="/website/${esc(existing.template_id)}-preview.webp" alt=""><figcaption>${esc(templates[existing.template_id])}</figcaption></figure>
   </div>`:`<div class="website-template-options">${Object.entries(templates).map(([id,name])=>`<label><img src="/website/${id}-preview.webp" alt=""><span><input type="radio" name="template_id" value="${id}" ${id==='template-1'?'checked':''}>${esc(name)}</span></label>`).join('')}</div>`],
  ['content','Textos e imagens',field('Título da página','website-title',content.title||lot.product_name)+
   websiteText('Apresentação do produto','description',existing?.description)+
   '<p class="muted">Imagens em JPG, PNG ou WebP até 512 KB cada.</p>'+
   websiteImageSlot('cover','Imagem de capa',{image:content.cover,alt:content.coverAlt})+
   field('Título da galeria','gallery-title',content.galleryTitle)+websiteText('Apresentação da galeria','gallery-intro',content.galleryIntro,300)+
   websiteItems('Imagem da galeria',8,gallery,(index,item)=>websiteImageSlot('gallery-'+index,'Imagem',item))],
  ['history','História',field('Título','history-title',history.title)+websiteText('Introdução','history-intro',history.intro,300)+
   websiteText('História da empresa','history-text',history.text,4000)+websiteImageSlot('history-image','Imagem da história',history)+
   websiteItems('Destaque',3,history.highlights,(index,item)=>
    field('Título','highlight-title-'+index,item.title)+websiteText('Texto','highlight-text-'+index,item.text,500))],
  ['recipes','Receitas',field('Título da secção','recipe-title',content.recipeTitle)+websiteText('Introdução','recipe-intro',content.recipeIntro,300)+
   websiteItems('Receita',3,content.recipes,(index,item)=>
    field('Título da receita','recipe-name-'+index,item.title)+field('Categoria','recipe-category-'+index,item.category)+
    websiteText('Descrição','recipe-description-'+index,item.description,1200)+
    websiteText('Ingredientes (um por linha)','recipe-ingredients-'+index,item.ingredients,4000)+
    websiteText('Preparação (uma etapa por linha)','recipe-preparation-'+index,item.preparation,5000)+
    websiteImageSlot('recipe-image-'+index,'Imagem da receita',item))],
  ['production','Produção',field('Título da secção','production-title',content.productionTitle)+websiteText('Introdução','production-intro',content.productionIntro,300)+
   websiteItems('Etapa',7,content.stages,(index,item)=>
    field('Título da etapa','stage-title-'+index,item.title)+websiteText('Texto','stage-text-'+index,item.text,1200)+
    websiteImageSlot('stage-image-'+index,'Imagem da etapa',item))],
  ['information','Mais informação',field('Título nos motores de pesquisa','seo-title',content.seoTitle)+
   websiteText('Descrição nos motores de pesquisa','seo-description',content.seoDescription,300)+
   websiteItems('Característica do produto',8,content.productFacts,(index,item)=>
    field('Nome','fact-label-'+index,item.label)+websiteText('Descrição','fact-text-'+index,item.text,1200))+
   websiteText('Morada pública','contact-address',contact.address,360)+field('Email público','contact-email',contact.email,'email')+
   field('Telefone público','contact-phone',contact.phone)+websiteText('Horário','contact-schedule',contact.schedule,240)+
   field('Marca no rodapé','footer-brand',content.footerBrand)+field('Texto do rodapé','footer-text',content.footerText)],
  ['menu','Menu',field('Nome no menu para o lote','lot-label',content.lotLabel||'Informação do lote')+
   field('Nome no menu para as imagens','gallery-label',content.galleryLabel||'Galeria')+
   field('Nome no menu para a história','history-label',history.label||'História')+
   field('Nome no menu para a produção','production-label',content.productionLabel||'Produção')+
   field('Nome no menu para as receitas','recipe-label',content.recipeLabel||'Receitas')+
   field('Nome no menu para os contactos','contact-label',contact.label||'Contacto')+
   `<div id="website-sections">${(content.sections||[]).map(websiteSection).join('')}</div><button type="button" data-section-add>Adicionar secção ao menu</button>`],
 ];
 const controls=`<div class="website-editor-nav" aria-label="Secções do editor">${groups.map(([key,label],index)=>`<button type="button" data-website-tab="${key}" aria-pressed="${index===0}">${label}</button>`).join('')}</div>`;
 const panels=groups.map(([key,,markup],index)=>`<section data-website-panel="${key}" ${index?'hidden':''}>${markup}</section>`).join('');
 async function payload(element){
  const values=new FormData(element);
  const value=name=>String(values.get(name)||'');
  const indexed=(count,build)=>Array.from({length:count},(_,index)=>build(index));
  const image=async (key,current)=>({image:await websiteImage(values,key,current),alt:value(key+'-alt')});
  const [cover,historyPhoto,photos,recipes,stages]=await Promise.all([
   image('cover',content.cover),image('history-image',history.image),
   Promise.all(indexed(8,index=>image('gallery-'+index,gallery[index]?.image))),
   Promise.all(indexed(3,async index=>({
    title:value('recipe-name-'+index),category:value('recipe-category-'+index),description:value('recipe-description-'+index),
    ingredients:value('recipe-ingredients-'+index),preparation:value('recipe-preparation-'+index),
    ...await image('recipe-image-'+index,content.recipes?.[index]?.image),
   }))),
   Promise.all(indexed(7,async index=>({
    title:value('stage-title-'+index),text:value('stage-text-'+index),...await image('stage-image-'+index,content.stages?.[index]?.image),
   }))),
  ]);
  const sections=[...element.querySelectorAll('#website-sections > .website-section')].map(section=>({
   label:section.querySelector('[name="section-label"]').value,
   title:section.querySelector('[name="section-title"]').value,
   text:section.querySelector('[name="section-text"]').value,
  }));
  return {
   company_id:editorCompany,batch_id:batchId,published:true,template_id:values.get('template_id'),description:values.get('description'),
   content:{title:values.get('website-title'),lotLabel:values.get('lot-label'),galleryLabel:values.get('gallery-label'),
    cover:cover.image,coverAlt:cover.alt,gallery:photos,sections,
    seoTitle:value('seo-title'),seoDescription:value('seo-description'),galleryTitle:value('gallery-title'),galleryIntro:value('gallery-intro'),
    history:{label:value('history-label'),title:value('history-title'),intro:value('history-intro'),text:value('history-text'),...historyPhoto,
     highlights:indexed(3,index=>({title:value('highlight-title-'+index),text:value('highlight-text-'+index)}))},
    recipeLabel:value('recipe-label'),recipeTitle:value('recipe-title'),recipeIntro:value('recipe-intro'),recipes,
    productionLabel:value('production-label'),productionTitle:value('production-title'),productionIntro:value('production-intro'),stages,
    productFacts:indexed(8,index=>({label:value('fact-label-'+index),text:value('fact-text-'+index)})),
    contact:{label:value('contact-label'),address:value('contact-address'),email:value('contact-email'),phone:value('contact-phone'),schedule:value('contact-schedule')},
    footerBrand:value('footer-brand'),footerText:value('footer-text')},
  };
 }
 form('Página do lote '+esc(lot.code),`<div class="website-editor">
  <div class="website-editor-fields">${controls}<div class="website-fields-scroll">${panels}</div></div>
  <aside class="website-preview-pane" aria-label="Pré-visualização">
   <div class="website-preview-header"><h3>Pré-visualização</h3><button type="button" data-website-full>Ver site completo</button></div>
   <div class="website-preview-status muted" role="status">A preparar a página…</div>
   <iframe sandbox="allow-same-origin" title="Pré-visualização da página do lote" class="website-preview"></iframe>
  </aside>
 </div>`,
  async (values,element)=>api('website/publications',await payload(element)));
 const element=modal.querySelector('form');
 const publish=element.querySelector('[type=submit]');
 publish.textContent=existing?.published?'Atualizar página':'Publicar página';
 const frame=element.querySelector('.website-preview');
 const previewStatus=element.querySelector('.website-preview-status');
 let previewTimer,previewRequest,previewPosition=null,visibleSection='';
 function previewDraft(draft){
  draft.content.sections=draft.content.sections.filter(section=>section.label.trim()&&section.text.trim());
  draft.content.recipes=draft.content.recipes.filter(recipe=>recipe.title.trim());
  return draft;
 }
 async function openFullPreview(){
  const full=document.createElement('dialog');
  full.className='website-full-preview';
  full.setAttribute('aria-label','Pré-visualização do site completo');
  full.innerHTML=`<div class="website-preview-header"><h2>Pré-visualização do site completo</h2><button type="button" autofocus>Voltar ao editor</button></div>
   <p role="status">A preparar a página…</p><iframe class="website-preview" sandbox="allow-same-origin" title="Site completo do lote"></iframe>`;
  const request=new AbortController();
  full.querySelector('button').addEventListener('click',()=>full.close());
  full.addEventListener('close',()=>{request.abort();full.remove();},{once:true});
  document.body.append(full);
  full.showModal();
  const status=full.querySelector('[role="status"]');
  try{
   const draft=previewDraft(await payload(element));
   if(request.signal.aborted)return;
   const preview=await api('website/preview',draft,request.signal);
   if(request.signal.aborted)return;
   full.querySelector('iframe').srcdoc=preview.html;
   status.textContent='';
  }catch(failure){
   if(!request.signal.aborted)status.textContent=failure.message;
  }
 }
 function previewSection(control){
  const custom=control.closest('.website-section[data-custom-section]');
  if(custom){
   const populated=[...element.querySelectorAll('#website-sections > .website-section')].filter(section=>
    section.querySelector('[name="section-label"]').value.trim()&&section.querySelector('[name="section-text"]').value.trim());
   const index=populated.indexOf(custom);
   if(index>=0)return 'secao-'+(index+1);
  }
  const name=control.name||'';
  if(name.startsWith('gallery-'))return 'galeria';
  if(name.startsWith('history-')||name.startsWith('highlight-'))return 'historia';
  if(name.startsWith('recipe-'))return 'receitas';
  if(name.startsWith('stage-')||name.startsWith('production-'))return 'producao';
  if(name.startsWith('contact-'))return 'contacto';
  if(name.startsWith('fact-')||name==='lot-label')return 'lote';
  if(name.startsWith('footer-'))return 'rodape';
  return 'inicio';
 }
 frame.addEventListener('load',()=>{
  if(!previewPosition)return;
  const document=frame.contentDocument;
  const target=previewPosition.section==='rodape'?document?.querySelector('.site-footer'):document?.getElementById(previewPosition.section);
  if(!target)return;
  const view=frame.contentWindow;
  const recipes=target.id==='receitas'?[...target.querySelectorAll('.lot-recipe')]:[];
  if(previewPosition.recipe>=0&&recipes[previewPosition.recipe])recipes[previewPosition.recipe].open=true;
  const anchor=recipes[previewPosition.recipe]||target;
  const offset=previewPosition.scroll??(anchor.getBoundingClientRect().top+view.scrollY);
  view.scrollTo({top:Math.max(0,offset),behavior:'instant'});
  visibleSection=previewPosition.section;
 });
 function schedulePreview(delay=350,section='inicio',recipe=-1){
  clearTimeout(previewTimer);
  previewRequest?.abort();
  const request=new AbortController();
  previewRequest=request;
  previewTimer=setTimeout(async()=>{
   if(!element.isConnected||!modal.open)return;
   try{
    const draft=await payload(element);
    if(request.signal.aborted)return;
    const displayedRecipe=draft.content.recipes.slice(0,Math.max(0,recipe)).filter(item=>item.title.trim()).length;
    const showRecipe=recipe>=0&&draft.content.recipes[recipe]?.title.trim();
    const preview=await api('website/preview',previewDraft(draft),request.signal);
    if(request.signal.aborted||!element.isConnected||!modal.open)return;
    previewPosition={section,recipe:showRecipe?displayedRecipe:-1,scroll:section===visibleSection&&recipe<0?frame.contentWindow?.scrollY:null};
    frame.srcdoc=preview.html;
    previewStatus.textContent='';
   }catch(failure){
    if(!request.signal.aborted&&element.isConnected&&modal.open)previewStatus.textContent=failure.message;
   }
  },delay);
 }
 const refreshFromInput=event=>{
  const recipe=/^recipe-(?:name|category|description|ingredients|preparation|image)-(\d)(?:-|$)/.exec(event.target.name||'');
  schedulePreview(350,previewSection(event.target),recipe?Number(recipe[1]):-1);
 };
 element.addEventListener('input',refreshFromInput);
 element.addEventListener('change',refreshFromInput);
 modal.addEventListener('close',()=>{
  clearTimeout(previewTimer);
  previewRequest?.abort();
 },{once:true});
 element.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.hasAttribute('data-website-full')){void openFullPreview();return;}
  const list=element.querySelector('#website-sections');
  const add=element.querySelector('[data-section-add]');
  if(button===add&&list.children.length<5)list.insertAdjacentHTML('beforeend',websiteSection());
  if(button.hasAttribute('data-section-remove')){
   button.closest('.website-section').remove();
   schedulePreview(350,visibleSection||'inicio');
  }
  add.disabled=list.children.length>=5;
  const tab=button.dataset.websiteTab;
  if(!tab)return;
  for(const panel of element.querySelectorAll('[data-website-panel]'))panel.hidden=panel.dataset.websitePanel!==tab;
  for(const control of element.querySelectorAll('[data-website-tab]'))control.setAttribute('aria-pressed',String(control===button));
  element.querySelector('.website-fields-scroll').scrollTop=0;
  const section={model:'inicio',content:'inicio',history:'historia',recipes:'receitas',production:'producao',information:'lote'}[tab];
  if(section)schedulePreview(0,section);
 });
 element.querySelector('[data-section-add]').disabled=element.querySelector('#website-sections').children.length>=5;
 schedulePreview(0);
}

function logisticsLatestEvents(){
 const latest=new Map();
 for(const event of state.logistics.events){
  if(!latest.has(event.shipment_id))latest.set(event.shipment_id,event);
 }
 return latest;
}
function traceLogistics(batchId){
 const latest=logisticsLatestEvents();
 const shipments=state.logistics.shipments.filter(shipment=>shipment.batch_id===batchId);
 const rows=shipments.map(shipment=>`<tr><td>${esc(shipment.reference)}</td><td>${esc(shipment.destination)}</td><td>${esc(state.logistics.statuses[latest.get(shipment.id)?.status||'planned'])}</td><td>${btn('Consultar','logistics-open',shipment.id,false)}</td></tr>`);
 return `<section class="panel"><div class="panel-title"><h2>Expedições do lote</h2></div>${rows.length?table(['Referência','Destino','Estado','Ações'],rows):'<p class="muted">Sem expedições associadas a este lote.</p>'}</section>`;
}
function logisticsPage(){
 const {statuses,transitions,events,receiptLinks,origin,directions}=state.logistics;
 const shipments=businessRecords(state.logistics.shipments);
 const writable=can('logistics');
 const latest=logisticsLatestEvents();
 const rows=shipments.map(shipment=>{
  const status=latest.get(shipment.id)?.status||'planned';
  return `<tr><td><strong>${esc(shipment.reference)}</strong></td><td>${esc(shipment.batch_code||'—')}</td><td>${esc(shipment.destination)}</td><td>${esc(shipment.carrier||'—')}</td><td><span class="badge ${status==='cancelled'?'off':''}">${esc(statuses[status])}</span></td><td>${btn('Consultar','logistics-open',shipment.id,false)}</td></tr>`;
 });
 const shipment=shipments.find(item=>item.id===logisticsSelection);
 let details='';
 if(shipment){
  const progress=events.filter(event=>event.shipment_id===shipment.id);
  const receiptLink=receiptLinks.find(link=>link.shipment_id===shipment.id);
  const qrPath=receiptLink?'/receber/'+receiptLink.code:'';
  const proofLink=event=>{
   if(!event.has_signature||!qrPath)return '';
   const proofPath=`${qrPath}/comprovativos/${event.revision}`;
   return `<a class="btn" href="${esc(proofPath)}" target="_blank" rel="noopener noreferrer">Ver comprovativo</a>
      <a class="btn" href="${esc(proofPath)}/comprovativo.pdf" download>Descarregar PDF</a>`;
  };
  const eventRows=progress.map(event=>`<tr><td>${esc(event.received_at?new Intl.DateTimeFormat('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Atlantic/Azores'}).format(new Date(event.received_at)):event.occurred_on.split('-').reverse().join('/'))}</td><td>${esc(statuses[event.status])}</td><td>${esc(event.actor)}</td><td>${esc(event.received_quantity?event.received_quantity+' '+event.received_unit:'—')}</td><td>${esc(event.notes||'—')}</td><td>${proofLink(event)}</td></tr>`);
  const status=progress[0]?.status||'planned';
  const next=transitions[status].filter(target=>!receiptLink||status==='received'||!['received','delivered'].includes(target));
  const continueShipment=writable&&next.length?btn('Registar movimentação','logistics-event',shipment.id):'';
  const qr=qrPath?`<div class="notice"><strong>QR Code de transporte</strong> · ${esc(receiptLink.quantity+' '+receiptLink.unit)}
   <p>O link privado destina-se a quem recebe a mercadoria.</p>
   <a href="${esc(qrPath)}/qr.svg" download>Descarregar etiqueta QR</a> · <a href="${esc(origin+qrPath)}" target="_blank" rel="noopener">Abrir página de receção</a></div>`:
   writable&&['planned','dispatched','in_transit'].includes(progress[0]?.status||'planned')?`<div class="notice">${btn('Criar etiqueta QR','logistics-qr',shipment.id,false)}</div>`:'';
  const fields=[['Origem',shipment.origin],['Destino',shipment.destination],['Lote',shipment.batch_code],['Movimento de stock',shipment.batch_id?directions[shipment.stock.direction||'outbound']:'—'],['Quantidade da expedição',shipment.stock.quantity?shipment.stock.quantity+' '+shipment.stock.unit:''],['Quantidade por receber',progress[0]?.remaining_quantity?progress[0].remaining_quantity+' '+progress[0].received_unit:''],['Transportadora',shipment.carrier],['Referência de transporte',shipment.tracking],['Observações',shipment.notes]];
  details=`<section class="panel" id="logistics-details" tabindex="-1"><div class="panel-title"><h2>Expedição ${esc(shipment.reference)}</h2>${continueShipment}</div>
   <dl class="logistics-info">${fields.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value||'—')}</dd></div>`).join('')}</dl>
   ${qr}<h3>Histórico da expedição</h3>${eventRows.length?table(['Data','Estado','Registado por','Quantidade recebida','Observações','Comprovativo'],eventRows):'<p class="muted">A expedição ainda está planeada.</p>'}</section>`;
 }
 return heading('Logística','Acompanha expedições, transporte, receções e entregas.',writable?btn('Nova expedição','logistics-new'):'')+
  `<section class="panel">${rows.length?table(['Referência','Lote','Destino','Transportadora','Estado','Ações'],rows):empty('truck','Sem expedições','Regista uma expedição para acompanhar o seu percurso.')}</section>`+details;
}
function logisticsForm(){
 const business=currentBusiness(),lots=businessProduction()?.batches||[];
 if(business&&!lots.length){toast('Regista primeiro um lote neste negócio.');return;}
 const batches=[['',business?'Selecionar lote':'Sem lote'],...lots.map(batch=>[batch.id,batch.code+' · '+batch.unit])];
 form('Nova expedição',
  field('Referência da expedição','reference','','text',true)+select('Lote de produção','batch_id',batches,'')+
  select('Movimento de stock','direction',Object.entries(state.logistics.directions),'outbound')+
  field('Quantidade da expedição','quantity')+field('Unidade','unit')+
  field('Origem','origin','','text',true)+field('Destino','destination','','text',true)+
  field('Transportadora','carrier')+field('Referência de transporte','tracking')+websiteText('Observações','notes'),
  async values=>{
   const shipment=await api('logistics/shipments',{...values,company_id:company,business_id:business?.id});
   logisticsSelection=shipment.id;
  });
 const fields=modal.querySelector('form');
 const lot=fields.elements.batch_id,unit=fields.elements.unit,quantity=fields.elements.quantity;
 if(business)lot.required=true;
 const sync=()=>{
  const selected=lots.find(item=>item.id===lot.value);
  if(selected)unit.value=selected.unit;
  else if(unit.readOnly)unit.value='';
  unit.readOnly=!!selected;
  quantity.required=!!selected&&!!state.stock;
 };
 lot.addEventListener('change',sync);
 sync();
}
function logisticsEventForm(shipmentId){
 const {shipments,statuses,transitions}=state.logistics;
 const shipment=shipments.find(item=>item.id===shipmentId);
 const last=logisticsLatestEvents().get(shipmentId);
 const options=transitions[last?.status||'planned']
  .filter(status=>!label||last?.status==='received'||!['received','delivered'].includes(status))
  .map(status=>[status,statuses[status]]);
 if(!shipment||!options.length)return;
 const label=state.logistics.receiptLinks.find(link=>link.shipment_id===shipmentId);
 const expected=shipment.stock.quantity||label?.quantity;
 const inbound=shipment.stock.direction==='inbound'&&expected&&last?.status!=='received';
 const today=new Date().toLocaleDateString('sv-SE');
 form('Movimentação · '+esc(shipment.reference),
  select('Novo estado','status',options,options[0][0])+field('Data','occurred_on',today,'date',true)+
  (inbound?field('Quantidade recebida ('+esc(shipment.stock.unit||label.unit)+')','received_quantity',expected):'')+websiteText('Observações','notes'),
  values=>api('logistics/events',{...values,shipment_id:shipmentId,revision:last?.revision??0,company_id:company}));
 if(inbound){
  const fields=modal.querySelector('form');
  const sync=()=>{
   const receiving=['received','delivered'].includes(fields.elements.status.value);
   fields.elements.received_quantity.closest('label').hidden=!receiving;
   fields.elements.received_quantity.required=receiving;
  };
  fields.elements.status.addEventListener('change',sync);sync();
 }
}
function logisticsReceiptForm(shipmentId){
 const shipment=state.logistics.shipments.find(item=>item.id===shipmentId);
 if(!shipment)return;
 const batch=state.production?.batches.find(item=>item.id===shipment.batch_id);
 form('Etiqueta QR · '+esc(shipment.reference),
  field('Quantidade enviada','quantity',shipment.stock.quantity||batch?.quantity,'text',true)+field('Unidade','unit',shipment.stock.unit||batch?.unit,'text',true)+
  '<p class="muted">Partilha a etiqueta com quem vai confirmar a receção no destino.</p>',
  values=>api('logistics/receipt-links',{...values,shipment_id:shipmentId,company_id:company}));
}
function stockPage(){
 const format=(value,unit)=>esc(value.replace('.',',')+' '+unit);
 const batches=businessRecords(state.stock);
 const rows=batches.map(batch=>`<tr><td><strong>${esc(batch.code)}</strong></td><td>${esc(batch.product)}</td><td>${format(batch.quantity,batch.unit)}</td>
  <td><strong class="${batch.balance.startsWith('-')?'error':''}">${format(batch.balance,batch.unit)}</strong></td>
  <td>${batch.unquantified.length?'<span class="badge off">Saldo incompleto</span>':batch.balance.startsWith('-')?'<span class="badge off">Saldo negativo</span>':'—'}</td>
  <td>${btn('Ver movimentos','stock-open',batch.id,false)}</td></tr>`);
 const batch=batches.find(item=>item.id===stockBatch);
 let details='';
 if(batch){
  const date=value=>esc(value.split('-').reverse().join('/'));
  const renderMove=move=>`<tr><td>${date(move.date)}</td><td>${esc(move.source)}</td><td>${esc(move.reference)}</td>
   <td>${move.direction==='outbound'?'−':'+'}${format(move.quantity,batch.unit)}</td>
   <td>${move.shipmentId&&state.logistics?btn('Consultar expedição','logistics-open',move.shipmentId,false):'—'}</td></tr>`;
  details=`<section class="panel" id="stock-details" tabindex="-1"><div class="panel-title"><h2>Movimentos do lote ${esc(batch.code)}</h2></div>
   ${batch.presentation?`<p><strong>Apresentação na produção</strong> · ${esc(batch.presentation)}</p>`:''}
   ${table(['Data','Origem','Referência','Quantidade','Ações'],batch.movements.map(renderMove))}
   ${batch.unquantified.length?`<p class="notice">Movimentos sem quantidade na unidade do lote: ${batch.unquantified.map(item=>esc(item.reference)).join(', ')}.</p>`:''}</section>`;
 }
 return heading('Stocks','Saldo por lote a partir da produção e dos movimentos de logística registados.')+
  `<section class="panel">${rows.length?table(['Lote','Produto','Produzido','Saldo','Estado','Ações'],rows):empty('box','Sem lotes','Regista um lote em Produção para acompanhar o stock.')}</section>`+details;
}

const managementMoney=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
function managementEuro(cents){
 const value=cents<0n?-cents:cents;
 const fraction=(value%100n).toString().padStart(2,'0');
 return (cents<0n?'−':'')+managementMoney.formatToParts(value/100n).map(part=>part.type==='fraction'?fraction:part.value).join('');
}
function managementMargin(result,sales){
 if(!sales)return '—';
 const positive=result<0n?-result:result;
 const basisPoints=(positive*10000n+sales/2n)/sales;
 return (result<0n?'−':'')+(basisPoints/100n)+','+(basisPoints%100n).toString().padStart(2,'0')+' %';
}
function managementTotals(entries){
 let sales=0n,costs=0n;
 for(const entry of entries){
  if(entry.voided_at)continue;
  if(entry.kind==='sale')sales+=BigInt(entry.amount_cents);
  else costs+=BigInt(entry.amount_cents);
 }
 return {sales,costs,result:sales-costs};
}
function managementPage(){
 const {lots,entries}=state.management;
 const businessNames=new Map(state.businesses.map(business=>[business.id,business.name]));
 const lotById=new Map(lots.map(lot=>[lot.id,lot]));
 const years=[...new Set(businessRecords(entries).map(entry=>entry.occurred_on.slice(0,4)))].sort().reverse();
 const current=currentBusiness();
 const {year,batch}=managementFilters,business=current?.id||managementFilters.business;
 const lotOptions=lots.filter(lot=>!business||lot.business_id===business||entries.some(entry=>entry.batch_id===lot.id&&entry.business_id===business));
 const selected=entries.filter(entry=>(!year||entry.occurred_on.startsWith(year+'-'))&&(!business||entry.business_id===business)&&(!batch||entry.batch_id===batch));
 const {sales,costs,result}=managementTotals(selected);
 const rows=selected.map(entry=>`<tr><td>${esc(entry.occurred_on.split('-').reverse().join('/'))}</td><td>${entry.kind==='sale'?'Venda':'Custo'}</td>
  <td><strong>${esc(entry.title)}</strong>${entry.notes?`<br><small>${esc(entry.notes)}</small>`:''}</td>
  <td>${esc(businessNames.get(entry.business_id)||'—')} · ${esc(lotById.get(entry.batch_id)?.code||'—')}</td><td>${esc(managementEuro(BigInt(entry.amount_cents)))}</td>
  <td>${entry.voided_at?`<span class="badge off">Anulado</span><br><small>${esc(entry.void_reason)}</small>`:btn('Anular','management-void',entry.id,false)}</td></tr>`);
 const byLot=new Map();
 for(const entry of selected){
  if(!byLot.has(entry.batch_id))byLot.set(entry.batch_id,[]);
  byLot.get(entry.batch_id).push(entry);
 }
 const lotRows=lotOptions.filter(lot=>byLot.has(lot.id)).map(lot=>{
  const totals=managementTotals(byLot.get(lot.id));
  return `<tr><td>${esc(lot.code)} · ${esc(lot.product)}</td><td>${esc(managementEuro(totals.sales))}</td><td>${esc(managementEuro(totals.costs))}</td>
   <td>${esc(managementEuro(totals.result))}</td><td>${esc(managementMargin(totals.result,totals.sales))}</td></tr>`;
 });
 const create=businessRecords(lots).some(lot=>lot.business_id)?`<div class="step-actions">${btn('Registar custo','management-new','cost',false)}${btn('Registar venda','management-new','sale')}</div>`:'';
 return heading('Gestão e Rentabilidade','Custos e vendas registados por lote.',create)+
  `<section class="panel management-filters">
   ${select('Ano','management-filter-year',[['','Todos os anos'],...years.map(item=>[item,item])],year)}
   ${current?'':select('Negócio','management-filter-business',[['','Todos os negócios'],...businessNames],business)}
   ${select('Lote','management-filter-batch',[['','Todos os lotes'],...lotOptions.map(lot=>[lot.id,lot.code+' · '+lot.product])],batch)}
  </section><div class="stats">
   ${stat('Vendas',esc(managementEuro(sales)),'gestao','Receitas registadas')}
   ${stat('Custos',esc(managementEuro(costs)),'gestao','Custos registados')}
   ${stat('Resultado',esc(managementEuro(result)),'chart','Vendas menos custos')}
   ${stat('Margem',esc(managementMargin(result,sales)),'chart',sales?'Resultado sobre as vendas':'Calculada quando há vendas')}
  </div>
  <section class="panel"><div class="panel-title"><h2>Rentabilidade por lote</h2></div>
   ${lotRows.length?table(['Lote','Vendas','Custos','Resultado','Margem'],lotRows):'<p class="muted">Sem custos ou vendas neste filtro.</p>'}
  </section><section class="panel"><div class="panel-title"><h2>Histórico de movimentos</h2></div>
   ${rows.length?table(['Data','Tipo','Descrição','Negócio e lote','Valor','Estado / ações'],rows):empty('gestao','Sem movimentos','Regista um custo ou uma venda num lote associado a um negócio.')}</section>`;
}
function managementForm(kind){
 const submissionId=crypto.randomUUID();
 const {lots}=state.management;
 const options=businessRecords(lots).filter(lot=>lot.business_id);
 const names=new Map(state.businesses.map(item=>[item.id,item.name]));
 const selected=options.some(lot=>lot.id===managementFilters.batch)?managementFilters.batch:'';
 form(kind==='sale'?'Registar venda':'Registar custo',
  select('Negócio e lote','batch_id',[['','Selecionar lote'],...options.map(lot=>[lot.id,(names.get(lot.business_id)||'')+' · '+lot.code+' · '+lot.product])],selected)+
  field('Data','occurred_on',new Date().toLocaleDateString('sv-SE',{timeZone:'Atlantic/Azores'}),'date',true)+
  field('Descrição','title','','text',true)+field('Valor em euros','amount','','text',true)+websiteText('Observações','notes'),
  values=>api('management/entries',{...values,id:submissionId,kind,company_id:company}));
 const fields=modal.querySelector('form').elements;
 fields.batch_id.required=true;
 fields.amount.inputMode='decimal';
}
function managementVoidForm(entryId){
 const entry=state.management.entries.find(item=>item.id===entryId);
 if(!entry||entry.voided_at)return;
 form('Anular movimento',`<p><strong>${esc(entry.title)}</strong> deixa de contar para os totais e fica no histórico.</p>`+
  field('Motivo de anulação','reason','','text',true),
  values=>api('management/void',{id:entryId,reason:values.reason,company_id:company}));
}
const statisticsQuantityScale=30;
function statisticsScaled(value){
 const [whole,fraction='']=value.split('.');
 return BigInt(whole+fraction.padEnd(statisticsQuantityScale,'0'));
}
function statisticsQuantity(value){
 const digits=(value<0n?-value:value).toString().padStart(statisticsQuantityScale+1,'0');
 const fraction=digits.slice(-statisticsQuantityScale).replace(/0+$/,'');
 return (value<0n?'−':'')+digits.slice(0,-statisticsQuantityScale)+(fraction?','+fraction:'');
}
function statisticsUnits(items){
 const groups=new Map();
 for(const {unit,quantity} of items){
  const key=unit.toLowerCase();
  const group=groups.get(key)||{unit,total:0n};
  group.total+=statisticsScaled(quantity);
  groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>a.unit.localeCompare(b.unit,'pt-PT'));
}
function statisticsStageIndicators(entries,lots){
 const groups=new Map();
 for(const entry of entries){
  const lot=lots.get(entry.batch_id);
  if(!lot)continue;
  for(const field of entry.values){
   if(field.type!=='number')continue;
   const key=JSON.stringify([lot.product_id,entry.stage_id,field.id,field.mode,field.unit]);
   const number=statisticsScaled(field.value);
   const group=groups.get(key)||{product:lot.product,stage:entry.stage_name,name:field.name,unit:field.unit,mode:field.mode,count:0,total:0n,latest:number};
   group.total+=number;
   group.count++;
   groups.set(key,group);
  }
 }
 return [...groups.values()].map(group=>{
  let value=group.mode==='snapshot'?group.latest:group.total;
  if(group.mode==='measurement'){
   const divisor=BigInt(group.count)*10n**BigInt(statisticsQuantityScale-6);
   const magnitude=value<0n?-value:value;
   value=((magnitude+divisor/2n)/divisor)*10n**BigInt(statisticsQuantityScale-6)*(value<0n?-1n:1n);
  }
  return {...group,value};
 }).sort((a,b)=>a.product.localeCompare(b.product,'pt-PT')||a.stage.localeCompare(b.stage,'pt-PT')||a.name.localeCompare(b.name,'pt-PT'));
}
function statisticsPage(){
 const {production,stock,logistics,management,businesses}=state;
 const current=currentBusiness();
 const {year,month,product,batch}=statisticsFilters,business=current?.id||statisticsFilters.business;
 const period=year+(month?'-'+month:'');
 const inPeriod=date=>!!date&&(!period||date.startsWith(period));
 const throughPeriod=date=>!!date&&(!period||date.slice(0,period.length)<=period);
 const records=new Map();
 const products=new Map((production?.products||[]).map(item=>[item.id,item]));
 for(const lot of production?.batches||[]){
  const p=products.get(lot.product_id);
  if(p)records.set(lot.id,{id:lot.id,code:lot.code,product_id:lot.product_id,business_id:p.business_id,product:p.name});
 }
 for(const lot of [...(stock||[]),...(management?.lots||[])])if(!records.has(lot.id))records.set(lot.id,lot);
 for(const shipment of logistics?.shipments||[]){
  if(shipment.batch_id&&!records.has(shipment.batch_id))records.set(shipment.batch_id,{...shipment,id:shipment.batch_id,code:shipment.batch_code});
 }
 const options=[...records.values()];
 const financeHistory=new Set((management?.entries||[]).filter(entry=>entry.business_id===business).map(entry=>entry.batch_id));
 const businessesLots=options.filter(lot=>!business||lot.business_id===business||financeHistory.has(lot.id));
 const productOptions=new Map(businessesLots.map(item=>[item.product_id,item.product]).filter(([id])=>id));
 const lotOptions=businessesLots.filter(lot=>!product||lot.product_id===product);
 const matchesLot=(lotId,businessId=records.get(lotId)?.business_id)=>
  (!business||businessId===business)&&(!product||records.get(lotId)?.product_id===product)&&(!batch||lotId===batch);
 const shipments=(logistics?.shipments||[]).filter(shipment=>matchesLot(shipment.batch_id,shipment.business_id));
 const shipmentIds=new Set(shipments.map(shipment=>shipment.id));
 const dates=[...(production?.batches||[]).filter(lot=>matchesLot(lot.id)).map(lot=>lot.produced_on),
  ...(production?.entries||[]).filter(entry=>matchesLot(entry.batch_id)).map(entry=>entry.occurred_on),
  ...(stock||[]).filter(lot=>matchesLot(lot.id)).flatMap(lot=>lot.movements.map(move=>move.date)),
  ...shipments.map(shipment=>shipment.created_at),
  ...(logistics?.events||[]).filter(event=>shipmentIds.has(event.shipment_id)).map(event=>event.occurred_on),
  ...(management?.entries||[]).filter(entry=>matchesLot(entry.batch_id,entry.business_id)).map(entry=>entry.occurred_on)];
 const years=[...new Set(dates.map(date=>date.slice(0,4)))].sort().reverse();
 const months=Array.from({length:12},(_,index)=>[String(index+1).padStart(2,'0'),new Intl.DateTimeFormat('pt-PT',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,index,1)))]);
 const produced=(production?.batches||[]).filter(lot=>matchesLot(lot.id)&&inPeriod(lot.produced_on));
 const stageEntries=(production?.entries||[]).filter(entry=>matchesLot(entry.batch_id)&&inPeriod(entry.occurred_on));
 const productionUnits=statisticsUnits(produced);
 const stockLots=(stock||[]).filter(lot=>matchesLot(lot.id)&&throughPeriod(lot.produced_on));
 const stockMoves=stockLots.flatMap(lot=>lot.movements.filter(move=>throughPeriod(move.date)).map(move=>({
  unit:lot.unit,quantity:(move.direction==='outbound'?'-':'')+move.quantity,
 })));
 const missingMovements=stockLots.reduce((total,lot)=>total+lot.unquantified.filter(move=>throughPeriod(move.date)).length,0);
 const logisticsEvents=(logistics?.events||[]).filter(event=>shipmentIds.has(event.shipment_id)&&inPeriod(event.occurred_on));
 const planned=shipments.filter(shipment=>inPeriod(shipment.created_at)).length;
 const logisticsCounts=logistics?Object.entries(logistics.statuses).filter(([key])=>key!=='planned').map(([key,label])=>({label,count:logisticsEvents.filter(event=>event.status===key).length})):[];
 const movements=(management?.entries||[]).filter(entry=>matchesLot(entry.batch_id,entry.business_id)&&inPeriod(entry.occurred_on)&&!entry.voided_at);
 const finance=managementTotals(movements);
 const unavailable=(name,description)=>`<section class="panel"><div class="panel-title"><h2>${name}</h2></div><p class="muted">${description}</p></section>`;
 const filters=`<section class="panel statistics-filters">
  ${select('Ano','statistics-filter-year',[['','Todos os anos'],...years.map(item=>[item,item])],year)}
  ${year?select('Mês','statistics-filter-month',[['','Todos os meses'],...months],month):''}
  ${current?'':select('Negócio','statistics-filter-business',[['','Todos os negócios'],...businesses.map(item=>[item.id,item.name])],business)}
  ${select('Produto','statistics-filter-product',[['','Todos os produtos'],...productOptions],product)}
  ${select('Lote','statistics-filter-batch',[['','Todos os lotes'],...lotOptions.map(item=>[item.id,item.code+' · '+item.product])],batch)}
 </section>`;
 const periodKey=date=>date.slice(0,month?10:year?7:4);
 const periods=(items,dateOf)=>{
  const grouped=new Map();
  for(const item of items){
   const key=periodKey(dateOf(item));
   if(!grouped.has(key))grouped.set(key,[]);
   grouped.get(key).push(item);
  }
  return [...grouped].sort(([a],[b])=>a.localeCompare(b));
 };
 const productionTables=productionUnits.map(group=>{
  const series=periods(produced.filter(lot=>lot.unit.toLowerCase()===group.unit.toLowerCase()),lot=>lot.produced_on)
   .map(([key,lots])=>({key,total:statisticsUnits(lots)[0].total,count:lots.length}));
  const peak=series.reduce((maximum,item)=>item.total>maximum?item.total:maximum,1n);
  return `<h3>${esc(group.unit)} · ${esc(statisticsQuantity(group.total))}</h3>
   ${table(['Período','Lotes','Produção'],series.map(item=>`<tr><td>${esc(item.key)}</td><td>${item.count}</td>
    <td class="stats-bar-cell"><meter min="0" max="100" value="${Number(item.total*100n/peak)}" aria-label="Produção relativa ao maior período"></meter><strong>${esc(statisticsQuantity(item.total))} ${esc(group.unit)}</strong></td></tr>`))}`;
 }).join('');
 const productionPanel=production?`<section class="panel"><div class="panel-title"><h2>Produção no período</h2><strong>${produced.length} lotes</strong></div>
  ${productionTables||'<p class="muted">Sem lotes produzidos neste período.</p>'}</section>`:
  unavailable('Produção','Ativa Produção para ver os lotes e as quantidades produzidas.');
 const stageRows=statisticsStageIndicators(stageEntries,records).map(item=>`<tr><td>${esc(item.product)}</td><td>${esc(item.stage)}</td><td>${esc(item.name)}</td>
  <td>${esc(production.fieldModes[item.mode])}</td><td>${item.count}</td><td><strong>${esc(statisticsQuantity(item.value))}${item.unit?' '+esc(item.unit):''}</strong></td></tr>`);
 const stagePanel=production?`<section class="panel"><div class="panel-title"><h2>Indicadores das etapas</h2><strong>${stageEntries.length} registos</strong></div>
  ${stageRows.length?table(['Produto','Etapa','Campo','Cálculo','Leituras','Resultado'],stageRows):'<p class="muted">Sem campos numéricos registados nas etapas no período selecionado.</p>'}
  </section>`:'';
 const stockRows=statisticsUnits(stockMoves).map(item=>`<tr><td>${esc(item.unit)}</td><td><strong>${esc(statisticsQuantity(item.total))}</strong></td></tr>`);
 const stockPanel=stock?`<section class="panel"><div class="panel-title"><h2>Saldo de stock ${period?'até '+esc(period):'atual'}</h2><strong>${stockLots.length} lotes</strong></div>
  ${stockRows.length?table(['Unidade','Saldo'],stockRows):'<p class="muted">Sem stock para os filtros selecionados.</p>'}
  ${missingMovements?`<p class="notice">${missingMovements} movimentos sem quantidade na unidade do lote. O saldo apresentado está incompleto.</p>`:''}</section>`:
  unavailable('Stocks','Ativa Stocks para ver o saldo acumulado.');
 const logisticsPanel=logistics?`<section class="panel"><div class="panel-title"><h2>Logística no período</h2><strong>${planned} envios criados</strong></div>
  ${table(['Movimentação','Registos'],logisticsCounts.map(item=>`<tr><td>${esc(item.label)}</td><td>${item.count}</td></tr>`))}</section>`:
  unavailable('Logística','Ativa Logística para ver as movimentações das expedições.');
 const financialRows=periods(movements,entry=>entry.occurred_on).map(([key,entries])=>{
  const totals=managementTotals(entries);
  return `<tr><td>${esc(key)}</td><td>${esc(managementEuro(totals.sales))}</td><td>${esc(managementEuro(totals.costs))}</td>
   <td>${esc(managementEuro(totals.result))}</td><td>${esc(managementMargin(totals.result,totals.sales))}</td></tr>`;
 });
 const financePanel=management?`<section class="panel"><div class="panel-title"><h2>Rentabilidade no período</h2></div>
  <div class="stats statistics-finance">
   ${stat('Vendas',esc(managementEuro(finance.sales)),'gestao','')}
   ${stat('Custos',esc(managementEuro(finance.costs)),'gestao','')}
   ${stat('Resultado',esc(managementEuro(finance.result)),'chart','')}
   ${stat('Margem',esc(managementMargin(finance.result,finance.sales)),'chart','')}
  </div>${financialRows.length?table(['Período','Vendas','Custos','Resultado','Margem'],financialRows):'<p class="muted">Sem movimentos financeiros ativos neste período.</p>'}</section>`:
  unavailable('Rentabilidade',can('management')?'Ativa Gestão e Rentabilidade para consultar os movimentos financeiros.':'Os dados financeiros estão reservados a utilizadores autorizados.');
 return heading('Estatísticas','Produção, stocks, logística e rentabilidade por período.')+filters+
  productionPanel+stagePanel+`<div class="dashboard-grid">${stockPanel}${logisticsPanel}</div>`+financePanel;
}
const blockchainSources={production:'Produção',quality:'Qualidade',logistics:'Logística'};
function blockchainSelection(){
 const lots=businessRecords(state.blockchain.lots).filter(lot=>currentBusiness()||!blockchainBusiness||lot.business_id===blockchainBusiness);
 return {lots,lot:lots.find(lot=>lot.id===blockchainLot)||lots[0]};
}
async function loadBlockchain(offset){
 const {lot}=blockchainSelection();
 if(!lot)return;
 const currentCompany=company;
 const query=new URLSearchParams({company:currentCompany,batch:lot.id,offset:String(offset)});
 const data=await api('blockchain?'+query);
 if(company!==currentCompany||page!=='mod:blockchain'||blockchainSelection().lot?.id!==lot.id)return;
 blockchainView={data,company:currentCompany,lot:lot.id,offset};
 render();
}
function blockchainPage(){
 const {lots,lot}=blockchainSelection();
 const view=blockchainView?.company===company&&blockchainView?.lot===lot?.id?blockchainView:null;
 const header=heading('Blockchain','Diário interno de integridade dos registos por lote.');
 const controls=`<section class="panel chain-filters">
  ${currentBusiness()?'':select('Negócio','blockchain-business',[['','Todos os negócios'],...state.businesses.map(item=>[item.id,item.name])],blockchainBusiness)}
  ${select('Lote','blockchain-lot',lots.length?lots.map(item=>[item.id,item.code+' · '+item.product]):[['','Sem lotes']],lot?.id||'')}
  ${lot?btn('Verificar integridade','blockchain-verify','',false):''}</section>`;
 if(!lot)return header+controls+`<section class="panel">${empty('chain','Sem lotes','Regista um lote em Produção para consultar o diário.')}</section>`;
 if(!view)return header+controls+'<section class="panel"><p>Seleciona o lote e verifica a integridade para consultar a sua sequência de registos.</p></section>';
 const {data,offset}=view;
 if(!data.valid)return header+controls+`<section class="panel"><h2>Falha de integridade</h2><p class="error">A verificação encontrou uma diferença no registo n.º ${data.brokenAt}. Os dados do diário foram preservados para análise.</p></section>`;
 const rows=data.events.map(entry=>`<tr><td>${entry.seq}</td><td>${esc(blockchainSources[entry.source])}</td><td>${esc(entry.operation)}</td>
  <td>${esc(new Date(entry.recorded_at).toLocaleString('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Atlantic/Azores'}))}</td>
  <td><details class="chain-proof"><summary>Ver detalhes</summary>
   <pre>${esc(JSON.stringify(entry.payload,null,2))}</pre>
   <p>Hash <code>${esc(entry.hash)}</code></p><p>Hash anterior <code>${esc(entry.previous_hash)}</code></p>
  </details></td></tr>`);
 return header+controls+
  `<section class="panel"><div class="panel-title"><h2>Histórico do lote ${esc(lot.code)}</h2>
   <span class="badge ${data.total?'':'off'}">${data.total?'Integridade verificada':'Sem registos'}</span></div>
   <p>${data.total} registos no diário. As entradas iniciais correspondem aos dados existentes quando o módulo foi instalado.</p>
   ${data.hash?`<p>Último hash <code class="chain-hash">${esc(data.hash)}</code></p>`:''}
   ${rows.length?table(['N.º','Origem','Evento','Registado em','Comprovativo'],rows):''}
   <div class="step-actions">${offset?btn('Anterior','blockchain-page',String(Math.max(0,offset-30)),false):''}
    ${data.hasMore?btn('Seguinte','blockchain-page',String(offset+30),false):''}</div>
  </section>`;
}

function productionConfigForm(productId){
 const product=state.production.products.find(item=>item.id===productId);
 if(!product)return;
 const {fieldTypes,fieldModes}=state.production;
 const config=product.configuration||{};
 function fieldRow(definition={}){
  return `<fieldset class="production-field-config" data-field-id="${esc(definition.id||crypto.randomUUID())}"><legend>Campo</legend>
   ${field('Nome do campo','field-name',definition.name,'text',true)}
   ${select('Tipo de resposta','field-type',Object.entries(fieldTypes),definition.type||'number')}
   ${select('Obrigatório','field-required',[['0','Não'],['1','Sim']],definition.required?'1':'0')}
   <div data-number-options>${field('Unidade','field-unit',definition.unit)}
   ${select('Nas estatísticas','field-mode',Object.entries(fieldModes),definition.mode||'measurement')}</div>
   <div data-choice-options>${websiteText('Opções (uma por linha)','field-options',definition.options?.join('\n'),1650)}</div>
   <button type="button" data-configuration="remove-field">Retirar campo</button></fieldset>`;
 }
 function stageRow(stage={}){
  return `<fieldset class="production-stage-config" data-stage-id="${esc(stage.id||crypto.randomUUID())}"><legend>Etapa</legend>
   ${field('Nome da etapa','stage-name',stage.name,'text',true)}
   <div data-stage-fields>${(stage.fields||[]).map(fieldRow).join('')}</div>
   <div class="stage-config-actions"><button type="button" data-configuration="add-field">Adicionar campo</button>
   <button type="button" data-configuration="up">Subir etapa</button>
   <button type="button" data-configuration="down">Descer etapa</button>
   <button type="button" data-configuration="remove-stage">Retirar etapa</button></div></fieldset>`;
 }
 form('Etapas de produção · '+esc(product.name),
  '<p>Define a ordem das etapas e o que deve ser registado em cada uma.</p>'+
  `<div data-product-stages>${(config.stages||[]).map(stageRow).join('')}</div><button type="button" data-configuration="add-stage">Adicionar etapa</button>`,
  (values,element)=>{
   const stages=[...element.querySelectorAll('[data-stage-id]')].map(stage=>({
    id:stage.dataset.stageId,name:stage.querySelector('[name="stage-name"]').value,
    fields:[...stage.querySelectorAll('[data-field-id]')].map(row=>{
     const value=name=>row.querySelector('[name="'+name+'"]').value;
     return {id:row.dataset.fieldId,name:value('field-name'),type:value('field-type'),required:value('field-required')==='1',
      unit:value('field-unit'),mode:value('field-mode'),options:value('field-options').split(/\r?\n/).map(option=>option.trim()).filter(Boolean)};
    }),
   }));
   return api('production/configuration',{product_id:productId,company_id:company,version:config.version||'',stages});
  });
 const element=modal.querySelector('form');
 const list=element.querySelector('[data-product-stages]');
 function sync(){
  const stages=[...list.children];
  element.querySelector('[data-configuration="add-stage"]').disabled=stages.length>=30;
  stages.forEach((stage,index)=>{
   const fields=[...stage.querySelector('[data-stage-fields]').children];
   stage.querySelector('[data-configuration="up"]').disabled=index===0;
   stage.querySelector('[data-configuration="down"]').disabled=index===stages.length-1;
   stage.querySelector('[data-configuration="add-field"]').disabled=fields.length>=20;
   fields.forEach(row=>{
    const type=row.querySelector('[name="field-type"]').value;
    row.querySelector('[data-number-options]').hidden=type!=='number';
    row.querySelector('[data-choice-options]').hidden=type!=='choice';
   });
  });
 }
 element.addEventListener('change',sync);
 element.addEventListener('click',event=>{
  const button=event.target.closest('button[data-configuration]');
  if(!button)return;
  const stage=button.closest('[data-stage-id]');
  switch(button.dataset.configuration){
   case 'add-stage':list.insertAdjacentHTML('beforeend',stageRow());list.lastElementChild.querySelector('input').focus();break;
   case 'add-field':{
    const fields=stage.querySelector('[data-stage-fields]');
    fields.insertAdjacentHTML('beforeend',fieldRow());
    fields.lastElementChild.querySelector('input').focus();break;
   }
   case 'remove-field':button.closest('[data-field-id]').remove();break;
   case 'remove-stage':stage.remove();break;
   case 'up':if(stage.previousElementSibling)list.insertBefore(stage,stage.previousElementSibling);break;
   case 'down':if(stage.nextElementSibling)list.insertBefore(stage.nextElementSibling,stage);break;
  }
  sync();
 });
 sync();
}
function productionStageForm(batchId){
 const lot=state.production.batches.find(item=>item.id===batchId);
 const product=state.production.products.find(item=>item.id===lot?.product_id);
 const config=product?.configuration;
 if(!config?.stages?.length)return;
 const stages=config.stages;
 form('Registar etapa · '+esc(lot.code),
  select('Etapa','stage_id',stages.map(stage=>[stage.id,stage.name]),stages[0].id)+
  field('Data','occurred_on',new Date().toLocaleDateString('sv-SE',{timeZone:'Atlantic/Azores'}),'date',true)+
  '<div data-stage-inputs></div>'+websiteText('Observações','notes'),
  async values=>{
   const stage=stages.find(item=>item.id===values.stage_id);
   const fields=Object.fromEntries(stage.fields.map(definition=>[definition.id,values['value-'+definition.id]||'']));
   await api('production/entries',{stage_id:stage.id,batch_id:batchId,company_id:company,version:config.version,occurred_on:values.occurred_on,notes:values.notes,values:fields});
   productionStageLot=batchId;
  });
 const element=modal.querySelector('form');
 const populate=()=>{
  const stage=stages.find(item=>item.id===element.elements.stage_id.value);
  const fields=element.querySelector('[data-stage-inputs]');
  fields.innerHTML=stage.fields.map(definition=>{
   const name='value-'+definition.id,label=esc(definition.name+(definition.unit?' ('+definition.unit+')':''));
   if(definition.type==='boolean'||definition.type==='choice'){
    const options=definition.type==='boolean'?[['true','Sim'],['false','Não']]:definition.options.map(option=>[option,option]);
    return select(label,name,[['','Selecionar'],...options],'');
   }
   if(definition.type==='text')return websiteText(label,name,'',1000);
   return field(label,name,'',definition.type==='date'?'date':'text',definition.required);
  }).join('');
  for(const definition of stage.fields){
   const input=element.elements['value-'+definition.id];
   input.required=definition.required;
   if(definition.type==='number')input.inputMode='decimal';
  }
 };
 element.elements.stage_id.addEventListener('change',populate);
 populate();
}
function productionStageHistory(lot){
 const entries=state.production.entries.filter(entry=>entry.batch_id===lot.id);
 const rows=entries.map(entry=>`<tr><td>${esc(entry.occurred_on.split('-').reverse().join('/'))}</td>
  <td><strong>${esc(entry.stage_name)}</strong></td><td>${esc(entry.actor)}</td><td>
  ${entry.values.map(item=>`<div>${esc(item.name)}: <strong>${esc(item.type==='boolean'?(item.value==='true'?'Sim':'Não'):item.value)}${item.unit?' '+esc(item.unit):''}</strong></div>`).join('')}
  ${entry.notes?`<small>${esc(entry.notes)}</small>`:''}</td></tr>`);
 return `<section class="panel" id="production-stage-history" tabindex="-1"><div class="panel-title"><h2>Etapas registadas · ${esc(lot.code)}</h2></div>
  ${rows.length?table(['Data','Etapa','Registado por','Campos e observações'],rows):'<p class="muted">Ainda não há etapas registadas neste lote.</p>'}</section>`;
}

function passwordControl(name,autocomplete){
 return `<span class="password-control"><input type="password" name="${name}" autocomplete="${autocomplete}" required>
  <button type="button" class="password-eye" aria-label="Mostrar palavra-passe" aria-pressed="false" title="Mostrar palavra-passe"><span aria-hidden="true">👁</span></button></span>`;
}
document.addEventListener('click',event=>{
 const button=event.target.closest('.password-eye');
 if(!button)return;
 const input=button.previousElementSibling;
 const visible=input.type==='password';
 input.type=visible?'text':'password';
 button.setAttribute('aria-pressed',String(visible));
 button.setAttribute('aria-label',visible?'Ocultar palavra-passe':'Mostrar palavra-passe');
 button.title=button.getAttribute('aria-label');
});
async function recoveryPage(){
 const reset=location.pathname==='/redefinir-palavra-passe';
 const token=location.hash.slice(1);
 if(reset&&token)window.history.replaceState(null,'',location.pathname);
 const title=reset?'Definir nova palavra-passe':'Recuperar a palavra-passe';
 app.innerHTML=`<div class="login"><section class="login-art">${brand()}</section><main class="login-main">
 <form class="login-form"><h1>${title}</h1>
 ${reset?`<p>Usa pelo menos 12 caracteres.</p><label>Nova palavra-passe${passwordControl('password','new-password')}</label>
 <label>Confirmar palavra-passe${passwordControl('confirmation','new-password')}</label>`:
 '<p>Indica o email da tua conta para pedir um link de recuperação.</p><label>Email<input type="email" name="email" autocomplete="username" required></label>'}
 <div class="error" role="alert"></div><p role="status"></p><button class="primary" type="submit">${reset?'Guardar palavra-passe':'Enviar link'}</button>
 <a href="/entrar">Voltar ao início de sessão</a></form></main></div>`;
 const form=app.querySelector('form'),button=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]'),error=form.querySelector('[role=alert]');
 button.disabled=true;
 if(reset){
  if(/^[a-f0-9]{64}$/.test(token))button.disabled=false;
  else error.textContent='Abre o link de recuperação que recebeste.';
 }else{
  try{
   const {email}=await api('recovery/status');
   if(email)button.disabled=false;
   else status.textContent='O envio por email ainda não está configurado. Pede um link de recuperação ao administrador da empresa.';
  }catch(failure){error.textContent=failure.message;}
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  button.disabled=true;error.textContent='';
  const values=Object.fromEntries(new FormData(form));
  try{
   if(reset&&values.password!==values.confirmation)throw new Error('As palavras-passe têm de coincidir.');
   await api(reset?'recovery/reset':'recovery/request',reset?{token,password:values.password}:values);
   form.reset();
   status.textContent=reset?'Palavra-passe atualizada. Já podes iniciar sessão.':'Se existir uma conta ativa, receberás um link de recuperação.';
   button.hidden=true;
  }catch(failure){error.textContent=failure.message;button.disabled=false;}
 };
}
async function adminRecoveryLink(id){
 const {link}=await api('recovery/link',{company_id:company,user_id:id});
 modal.innerHTML=`<div class="dialog-head"><h2>Link de recuperação</h2><button class="ghost" data-act="close" aria-label="Fechar">×</button></div>
 <p>Partilha o link apenas com o titular da conta. É válido durante 30 minutos.</p>
 <label>Link de recuperação<input readonly value="${esc(link)}"></label>`;
 modal.showModal();
 modal.querySelector('input').select();
}
