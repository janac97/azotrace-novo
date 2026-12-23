document.addEventListener('click',event=>{
 const button=event.target.closest('[data-recipe-download]');
 if(!button)return;
 const recipe=button.closest('article');
 const status=recipe.querySelector('[data-recipe-status]');
 try{
  const {jsPDF}=window.jspdf;
  const pdf=new jsPDF();
  const title=recipe.querySelector('[data-recipe-title]').textContent.trim();
  const description=recipe.querySelector('[data-recipe-description]')?.textContent.trim();
  const margin=18;
  const width=pdf.internal.pageSize.getWidth()-2*margin;
  const bottom=pdf.internal.pageSize.getHeight()-margin;
  let y=margin;
  function write(text,size=11,bold=false,indent=0){
   pdf.setFont('helvetica',bold?'bold':'normal');
   pdf.setFontSize(size);
   const lineHeight=size*.48;
   for(const line of pdf.splitTextToSize(text,width-indent)){
    if(y+lineHeight>bottom){pdf.addPage();y=margin;}
    pdf.text(line,margin+indent,y);
    y+=lineHeight;
   }
  }
  pdf.setProperties({title});
  write(title,21,true);
  if(description){y+=3;write(description);}
  for(const section of recipe.querySelectorAll('[data-recipe-list]')){
   y+=6;
   write(section.querySelector('h4').textContent,14,true);
   const ordered=!!section.querySelector('ol');
   for(const [index,item] of Array.from(section.querySelectorAll('li')).entries()){
    write((ordered?(index+1)+'. ':'• ')+item.textContent,11,false,3);
   }
  }
  const filename=title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'').toLowerCase();
  pdf.save((filename||'receita')+'.pdf');
  status.textContent='Receita pronta para descarregar.';
 }catch{
  status.textContent='Não foi possível descarregar o PDF. Tenta novamente.';
 }
});
