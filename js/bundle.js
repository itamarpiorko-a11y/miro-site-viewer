// אורז אתר סטטי לקובץ HTML אחד. אותו קוד רץ בדפדפן (מהממשק) וב-Node (מ-tools/backup.mjs).
const MIME={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json',geojson:'application/json',txt:'text/plain',csv:'text/csv',md:'text/plain',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif',ico:'image/x-icon',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',mp4:'video/mp4',webm:'video/webm',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',otf:'font/otf',glb:'model/gltf-binary',gltf:'model/gltf+json',wasm:'application/wasm',pdf:'application/pdf'};
const PACK=/^(js|mjs|css|json|geojson|txt|csv|gltf|glb|wasm|obj|stl|bin)$/;
const ext=p=>(p.split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i)||[,''])[1].toLowerCase();
export const mime=p=>MIME[ext(p)]||'application/octet-stream';
const dec=b=>new TextDecoder().decode(b);
export function b64(bytes){let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));return btoa(s)}
export async function gzip(bytes){return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer())}
const isAbs=u=>/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(u);
const esc=s=>s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
function join(dir,u){const o=dir?dir.split('/'):[];for(const p of decodeURIComponent(u.split(/[?#]/)[0]).split('/')){if(p==='..')o.pop();else if(p&&p!=='.')o.push(p)}return o.join('/')}
async function replaceAsync(s,re,fn){const jobs=[];s.replace(re,(...a)=>{jobs.push(fn(...a));return''});const r=await Promise.all(jobs);let i=0;return s.replace(re,()=>r[i++])}
const attr=(tag,n)=>{const m=tag.match(new RegExp('\\s'+n+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'));return m?(m[1]??m[2]??m[3]).replace(/&amp;/g,'&'):null};

// files: Map(path -> Uint8Array); fetchExt(url) -> {bytes,type}
export async function bundle({files,entry='index.html',siteUrl='',title='',sha='',date='',fetchExt,log=()=>{}}){
  const warnings=[];
  const dataUri=(bytes,type)=>`data:${type};base64,${b64(bytes)}`;
  const get=async(u,dir)=>{
    if(isAbs(u)){const full=u.startsWith('//')?'https:'+u:u;log('מוריד '+new URL(full).host);try{const r=await fetchExt(full);return{...r,url:full}}catch(e){warnings.push('לא הצלחתי להוריד: '+full);return null}}
    const p=join(dir,u);const b=files.get(p);if(!b){warnings.push('חסר במאגר: '+p);return null}return{bytes:b,type:mime(p),path:p}};
  const css=async(text,base,dir)=>{
    const inl=async(u)=>{if(/^(data:|#)/.test(u))return null;const abs=base&&!isAbs(u)?new URL(u,base).href:u;return get(abs,dir)};
    text=await replaceAsync(text,/@import\s+(?:url\()?\s*["']?([^"')\s;]+)["']?\s*\)?[^;]*;/g,async(m,u)=>{const r=await inl(u);return r?css(dec(r.bytes),r.url,r.path?r.path.split('/').slice(0,-1).join('/'):''):''});
    return replaceAsync(text,/url\(\s*(["']?)([^"')]+)\1\s*\)/g,async(m,q,u)=>{const r=await inl(u);return r?`url("${dataUri(r.bytes,r.type)}")`:m})};
  const edir=entry.split('/').slice(0,-1).join('/');
  let h=dec(files.get(entry)||new Uint8Array());
  if(!h)throw Error('לא נמצא '+entry+' במאגר');
  h=h.replace(/<link\b[^>]*rel=["']?(?:preconnect|dns-prefetch|preload|modulepreload)["']?[^>]*>/gi,'');
  // מגן על תוכן script ו-style מפני ההחלפות של ה-HTML
  const vault=[];const hold=s=>`\u0000${vault.push(s)-1}\u0000`;
  h=await replaceAsync(h,/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,async(m,a)=>{
    const src=attr(' '+a,'src');if(!src)return m;
    if(/type\s*=\s*["']?module/i.test(a))warnings.push('סקריפט מסוג module: ייבוא יחסי בתוכו לא ייארז ('+src+')');
    const r=await get(src,edir);if(!r)return m;
    const code=dec(r.bytes).replace(/<\/(script)/gi,'<\\/$1').replace(/<!--/g,'<\\!--');
    return `<script${a.replace(/\s(src|integrity|crossorigin|defer|async)(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi,'')}>${code}</script>`});
  h=h.replace(/<script\b[\s\S]*?<\/script\s*>/gi,hold);
  h=await replaceAsync(h,/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,async(m,a,t)=>`<style${a}>${await css(t,'',edir)}</style>`);
  h=h.replace(/<style\b[\s\S]*?<\/style\s*>/gi,hold);
  h=await replaceAsync(h,/<link\b[^>]*>/gi,async m=>{
    const rel=(attr(m,'rel')||'').toLowerCase(),u=attr(m,'href');if(!u)return m;
    if(rel.includes('stylesheet')){const r=await get(u,edir);if(!r)return'';const md=attr(m,'media');return hold(`<style${md?` media="${esc(md)}"`:''}>${await css(dec(r.bytes),r.url,r.path?r.path.split('/').slice(0,-1).join('/'):'')}</style>`)}
    if(rel.includes('icon')&&!u.startsWith('data:')){const r=await get(u,edir);return r?`<link rel="icon" href="${dataUri(r.bytes,r.type)}">`:''}
    return m});
  h=await replaceAsync(h,/(<(?:img|audio|video|source|image|track)\b[^>]*?\s(?:src|poster|href)\s*=\s*)("([^"]*)"|'([^']*)')/gi,async(m,pre,q,a,b)=>{const u=(a??b).replace(/&amp;/g,'&');if(!u||/^(data:|#|blob:)/.test(u))return m;const r=await get(u,edir);return r?`${pre}"${dataUri(r.bytes,r.type)}"`:m});
  const pages=[...files.keys()].filter(p=>/\.html?$/i.test(p)&&p!==entry);
  if(pages.length)warnings.push('באתר יש עמודי HTML נוספים שלא נכללו בקובץ: '+pages.slice(0,5).join(', '));
  h=h.replace(/\u0000(\d+)\u0000/g,(m,i)=>vault[i]).replace(/\u0000(\d+)\u0000/g,(m,i)=>vault[i]);
  // שאר הקבצים נארזים בתוך המסמך, ונטענים דרך מתאם שמחליף את הרשת
  const blocks=[];
  for(const[p,b]of files){if(/\.html?$/i.test(p)||/(^|\/)(\.|readme|license)/i.test(p))continue;
    const rel=edir&&p.startsWith(edir+'/')?p.slice(edir.length+1):p;const z=PACK.test(ext(p));
    blocks.push(`<script type="application/x-pack" data-p="${esc(rel)}" data-t="${mime(p)}"${z?' data-z':''}>${b64(z?await gzip(b):b)}</script>`)}
  const head=`<meta charset="utf-8"><!-- גיבוי אופליין. מקור: ${esc(siteUrl)} | גרסה: ${esc(sha)} | נוצר: ${esc(date)} -->\n${blocks.join('\n')}\n<script>(${shim})(${JSON.stringify(siteUrl).replace(/</g,'\\u003c')})</script>\n`;
  h=/<head\b[^>]*>/i.test(h)?h.replace(/<head\b[^>]*>/i,m=>m+head):head+h;
  return{html:h,warnings};
}

// רץ בתוך קובץ הגיבוי, לפני הקוד של האתר
function shim(site){
  const P={};document.querySelectorAll('script[type="application/x-pack"]').forEach(s=>{P[s.dataset.p]={s,t:s.dataset.t,z:'z'in s.dataset}});
  const key=u=>{u=String(u);const base=location.protocol==='blob:'?'':location.href.split(/[?#]/)[0].replace(/[^/]*$/,'');
    if(site&&u.startsWith(site))u=u.slice(site.length);else if(base&&u.startsWith(base))u=u.slice(base.length);
    if(/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(u))return null;
    u=u.split(/[?#]/)[0].replace(/^(\.?\/)+/,'');try{u=decodeURIComponent(u)}catch(e){}return P[u]?u:null};
  const raw=k=>{const s=atob(P[k].s.textContent),a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a};
  const url=k=>P[k].u||(P[k].z?null:P[k].u=URL.createObjectURL(new Blob([raw(k)],{type:P[k].t})));
  const blob=async k=>{let b=new Blob([raw(k)]);if(P[k].z)b=await new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).blob();return new Blob([b],{type:P[k].t})};
  const map=u=>{const k=key(u);return k&&url(k)||u};
  const F=window.fetch;window.fetch=async function(i,o){const k=key(i&&i.url||i);return k?new Response(await blob(k),{status:200,headers:{'Content-Type':P[k].t}}):F.call(this,i,o)};
  const X=XMLHttpRequest.prototype,xo=X.open,xs=X.send;
  X.open=function(m,u,...r){const k=key(u);this.__k=k&&{k,m,r};return k?undefined:xo.call(this,m,u,...r)};
  X.send=function(b){const q=this.__k;if(!q)return xs.call(this,b);const rt=this.responseType;blob(q.k).then(f=>{const u=URL.createObjectURL(f);xo.call(this,'GET',u,true);this.responseType=rt;xs.call(this)})};
  for(const[C,n]of[[HTMLImageElement,'src'],[HTMLMediaElement,'src'],[HTMLSourceElement,'src'],[HTMLVideoElement,'poster']]){const d=Object.getOwnPropertyDescriptor(C.prototype,n);if(d)Object.defineProperty(C.prototype,n,{...d,set(v){d.set.call(this,map(v))}})}
  const sa=Element.prototype.setAttribute;Element.prototype.setAttribute=function(n,v){return sa.call(this,n,/^(src|poster|href|xlink:href)$/i.test(n)&&this.localName!=='a'?map(v):v)};
  const sn=Element.prototype.setAttributeNS;Element.prototype.setAttributeNS=function(s,n,v){return sn.call(this,s,n,/href$/i.test(n)&&this.localName!=='a'?map(v):v)};
  const fix=e=>{if(e.nodeType!==1)return;for(const x of[e,...e.querySelectorAll('img,audio,video,source')]){if(!/^(img|audio|video|source)$/.test(x.localName))continue;const v=x.getAttribute('src');if(v&&key(v))x.src=v}};
  new MutationObserver(l=>l.forEach(m=>m.addedNodes.forEach(fix))).observe(document,{childList:true,subtree:true});
}

// מוריד את כל קובצי המאגר הציבורי מ-GitHub
export async function fromGitHub(repo,{log=()=>{},ref='HEAD',headers={}}={}){
  const j=async u=>{const r=await fetch('https://api.github.com/repos/'+repo+u,{headers});if(!r.ok)throw Error(r.status===403||r.status===429?'GitHub חסם זמנית בקשות (מכסה שעתית). נסו שוב בעוד שעה.':r.status===404?'המאגר לא נמצא, או שהוא פרטי: '+repo:'GitHub החזיר שגיאה '+r.status);return r.json()};
  const sha=(await j('/commits/'+ref)).sha,tree=await j(`/git/trees/${sha}?recursive=1`);
  const list=tree.tree.filter(t=>t.type==='blob'&&!/(^|\/)\.(?!nojekyll)/.test(t.path));const files=new Map();let n=0,q=[...list];
  await Promise.all(Array.from({length:8},async()=>{for(let t;t=q.shift();){const u=`https://raw.githubusercontent.com/${repo}/${sha}/${t.path.split('/').map(encodeURIComponent).join('/')}`;let r;for(let i=0;i<3;i++){r=await fetch(u).catch(()=>null);if(r?.ok)break;await new Promise(s=>setTimeout(s,600*(i+1)))}if(!r?.ok)throw Error('הורדת הקובץ נכשלה: '+t.path);files.set(t.path,new Uint8Array(await r.arrayBuffer()));log(`מוריד קבצים: ${++n} מתוך ${list.length}`)}}));
  return{files:new Map(list.map(t=>[t.path,files.get(t.path)])),sha};
}
export const fetchExternal=async u=>{const r=await fetch(u,typeof window==='undefined'?{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}}:{});if(!r.ok)throw Error(r.status);return{bytes:new Uint8Array(await r.arrayBuffer()),type:(r.headers.get('content-type')||mime(u)).split(';')[0]}};
