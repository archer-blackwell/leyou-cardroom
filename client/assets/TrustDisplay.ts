import {Label,Tween,tween,UIOpacity} from 'cc';
import {groupAt} from './TeaMotion';
import {green,Surface} from './Surface';

export function trustPlate(u:Surface,x:number,y:number){
  const plaque=u.box('托管木牌',x,y,17,48,'#664730','#D4B681',4,true);
  for(const [i,char] of ['托','管','中','…'].entries())
    u.label(char,x,y+1+i*11,17,13,10,'#FFF2D4').setParent(plaque,true);
}

export function trustControls(u:Surface,x:number,y:number,w:number,t:{trustDeadline?:number;trustWinPercent?:number;clockOffset?:number},resume:()=>void){
  const first=u.root.children.length,buttonWidth=82,space=w-buttonWidth-6;
  u.box('托管状态',x,y,w,44,'#283F36E8','#9D8862',8);
  u.left('正在进行托管',x+9,y+2,space-10,21,15,'#F5ECD5');
  const label=u.left('',x+9,y+22,space-10,19,13,'#E4CC99').getComponent(Label)!;
  const deadline=(t.trustDeadline??Date.now())+(t.clockOffset||0),percent=t.trustWinPercent??50;
  let last=-1;
  const paint=()=>{
    const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    if(seconds===last)return;
    last=seconds;
    const rule=percent===50?'收益减半':'胜方收益按 '+percent+'% 结算';
    label.string=percent===100?'胜方收益按全额结算':seconds?seconds+'s 后'+rule:rule;
  };
  paint();
  if(last>0)tween(label.node).to(last,{},{onUpdate:paint}).call(paint).start();
  let leaving=false;
  u.button('取消托管',x+w-buttonWidth,y,buttonWidth,44,()=>{
    if(leaving)return;
    leaving=true;
    Tween.stopAllByTarget(opacity);
    tween(opacity).to(.12,{opacity:0},{easing:'sineIn'}).delay(.2)
      .to(.12,{opacity:255},{easing:'sineOut'}).call(()=>{leaving=false;}).start();
    resume();
  },green,'#F7EDD5','',14);
  const strip=groupAt(u.root,u.root.children.slice(first),x+w/2,y+22);
  const opacity=strip.addComponent(UIOpacity);

}
