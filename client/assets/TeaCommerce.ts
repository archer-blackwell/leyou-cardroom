import {Label,Node,UIOpacity,Vec3,tween} from 'cc';
import {fortunePanel,productArt} from './TeaFortune';
import {itemIcon} from './HallLetters';
import {Surface,green,ink} from './Surface';
import {groupAt,popup,reveal} from './TeaMotion';

type Good={sku:string;name:string;price:number|null;coinPrice:number;group:string};
type Stamp={day:string;status:'signed'|'missed'|'today'|'future';coins:number;points:number};
type Attendance={today:string;signedToday:boolean;streak:number;days:Stamp[];reward:{coins:number;points:number};makeupCost:number};
interface CommerceView {
  ui:Surface; w:number;h:number;top:number;bottom:number;
  busy:boolean;notice:string;data:{coins:number;points:number;goods:Good[];bag:Record<string,number>;
    stock?:{sku:string;expiresAt?:string}[];inventory?:{adMode:string};fortune?:any;signin:Attendance;economy?:{adFreePrice:number;adFreeDays:number;exchangeMinimum:number};expiringPoints:{amount:number;date:string|null};equipped?:Record<string,string>};
  previousCoins?:number;previousPoints?:number;shopPage:string;page:number;item:string;
  draw():void;run(cmd:any):void;open(name:string):void;dismiss():void;
}
const secondary='#5A6456',chestnut='#77513D',light='#F9E7C4';
function textLink(u:Surface,title:string,x:number,y:number,w:number,fn:()=>void,color=green){
  const hit=u.hit(title,x,y,w,44,fn);
  u.label(title,x,y,w,44,15,color).setParent(hit,true);
}
function submit(v:CommerceView,cmd:any){
  if(v.busy)return;
  v.run(cmd);
  v.draw();
}
function previewFor(sku:string){
  if(['frame','first-frame','rich-frame','back','royal-back','play-effect'].includes(sku))return 'wear-'+sku;
  return sku==='vip-bubble'?'bubble':itemIcon[sku]||sku;
}
function owns(d:CommerceView['data'],item:Good){
  if(item.group!=='外观'||!d.bag[item.sku])return false;
  return item.sku!=='rich-frame'||!d.stock||d.stock.some(i=>i.sku===item.sku&&!i.expiresAt);
}
function goodsFor(v:CommerceView){
  const earned=[['first-frame','初霁鎏金头像框'],['vip-bubble','茶客铭金气泡']]
    .filter(([sku])=>v.data.bag?.[sku]>0)
    .map(([sku,name])=>({sku,name,price:null,coinPrice:0,group:'外观'}));
  return [...v.data.goods,...earned];
}

export function shopScreen(v:CommerceView){
  const {ui:u,w,h,top,bottom,data}=v;
  const pad=Math.max(12,Math.round(w*.045)),width=w-2*pad;
  const foot=h-bottom-55,compact=foot-top<470;
  const titleH=52,balancesY=top+3,balancesH=46;
  const exp=data.expiringPoints,warning=exp?.amount>0;
  const messageY=balancesY+balancesH+1,messageH=(warning?26:0)+(v.notice?23:0);
  const tabsY=messageY+messageH+3,gridY=tabsY+49;
  u.cover('paper',-u.edge,0,w+2*u.edge,h);
  u.left('积分商城',pad,top,width-92,titleH,compact?26:31,ink);
  textLink(u,'元宝兑换',w-pad-83,top,83,()=>v.open('exchange'));
  u.assets(w*.5-171,balancesY,342,balancesH,data,v.previousCoins,v.previousPoints,()=>v.open('recharge'));
  if(warning)u.left(exp.amount+' 积分将在七天内到期，最早 '+exp.date,pad,messageY,width,26,14,'#8D4C33');
  if(v.notice)u.left(v.notice,pad,messageY+(warning?26:0),width,23,14,green);
  const tabs=data.fortune?.enabled?['外观','功能权益','茶馆福签']:['外观','功能权益'];
  if(!tabs.includes(v.shopPage))v.shopPage='外观';
  const tabW=(width-4*(tabs.length-1))/tabs.length;
  u.box('分栏墨线',pad,tabsY+42,width,1,'#BCAF91','',0);
  tabs.forEach((name,i)=>{
    const x=pad+i*(tabW+4),active=v.shopPage===name;
    const tab=u.hit(name,x,tabsY,tabW,44,()=>{
      v.shopPage=name;v.page=0;v.item='';v.notice='';v.draw();
    });
    u.label(name,x,tabsY,tabW,40,active?20:17,active?green:secondary).setParent(tab,true);
    if(active)u.box('选中墨线',x+tabW*.22,tabsY+40,tabW*.56,3,green,'',1).setParent(tab,true);
  });
  if(v.shopPage==='茶馆福签'){fortunePanel(v,gridY,foot);return;}
  const list=goodsFor(v).filter(g=>g.group===v.shopPage);
  const cols=w>=960?5:4;
  const space=foot-gridY,gap=10,needed=Math.ceil(list.length/cols);
  const minH=compact?103:119,allFit=needed*minH+(needed-1)*gap<=space;
  const gridH=space-(allFit?0:45),rows=Math.max(1,Math.min(needed,Math.floor((gridH+gap)/(minH+gap))));
  const capacity=cols*rows,pages=Math.max(1,Math.ceil(list.length/capacity));
  const page=Math.max(0,Math.min(v.page,pages-1)),cw=(width-gap*(cols-1))/cols,ch=Math.min(168,(gridH-(rows-1)*gap)/rows);
  list.slice(page*capacity,(page+1)*capacity).forEach((item,i)=>{
    const x=pad+i%cols*(cw+gap),y=gridY+Math.floor(i/cols)*(ch+gap),owned=owns(data,item);
    const cell=u.panel(x,y,cw,ch);cell.name=item.name;
    const preview=previewFor(item.sku);
    const artRatio=item.sku==='back'||item.sku==='royal-back'?152/212:1;
    if(owned){
      const worn=Object.values(data.equipped??{}).includes(item.sku),iconH=Math.min(47,ch-54,cw*.3);
      const iconY=y+(ch-46-iconH)/2,tx=x+iconH+10;
      productArt(u,item.sku,preview,x+6+(iconH-iconH*artRatio)/2,iconY,iconH*artRatio,iconH).setParent(cell,true);
      u.left(item.name,tx,iconY,cw-iconH-16,iconH,16,ink).setParent(cell,true);
      u.button(worn?'卸下':'装备',x+7,y+ch-46,cw-14,44,
        ()=>submit(v,{kind:'equip',sku:item.sku,wear:!worn}),worn?'#F6EFDF':green,worn?ink:light,'',16,v.busy).setParent(cell,true);
      return;
    }
    const price=(item.price==null?'元宝专属':item.price+'积分')+' / '+item.coinPrice+'元宝';
    if(ch<96){
      const art=Math.min(46,ch-12,cw*.31),tx=x+art+12;
      productArt(u,item.sku,preview,x+5+(art-art*artRatio)/2,y+(ch-art)/2,art*artRatio,art).setParent(cell,true);
      u.left(item.name,tx,y+ch/2-21,cw-art-17,24,16,ink).setParent(cell,true);
      u.left(price,tx,y+ch/2+3,cw-art-17,21,14,chestnut).setParent(cell,true);
    }else{
      const art=Math.min(cw*.66,ch-66,90);
      productArt(u,item.sku,preview,x+(cw-art*artRatio)/2,y+9,art*artRatio,art).setParent(cell,true);
      u.label(item.name,x+4,y+ch-57,cw-8,24,17,ink).setParent(cell,true);
      u.box('商品分隔',x+cw*.20,y+ch-34,cw*.60,1,'#BFAD884D','',0).setParent(cell,true);
      u.label(price,x+4,y+ch-34,cw-8,22,14,chestnut).setParent(cell,true);
    }
    u.press(cell,()=>{v.item=item.sku;v.open('purchase');},v.busy);
  });
  if(pages>1){
    if(page>0)textLink(u,'上一页',pad,foot-44,70,()=>{v.page=page-1;v.draw();});
    u.label((page+1)+' / '+pages,w/2-38,foot-44,76,44,14,secondary);
    if(page+1<pages)textLink(u,'下一页',w-pad-70,foot-44,70,()=>{v.page=page+1;v.draw();});
  }
}

export function firstTeaGift(v:CommerceView,entering:boolean,preview?:()=>void){
  const {ui:u,w,h,top,bottom}=v;
  const width=Math.min(w-28,732),height=Math.min(h-top-bottom-8,369);
  const x=(w-width)/2,y=top+(h-top-bottom-height)/2;
  const mask=u.dim(w,h),first=u.root.children.length;
  u.panel(x,y,width,height);
  u.photo('lake',x+13,y+13,width*.43,height-26);
  const host=u.icon('keeper',x+11,y+height-294,278,278);
  const chest=u.icon('open',x+24,y+height-146,149,149);
  if(entering){
    chest.setScale(.74,.58,1);
    tween(chest).to(.42,{scale:new Vec3(1,1,1)},{easing:'backOut'}).start();
  }
  const left=x+width*.45,inner=width*.55-20;
  u.label('首充茶礼',left,y+22,inner,53,34,'#673819');
  u.close(x+width-60,y+13,()=>v.dismiss());
  const step=inner/3,side=Math.min(100,step-11,height*.28),cy=y+height*.26;
  [['ingot','金元宝','60'],['wear-first-frame','限定头像框','1'],['ticket','高级场体验券','3']].forEach(([key,title,quantity],i)=>{
    const cx=left+(i+.5)*step;
    u.skin('jade-pad',cx-side/2,cy,side,side);
    u.icon(key,cx-side*.36,cy+4,side*.72,side*.69);

    u.label('× '+quantity,cx-step/2,cy+side-32,step,27,18,light);
    u.label(title,cx-step/2,cy+side+3,step,28,16,chestnut);
  });
  const owned=(v.data.bag['first-frame']||0)>0,bw=Math.min(inner-20,295);
  u.button(owned?'已解锁茶礼':preview?'查看首充茶礼':'￥6 立即解锁',left+(inner-bw)/2,y+height-97,bw,54,
    preview||(()=>submit(v,{kind:'gift'})),'gold','#612D0F','',22,owned||v.busy);
  if(!preview)u.label(v.notice||'沙箱体验 · 不会实际扣款',left,y+height-42,inner,23,13,secondary);
  const sheet=groupAt(u.root,u.root.children.slice(first),w/2,y+height/2);
  if(entering){reveal(host,-55,0,.35);popup(sheet,false);}
  return {mask,sheet};
}

export function purchaseSheet(v:CommerceView,entering:boolean){
  const {ui:u,w,h,top,bottom,data}=v;
  const item=goodsFor(v).find(g=>g.sku===v.item);
  const width=Math.min(348,w-24),height=Math.min(288,h-top-bottom-8);
  const x=(w-width)/2,y=top+(h-top-bottom-height)/2;
  const mask=u.dim(w,h);const first=u.root.children.length;
  u.panel(x,y,width,height);u.close(x+width-49,y+5,()=>v.dismiss());
  u.left('确认兑换',x+20,y+14,width-82,36,23);
  if(item){
    const art=Math.min(76,height*.27),ay=y+63;
    const artW=item.sku==='back'||item.sku==='royal-back'?art*152/212:art;
    productArt(u,item.sku,previewFor(item.sku),x+22+(art-artW)/2,ay,artW,art);
    const tx=x+art+35,tw=width-art-53;
    u.left(item.name,tx,ay,tw,35,21);
    const hasPoints=item.price!=null&&data.points>=item.price,hasCoins=data.coins>=item.coinPrice,owned=owns(data,item);
    u.left(item.price==null?'元宝专属':item.price+' 积分 / '+item.coinPrice+' 元宝',tx,ay+34,tw,27,16,chestnut);
    const details:Record<string,string>={'double-win':'下次赢局自动使用，按实收元宝再领一份','loss-waiver':'输局结算时，可自行选择用券返还实扣元宝','ad-pass':data.inventory?.adMode==='extra'?'今日视频次数用尽后，可多看一次领取补给':'使用一张券可免看一次补给视频'};
    const msg=owned?'已拥有此件外观':!hasPoints&&!hasCoins?'余额不足，可通过签到或视频获取补给':!hasPoints&&item.price!=null?'积分不足，是否消耗 '+item.coinPrice+' 元宝直接购买？':details[item.sku]||'请选择支付方式';
    u.label(v.notice||msg,x+10,y+height-116,width-20,42,16,secondary);
    const gap=8,bw=(width-48-gap)/2,by=y+height-63;
    if(item.price!=null)u.button('支付 '+item.price+' 积分',x+24,by,bw,45,()=>submit(v,{kind:'buy',sku:item.sku,currency:'points',quote:item.price}),green,light,'',15,!hasPoints||owned||v.busy);
    u.button('支付 '+item.coinPrice+' 元宝',x+(item.price==null?(width-bw)/2:24+bw+gap),by,bw,45,()=>submit(v,{kind:'buy',sku:item.sku,currency:'coins',quote:item.coinPrice}),green,light,'',15,!hasCoins||owned||v.busy);
  }else u.label('商品已下架',x+10,y+76,width-20,48,18,secondary);
  const sheet=groupAt(u.root,u.root.children.slice(first),w/2,y+height/2);
  if(entering)popup(sheet,false);
  return {mask,sheet};
}

function iconTarget(v:CommerceView,name:string){
  const locate=(node:Node):Node|null=>{
    if(node.name===name)return node;
    for(const child of node.children){const match=locate(child);if(match)return match;}
    return null;
  };
  const hall=v.ui.layers.get('大厅主体');
  const icon=hall&&locate(hall);
  return icon?v.ui.root.inverseTransformPoint(new Vec3(),icon.worldPosition):null;
}
function rewardFlight(v:CommerceView,x:number,y:number){
  const reward=v.data.signin.reward;
  const grants=[['ingot','金元宝图标',reward.coins],['leaf','乐悠积分图标',reward.points]] as const;
  for(const [i,[key,target,amount]] of grants.entries()){
    if(amount<=0)continue;
    const to=iconTarget(v,target);
    if(!to)continue;
    const piece=v.ui.icon(key,x-11+i*11,y-11,23,23),from=piece.position.clone();
    const peak=Math.min(85,Math.abs(to.y-from.y)*.32);
    tween(piece).delay(.09+i*.06).to(.48,{},{
      onUpdate:(n:Node,ratio:number)=>{
        n.setPosition(from.x+(to.x-from.x)*ratio,from.y+(to.y-from.y)*ratio+4*peak*ratio*(1-ratio));
        const scale=1-.42*ratio;n.setScale(scale,scale,1);
      }
    }).call(()=>piece.destroy()).start();
  }
}

export function signDrawer(v:CommerceView,entering:boolean,celebrate=false){
  const {ui:u,w,h,top,bottom,data}=v,att=data.signin;
  const mask=u.dim(w,h),first=u.root.children.length,width=Math.min(755,w-30),x=(w-width)/2;
  const height=Math.min(h-top-bottom-5,432),y=top+(h-top-bottom-height)/2;
  u.panel(x,y,width,height);
  u.label('七日签到',x+20,y+13,width-40,47,29);
  u.close(x+width-60,y+12,()=>v.dismiss());
  const prize=att.reward;
  const amount=(prize.coins?prize.coins+' 元宝 · ':'')+prize.points+' 积分'+((att.signedToday?att.streak===7:att.streak===6)?' · 外观体验券':'');
  u.label((att.signedToday?'今日已领 ':'任选一张领今日礼 · ')+amount,x+14,y+57,width-28,28,16,secondary);
  const ch=height-172,cw=Math.min((width-92)/3,ch*.83),cy=y+91,step=cw+18;
  const missing=att.days.find(d=>d.status==='missed');
  const selected=Number(v.item.split(':')[1]||1);
  for(const [i,name] of ['听雨','品茗','斗茶'].entries()){
    const xx=w/2+(i-1)*step-cw/2,active=att.signedToday&&selected===i;
    const card=u.hit(name+'签到卡',xx,cy,cw,ch,()=>{
      if(att.signedToday||v.busy)return;
      v.item='sign:'+i;submit(v,{kind:'signin'});
    });
    u.photo('tier-'+i,xx+2,cy+2,cw-4,ch-4).setParent(card,true);
    u.skin('gold-frame',xx-4,cy-3,cw+8,ch+6).setParent(card,true);
    const ribbon=u.box('加送',xx-6,cy+14,68,22,'#B32618','#F0B75A',3);
    u.label((att.signedToday?att.streak===7:att.streak===6)?'加送':'茶礼',xx-6,cy+14,68,22,14,light).setParent(ribbon,true);
    ribbon.angle=45;ribbon.setParent(card,true);
    u.skin('jade-pad',xx+10,cy+ch-52,cw-20,40).setParent(card,true);
    u.label(active?'已领取':name+'签',xx+10,cy+ch-52,cw-20,40,19,light).setParent(card,true);
    if(att.signedToday&&!active)card.addComponent(UIOpacity).opacity=143;
    if(active&&celebrate)popup(card,false);
  }
  const fy=y+height-70;
  u.left('连签 '+att.streak+' / 7 天',x+32,fy,159,45,17);
  if(missing){
    const has=!!data.bag.makeup;
    u.button(has?'用补签卡补签':att.makeupCost+' 积分补签',w/2-118,fy,236,47,
      ()=>submit(v,{kind:'makeup',day:missing.day,useCard:has}),green,light,'',17,!has&&data.points<att.makeupCost);
  }else u.label('连签七天加送外观体验券',w/2-147,fy,294,47,16,chestnut);
  u.button(att.signedToday?'明日再来':'领取今日签到礼',x+width-202,fy,174,46,()=>submit(v,{kind:'signin'}),green,light,'',17,att.signedToday||v.busy);
  const sheet=groupAt(u.root,u.root.children.slice(first),w/2,y+height/2);
  if(entering)popup(sheet,false);
  if(celebrate&&att.signedToday)rewardFlight(v,w/2+(selected-1)*step,cy+ch/2);
  return {mask,sheet};
}
