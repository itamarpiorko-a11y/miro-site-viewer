// כל הפעולות על לוח מירו (Web SDK v2)
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
// מירו מגבילה את קצב הקריאות, לכן כל קריאה מנסה שוב לאחר המתנה
async function tryHard(fn){for(let i=0;;i++){try{return await fn()}catch(e){const m=String(e?.message||e);if(i>=6||!/rate|limit|429|too many|timeout/i.test(m))throw e;await sleep(2000*2**i)}}}
const center=async(w,h)=>{const v=await miro.board.viewport.get();try{const p=await miro.board.findEmptySpace({x:v.x+v.width/2,y:v.y+v.height/2,width:w,height:h,offset:80});return{x:p.x,y:p.y}}catch{return{x:v.x+v.width/2,y:v.y+v.height/2}}};
export const openModal=url=>miro.board.ui.openModal({url,fullscreen:true});
export const notify=(t,bad)=>bad?miro.board.notifications.showError(t):miro.board.notifications.showInfo(t);

// חלון חי: קודם embed אמיתי. אם מירו דוחה את הכתובת, כרטיס שפותח את האתר בחלון מלא בתוך הלוח
export async function placeWindow({title,url,poster}){
  const W=1280,p=await center(W,900);let item;
  try{item=await miro.board.createEmbed({url,x:p.x,y:p.y,width:W,mode:'inline',...(poster&&{previewUrl:poster})});await miro.board.viewport.zoomTo(item);return'embed'}
  catch(e){console.warn('createEmbed',e)}
  const items=[];if(poster)try{items.push(await miro.board.createImage({url:poster,x:p.x,y:p.y,width:W,title,linkedTo:url}))}catch(e){console.warn(e)}
  const c=await miro.board.createAppCard({title:'פתיחת האתר: '+esc(title),description:'לחיצה על סמל הפתיחה בכרטיס מציגה את האתר בתוך מירו',x:p.x,y:p.y+(items.length?W*9/32+90:0),width:480,status:'connected'});
  await c.setMetadata('view',url);items.push(c);await miro.board.viewport.zoomTo(items);return'card';
}

// פריסת הגיבוי: מסגרת לכל מסך, עם תמונה וכפתורי ניווט, ולוח תוכן עניינים
export async function placeTour({title,pages,imgUrl,onProgress=()=>{},cancelled=()=>false}){
  const S=1600,IH=900,BAR=90,H=IH+BAR,GAP=160,groups=[...new Set(pages.map(p=>p.group||''))];
  const COLS=Math.min(8,Math.max(3,Math.ceil(Math.sqrt(pages.length)))),slots=[];let row=0;
  const TC=4,TW=900,TH=64,lines=pages.length+groups.length,tr=Math.ceil(lines/TC)+1,IXH=Math.max(H,200+tr*(TH+10)),IXW=TC*(TW+20)+80;
  for(const g of groups){const m=pages.map((p,i)=>i).filter(i=>(pages[i].group||'')===g);m.forEach((i,k)=>{slots[i]={c:k%COLS,r:row+Math.floor(k/COLS)}});row+=Math.ceil(m.length/COLS)}
  const totW=Math.max(IXW,COLS*(S+GAP)),totH=IXH+GAP+row*(H+GAP);const o=await center(totW,totH),L=o.x-totW/2,T=o.y-totH/2,R=L+totW;
  const id=(await miro.board.getInfo()).id,link=f=>`https://miro.com/app/board/${id}/?moveToWidget=${f.id}&cot=14`;
  const total=pages.length*2+1;let n=0;const tick=t=>{n++;onProgress(n/total,t)};const stop=()=>{if(cancelled())throw Object.assign(Error('הפריסה נעצרה. מה שכבר הונח נשאר על הלוח.'),{stopped:true})};
  const ix=await tryHard(()=>miro.board.createFrame({title:title+' | תוכן העניינים',x:R-IXW/2,y:T+IXH/2,width:IXW,height:IXH,style:{fillColor:'#ffffff'}}));
  const fr=[];for(let i=0;i<pages.length;i++){stop();const s=slots[i];fr.push(await tryHard(()=>miro.board.createFrame({title:`${i+1}. ${pages[i].title}`,x:R-S/2-s.c*(S+GAP),y:T+IXH+GAP+s.r*(H+GAP)+H/2,width:S,height:H,style:{fillColor:'#15181e'}})));tick('מכין מסגרות')}
  const put=async(f,make)=>{const it=await tryHard(make);await tryHard(()=>f.add(it));return it};
  const btn=(f,label,x,y,w,h,to,fill='#ffffff',size=26)=>put(f,()=>miro.board.createShape({shape:'round_rectangle',content:`<p><a href="${link(to)}">${esc(label)}</a></p>`,x,y,width:w,height:h,linkedTo:link(to),style:{fillColor:fill,borderWidth:0,color:'#15181e',fontSize:size,textAlign:'center',textAlignVertical:'middle'}}));
  // קודם תוכן העניינים, כדי שיהיה שימושי גם אם עוצרים באמצע
  await put(ix,()=>miro.board.createText({content:`<p><b>${esc(title)}</b></p>`,x:ix.x,y:ix.y-IXH/2+90,width:IXW-120,style:{fontSize:64,textAlign:'right'}}));
  let k=0;const cell=()=>{const c=Math.floor(k/tr),r=k%tr;k++;return{x:ix.x+IXW/2-50-TW/2-c*(TW+20),y:ix.y-IXH/2+210+r*(TH+10)}};
  for(const g of groups){stop();if(g){const p=cell();await put(ix,()=>miro.board.createShape({shape:'rectangle',content:`<p><b>${esc(g)}</b></p>`,...p,width:TW,height:TH,style:{fillColor:'#ffd23f',borderWidth:0,color:'#15181e',fontSize:30,textAlign:'right',textAlignVertical:'middle'}}))}
    for(let i=0;i<pages.length;i++)if((pages[i].group||'')===g){stop();const p=cell();await btn(ix,`${i+1}. ${pages[i].title}`,p.x,p.y,TW,TH,fr[i],'#eef0f4')}}
  tick('תוכן העניינים מוכן');
  for(let i=0;i<pages.length;i++){stop();const f=fr[i],y=f.y+H/2-BAR/2;
    await put(f,async()=>miro.board.createImage({url:await imgUrl(pages[i]),x:f.x,y:f.y-BAR/2,width:S,title:pages[i].title}));
    if(i)await btn(f,'הקודם',f.x+S/2-150,y,240,58,fr[i-1]);
    await btn(f,'תוכן העניינים',f.x,y,320,58,ix,'#ffd23f');
    if(i<pages.length-1)await btn(f,'הבא',f.x-S/2+150,y,240,58,fr[i+1]);
    tick(`מניח מסך ${i+1} מתוך ${pages.length}`)}
  await miro.board.viewport.zoomTo(ix);
}
