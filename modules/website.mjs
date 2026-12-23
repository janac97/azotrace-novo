import qrcode from './vendor/qrcode-generator.mjs';

export const websiteTemplates={
 'template-1':'Template 1 — Quinta tradicional',
 'template-2':'Template 2 — Editorial',
 'template-3':'Template 3 — Imersivo',
};

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function normalizeWebsiteContent(input,fail){
 if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Conteúdo da página inválido.');
 function value(raw,max){
  if(raw===undefined)return '';
  if(typeof raw!=='string'||raw.length>max)fail(400,'Um texto da página excede o limite permitido.');
  return raw.trim();
 }
 function image(raw){
  if(!raw)return '';
  const match=typeof raw==='string'&&/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(raw);
  if(!match||match[2].length>699052)fail(400,'Usa imagens JPG, PNG ou WebP até 512 KB.');
  const bytes=Buffer.from(match[2],'base64');
  const valid=match[1]==='jpeg'?bytes.subarray(0,3).toString('hex')==='ffd8ff':
   match[1]==='png'?bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a':
   bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
  if(!valid||bytes.length>524288)fail(400,'Formato de imagem inválido ou tamanho superior a 512 KB.');
  return 'data:image/'+match[1]+';base64,'+bytes.toString('base64');
 }
 const sections=input.sections??[];
 const gallery=input.gallery??[];
 function list(raw,max,parse){
  if(raw===undefined)return [];
  if(!Array.isArray(raw)||raw.length>max)fail(400,'Uma secção excede o número de elementos permitido.');
  return raw.map(item=>parse(item||{}));
 }
 if(!Array.isArray(sections)||sections.length>5||!Array.isArray(gallery)||gallery.length>8)fail(400,'O limite é de cinco secções e oito imagens de galeria.');
 const history=input.history||{},contact=input.contact||{};
 const recipes=list(input.recipes,3,item=>({
  title:value(item.title,140),category:value(item.category,80),description:value(item.description,1200),
  ingredients:value(item.ingredients,4000),preparation:value(item.preparation,5000),
  image:image(item.image),alt:value(item.alt,150),
 })).filter(item=>Object.values(item).some(Boolean));
 if(recipes.some(recipe=>!recipe.title))fail(400,'Preenche o título de cada receita.');
 return {
  title:value(input.title,120),lotLabel:value(input.lotLabel,40),galleryLabel:value(input.galleryLabel,40),
  seoTitle:value(input.seoTitle,120),seoDescription:value(input.seoDescription,300),
  galleryTitle:value(input.galleryTitle,140),galleryIntro:value(input.galleryIntro,300),
  cover:image(input.cover),coverAlt:value(input.coverAlt,150),
  gallery:gallery.map(item=>({image:image(item?.image),alt:value(item?.alt,150)})).filter(item=>item.image),
  history:{label:value(history.label,40),title:value(history.title,140),intro:value(history.intro,300),
   text:value(history.text,4000),image:image(history.image),alt:value(history.alt,150),
   highlights:list(history.highlights,3,item=>({title:value(item.title,140),text:value(item.text,500)})).filter(item=>item.title||item.text)},
  productFacts:list(input.productFacts,8,item=>({label:value(item.label,140),text:value(item.text,1200)})).filter(item=>item.label&&item.text),
  productionLabel:value(input.productionLabel,40),productionTitle:value(input.productionTitle,140),productionIntro:value(input.productionIntro,300),
  stages:list(input.stages,7,item=>({title:value(item.title,140),text:value(item.text,1200),image:image(item.image),alt:value(item.alt,150)})).filter(item=>item.title||item.text||item.image),
  recipeLabel:value(input.recipeLabel,40),recipeTitle:value(input.recipeTitle,140),recipeIntro:value(input.recipeIntro,300),recipes,
  contact:{label:value(contact.label,40),address:value(contact.address,360),email:value(contact.email,254),
   phone:value(contact.phone,60),schedule:value(contact.schedule,240)},
  footerBrand:value(input.footerBrand,120),footerText:value(input.footerText,220),
  sections:sections.map(section=>({label:value(section?.label,40),title:value(section?.title,120),text:value(section?.text,4000)}))
   .filter(section=>section.label||section.title||section.text).map(section=>{
    if(!section.label||!section.text)fail(400,'Preenche o nome no menu e o texto de cada secção.');
    return section;
   }),
 };
}

export function renderLotPage(lot){
 const product=escape(lot.product_name);
 const content=JSON.parse(lot.content||'{}');
 const title=escape(content.title||lot.product_name);
 const producer=escape(lot.company_name);
 const description=lot.description?`<p class="hero-description lot-description">${escape(lot.description)}</p>`:'';
 const certifications=new Set(JSON.parse(lot.certifications));
 if(lot.dop)certifications.add('DOP');
 const fields=[
  ['Código do lote',lot.code],
  ['Data de produção',lot.produced_on.split('-').reverse().join('/')],
 ];
 if(!lot.basic)fields.push(['Quantidade do lote',lot.quantity.replace('.',',')+' '+lot.unit]);
 if(certifications.size)fields.push(['Denominações e certificações',[...certifications].join(', ')]);
 fields.push(...(content.productFacts||[]).map(item=>[item.label,item.text]));
 const details=fields.map(([label,value])=>`<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('');
 const classic=lot.template_id==='template-1';
 const cover=content.cover||(classic?'':'/website/'+lot.template_id+'.svg');
 const visual=cover?`<figure class="hero-photo"><img src="${escape(cover)}" alt="${escape(content.coverAlt)}" width="900" height="1000"></figure>`:'';
 const lotLabel=escape(content.lotLabel||'Informação do lote');
 const galleryLabel=escape(content.galleryLabel||'Galeria');
 const gallery=content.gallery||[];
 const sections=content.sections||[];
 const history=content.history||{};
 const stages=content.stages||[];
 const recipes=content.recipes||[];
 const contact=content.contact||{};
 const showHistory=!!(history.text||history.image||history.highlights?.length);
 const contactItems=[contact.address,contact.email,contact.phone,contact.schedule].filter(Boolean);
 const menu=[
  gallery.length&&['galeria',galleryLabel],
  showHistory&&['historia',escape(history.label||'História')],
  stages.length&&['producao',escape(content.productionLabel||'Produção')],
  recipes.length&&['receitas',escape(content.recipeLabel||'Receitas')],
  contactItems.length&&['contacto',escape(contact.label||'Contacto')],
  ...sections.map((section,index)=>['secao-'+(index+1),escape(section.label)]),
 ].filter(Boolean).map(([id,label])=>`<a href="#${id}">${label}</a>`).join('');
 const extra=sections.map((section,index)=>`<section class="section wrap custom-lot-section" id="secao-${index+1}"><h2>${escape(section.title||section.label)}</h2><p>${escape(section.text)}</p></section>`).join('');
 const photo=item=>item.image?`<img src="${escape(item.image)}" alt="${escape(item.alt)}" loading="lazy">`:'';
 const paragraph=text=>text?`<p>${escape(text)}</p>`:'';
 const galleryHtml=gallery.length?`<section class="section wrap" id="galeria"><h2>${escape(content.galleryTitle)||galleryLabel}</h2>${paragraph(content.galleryIntro)}<div class="lot-gallery">${gallery.map(photo).join('')}</div></section>`:'';
 const historyHtml=showHistory?`<section class="section story wrap" id="historia">
  ${history.image?`<div class="story-photo">${photo(history)}</div>`:''}
  <div class="story-copy lot-copy"><h2>${escape(history.title||'A nossa história')}</h2>${paragraph(history.intro)}${paragraph(history.text)}
  ${(history.highlights||[]).map(item=>`<div><h3>${escape(item.title)}</h3>${paragraph(item.text)}</div>`).join('')}</div></section>`:'';
 const productionHtml=stages.length?`<section class="section wrap" id="producao">
  <h2>${escape(content.productionTitle||'Produção')}</h2>${paragraph(content.productionIntro)}
  <ol class="lot-stage-list">${stages.map(stage=>`<li>${photo(stage)}<h3>${escape(stage.title)}</h3>${paragraph(stage.text)}</li>`).join('')}</ol></section>`:'';
 const recipeList=(value,ordered)=>{
  const tag=ordered?'ol':'ul';
  return value?`<${tag}>${value.split(/\r?\n/).filter(line=>line.trim()).map(line=>`<li>${escape(line.trim())}</li>`).join('')}</${tag}>`:'';
 };
 const recipesHtml=recipes.length?`<section class="section wrap" id="receitas">
  <h2>${escape(content.recipeTitle||'Receitas')}</h2>${paragraph(content.recipeIntro)}
  <div class="lot-recipes">${recipes.map(recipe=>`<details class="lot-recipe"><summary>${escape(recipe.title)}${recipe.category?` <small>${escape(recipe.category)}</small>`:''}</summary>
   <article>${photo(recipe)}<h3 data-recipe-title>${escape(recipe.title)}</h3>
   ${recipe.description?`<p data-recipe-description>${escape(recipe.description)}</p>`:''}
   ${recipe.ingredients?`<section data-recipe-list><h4>Ingredientes</h4>${recipeList(recipe.ingredients,false)}</section>`:''}
   ${recipe.preparation?`<section data-recipe-list><h4>Preparação</h4>${recipeList(recipe.preparation,true)}</section>`:''}
   <button type="button" class="button" data-recipe-download>Descarregar receita em PDF</button><p role="status" data-recipe-status></p>
   </article></details>`).join('')}</div></section>`:'';
 const contactHtml=contactItems.length?`<section class="section wrap lot-copy" id="contacto"><h2>${escape(contact.label||'Contacto')}</h2>${contactItems.map(paragraph).join('')}</section>`:'';
 return `<!doctype html>
 <html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>${escape(content.seoTitle)||title+' · Lote '+escape(lot.code)}</title>
 ${content.seoDescription?`<meta name="description" content="${escape(content.seoDescription)}">`:''}
 ${recipes.length?'<script defer src="/website/jspdf.umd.min.js"></script><script defer src="/website/recipe-pdf.js"></script>':''}
 <link rel="stylesheet" href="/website/${lot.template_id}.css"><link rel="stylesheet" href="/website/lot.css"></head>
 <body class="${classic?'classic':'editorial'}">
 <header class="site-header ${classic?'custom-navbar':''}"><a class="brand" href="#inicio">${producer}</a><nav aria-label="Navegação"><a href="#lote">${lotLabel}</a>${menu}</nav></header>
 <main><section class="hero ${classic?'hero-section':''} ${classic&&cover?'classic-with-photo':''}" id="inicio">
  <div class="hero-copy"><p class="eyebrow">Lote ${escape(lot.code)}</p><h1>${title}</h1>${description}
  <a class="button" href="#lote">${lotLabel}</a></div>${visual}
 </section><section class="section product-info wrap" id="lote">
  <div class="section-heading"><h2>${lotLabel}</h2></div>
  <div class="product-layout"><div class="product-overview"><p>${product}</p><p>${producer}</p></div><dl class="product-fields">${details}</dl></div>
 </section>${historyHtml}${productionHtml}${recipesHtml}${galleryHtml}${contactHtml}${extra}</main>
 <footer class="site-footer footer"><div class="wrap">${escape(content.footerBrand)||producer}${paragraph(content.footerText)}</div></footer>
 </body></html>`;
}

export function renderLotQr(url){
 const qr=qrcode(0,'M');
 qr.addData(url);
 qr.make();
 return qr.createSvgTag({cellSize:8,margin:32,scalable:true});
}
