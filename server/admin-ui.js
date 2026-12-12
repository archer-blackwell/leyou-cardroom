let scope=document, host=null, lifetime=new AbortController();
export const $=s=>scope.querySelector(s), app={user:null,token:'',view:'',version:0};
export let box;
export function bindPanel(root, options) {
  scope=root; host=options; box=$('#content'); lifetime=new AbortController();
}
export function releasePanel() {
  lifetime.abort(); clearTimeout(noticeTimer);
  scope.querySelectorAll('dialog[open]').forEach(d=>d.close());
  app.version++; app.user=null; app.token=''; retry.clear();
}
export function assetUrl(path) { return host && path?.startsWith('/') ? host.gameApi+path : path; }

export const ch={all:'全服',wechat:'微信',douyin:'抖音',qq:'QQ'},role={super:'超级管理员',operations:'运营专员',finance:'财务审计',service:'客服人员'};
export const asset={coins:'金元宝',points:'乐悠积分',shortticket:'普通场次券',teamticket:'团队体验券',invite:'好友房券',makeup:'补签卡',frame:'青瓷头像框',back:'竹影牌背',bubble:'云水气泡','style-trial':'外观体验券','high-ticket':'高级场体验券'};
export const fmt=v=>v==null?'—':Number(v).toLocaleString('zh-CN'),rate=v=>v==null?'—':(100*v).toFixed(1)+'%',time=v=>v?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'—';
export function el(t,s='',c=''){const n=document.createElement(t);n.textContent=s;n.className=c;return n;}
let noticeTimer;export function message(s){const n=$('#status');if(!n)return;n.textContent=s;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.textContent='',5500);}
export async function busy(b,fn){if(b.disabled)return;b.disabled=true;b.setAttribute('aria-busy','true');try{return await fn();}catch(e){message(e.message);}finally{b.disabled=false;b.removeAttribute('aria-busy');}}
export function btn(s,fn,c=''){const b=el('button',s,c);b.type='button';b.onclick=()=>busy(b,fn);return b;}
export function panel(parent,title){const n=el('section','','panel');if(title)n.append(el('h3',title));parent.append(n);return n;}
export function field(f,label,name,options=null,val='',type='text'){const l=el('label',label),n=el(options?'select':type==='textarea'?'textarea':'input');n.name=name;if(options){for(const [k,s] of Object.entries(options)){const o=el('option',s);o.value=k;n.append(o);}}else if(type!=='textarea')n.type=type;if(!options||Object.hasOwn(options,String(val)))n.value=val??'';l.append(n);f.append(l);return n;}
export function form(parent,cls='grid'){const f=el('form','',cls);parent.append(f);return f;}
export function submit(f,s,fn){const b=el('button',s,'primary');b.type='submit';f.append(b);f.onsubmit=e=>{e.preventDefault();busy(b,()=>fn(Object.fromEntries(new FormData(f))));};return b;}
export function table(p,cols,rows){const wrap=el('div','','table'),t=el('table'),h=t.createTHead().insertRow();cols.forEach(([s])=>h.append(el('th',s)));const body=t.createTBody();for(const r of rows){const tr=body.insertRow();for(const [,k] of cols){const v=typeof k==='function'?k(r):r[k],td=tr.insertCell();if(v instanceof Node)td.append(v);else{td.textContent=v??'—';if(td.textContent.length>42)td.className='long';}}}if(!rows.length){const d=body.insertRow().insertCell();d.colSpan=cols.length;d.textContent='当前条件下暂无记录';d.className='empty';}wrap.append(t);p.append(wrap);}
export function pager(p,page,size,go){const n=el('div','','pager'),a=btn('上一页',()=>go(page-1)),b=btn('下一页',()=>go(page+1));a.disabled=page===0;b.disabled=size<50;n.append(a,el('small','第 '+(page+1)+' 页'),b);p.append(n);}
export async function req(name,params={},body){const res=await fetch((host?.apiBase||'')+'/admin/api/'+name+'?'+new URLSearchParams(params),{method:body?'POST':'GET',signal:lifetime.signal,headers:{...(host?{}:{Authorization:'Bearer '+app.token}),'Content-Type':'application/json'},body:body&&JSON.stringify(body)});if(!res.ok){const msg=(await res.json()).error||'请求失败';if(res.status===401&&host){host.onSessionEnd();}else if(res.status===401&&app.user){document.querySelectorAll('dialog[open]').forEach(d=>d.close());box.replaceChildren();$('#tabs').replaceChildren();app.token='';app.user=null;$('#app').hidden=true;$('#login').hidden=false;}throw Error(msg);}return res;}
export const data=async(n,p)=> (await req(n,p)).json();
const retry=new Map();export async function write(action,fields){const signature=JSON.stringify([action,fields]);if(!retry.has(signature))retry.set(signature,crypto.randomUUID());const key=retry.get(signature);await req('action',{}, {action,key,...fields});retry.delete(signature);message('操作已保存');}
export function confirmAction(title,detail,{password=false,reason=true}={}){return new Promise(resolve=>{
 const d=el('dialog'),f=form(d,'stack');f.append(el('h2',title),el('p',detail));if(reason)field(f,'操作原因','reason').required=true;if(password){const pw=field(f,'验证本人登录密码','password',null,'','password');pw.required=true;pw.autocomplete='current-password';}f.append(btn('取消',()=>d.close()));const ok=el('button','确认','primary');f.append(ok);let v=null;f.onsubmit=e=>{e.preventDefault();v=Object.fromEntries(new FormData(f));d.close();};d.onclose=()=>{d.remove();resolve(v);};(scope===document?document.body:scope).append(d);d.showModal();});}
export async function sensitive(action,fields,title,note,opts){const v=await confirmAction(title,note,opts);if(!v)return false;await write(action,{...fields,...v});return true;}
export const permitted=s=>app.user?.grants.includes(s);
export const labels={materials:'材质与皮肤',saveMaterials:'发布对局材质',venue:'茶馆商品与福签',saveVenue:'发布茶馆配置',metrics:'经营概览',players:'玩家管理',tickets:'资产工单',orders:'充值记录',support:'客服工单',reports:'对账导出',mailbox:'邮件中心',popups:'弹窗管理',campaigns:'营销活动',limits:'渠道配置',logs:'运行日志',audit:'审计记录',roles:'岗位权限',profile:'个人中心'};
export function localDate(n=0){const d=new Date(Date.now()+8*3600000+n*86400000);return d.toISOString().slice(0,10);}

