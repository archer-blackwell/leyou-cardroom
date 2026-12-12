import {$,app,box,el,btn,data,req,message,role,labels,permitted,busy,bindPanel,releasePanel} from './ui.js';
import {materials} from './materials.js';
import {venue} from './venue.js';
import {overview,players,otherReads} from './views.js';
import {mailCenter,popupCenter,config,campaigns} from './workspace.js';
import {tickets,profile,roles} from './account.js';
const groups=[['经营分析',['metrics','orders','reports']],['玩家运营',['players','support','tickets','mailbox','popups','campaigns','venue','materials']],['系统管理',['limits','logs','audit','roles','profile']]];
const icons={materials:'◈',venue:'✥',support:'☏',metrics:'◫',orders:'≣',reports:'⇩',players:'♙',tickets:'▤',mailbox:'✉',popups:'▣',campaigns:'⚑',limits:'☷',logs:'≡',audit:'◎',roles:'◇',profile:'○'};
const views={materials,venue,metrics:overview,players,popups:popupCenter,mailbox:mailCenter,limits:config,campaigns,tickets,profile,roles};
export async function render(name,args={}){app.view=name;const v=++app.version;$('#title').textContent=labels[name];$('#crumb').textContent='运营工作台　/　'+groups.find(([,items])=>items.includes(name))[0];$('#tabs').querySelectorAll('button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.name===name)));if(window.__POWERED_BY_QIANKUN__ && location.hash!=='#'+name) history.replaceState(null,'','#'+name);const root=el('div','','stack');box.replaceChildren(root);root.setAttribute('aria-busy','true');try{await (views[name]||otherReads)(root,name,render,args);}finally{if(v===app.version)root.removeAttribute('aria-busy');}}
async function showPanel(){
  app.user=await data('me');
  $('#badge').textContent=role[app.user.role];const nav=$('#tabs');nav.replaceChildren();for(const [title,list] of groups){const available=list.filter(n=>n==='profile'||permitted(n==='reports'?'export':n));if(!available.length)continue;nav.append(el('div',title,'navgroup'));for(const n of available){const b=btn(labels[n],()=>render(n));b.prepend(el('i',icons[n]));b.dataset.name=n;nav.append(b);}}$('#app').hidden=false;$('#login').hidden=true;const wanted=location.hash.slice(1);
  await render([...nav.querySelectorAll('button')].find(b=>b.dataset.name===wanted)?.dataset.name || nav.querySelector('button').dataset.name);
}
export async function mountPanel(root,host){
  bindPanel(root,host);
$('#visible').onchange=e=>$('#entry').elements.password.type=e.target.checked?'text':'password';
$('#entry').onsubmit=e=>{e.preventDefault();const f=e.target;busy(f.querySelector('button'),async()=>{let device=localStorage.getItem('ops-device');if(!device){device=crypto.randomUUID();localStorage.setItem('ops-device',device);}const auth=await (await req('login',{}, {...Object.fromEntries(new FormData(f)),device})).json();app.token=auth.token;f.elements.password.value='';await showPanel();});};
$('#refresh').onclick=()=>busy($('#refresh'),()=>render(app.view));const timer=setInterval(()=>{if(app.user&&$('#poll').checked&&!document.hidden&&!document.querySelector('dialog[open]')&&['metrics','orders','logs','audit'].includes(app.view))busy($('#refresh'),()=>render(app.view));},30000);
$('#logout').onclick=()=>busy($('#logout'),async()=>{if(host) await host.logout(); else {await req('logout',{},{});location.reload();}});
  try { if(host) await showPanel(); }
  catch (error) { clearInterval(timer); releasePanel(); throw error; }
  return ()=>{clearInterval(timer);releasePanel();};
}
if(!window.__POWERED_BY_QIANKUN__) void mountPanel(document,null);
