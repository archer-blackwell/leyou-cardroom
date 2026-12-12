import {app,el,btn,panel,field,form,submit,table,pager,data,req,write,message,sensitive,permitted,role,time} from './ui.js';
export async function tickets(p,n,go,args){const info=await data('tickets');if(permitted('applyGrant')||permitted('directGrant')){const direct=permitted('directGrant');const f=form(panel(p,direct?'手动发放':'申请发放'));field(f,'目标 UID','uid',null,args.uid||'').required=true;const count=field(f,'金元宝数量','amount',null,'','number');count.min=1;count.max=info.perTicketMax;count.required=true;field(f,'备注','note');if(!direct)f.append(el('small','可用额度 '+(info.quota??'—')+' 元宝'));submit(f,direct?'验证并发放':'提交工单',async v=>{if(await sensitive(direct?'directGrant':'applyGrant',{...v,amount:+v.amount},direct?'确认手动发放':'提交审核','玩家 '+v.uid+' 将获 '+v.amount+' 元宝，约合人民币 '+(+v.amount/10).toFixed(2)+' 元。',{password:direct}))await go(n);});}
 const list=panel(p,'发放工单');const load=async(page=0)=>{const {rows}=page?await data(n,{page}):info;list.replaceChildren();table(list,[['申请时间',r=>time(r.created)],['玩家','uid'],['元宝','amount'],['申请人','applicant'],['原因','reason'],['状态',r=>({pending:'待审核',approved:'已通过',rejected:'已驳回'})[r.status]],['审核',r=>{if(r.status!=='pending'||!permitted('reviewGrant'))return r.rejection||r.reviewer||'—';const b=el('div','','actions');for(const [decision,label] of [['approve','通过'],['reject','驳回']])b.append(btn(label,async()=>{if(await sensitive('reviewGrant',{id:r.id,decision},label+'工单','玩家 '+r.uid+' · '+r.amount+' 元宝（约 ¥'+(r.amount/10).toFixed(2)+'）',{password:decision==='approve',reason:decision==='reject'}))await go(n);}));return b;}]],rows);pager(list,page,rows.length,load);};await load();}
const grantNames={materials:'查看材质与皮肤',saveMaterials:'发布对局材质',metrics:'查看经营大盘',orders:'查看充值记录',export:'导出对账报表',players:'检索玩家',detail:'查看玩家详情',audit:'调阅审计记录',limits:'读取渠道配置',configure:'修改渠道配置',logs:'运行日志',ban:'封禁与解封',mail:'投递邮件',mailbox:'查询邮件',popups:'查看弹窗',popup:'编辑弹窗',deletePopup:'删除自建弹窗',campaign:'投放活动',campaigns:'活动统计',tickets:'查看资产工单',applyGrant:'申请发放',reviewGrant:'审核发放',directGrant:'手动发放',roles:'查看岗位',roleGrants:'管理岗位授权',maxDevices:'设备管理',policy:'查看防沉迷策略',savePolicy:'更新防沉迷策略',fund:'查看基金',fundInject:'基金注资',support:'查看客服工单',refer:'提交客服工单',resolve:'回复客服工单'};
export async function roles(p,n,go){const rows=await data('roles');for(const r of rows){const f=form(panel(p,role[r.role]));for(const k of r.allowed){const l=el('label',grantNames[k]||k,'check'),b=el('input');b.type='checkbox';b.value=k;b.checked=r.effective.includes(k);b.disabled=r.role==='super';l.prepend(b);f.append(l);}if(r.role==='super')continue;submit(f,'保存岗位权限',async()=>{if(await sensitive('roleGrants',{role:r.role,grants:[...f.querySelectorAll('input:checked')].map(i=>i.value)},'调整岗位权限',role[r.role],{password:true}))await go(n);});}}
function avatarEditor(card,me){
  const formNode=form(card,'avatar-editor');
  const picker=el('div','','portrait-picker');
  const portrait=el('button',me.username.slice(0,1).toUpperCase(),'portrait');
  portrait.type='button';
  portrait.setAttribute('aria-label','编辑个人头像');
  portrait.setAttribute('aria-expanded','false');
  function showPhoto(src){
    const photo=el('img');photo.alt='';photo.src=src;
    portrait.replaceChildren(photo);
  }
  if(me.avatar)showPhoto(me.avatar);
  const choose=el('button',me.avatar?'修改头像':'上传头像','portrait-choice');
  choose.type='button';choose.hidden=true;
  const file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;
  function toggle(open){
    choose.hidden=!open;portrait.setAttribute('aria-expanded',String(open));
    if(open)choose.focus();
  }
  portrait.onclick=()=>toggle(choose.hidden);
  choose.onclick=()=>{toggle(false);file.click();};
  picker.onkeydown=e=>{if(e.key==='Escape'){toggle(false);portrait.focus();}};
  picker.onfocusout=e=>{if(!picker.contains(e.relatedTarget))toggle(false);};
  picker.append(portrait,choose,file);formNode.append(picker);
  const info=el('div','','portrait-info');
  info.append(el('strong',me.username),el('span',role[me.role]));formNode.append(info);
  const crop=el('div','','crop-tools');crop.hidden=true;formNode.append(crop);
  const canvas=el('canvas');canvas.width=canvas.height=144;
  const axis=field(crop,'裁剪位置','axis',null,50,'range');axis.min=0;axis.max=100;
  let image=null,revision=0;
  function paint(){
    const side=Math.min(image.width,image.height),t=Number(axis.value)/100;
    canvas.getContext('2d').drawImage(image,(image.width-side)*t,(image.height-side)*t,side,side,0,0,144,144);
    showPhoto(canvas.toDataURL('image/jpeg',.85));
  }
  axis.oninput=paint;
  file.onchange=async()=>{
    const selected=file.files[0];if(!selected)return;
    const current=++revision;
    try{
      const decoded=await createImageBitmap(selected);
      if(current!==revision){decoded.close();return;}
      image?.close();image=decoded;axis.value=50;
      axis.parentElement.hidden=image.width===image.height;
      crop.hidden=false;save.hidden=false;paint();
    }catch{message('图片无法读取，请选择 PNG、JPEG 或 WebP 图片。');}
    finally{file.value='';}
  };
  const save=submit(formNode,'保存头像',async()=>{
    if(!image)return;
    const current=revision,src=canvas.toDataURL('image/jpeg',.85);
    await write('avatar',{dataUrl:src});
    if(revision===current){image.close();image=null;save.hidden=true;crop.hidden=true;choose.textContent='修改头像';}
  });
  save.hidden=true;
}
export async function profile(p){const me=await data('me');
  avatarEditor(panel(p,'个人头像'),me);
  const f=form(panel(p,'修改密码'));const a=field(f,'当前密码','currentPassword',null,'','password'),b=field(f,'新密码','newPassword',null,'','password');a.required=b.required=true;f.append(btn('显示 / 隐藏',()=>{a.type=b.type=a.type==='password'?'text':'password';}));submit(f,'更新密码',async v=>{await write('password',v);f.reset();});if(permitted('maxDevices')){const s=form(panel(p,'在线设备'));field(s,'同时在线上限','limit',null,me.maxDevices,'number').min=1;submit(s,'保存',v=>sensitive('maxDevices',{limit:+v.limit},'更改设备上限','超限时首先退出最早的设备。'));}if(permitted('fundInject')){const fund=await data('fund'),fundPanel=panel(p,'系统补给基金');fundPanel.append(el('p','当前余额 '+Number(fund.balance??0).toLocaleString()+' 元宝'));const s=form(fundPanel);field(s,'注资元宝','amount',null,'','number').required=true;submit(s,'验证并注资',v=>sensitive('fundInject',{amount:+v.amount},'向补给基金注资',v.amount+' 元宝',{password:true}));}}
