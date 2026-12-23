const form=document.querySelector('form');
const canvas=form.querySelector('canvas');
const context=canvas.getContext('2d');
const signature=form.elements.signature;
const error=document.querySelector('#receipt-error');
const strokes=[];
let pointer=null,stroke=null;
function position(event){
 const bounds=canvas.getBoundingClientRect();
 return [event.clientX-bounds.left,event.clientY-bounds.top].map((value,index)=>
  Math.max(0,Math.min(1000,Math.round(value*1000/(index?bounds.height:bounds.width)))));
}
canvas.addEventListener('pointerdown',event=>{
 if(pointer!==null||strokes.length>=40)return;
 pointer=event.pointerId;
 canvas.setPointerCapture(pointer);
 stroke=[position(event)];
});
canvas.addEventListener('pointermove',event=>{
 if(pointer!==event.pointerId||stroke.length>=400)return;
 const previous=stroke[stroke.length-1],next=position(event);
 if(previous[0]===next[0]&&previous[1]===next[1])return;
 context.beginPath();
 context.moveTo(previous[0]*canvas.width/1000,previous[1]*canvas.height/1000);
 context.lineTo(next[0]*canvas.width/1000,next[1]*canvas.height/1000);
 context.strokeStyle='#16382e';
 context.lineWidth=3;
 context.lineCap='round';
 context.stroke();
 stroke.push(next);
});
function finish(event){
 if(pointer!==event.pointerId)return;
 if(stroke.length>1)strokes.push(stroke);
 pointer=null;
 stroke=null;
}
canvas.addEventListener('pointerup',finish);
canvas.addEventListener('pointercancel',finish);
document.querySelector('#clear-signature').addEventListener('click',()=>{
 strokes.length=0;
 context.clearRect(0,0,canvas.width,canvas.height);
});
form.addEventListener('submit',event=>{
 if(!strokes.length){
  event.preventDefault();
  error.textContent='Assina no quadro antes de confirmar.';
  return;
 }
 signature.value=JSON.stringify(strokes);
});
