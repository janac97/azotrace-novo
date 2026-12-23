export const productionFieldTypes={number:'Número',text:'Texto',date:'Data',boolean:'Sim / Não',choice:'Lista de opções'};
export const productionFieldModes={measurement:'Média no período',production:'Somar quantidades',snapshot:'Último valor no período'};
const keyPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const decimal=/^-?\d+(?:\.\d+)?$/;

function unique(values,description,fail){
 if(values.length!==new Set(values).size)fail(400,`Existem ${description} repetidos.`);
}

export function normalizeProductionStages(raw,{text,fail}){
 if(!Array.isArray(raw)||raw.length>30)fail(400,'Podes configurar até 30 etapas por produto.');
 const key=value=>{
  if(typeof value!=='string'||!keyPattern.test(value))fail(400,'Identificador de etapa ou campo inválido.');
  return value;
 };
 const stages=raw.map(stage=>{
  if(!stage||!Array.isArray(stage.fields)||stage.fields.length>20)fail(400,'Cada etapa pode ter até 20 campos.');
  const fields=stage.fields.map(field=>{
   if(!field||typeof field.type!=='string'||!Object.hasOwn(productionFieldTypes,field.type))fail(400,'Tipo de campo inválido.');
   if(typeof field.required!=='boolean')fail(400,'Indica se o campo é obrigatório.');
   const name=text(field.name,'nome do campo',100);
   const result={id:key(field.id),name,type:field.type,required:field.required};
   if(field.type==='number'){
    if(typeof field.mode!=='string'||!Object.hasOwn(productionFieldModes,field.mode))fail(400,'Escolhe como o campo numérico entra nas estatísticas.');
    result.mode=field.mode;
    result.unit=text(field.unit,'unidade',30,false);
   }
   if(field.type==='choice'){
    if(!Array.isArray(field.options)||!field.options.length||field.options.length>20)fail(400,'Indica entre 1 e 20 opções para o campo de lista.');
    result.options=field.options.map(option=>text(option,'opção',80));
    unique(result.options.map(option=>option.toLowerCase()),'valores de lista',fail);
   }
   return result;
  });
  unique(fields.map(field=>field.name.toLowerCase()),'nomes de campos na etapa',fail);
  return {id:key(stage.id),name:text(stage.name,'nome da etapa',100),fields};
 });
 unique(stages.map(stage=>stage.id),'identificadores de etapas',fail);
 unique(stages.map(stage=>stage.name.toLowerCase()),'nomes de etapas',fail);
 unique(stages.flatMap(stage=>stage.fields.map(field=>field.id)),'identificadores de campos',fail);
 return stages;
}

export function normalizeProductionValues(raw,fields,{text,validDate,fail}){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))fail(400,'Valores da etapa inválidos.');
 const known=new Set(fields.map(field=>field.id));
 if(Object.keys(raw).some(key=>!known.has(key)))fail(400,'O formulário contém um campo que já não pertence à etapa.');
 return fields.flatMap(field=>{
  let value=text(raw[field.id],field.name,field.type==='text'?1000:80,false);
  if(!value){
   if(field.required)fail(400,`Preenche o campo «${field.name}».`);
   return [];
  }
  if(field.type==='number'){
   value=value.replace(',','.');
   if(value.length>23||!decimal.test(value)||(field.mode==='production'&&value.startsWith('-')))fail(400,`Indica um valor numérico válido para «${field.name}».`);
  }
  if(field.type==='date'&&!validDate(value))fail(400,`Data inválida em «${field.name}».`);
  if(field.type==='boolean'&&!['true','false'].includes(value))fail(400,`Seleciona Sim ou Não em «${field.name}».`);
  if(field.type==='choice'&&!field.options.includes(value))fail(400,`Seleciona uma opção válida em «${field.name}».`);
  return [{id:field.id,name:field.name,type:field.type,value,...(field.type==='number'?{mode:field.mode,unit:field.unit}:{})}];
 });
}
