import {Node,tween,UIOpacity} from 'cc';
import {groupAt,popup} from './TeaMotion';
import {green,ink} from './Surface';
import type {HallView} from './TeaViews';
import {platform} from './Host';
import {request} from './Api';

type View=HallView & {dismiss():void;modal:string;busy:boolean};
function progress(v:View,x:number,y:number,w:number,value:number,total:number){
  const u=v.ui,n=Math.min(5,Math.max(1,total));
  u.skin('jade-pad',x,y,w,23);
  if(value)u.skin('gold-action',x,y,Math.max(26,w*Math.min(1,value/Math.max(1,total))),23);
  for(let i=1;i<=n;i++){
    if(v.modal==='tasks'&&i===2)continue;
    const at=Math.ceil(i*total/n),cx=x+w*i/n,done=at>0&&at<=value;
    const box=u.icon(done?'open':'chest',cx-29,y-13,58,58);
    if(done)u.icon('rays',cx-40,y-22,80,80).setSiblingIndex(box.getSiblingIndex());
    else box.addComponent(UIOpacity).opacity=155;
  }
}

export function welfare(v:View,entering:boolean,ready:boolean,collect:()=>void){
  const {ui:u,data:d,w,h,top,bottom}=v,task=v.modal==='tasks';
  const width=Math.min(754,w-20),height=Math.min(425,h-top-bottom-6);
  const x=(w-width)/2,y=top+(h-top-bottom-height)/2;
  const mask=u.dim(w,h),start=u.root.children.length;
  u.panel(x,y,width,height);
  u.close(x+width-64,y+14,()=>v.dismiss());
  const n=d.tasks.played,count=task?n:d.adCount,total=task?3:d.adLimit;
  u.left(task?'每日任务':'添柴加火',x+33,y+15,width/2,47,27);
  u.left((task?'今日对局  ':'今日补给  ')+count+' / '+total,x+width-255,y+19,184,37,17);
  progress(v,x+49,y+72,width-121,count,total);
  const e=d.economy,amount=d.coins<e.bankruptcyThreshold?e.bankruptcyAdCoins:e.adCoins;
  const adGift=amount+' 元宝 · '+e.adPoints+' 积分';
  if(task){
    const row=(height-140)/(d.economy.adEnabled?4:3),today=d.signin;
    const rows=[
      {icon:'pouch',title:'每日签到',detail:today.reward.points+' 积分'+(today.reward.coins?' · '+today.reward.coins+' 元宝':''),done:today.signedToday,action:'领取',go:()=>v.run({kind:'signin'})},
      ...[1,3].map(target=>({icon:'leaf',title:'完成 '+target+' 局',detail:(target===1?5:15)+' 积分 · 结算时到账',done:n>=target,action:'前往',go:()=>v.quickStart()})),
      {icon:'tea',title:'添柴加火',detail:adGift,done:d.adCount>=d.adLimit&&!(d.inventory.adMode==='extra'&&d.bag['ad-pass']),action:'前往',go:()=>v.open('fuel')}
    ];
    if(!d.economy.adEnabled)rows.pop();
    rows.forEach(({icon,title,detail,done,action,go},i)=>{
      const yy=y+119+i*row,cy=yy+(row-5)/2;
      u.photo('panel-walnut',x+26,yy,width-52,row-5);
      u.box('木纹衬底',x+26,yy,width-52,row-5,'#3619048F','',5);
      u.icon(icon,x+42,cy-22,44,44);
      u.left(title,x+100,cy-18,150,36,20,'#FFF3CD');
      u.left(detail,x+259,cy-17,width-443,34,16,'#FFE1AE');
      u.button(done?'已领取':action,x+width-163,cy-23,119,46,go,'gold','#602F0E','',17,done||v.busy);
    });
  }else{
    const icon=u.icon(ready?'open':'tea',w/2-77,y+117,154,154);
    if(!ready)tween(icon).repeatForever(tween<Node>().to(.86,{angle:6},{easing:'sineInOut'}).to(.86,{angle:0},{easing:'sineInOut'})).start();
    u.label(ready?'本次补给已备好':'补给视频体验中',x+10,y+height-149,width-20,37,22,ink);
    u.label(adGift,x+10,y+height-112,width-20,32,18,green);
    u.button(ready?'领取补给':'添柴中',w/2-109,y+height-72,218,46,collect,green,'#FFEDC5','',20,!ready||v.busy);
  }
  const sheet=groupAt(u.root,u.root.children.slice(start),w/2,y+height/2);
  if(entering)popup(sheet,false);
  return {sheet,mask};
}

export function gapPanel(v:View,entering:boolean,left:number,y:number,sheetY:number,height:number){
  const {ui:u,data:d,w}=v;
  const labels=[d.perks?.adFreeRemaining>0?'免广告\n领补给':d.inventory?.adMode==='skip'&&d.bag?.['ad-pass']?'用免广告券\n领补给':'看视频\n补元宝','用积分\n换场次券','回'+d.tiers[0].name+'\n或 AI 练习'],width=(w-2*left-12)/3;
  const track=(kind:string)=>void request('/hall/event',{kind,key:Date.now().toString(36)+Math.random().toString(36).slice(2)}).catch(()=>{});
  if(entering)track('gap');
  labels.forEach((label,i)=>u.button(label,left+i*(width+6),y+35,width,84,()=>{
    track(['gap-ad','gap-shop','gap-practice'][i]);
    if(i===1)v.shopPage='功能权益';
    v.open(['fuel','shop','beginner'][i]);
  },'#DAE8DB',ink,'#99B49E',18));
  u.left('本场本金不足，选一种方式继续',left,y-8,w-2*left,38,16);
  const hit=u.hit('充值',w-left-72,sheetY+height-65,72,44,()=>v.open('recharge'));
  u.box('补给入口',w-left-72,sheetY+height-65,72,44,'#FFFFFF09','#928C81',8).setParent(hit,true);
  u.label('充值',w-left-72,sheetY+height-65,72,44,15,'#676862').setParent(hit,true);
}

export function friendPanel(v:View,btn:(s:string,i:number,f:()=>void)=>void){
  const wx=platform().api,host=['够级','保皇','推倒胡','血战到底'].includes(v.chosen);
  if(host)btn('创建'+v.chosen+'好友房 · '+(v.data.bag?.invite?'使用好友房券':'120 积分'),0,()=>v.run({kind:'host',variant:v.chosen}));
  btn('输入房间号加入',host?1:0,()=>wx.showModal({title:'加入好友房',editable:true,placeholderText:'房间号，私密茶席在后面加空格和密码',success:(r:any)=>{
    if(r.confirm){const [code,password]=r.content.trim().split(/\s+/);v.run({kind:'join',code,password});}
  }}));
  if(host)btn('自定义茶席 · 2 元宝',2,()=>wx.showActionSheet({itemList:['每手 15 秒','每手 20 秒','每手 30 秒'],success:(s:any)=>
    wx.showModal({title:'设置茶席密码',editable:true,placeholderText:'请输入 4 至 32 位密码',confirmText:'支付2元宝',success:(r:any)=>{
      if(r.confirm)v.run({kind:'host',variant:v.chosen,premium:true,password:r.content.trim(),rules:{turnSeconds:[15,20,30][s.tapIndex]}});
    }})}));
}

export function posterPanel(v:View,p:{id:string;name:string;cover_aspect?:number;poster?:unknown;cover_version?:number;mime:string;target:string},entering:boolean,go:()=>void){
  const {ui:u,w,h,top,bottom}=v,aspect=p.cover_aspect||1.55;
  const artH=Math.min(Math.max(60,h-top-bottom-146),(w-50)/aspect);
  const artW=Math.min(w-50,artH*aspect),width=Math.min(w-24,Math.max(250,artW+22)),height=artH+126;
  const x=(w-width)/2,y=top+(h-top-bottom-height)/2;
  const mask=u.dim(w,h),first=u.root.children.length;
  u.panel(x,y,width,height);u.left(p.id==='first'?'首充茶礼':p.name,x+20,y+11,width-78,40,22);
  u.close(x+width-56,y+6,()=>v.dismiss());
  const ax=(w-artW)/2,ay=y+54;
  if(p.poster)u.poster(p.id,p.cover_version||1,p.mime,ax,ay,artW,artH);
  else u.cover('tile-land',ax,ay,artW,artH);
  u.button(p.target==='shop'?'逛积分商城':'查看首充茶礼',x+16,y+height-63,width-32,44,go);
  const sheet=groupAt(u.root,u.root.children.slice(first),w/2,y+height/2);
  if(entering)popup(sheet,false);
  return {sheet,mask};
}
