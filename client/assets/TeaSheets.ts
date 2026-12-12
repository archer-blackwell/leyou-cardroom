import {Node,tween} from 'cc';
import {groupAt} from './TeaMotion';
import {teaPhrases} from './TeaPhrases';
import type {Surface} from './Surface';

export function phraseSheet(u:Surface,w:number,h:number,height:number,bottom:number,first:number,variant:string,region:string,back:()=>void,say:(cue:string)=>void){
  const x=20,width=w-2*x,lines=teaPhrases(variant,region);
  const rowHeight=Math.min(61,Math.floor((height-65)/lines.length));
  const scrollHeight=54+rowHeight*lines.length;
  const sy=h-bottom-scrollHeight-5;u.drawerPanel(sy-4,w,h);
  const wash=u.box('水墨语笺',x,sy,width,scrollHeight,'#294D42F5','#B8AD81',14,true);
  for(const dy of [-2,scrollHeight-5]){
    u.box('卷轴',x-3,sy+dy,width+6,8,'#805C3A','#BF9B61',4);
    u.box('轴头',x-7,sy+dy-1,8,10,'#BC9861','',3);
    u.box('轴头',x+width-1,sy+dy-1,8,10,'#BC9861','',3);
  }
  wash.on(Node.EventType.TOUCH_END,(event:any)=>{event.propagationStopped=true;});
  u.left('牌桌快捷语',x+21,sy+8,width-95,38,22,'#FFF2D2');
  const close=u.hit('关闭快捷语',x+width-54,sy+1,50,48,back);
  u.label('×',x+width-51,sy+5,42,38,22,'#EADEC3').setParent(close,true);
  lines.forEach((line,i)=>{
    const yy=sy+49+i*rowHeight;
    const n=u.hit(line.text,x+9,yy,width-18,rowHeight,()=>say(line.cue));
    u.label(line.icon,x+17,yy+1,32,rowHeight-3,21,'#F4DBA4').setParent(n,true);
    u.left(line.text,x+58,yy+1,width-82,rowHeight-3,19,'#FAF2DF').setParent(n,true);
    if(i<lines.length-1)u.box('墨线',x+58,yy+rowHeight-1,width-85,1,'#C2BDA344','',0).setParent(n,true);
  });
  return groupAt(u.root,u.root.children.slice(first),w/2,sy+scrollHeight/2);
}

export const paperDrawers=['rules','friend','region','beginner','phrases'];
export function slideSheet(node:Node){
  const rest=node.position.clone();node.setPosition(rest.x,rest.y-42);
  tween(node).to(.23,{position:rest},{easing:'sineOut'}).start();
}
export const cardRules:Record<string,string[]>={'斗地主':['三人叫分，地主取三张底牌。','按同牌型、同张数比点数。','炸弹与王炸可跨牌型，先出完一方胜。'],'跑得快':['持指定三的玩家首出并带上该牌。','可以压过就必须跟牌。','先出完手牌获胜。'],'够级':['六人隔座联邦，对门互管够级牌。','憋三发四，可烧牌、闷牌。','按六席出完的名次结算联邦成绩。'],'保皇':['皇帝用三张同花同点牌册封侍卫。','侍卫选明保或暗保，特画最大。','两人名次和小于 6 胜，等于 6 平。'],'血战到底':['开局定缺，先打完缺门，不可吃。','可碰、杠，一炮多响。','胡牌者离场，其余继续至三家胡或流局。'],'推倒胡':['可吃上家打出的顺子牌，可碰、杠。','四组面子与一对将，支持七对。','本桌无花牌，以固定台费结算。']};
