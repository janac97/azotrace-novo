export const logisticsStatuses={
 planned:'Planeada',
 dispatched:'Expedida',
 in_transit:'Em transporte',
 partially_received:'Recebida parcialmente',
 received:'Recebida',
 delivered:'Entregue',
 cancelled:'Cancelada',
};

export const logisticsTransitions={
 planned:['dispatched','cancelled'],
 dispatched:['in_transit','received','delivered'],
 in_transit:['received','delivered'],
 partially_received:[],
 received:['delivered'],
 delivered:[],
 cancelled:[],
};

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function receiptSignature(raw,fail){
 let signature;
 try{signature=JSON.parse(raw);}catch{fail(400,'Assina no quadro antes de confirmar.');}
 if(!Array.isArray(signature)||signature.length>40||signature.some(stroke=>
  !Array.isArray(stroke)||stroke.length<2||stroke.length>400||stroke.some(point=>
   !Array.isArray(point)||point.length!==2||point.some(value=>!Number.isInteger(value)||value<0||value>1000)
  ))||!signature.some(stroke=>stroke.some(([x,y])=>x!==stroke[0][0]||y!==stroke[0][1])))fail(400,'Assina no quadro antes de confirmar.');
 return signature;
}

export function renderReceiptPage(shipment,heading,message,canConfirm,receipt,{remaining,revision,proofUrl}={}){
 const route=[['Produto',shipment.product_name],['Lote',shipment.batch_code],['Origem',shipment.origin],['Destino',shipment.destination],['Quantidade enviada',shipment.quantity+' '+shipment.unit]];
 const proof=receipt?.signature?`<section><h2>Comprovativo da receção</h2>
 <p>Recebido por <strong>${escape(receipt.receiver)}</strong> · ${escape(receipt.quantity+' '+shipment.unit)}</p>
 <p>${escape(new Intl.DateTimeFormat('pt-PT',{dateStyle:'medium',timeStyle:'short',timeZone:'Atlantic/Azores'}).format(new Date(receipt.at)))}</p>
 ${receipt.notes?`<p>${escape(receipt.notes)}</p>`:''}
 <svg class="receipt-signature" viewBox="0 0 1000 1000" preserveAspectRatio="none" role="img" aria-label="Assinatura da receção">
 ${receipt.signature.map(stroke=>`<polyline points="${stroke.map(point=>point.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
 </svg><p><a href="${escape(proofUrl)}/comprovativo.pdf" download>Descarregar PDF</a></p></section>`:'';
 return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <meta name="robots" content="noindex,nofollow"><title>Receção de transporte · Azotrace</title><link rel="stylesheet" href="/website/receipt.css">
 ${canConfirm?'<script defer src="/website/receipt.js"></script>':''}</head>
 <body><main><p class="brand">Azotrace · Receção de mercadoria</p><p>Expedição <strong>${escape(shipment.reference)}</strong></p><h1>${escape(heading)}</h1><p>${escape(message)}</p>
 <dl>${route.filter(([,value])=>value).map(([label,value])=>`<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
 ${proof}
 ${canConfirm?`<form method="post">
  <p>Quantidade por receber: <strong>${escape(remaining+' '+shipment.unit)}</strong></p>
  <input type="hidden" name="revision" value="${revision}">
  <label>Nome de quem recebe<input name="receiver" required minlength="2" maxlength="120" autocomplete="name"></label>
  <label>Quantidade recebida (${escape(shipment.unit)})<input name="quantity" type="number" step="0.001" min="0.001" max="${escape(remaining)}" value="${escape(remaining)}" required></label>
  <label>Observações<textarea name="notes" maxlength="1000" rows="3"></textarea></label>
  <p id="signature-label">Assinatura de quem recebe</p><canvas width="640" height="240" aria-labelledby="signature-label"></canvas>
  <button type="button" class="secondary" id="clear-signature">Limpar assinatura</button>
  <input type="hidden" name="signature"><p role="alert" id="receipt-error"></p>
  <button type="submit">Confirmar receção</button>
 </form>`:''}
 </main></body></html>`;
}
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

let PdfDocument;
export function renderReceiptPdf(shipment,receipt){
 if(!PdfDocument){
  const exports={};
  const source=readFileSync(new URL('../public/website/jspdf.umd.min.js',import.meta.url),'utf8');
  const runtime={atob,btoa};
  runInNewContext(source,{exports,module:{exports},global:runtime});
  PdfDocument=exports.jsPDF;
 }
 const pdf=new PdfDocument();
 const margin=18,width=174;
 let y=20;
 function write(value,size=11,bold=false){
  pdf.setFont('helvetica',bold?'bold':'normal');
  pdf.setFontSize(size);
  for(const line of pdf.splitTextToSize(value,width)){
   if(y>274){pdf.addPage();y=20;}
   pdf.text(line,margin,y);
   y+=size*.5;
  }
 }
 pdf.setProperties({title:'Comprovativo da receção - '+shipment.reference});
 write('Comprovativo da receção',21,true);
 write('Expedição '+shipment.reference,14,true);
 y+=4;
 for(const [label,value] of [
  ['Produto',shipment.product_name],['Lote',shipment.batch_code],['Origem',shipment.origin],['Destino',shipment.destination],
  ['Quantidade enviada',shipment.quantity+' '+shipment.unit],['Quantidade recebida',receipt.quantity+' '+receipt.unit],
  ['Quantidade em falta após esta entrega',receipt.remaining!=null?receipt.remaining+' '+receipt.unit:null],
  ['Recebido por',receipt.receiver],['Data de receção',new Intl.DateTimeFormat('pt-PT',{
   dateStyle:'medium',timeStyle:'short',timeZone:'Atlantic/Azores'
  }).format(new Date(receipt.at))],['Observações',receipt.notes]
 ]){
  if(value)write(label+': '+value);
 }
 y+=6;
 if(y+70>274){pdf.addPage();y=20;}
 write('Assinatura da receção',12,true);
 pdf.setDrawColor(170);
 pdf.rect(margin,y,width,58);
 pdf.setDrawColor(30);
 pdf.setLineWidth(.55);
 pdf.setLineCap('round');
 pdf.setLineJoin('round');
 for(const stroke of receipt.signature){
  const [startX,startY]=stroke[0];
  const segments=stroke.slice(1).map(([x,y],index)=>[
   (x-stroke[index][0])*.164,(y-stroke[index][1])*.048
  ]);
  pdf.lines(segments,margin+5+startX*.164,y+5+startY*.048);
 }
 return Buffer.from(pdf.output('arraybuffer'));
}

