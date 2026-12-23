const units={
 mg:['mass',.001],g:['mass',1],kg:['mass',1000],t:['mass',1000000],
 ml:['volume',1],cl:['volume',10],dl:['volume',100],l:['volume',1000],hl:['volume',100000],'m³':['volume',1000000],
 un:['count',1],'un.':['count',1],unidade:['count',1],unidades:['count',1],peça:['count',1],peças:['count',1],
};
const plural={saco:'sacos',couvete:'couvetes',embalagem:'embalagens',caixa:'caixas',pacote:'pacotes',frasco:'frascos',garrafa:'garrafas',lata:'latas'};
export const packagingUnits=['unidade','mg','g','kg','t','mL','cL','dL','L','hL','m³'];
const tidy=number=>Number(number.toPrecision(14));
const numeric=value=>typeof value==='number'?value:Number(String(value??'').trim().replace(',','.'));
const format=number=>number.toLocaleString('pt-PT',{maximumFractionDigits:9});

export function convertQuantity(quantity,from,to){
 const source=from.trim().toLowerCase(),destination=to.trim().toLowerCase();
 if(source===destination)return quantity;
 const a=units[source],b=units[destination];
 return a&&b&&a[0]===b[0]?tidy(quantity*a[1]/b[1]):undefined;
}

export function packagingBalance(total,unit,entries){
 let allocated=0;
 const items=entries.map(item=>{
  const contents=numeric(item.quantityPerPackage),count=numeric(item.packages);
  const cut=item.afterCut;
  const cutWeight=cut?convertQuantity(numeric(cut.weight),cut.unit,item.unit):undefined;
  const ratio=cutWeight===undefined?undefined:tidy(cutWeight/contents);
  const packages=cut?Math.floor(ratio??NaN):count;
  const converted=cut?undefined:convertQuantity(packages*contents,item.unit,unit);
  const used=converted??numeric(item.sourceQuantity);
  const valid=!!item.name.trim()&&contents>0&&Number.isFinite(contents)&&packages>0&&Number.isSafeInteger(packages)&&used>0&&Number.isFinite(used)
   &&(!cut||(convertQuantity(1,unit,'unidade')!==undefined&&['g','kg'].includes(cut.unit)&&['g','kg'].includes(item.unit)&&cutWeight>0));
  if(valid)allocated+=used;
  const remainder=cut&&valid?Math.max(0,tidy(cutWeight-packages*contents)):0;
  const label=valid?format(packages)+' '+(packages===1?item.name:(plural[item.name.toLowerCase()]||item.name))+' de '+format(contents)+' '+item.unit+
   (remainder?' · '+format(remainder)+' '+item.unit+' de produto cortado por embalar':''):'';
  return {...item,packages,contents,used,valid,remainder,label};
 });
 allocated=tidy(allocated);
 const left=tidy(numeric(total)-allocated);
 return {items,allocated,left,valid:items.every(item=>item.valid)&&left>=0,
  looseLabel:convertQuantity(1,unit,'unidade')!==undefined?'Disponível à peça':'A granel ou por embalar'};
}

export function packagingSummary(total,unit,entries){
 const balance=packagingBalance(total,unit,entries);
 const labels=balance.items.filter(item=>item.valid).map(item=>item.label);
 if(balance.left>0)labels.push(balance.looseLabel+': '+format(balance.left)+' '+unit);
 return labels.join(' · ');
}
