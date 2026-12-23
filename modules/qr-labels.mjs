import {renderLotQr} from './website.mjs';

export const qrFormats={
 product:{name:'Etiqueta produto',width:50,height:42,columns:1,rows:1,size:30},
 small:{name:'Etiqueta pequena',width:30,height:30,columns:1,rows:1,size:23},
 box:{name:'Etiqueta caixa',width:75,height:55,columns:1,rows:1,size:40},
 a4:{name:'A4 com vários QR Codes',width:210,height:297,columns:3,rows:6,size:30},
};

const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const short=(value,length)=>{
 const characters=Array.from(value);
 return escape(characters.length>length?characters.slice(0,length-1).join('')+'…':value);
};

export function renderQrLabel(url,format,{code,product}){
 const {width,height,columns,rows,size}=qrFormats[format];
 const margin=format==='a4'?9:0;
 const cellWidth=(width-margin*2)/columns;
 const cellHeight=(height-margin*2)/rows;
 const qr=renderLotQr(url);
 const labels=Array.from({length:rows*columns},(_,index)=>{
  const x=margin+(index%columns)*cellWidth,y=margin+Math.floor(index/columns)*cellHeight;
  const qrArt=qr.replace('<svg ',`<svg x="${(cellWidth-size)/2}" y="0.5" width="${size}" height="${size}" `);
  const outline=format==='a4'?`<rect x=".3" y=".3" width="${cellWidth-.6}" height="${cellHeight-.6}" fill="none" stroke="#aaa" stroke-width=".15" stroke-dasharray="1 1"/>`:'';
  return `<g transform="translate(${x} ${y})">${outline}${qrArt}
   <text x="${cellWidth/2}" y="${size+3}" font-size="${format==='small'?2.35:3}" font-weight="700">${short(code,format==='small'?15:25)}</text>
   ${format==='small'?'':`<text x="${cellWidth/2}" y="${size+7}" font-size="2.8">${short(product,format==='box'?38:28)}</text>`}
  </g>`;
 }).join('');
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="white"/><g text-anchor="middle" font-family="Arial,sans-serif" fill="#111">${labels}</g></svg>`;
}
