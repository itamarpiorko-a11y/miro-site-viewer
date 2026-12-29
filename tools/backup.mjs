// יוצר לכל אתר ב-sites.json: offline.html, צילומי מסך (img/), tour.json ו-tour.pdf
// שימוש: node tools/backup.mjs [id ...] [--force] [--local <תיקייה שבה המאגרים>]
import fs from 'node:fs/promises';import path from 'node:path';import{pathToFileURL,fileURLToPath}from'node:url';import{execFileSync}from'node:child_process';
import{chromium}from'playwright';import{bundle,fromGitHub,fetchExternal}from'../js/bundle.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const argv=process.argv.slice(2),force=argv.includes('--force'),li=argv.indexOf('--local'),local=li>=0?argv[li+1]:null;
const ids=argv.filter((a,i)=>!a.startsWith('--')&&(li<0||i!==li+1));
const W=1600,H=900,sites=JSON.parse(await fs.readFile(path.join(root,'sites.json'),'utf8'));
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
async function fromDir(d){const files=new Map();for(const p of execFileSync('git',['-C',d,'ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean))if(!/(^|\/)\./.test(p))files.set(p,new Uint8Array(await fs.readFile(path.join(d,p))));return{files,sha:execFileSync('git',['-C',d,'rev-parse','HEAD'],{encoding:'utf8'}).trim()}}
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
let failed=0;
for(const s of sites){if(!s.repo||(ids.length&&!ids.includes(s.id)))continue;
 try{
  const dir=path.join(root,'backups',s.id),old=JSON.parse(await fs.readFile(path.join(dir,'tour.json'),'utf8').catch(()=>'null'));
  const{files,sha}=local?await fromDir(path.join(local,s.repo.split('/')[1])):await fromGitHub(s.repo,{headers:process.env.GITHUB_TOKEN?{Authorization:'Bearer '+process.env.GITHUB_TOKEN}:{}});
  if(!force&&old?.sha===sha){console.log(s.id+': אין שינוי באתר, מדלג');continue}
  const date=new Date().toISOString().slice(0,10);
  const{html,warnings}=await bundle({files,entry:s.entry||'index.html',siteUrl:s.url,title:s.title,sha:sha.slice(0,7),date,fetchExt:fetchExternal});
  if(warnings.length)console.warn(s.id,warnings);
  await fs.rm(dir,{recursive:true,force:true});await fs.mkdir(path.join(dir,'img'),{recursive:true});
  const off=path.join(dir,'offline.html');await fs.writeFile(off,html);console.log(s.id,'offline.html',(html.length/1e6).toFixed(1)+'MB');
  // הצילום נעשה מתוך קובץ הגיבוי עצמו ובלי רשת, כך שהוא גם בודק שהגיבוי עומד בפני עצמו
  const ctx=await browser.newContext({viewport:{width:W,height:H},locale:'he-IL',offline:true});const page=await ctx.newPage();const errs=[];
  page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>m.type()==='error'&&errs.push(m.text()));
  await page.goto(pathToFileURL(off).href,{waitUntil:'load',timeout:120000});await page.waitForTimeout(2500);
  const T=s.tour||{},wait=T.wait||1200,steps=typeof T.steps==='string'?await page.evaluate(T.steps):T.steps||[{title:s.title,scrollFrom:'body'}],pages=[];
  const shot=async(title,group,hash)=>{const img=`img/${String(pages.length+1).padStart(3,'0')}.jpg`;await page.screenshot({path:path.join(dir,img),type:'jpeg',quality:72});pages.push({title,group:group||'',img,...(hash!=null&&{hash})})};
  for(const st of steps){const n0=errs.length;
   if(st.hash!=null)await page.evaluate(h=>{location.hash=h},st.hash);
   for(const c of[].concat(st.click||[])){await page.click(c);await page.waitForTimeout(300)}
   await page.waitForTimeout(wait);
   if(st.scrollFrom){const[a,b]=await page.evaluate(q=>{const r=document.querySelector(q).getBoundingClientRect();return[r.top+scrollY,document.documentElement.scrollHeight]},st.scrollFrom);const step=H-80,n=Math.max(1,Math.ceil((b-a-80)/step));
    for(let i=0;i<n;i++){await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),a+i*step);await page.waitForTimeout(250);await shot(n>1?`${st.title} (${i+1}/${n})`:st.title,st.group)}}
   else await shot(st.title,st.group,st.hash);
   if(errs.length>n0)console.warn(`  ${s.id} / ${st.title}:`,errs.slice(n0,n0+2));
   if(pages.length%20===0)console.log('  '+pages.length+'/'+steps.length)}
  await ctx.close();
  await fs.writeFile(path.join(dir,'tour.json'),JSON.stringify({id:s.id,title:s.title,url:s.url,sha,date,width:W,height:H,pages},null,1));
  await pdf(s,dir,pages,date);
  const mb=async f=>((await fs.stat(path.join(dir,f))).size/1e6).toFixed(1)+'MB';console.log(s.id,pages.length,'מסכים, tour.pdf',await mb('tour.pdf'));
 }catch(e){failed++;console.error(s.id,e)}}
await browser.close();process.exit(failed?1:0);

async function pdf(s,dir,pages,date){
 const bar=48,groups=[...new Set(pages.map(p=>p.group))];
 // תוכן העניינים מחולק לעמודים קבועים של 60 שורות
 const rows=[];for(const g of groups){if(g)rows.push(`<b>${esc(g)}</b>`);pages.forEach((p,i)=>p.group===g&&rows.push(`<a href="#p${i}">${i+1}. ${esc(p.title)}</a>`))}
 const toc=[];for(let i=0;i<rows.length;i+=60)toc.push(rows.slice(i,i+60));
 const h=`<!DOCTYPE html><html lang="he" dir="rtl"><meta charset="utf-8"><title>${esc(s.title)}</title><style>@page{size:${W}px ${H+bar}px;margin:0}*{box-sizing:border-box}body{margin:0;font:20px/1.4 Arial,'Noto Sans Hebrew','DejaVu Sans',sans-serif;color:#15181e}section{width:${W}px;height:${H+bar}px;break-after:page;overflow:hidden;position:relative}section:last-child{break-after:auto}img{display:block;width:${W}px;height:${H}px}nav{height:${bar}px;background:#15181e;color:#fff;display:flex;align-items:center;gap:36px;padding:0 28px}nav a{color:#fff}nav span{flex:1;text-align:center}.t{padding:44px 60px}.t h1{font-size:34px;margin:0 0 4px}.t p{margin:0 0 18px;color:#555}.c{columns:3;column-gap:44px;height:740px;column-fill:auto}.c>*{display:block;height:36px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.c a{color:#1d3fbf}</style>`+
 toc.map((r,i)=>`<section class="t"${i?'':' id="toc"'}><h1>${esc(s.title)}</h1><p>תוכן העניינים ${toc.length>1?`(${i+1}/${toc.length})`:''} · גיבוי מ-${date}</p><div class="c">${r.join('')}</div></section>`).join('')+
 pages.map((p,i)=>`<section id="p${i}"><img src="${p.img}"><nav><a href="#${i?'p'+(i-1):'toc'}">הקודם</a><a href="#toc">תוכן העניינים</a><span>${esc(p.title)}</span><bdi>${i+1} / ${pages.length}</bdi>${i<pages.length-1?`<a href="#p${i+1}">הבא</a>`:''}</nav></section>`).join('');
 const f=path.join(dir,'_pdf.html');await fs.writeFile(f,h);const p=await browser.newPage();await p.goto(pathToFileURL(f).href,{waitUntil:'load'});
 await p.pdf({path:path.join(dir,'tour.pdf'),preferCSSPageSize:true,printBackground:true,timeout:180000});await p.close();await fs.rm(f)}
