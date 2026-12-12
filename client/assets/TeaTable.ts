import {trustControls,trustPlate} from './TrustDisplay';
import {lossWaiver} from './TeaFortune';
import type {TableSpeech} from './TableSpeech';
import {deskOrder,deskSpread} from './PlayFeedback';
import { tween, Vec3, UIOpacity } from 'cc';
import {card,green,ink,paper,Surface} from './Surface';
import {reveal,groupAt} from './TeaMotion';
import {handGuide} from './TableDrawer';
import {bindHandSwipe,type HandHit} from './HandSwipe';
import {handRack,tapFan} from './Fan';
import {cardBack} from './MaterialSkin';
import {rackCount} from './CardFace';
import {face,visibleHand,pip,printedRank,pokerAspect,tileAspect} from './Hand';

interface TableView{
  speech:TableSpeech;showPolicy(seat:number):void;selectSound():void; seatPositions:Map<number,{x:number;y:number;size:number}>; hintKey:string;hintIndex:number;
  ui:Surface;w:number;h:number;top:number;bottom:number;data:any;notice:string;
  chosen:string;desc:boolean;selected:number[];home:boolean;
  observing:boolean;tier:number;
  sorting:boolean;handPositions:Map<number,Vec3>;tableEvents(t:any,handY:number,center:number,net?:number,available?:number):void;
  draw():void;open(name:string):void;practice():void;enter():void;send(a:any):void;run(c:any):void;
  showRiver():void;sortSound():void;actionLocked:boolean;tableAction(fn:()=>void):void;tableGuide(t:any):string;guideHintVersion:number;
  previousCoins?:number;previousPoints?:number;seatEntryRoom:string;busy:boolean;
}
export function teaTable(v:TableView){
  const {ui:u,w,h,top,bottom,data:d}=v,t=d.table;
  v.chosen=t.variant||'斗地主';
  const tan='#AE9368',pad=10,available=h-bottom-top;
  const foot=h-bottom-49,span=w-pad*2;
  u.section('牌桌题签',[w,top,t.variant,t.phase==='done',d.coins,d.points,d.expiringPoints],()=>{
    const nameW=Math.min(92,w*.245),start=pad+nameW;
    const rule=u.hit('规则',pad,top,nameW-2,44,()=>v.open('rules'));
    u.left(v.chosen,pad+2,top,nameW-4,29,22,'#FFEDC4').setParent(rule,true);
    u.left('规则 ›',pad+3,top+25,nameW-4,19,12,'#E6D8B9').setParent(rule,true);
    u.assets(start,top+3,w-start-(t.phase==='done'?pad:57),38,d,v.previousCoins,v.previousPoints);
    if(t.phase!=='done'){
      const menu=u.hit('更多',w-53,top,44,44,()=>v.open('tableMenu'));
      u.box('菜单木扣',w-50,top+3,38,38,'#284C42E5','#A69B73',9).setParent(menu,true);
      for(let i=0;i<3;i++)u.box('菜单线',w-41,top+15+i*6,20,1.5,'#F1E5C8','',.75).setParent(menu,true);
    }
  });
  if(t.phase==='done'){
    const win=t.variant?t.won:(t.winner===t.landlord)===(t.seat===t.landlord);
    const value=t.result?.amounts?.[t.seat]??(t.result?.received?t.result.received[t.seat]-t.result.paid[t.seat]:t.result?.bonuses?.[t.seat]??t.result?.bonus??0);
    const perk=t.perks,offer=!!(perk?.loss&&(d.bag?.['loss-waiver']||perk.refunded));
    const net=value-(t.fee||0)+(perk?.double||0)+(perk?.refunded||0),hh=Math.min(offer?435:382,available-58),y=top+48+(available-48-hh)/2;
    u.section('结算',[w,h,t.id,net,d.coins,d.points,offer,v.busy,v.notice],()=>{
    u.box('结算笺',pad,y,span,hh,card,tan,15,true);
    const artH=Math.min(hh*.24,Math.max(0,hh-(offer?304:232)));
    u.image('terrace',pad+5,y+5,span-10,Math.max(1,artH));
    u.box('远山薄雾',pad+5,y+5,span-10,artH,'#EEE8D660','',0);
    u.label(win?'本局获胜':'本局结束',pad,y+artH,span,51,27);
    u.label((net>0?'+':'')+net+' 元宝',pad,y+artH+50,span,44,27,win?green:ink);
    u.label((perk?.double?'双倍卡 +'+perk.double+'　':'')+'现有 '+d.coins+' 元宝　·　'+d.points+' 积分'+(t.fee?'　台费 '+t.fee:''),pad+8,y+artH+93,span-16,42,16);
    if(offer)lossWaiver(v,pad+10,y+hh-183,span-20);
    u.button('再来一局',pad+15,y+hh-111,span-30,48,()=>{
      if(d.coins<(d.tiers?.[v.tier]?.minimum??d.base))v.open('gap');else if(t.practice)v.practice();else v.enter();
    });
    u.button('回大厅',pad+15,y+hh-55,span-30,44,()=>{v.home=true;v.observing=false;v.draw();},paper,ink);
    reveal(u.root,0,win?-12:10,win?.40:.32);});v.tableEvents(t,y+hh*.24+115,y+hh*.24+28,net);return;
  }
  v.selected=v.selected.filter(id=>t.hand.includes(id));
  const groups=visibleHand(t,v.desc),myTurn=t.turn===t.seat&&!d.trusted,bid=t.phase==='bid';
  const forcedPass=myTurn&&t.forcedPass&&t.phase==='play'&&t.last?.length>0&&!t.melds&&
    t.hints?.length===1&&t.hints[0].kind==='pass';
  const ops:string[]=!myTurn||forcedPass?[]:t.ops??(bid?['不叫',...[1,2,3].filter(n=>n>t.bid).map(n=>n+' 分')]:['出牌',...(t.canPass?['过']:[])]);
  const actions=ops.slice();
  if(!bid&&(t.hints?.length||t.hint)&&ops.some(s=>['出牌','册封','烧牌'].includes(s)))actions.push('提示');
  const handSpan=w-16,tiles=!!t.melds,short=available<620;
  const rack=handRack(groups,v.selected,handSpan,tiles?'tiles':t.team?'team':'poker',Math.min(92,available*.14));
  const {rows,cardH,cardW}=rack,aspect=tiles?tileAspect:pokerAspect;
  const rowGap=24,lift=20;
  const handBottom=h-bottom-54,handY=handBottom-rows*cardH-(rows-1)*rowGap;
  const sortY=handY-lift-52;
  const actionCols=short?4:3,actionRows=Math.max(1,Math.ceil(actions.length/actionCols));
  const actionY=sortY-actionRows*46;
  const arenaTop=top+47,arenaH=Math.max(83,actionY-arenaTop);
  const center=arenaTop+arenaH*.48;
  const nSeats=t.counts.length;
  const diameter=Math.max(27,Math.min(w*.185,arenaH/(nSeats>4?3.8:2.7),74));
  const names=['听雨','青竹','阿岚','老秦','小满','松风'];
  const enterSeats=v.seatEntryRoom!==t.id;
  if(enterSeats){v.seatEntryRoom=t.id;v.seatPositions.clear();}
  function seat(relative:number,cx:number,y:number,self=false){
    const first=u.root.children.length;
    const i=(t.seat+relative)%nSeats,player=t.seats?.[i];
    const pic=self?0:(relative-1)%4+1,D=self?Math.min(diameter,short?38:61):diameter;
    const mini=arenaH<175;
    const name=player?.name||(self?d.profile?.name:undefined)||names[relative];
    const pw=Math.max(D,mini?44:53),hh=mini?14:19;
    u.box('头像框',cx-D/2-1,y-1,D+2,D+2,t.turn===i?'#D9B66F':'#9C885D','#F0DEB4',D/2+1,true);
    v.seatPositions.set(i,{x:cx,y:y+D/2,size:D});
    u.avatar(player?.avatar||(self?d.profile?.avatar:'')||'guest'+pic,cx-D/2+1,y+1,D-2,D-2,player?.equipped?.frame);
    if(i===t.turn&&t.turnDeadline)u.turnClock(t.turnDeadline+(t.clockOffset||0),(t.turnSeconds??15)*1000,cx-D/2-3,y-3,D+6,t.turnDeadline);
    u.box('席签',cx-pw/2,y+D-6,pw,hh,'#334E3CEF','#BCAB7C',hh/2);
    u.label(name,cx-pw/2,y+D-6,pw,hh,mini?11:14,'#FFF0D1');
    const back=player?.equipped?.back;
    if(!tiles&&back){
      const h=mini?13:16;
      u.icon('back-'+cardBack(back),cx-18,y+D+hh-5,h*.72,h);
      u.label(String(t.counts[i]),cx-7,y+D+hh-6,30,mini?14:20,mini?12:15,'#FFF2D7');
    }else u.label('▱ '+t.counts[i],cx-29,y+D+hh-6,58,mini?14:20,mini?12:15,'#FFF2D7');
    const role=i===t.emperor?'皇帝':i===t.guard?'侍卫':i===t.landlord?'地主':'';
    if(!self&&player?.trusted)trustPlate(u,Math.max(2,cx-D/2-3),y);
    const flags=[role,player?.left?'离桌':player?.offline?'已掉线':''].filter(Boolean).join('·');
    if(flags){
      const ww=Math.max(23,flags.length*10+6);
      u.box('席位身份',cx-ww/2,y-5,ww,14,'#655034','#CCB788',6);
      u.label(flags,cx-ww/2,y-5,ww,14,10,'#FFF2D1');
    }
    if(player?.trusted||player?.left)u.hit(name+'的托管说明',cx-Math.max(44,D)/2,y,Math.max(44,D),Math.max(44,D),()=>v.showPolicy(i));
    if(enterSeats){
      const cluster=groupAt(u.root,u.root.children.slice(first),cx,y+D/2);
      reveal(cluster,(cx<w/2?-1:1)*9,5,.28);
    }
  }
  u.section('围桌席位',[w,h,top,bottom,t.id,t.counts,t.seat,t.turn,t.turnDeadline,t.emperor,t.guard,t.landlord,t.seats,arenaH],()=>{
    // Positions advance clockwise from the local bottom seat.
    const left=pad+diameter/2+2,right=w-left,near=arenaTop+arenaH*.54;
    const far=arenaTop+Math.max(5,arenaH*.07);
    if(nSeats===5){seat(1,left,near);seat(2,w*.245,far);seat(3,w*.755,far);seat(4,right,near);}
    else if(nSeats===6){seat(1,left,near);seat(2,w*.19,far);seat(3,w*.50,far);seat(4,w*.81,far);seat(5,right,near);}
    else if(nSeats===4){seat(1,left,near);seat(2,w*.5,far);seat(3,right,near);}
    else {seat(1,w*.19,far);seat(2,w*.81,far);}
    seat(0,pad+Math.max(26,diameter/2),actionY-9,true);
  });
  for(const [seat,bubble] of v.speech.bubbles){
    const pos=v.seatPositions.get(seat);
    if(!pos||bubble.until<=Date.now())continue;
    const style=t.seats?.[seat]?.equipped?.bubble;
    u.section('席位对话'+seat,[bubble.seq,w,top,pos.x,pos.y,pos.size,style],()=>{
      const bg=style==='vip-bubble'?'#F4E3BB':style==='bubble'?'#E6F0E8':'#F4E9CF';
      const edge=style==='vip-bubble'?'#B48640':style==='bubble'?'#76A399':'#BAA478';
      const bw=Math.min(w-12,bubble.text.length*16+22),x=Math.max(6,Math.min(w-6-bw,pos.x-bw/2));
      const y=Math.max(top+44,pos.y-pos.size/2-30);
      u.box('语笺尖',Math.max(x+8,Math.min(x+bw-14,pos.x-4)),y+20,8,8,bg,'',1).angle=45;
      u.box('语笺',x,y,bw,26,bg,edge,9,true);
      u.label(bubble.text,x+4,y,bw-8,26,15,'#243F33');
    });
  }
  const declaring=t.declaring||ops.includes('明保');
  const appointing=t.appointing||!!t.eligible?.length;
  const hasSeal=t.shown!=null&&t.shown>=0&&!t.playedVersion;
  const ids:number[]=t.last?.length?t.last:hasSeal?[t.shown,t.shown,t.shown]:t.playedVersion?[]:t.kitty||[];
  let instruction=myTurn?'轮到你出牌':'等待牌友出牌';
  if(bid)instruction=myTurn?(t.bid?'是否抢地主':'是否叫地主'):'等待牌友叫地主';
  if(t.phase==='double')instruction=myTurn?'是否加倍':'等待牌友选择加倍';
  if(ops.includes('缺万'))instruction='请选择定缺花色';
  if(ops.includes('进贡'))instruction='请确认进贡';
  if(t.melds&&myTurn&&ops.includes('过'))instruction='请选择操作或过牌';
  if(appointing)instruction=myTurn?'请选择册封牌':'等待皇帝册封';
  if(declaring)instruction=myTurn?'请选择明保或暗保':'等待侍卫选择';
  const state=v.notice||(forcedPass?'没有可跟的牌':instruction);
  const aim=myTurn&&!v.observing&&!!v.selected.length&&actions.includes('出牌');
  u.section('接牌范围',[w,center,arenaH,aim,tiles],()=>{
    if(!aim)return;
    const wide=Math.min(w*.56,186),high=Math.min(80,arenaH*.40);
    const target=u.icon(tiles?'landing-tiles':'landing-poker',(w-wide)/2,center-high/2,wide,high);
    const fade=target.addComponent(UIOpacity);fade.opacity=106;
    tween(fade).to(.19,{opacity:195},{easing:'sineOut'}).start();
  });
  u.section('出牌区',[w,h,center,arenaH,t.id,t.version,state,t.trusteeAt,t.seats?.[0]?.equipped?.back],()=>{
    const shown=bid?[0,0,0]:deskOrder(ids,!!t.melds);
    const layout=deskSpread(shown.length,w,arenaH*.52,aspect),cw=layout.w,ch=layout.h;
    if(hasSeal)u.label('册封牌',w*.35,center-ch*.46-18,w*.3,18,13,'#FBEACA');
    if(!hasSeal&&t.last?.length&&t.lastSeat!=null){
      const name=t.lastSeat===t.seat?'我':t.seats?.[t.lastSeat]?.name;
      if(name){
        const ww=Math.min(w*.42,Math.max(66,name.length*13+40)),yy=center-layout.totalH/2-21;
        u.box('出牌席签',(w-ww)/2,yy,ww,20,'#294A3DCB','',10);
        u.label(name+'出牌',(w-ww)/2+2,yy,ww-4,20,12,'#FAEACD');
      }
    }
    shown.forEach((id,i)=>{
      const point=layout.points[i],x=w/2+point.x-cw/2;
      const n=u.handCard(bid?'◇':t.melds?face(id,t):printedRank(id),1,0,x,center+point.y-ch/2,cw,null,t.melds?'':pip(id),bid,ch,face(id,t)==='特画',t.seats?.[0]?.equipped?.back);
      if(hasSeal)n.angle=(1-i)*7;
    });
    const sy=Math.min(actionY-28,Math.max(center+layout.totalH/2+3,arenaTop+arenaH*.78)),sw=Math.min(span*.65,Math.max(122,state.length*16+22));
    u.box('桌面提示',(w-sw)/2,sy,sw,26,'#234233D9','',13);
    u.label(state,(w-sw)/2+3,sy,sw-6,26,15,'#FFF1D1');
    if(t.trusteeAt)u.ring(t.trusteeAt,60000,w*.5+sw/2-3,sy);
  });
  const guide=actions.includes('出牌')&&actions.includes('提示')?v.tableGuide(t):'';
  const ncols=Math.min(actionCols,actions.length),left=Math.max(81,w*.235),aw=Math.min(101,(w-left-pad-5*(ncols-1))/(ncols||1));
  u.section('叫分与出牌',[w,actionY,t.id,t.version,d.trusted,t.trustDeadline,t.trustWinPercent,v.actionLocked],()=>{
    if(d.trusted){
      trustControls(u,left,actionY,w-left-pad,t,()=>v.run({kind:'trustee',room:t.id,enabled:false}));
      return;
    }
    actions.forEach((op,i)=>{
      const x=w-pad-ncols*(aw+5)+5+(i%ncols)*(aw+5);
      const primary=op==='出牌'||op==='册封',choice=op==='明保'||op==='暗保';
      const button=u.button(op==='过'?(t.hint?.kind==='pass'||!t.variant?'不出':'过牌'):op,x,actionY+Math.floor(i/ncols)*46,aw,44,()=>v.tableAction(()=>{
        if(op==='提示'){
          const choices=t.hints?.length?t.hints:[t.hint],key=t.id+':'+t.version;
          if(v.hintKey!==key){v.hintKey=key;v.hintIndex=0;}
          const suggestion=choices[v.hintIndex++%choices.length];
          v.guideHintVersion=t.version;v.selected=(suggestion.cards||[]).slice();
          v.notice=v.selected.length?'已选好建议手牌':suggestion.value?'建议'+suggestion.value:'建议过牌';v.draw();return;
        }
        if(['出牌','烧牌','册封','宣点'].includes(op)){
          if(!v.selected.length){v.notice='请先点选手牌';v.draw();return;}
          v.send(op==='出牌'?{kind:'play',cards:v.selected.slice()}:{kind:'option',value:op,cards:v.selected.slice()});return;
        }
        if(bid&&!t.ops)v.send({kind:'bid',value:op==='不叫'?0:Number(op[0])});
        else v.send(op==='过'?{kind:'pass'}:{kind:'option',value:op,cards:['暗杠','补杠'].includes(op)?v.selected:[]});
      }),choice?'#BDD0AD':primary?green:card,primary?'#FFEFCD':ink,'',17,v.actionLocked);
      if(op==='胡'||op==='自摸'){
        const glow=button.getComponent(UIOpacity)||button.addComponent(UIOpacity);
        tween(glow).repeatForever(tween().to(.85,{opacity:202},{easing:'sineInOut'}).to(.85,{opacity:255},{easing:'sineInOut'})).start();
      }
    });
  });
  // A move at another seat changes the public face map. Keep native touch capture
  // on these cards until their own slots, labels or selectable state changes.
  const handFaces=rack.items.map(s=>t.face?.[s.id]||'');
  const readOnly=d.trusted||v.observing||v.busy;
  const candidates=appointing&&t.eligible?.length?t.eligible:undefined;
  u.section('手牌',[t.id,w,handY,cardH,groups,handFaces,v.selected,v.desc,t.eligible,readOnly],()=>{
    const positions=v.handPositions;v.handPositions=new Map();
    const hits:HandHit[]=[];
    for(const slot of rack.items){
      const first=slot.id,marked=slot.marked?1:0;
      const x=(w-handSpan)/2+slot.x,y=handY+slot.row*(cardH+rowGap)-(marked?lift:0);
      const special=face(first,t)==='特画';
      const target=new Vec3(x+cardW/2,-y-cardH/2),previous=positions.get(first);
      const n=u.handCard(tiles?slot.rank:printedRank(first),1,marked,x,y,cardW,null,tiles?'':pip(first),false,cardH,special,false,!!candidates?.includes(first));
      rackCount(n,slot.count,slot.exposed,cardW,cardH);
      const pose=target.clone();v.handPositions.set(first,pose);
      if(previous&&(Math.abs(previous.x-target.x)>.1||Math.abs(previous.y-target.y)>.1)){
        pose.set(previous);n.setPosition(previous.x,previous.y);
        tween(n).to(v.sorting ? .21 : .16,{position:target},{
          easing:'sineOut',onUpdate:()=>pose.set(n.position.x,n.position.y,0)
        }).start();
      }
      const tap=()=>{
        if(v.data.trusted||v.observing||v.busy)return;
        const next=tapFan(slot,v.selected,tiles,candidates);
        v.selectSound();v.notice=next.rejected?'请选择三张同花同点的牌':'';
        if(!next.rejected)v.selected=next.selected;
        v.draw();
      };
      const hit={node:n,cards:[first],tap,x,y,w:cardW,h:cardH,angle:0,exposed:slot.exposed};
      hits.push(hit);
    }
    if(!readOnly)bindHandSwipe(hits,v.selected,ids=>{
      if(v.data.trusted||v.observing||v.busy)return;
      v.selected=ids;v.notice='';v.selectSound();v.draw();
    },candidates,tiles);
  });
  u.section('理牌工具',[w,h,bottom,sortY,t.id,v.desc,groups.length],()=>{
    u.button('▱ 理牌',w-pad-78,sortY,78,44,()=>{v.sortSound();v.desc=!v.desc;v.draw();},paper,ink,'',16);
    u.button('快捷语',pad,handBottom+10,75,44,()=>v.open('phrases'),paper,ink,'',15);
  });
  if(guide){
    const i=actions.indexOf(guide),x=w-pad-ncols*(aw+5)+5+(i%ncols)*(aw+5),y=actionY+Math.floor(i/ncols)*46;
    u.section('首次出牌引导',[w,h,x,y,aw,guide],()=>handGuide(u,w,h,top+46,x,y,aw,guide==='提示'?'先点提示选牌':'点出牌打出手牌'));
  }
  v.tableEvents(t,handY+cardH*.5,center,0,arenaH*.52);
}
