import {Label,Node,UIOpacity,Vec3,tween} from 'cc';
import {fortunePanel,productArt} from './TeaFortune';
import {itemIcon} from './HallLetters';
import {Surface,green,ink} from './Surface';
import {groupAt,popup} from './TeaMotion';

type Good={sku:string;name:string;price:number|null;coinPrice:number;group:string};
type Stamp={day:string;status:'signed'|'missed'|'today'|'future';coins:number;points:number};
type Attendance={today:string;signedToday:boolean;streak:number;days:Stamp[];reward:{coins:number;points:number};makeupCost:number};
interface CommerceView {
  ui:Surface; w:number;h:number;top:number;bottom:number;
  busy:boolean;notice:string;data:{coins:number;points:number;goods:Good[];bag:Record<string,number>;
    fortune?:any;signin:Attendance;economy?:{adFreePrice:number;adFreeDays:number;exchangeMinimum:number};expiringPoints:{amount:number;date:string|null};equipped?:Record<string,string>};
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
  const titleH=compact?38:50,balancesY=top+titleH+3,balancesH=compact?42:48;
  const exp=data.expiringPoints,warning=exp?.amount>0;
  const messageY=balancesY+balancesH+1,messageH=(warning?26:0)+(v.notice?23:0);
  const tabsY=messageY+messageH+3,gridY=tabsY+49;
  u.cover('paper',0,0,w,h);
  u.left('积分商城',pad,top,width-92,titleH,compact?26:31,ink);
  textLink(u,'元宝兑换',w-pad-83,top,83,()=>v.open('exchange'));
  u.assets(pad,balancesY,width,balancesH,data,v.previousCoins,v.previousPoints,()=>v.open('recharge'));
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
  const space=foot-gridY,gap=8,needed=Math.ceil(list.length/2);
  const minH=compact?103:119,allFit=needed*minH+(needed-1)*gap<=space;
  const gridH=space-(allFit?0:45),rows=Math.max(1,Math.min(needed,Math.floor((gridH+gap)/(minH+gap))));
  const capacity=2*rows,pages=Math.max(1,Math.ceil(list.length/capacity));
  const page=Math.max(0,Math.min(v.page,pages-1)),cw=(width-gap)/2,ch=Math.min(168,(gridH-(rows-1)*gap)/rows);
  list.slice(page*capacity,(page+1)*capacity).forEach((item,i)=>{
    const x=pad+i%2*(cw+gap),y=gridY+Math.floor(i/2)*(ch+gap),owned=item.group==='外观'&&data.bag[item.sku]>0;
    const cell=u.box(item.name,x,y,cw,ch,'#CABD9D','#B19E75',8,true);
    u.cover('paper',x+2,y+2,cw-4,ch-4).setParent(cell,true);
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
      const art=Math.min(cw*.66,ch-48,90);
      productArt(u,item.sku,preview,x+(cw-art*artRatio)/2,y+5,art*artRatio,art).setParent(cell,true);
      u.label(item.name,x+4,y+ch-49,cw-8,25,18,ink).setParent(cell,true);
      u.box('商品分隔',x+cw*.20,y+ch-25,cw*.60,1,'#BFAD884D','',0).setParent(cell,true);
      u.label(price,x+4,y+ch-24,cw-8,22,15,chestnut).setParent(cell,true);
    }
    u.press(cell,()=>{v.item=item.sku;v.open('purchase');},v.busy);
  });
  if(pages>1){
    if(page>0)textLink(u,'上一页',pad,foot-44,70,()=>{v.page=page-1;v.draw();});
    u.label((page+1)+' / '+pages,w/2-38,foot-44,76,44,14,secondary);
    if(page+1<pages)textLink(u,'下一页',w-pad-70,foot-44,70,()=>{v.page=page+1;v.draw();});
  }
}

export function firstTeaGift(v:CommerceView,entering:boolean){
  const {ui:u,w,h,top,bottom}=v;
  const width=Math.min(w-24,382),height=Math.min(h-top-bottom-8,width/1.6+177);
  const x=(w-width)/2,y=top+(h-top-bottom-height)/2;
  const mask=u.dim(w,h),first=u.root.children.length;
  u.panel(x,y,width,height);
  u.left('首充茶礼',x+27,y+15,width-90,38,25,ink);
  u.close(x+width-55,y+12,()=>v.dismiss());
  const artH=Math.max(1,Math.min((width-34)/1.6,height-180)),artW=artH*1.6;
  u.icon('gift-case',x+(width-artW)/2,y+57,artW,artH);
  const column=(width-34)/3,cy=y+57+artH;
  [['金元宝','60 枚'],['绝版头像框','1 件'],['高级场体验券','3 张']].forEach(([name,amount],i)=>{
    const cx=x+17+i*column;
    u.label(name,cx,cy+3,column,23,15,ink);
    u.label(amount,cx,cy+24,column,21,16,chestnut).getComponent(Label)!.isBold=true;
  });
  const owned=(v.data.bag['first-frame']||0)>0,buttonW=Math.min(232,width-58);
  u.button(owned?'已解锁茶礼':'￥6.00 立即解锁',x+(width-buttonW)/2,y+height-77,buttonW,46,
    ()=>submit(v,{kind:'gift'}),green,light,'',18,owned||v.busy);
  u.label(v.notice||'本地沙箱 · 无实际扣款',x+22,y+height-34,width-44,17,12,secondary);
  const sheet=groupAt(u.root,u.root.children.slice(first),w/2,y+height/2);
  if(entering)popup(sheet,false);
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
    const hasPoints=item.price!=null&&data.points>=item.price,hasCoins=data.coins>=item.coinPrice,owned=item.group==='外观'&&data.bag[item.sku]>0;
    u.left(item.price==null?'元宝专属':item.price+' 积分 / '+item.coinPrice+' 元宝',tx,ay+34,tw,27,16,chestnut);
    const details:Record<string,string>={'double-win':'下次赢局自动使用，按实收元宝再领一份','loss-waiver':'输局结算时，可自行选择用券返还实扣元宝','ad-pass':'余额不足时，可用一张券免看一次补给视频'};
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
  const mask=u.dim(w,h),first=u.root.children.length;
  const width=Math.min(w-8,448),x=(w-width)/2,pad=15,inner=width-2*pad;
  const cols=inner>=7*44?7:4,rows=cols===7?1:2;
  const available=h-top-bottom-6;
  const height=Math.min(available,rows===1?318:398),end=h-bottom;
  const y=end-height,headerH=Math.min(86,Math.max(58,height*.23));
  u.drawerPanel(y,w,h);
  u.left('七日签到',x+27,y+16,width-99,36,26,ink);
  u.left(att?.signedToday?'今日已签到':'连签七天，领取第七日厚礼',x+27,y+50,width-100,22,14,secondary);
  u.close(x+width-56,y+13,()=>v.dismiss());
  let from={x:w/2,y:y+height*.5};
  if(att?.days.length===7){
    if(entering||celebrate)v.item='';
    const missing=att.days.find(d=>d.status==='missed'&&v.item==='sign:'+d.day);
    const cellW=inner/cols,baseY=y+headerH+8;
    const footerY=end-65,infoY=footerY-40;
    const rowH=Math.min(rows===1?112:83,(infoY-baseY-4)/rows);
    att.days.forEach((day,i)=>{
      const row=Math.floor(i/cols),inRow=Math.min(cols,7-row*cols);
      const lx=x+pad+(inner-inRow*cellW)/2+(i%cols)*cellW,ly=baseY+row*rowH;
      const current=day.day===att.today,lit=day.status==='signed',miss=day.status==='missed';
      const size=Math.min(cellW-6,rowH-34,70),cx=lx+cellW/2,cy=ly+rowH*.5+3;
      u.label('第'+'一二三四五六七'[i]+'日',lx,ly,cellW,20,12,current?green:secondary);
      
      if(lit||current){
        for(const [scale,tint] of [[1.15,'#E9AD3F23'],[.90,'#F3C35040'],[.65,'#FFE7A36B']] as const){
          const d=size*scale;
          const halo=u.box('灯火',cx-d/2,cy-d/2,d,d,tint,'',d/2);
          if(celebrate&&current){
            halo.setScale(.55,.55,1);
            tween(halo).to(.29,{scale:new Vec3(1.18,1.18,1)},{easing:'sineOut'}).to(.3,{scale:new Vec3(1,1,1)},{easing:'sineInOut'}).start();
          }
        }
      }
      const lampH=Math.min(rowH-34,size*1.50),lampW=lampH*112/176;
      const lamp=u.icon(lit||current?'lamp-lit':'lamp-ink',cx-lampW/2,cy-lampH/2,lampW,lampH);
      if(current&&!lit){tween(lamp).repeatForever(tween().by(1.1,{position:new Vec3(0,3,0)},{easing:'sineInOut'}).by(1.1,{position:new Vec3(0,-3,0)},{easing:'sineInOut'})).start();const spark=u.label('✧',cx+size*.18,cy-size*.52,16,17,15,'#DFA641');const op=spark.addComponent(UIOpacity);tween(op).repeatForever(tween().to(.9,{opacity:70}).to(.9,{opacity:245})).start();}

      if(miss){
        u.box('补签印',cx+size*.1,cy+size*.16,19,19,'#844D3CED','#CDA77D',4);
        u.label('补',cx+size*.1,cy+size*.16,19,19,13,'#FFF3DA');
        u.hit(day.day+' 补签',lx,ly,cellW,Math.max(44,rowH),()=>{v.item='sign:'+day.day;v.notice='';v.draw();});
      }
      if(rowH>=68){
        const caption=String(day.coins||day.points),captionW=caption.length*7+12;
        u.icon(day.coins?'ingot':'leaf',cx-captionW/2,ly+rowH-17,12,12);
        u.label(caption,cx-captionW/2+12,ly+rowH-19,captionW-12,16,12,'#6A5942');
      }
      if(current){from={x:cx,y:cy};
        if(celebrate&&lit){
          lamp.setScale(.83,.83,1);
          tween(lamp).to(.16,{scale:new Vec3(1.22,1.22,1)},{easing:'sineOut'}).to(.25,{scale:new Vec3(1,1,1)},{easing:'sineInOut'}).start();
        }
      }
    });
    const prize=att.reward;
    const earnsTrial=att.signedToday?att.streak===7:att.streak===6;
    const desc=missing?missing.day.slice(5)+' 补签':(att.signedToday?'今日已领':'今日可领')+'  '+(prize.coins?prize.coins+' 元宝 · ':'')+prize.points+' 积分'+(earnsTrial?' · 外观体验券':'');
    u.label(v.notice||desc,x+12,infoY,width-24,35,16,v.notice?chestnut:ink);
    if(missing){
      const useCard=(data.bag.makeup||0)>0;
      const bW=Math.min(useCard?131:157,width*.45),right=x+width-12;
      textLink(u,'返回',x+10,footerY,48,()=>{v.item='';v.notice='';v.draw();},secondary);
      if(useCard)textLink(u,'用补签卡',right-bW-86,footerY,80,()=>submit(v,{kind:'makeup',day:missing.day,useCard:true}));
      u.button('补签 · '+att.makeupCost+' 积分',right-bW,footerY,bW,46,()=>submit(v,{kind:'makeup',day:missing.day}),green,light,'',16,data.points<att.makeupCost||v.busy);
    }else{
      const bw=Math.min(width*.62,212);
      u.button(att.signedToday?'明日再来':'领取今日签到礼',x+(width-bw)/2,footerY,bw,46,()=>submit(v,{kind:'signin'}),green,light,'',18,att.signedToday||v.busy);
    }
  }else u.label('签到日历暂不可用',x+12,y+headerH+20,width-24,45,17,secondary);
  const sheet=groupAt(u.root,u.root.children.slice(first),w/2,end);
  if(entering){
    const endPos=sheet.position.clone();sheet.setPosition(endPos.x,endPos.y-Math.min(120,height*.4));
    tween(sheet).to(.26,{position:endPos},{easing:'sineOut'}).start();
  }
  if(celebrate&&att?.signedToday)rewardFlight(v,from.x,from.y);
  return {mask,sheet};
}
