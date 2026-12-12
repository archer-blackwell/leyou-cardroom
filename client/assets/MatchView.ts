import {BlockInputEvents,Label,Node,UITransform,tween,Vec3} from 'cc';
import {Surface,green} from './Surface';

export function pouring(u:Surface,w:number,h:number,title:string,progress:number){
  const cx=w/2,cy=h*.45;
  u.dim(w,h);
  const teapot=u.icon('tea',cx-85,cy-118,170,170);
  tween(teapot).repeatForever(tween<Node>().to(.76,{angle:10},{easing:'sineInOut'}).to(.76,{angle:0},{easing:'sineInOut'})).start();
  u.label(title,cx-225,cy+60,450,42,24,'#FFF3C9');
  const text=u.label(progress+'%',cx-60,cy+104,120,32,19,'#FFD984');
  return text.getComponent(Label)!;
}
export function matchingView(u:Surface,w:number,h:number,top:number,bottom:number,game:string,stop:boolean,cancel:()=>void,notice:string){
  const x=w/2;
  pouring(u,w,h,stop?'正在取消匹配…':'正在为您沏茶 · '+game,100);
  if(notice)u.label(notice,15,h-bottom-118,w-30,33,15,'#FFF4CA');
  u.button('取消匹配',x-90,h-bottom-71,180,50,cancel,green,'#FFF2CF','',18,stop);
}
export function hallGuide(u:Surface,w:number,h:number,target:Node,enter:()=>void){
  const p=u.root.parent!.inverseTransformPoint(new Vec3(),target.worldPosition),t=target.getComponent(UITransform)!;
  const x=p.x-t.width/2,y=-p.y-t.height/2;
  for(const [l,b,ww,hh] of [[0,0,w,y],[0,y+t.height,w,h-y-t.height],[0,y,x,t.height],[x+t.width,y,w-x-t.width,t.height]]){
    if(ww>0&&hh>0)u.box('引导遮罩',l,b,ww,hh,'#193C3488','',0).addComponent(BlockInputEvents);
  }
  const n=u.hit('新手入座',x,y,t.width,t.height,enter);
  u.box('推荐玩法',x,y,t.width,t.height,'#00000000','#DBBF81',8).setParent(n,true);
  const px=x+t.width-65,py=y+t.height-14;
  const finger=u.label('☞',px,py,51,48,36,'#FFF1CD');finger.angle=125;
  const start=finger.position.clone();tween(finger).repeatForever(tween().to(.68,{position:new Vec3(start.x-4,start.y+5,0)},{easing:'sineInOut'}).to(.68,{position:start},{easing:'sineInOut'})).start();
  u.box('引导题签',x+6,py+22,127,28,'#284D42ED','#BEA77B',5);
  u.label('点斗地主入座',x+8,py+22,123,28,15,'#FFF3CC');
}
