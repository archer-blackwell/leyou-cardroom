import {BlockInputEvents,Graphics,Color,UIOpacity,Node,UITransform,tween,Vec3} from 'cc';
import {Surface,green} from './Surface';

export function matchingView(u:Surface,w:number,h:number,top:number,bottom:number,game:string,stop:boolean,cancel:()=>void,notice:string){
  const span=h-top-bottom,cx=w/2;
  u.box('寻友纸幕',0,0,w,h,'#F8F0DE94','',0);
  u.left(game,27,top+13,w-54,44,30);
  const size=Math.min(166,w*.43,span*.32),cy=top+span*.40;
  u.box('壶影',cx-size*.37,cy+size*.36,size*.74,size*.065,'#54452B28','',7);
  const cupX=cx-size*.35,cupY=cy+size*.29;
  const cup=u.box('青瓷茶盏',cupX,cupY,0,0,'#00000000').addComponent(Graphics);
  const sw=size*.17,depth=size*.135;
  cup.fillColor=new Color('#779B8B');cup.moveTo(-sw,0);cup.bezierCurveTo(-sw*.88,-depth*.8,-sw*.43,-depth,0,-depth);
  cup.bezierCurveTo(sw*.44,-depth,sw*.9,-depth*.8,sw,0);cup.close();cup.fill();
  cup.fillColor=new Color('#E6D8AD');cup.ellipse(0,0,sw,sw*.23);cup.fill();
  cup.fillColor=new Color('#AD7642');cup.ellipse(0,-1,sw*.84,sw*.14);cup.fill();
  const pour=u.box('茶汤',cupX,cupY,0,0,'#00000000'),stream=pour.addComponent(Graphics);
  stream.strokeColor=new Color('#CA955BCC');stream.lineWidth=2.6;
  stream.moveTo(size*.08,size*.22);stream.quadraticCurveTo(0,size*.12,0,2);stream.stroke();
  const opacity=pour.addComponent(UIOpacity);opacity.opacity=0;
  const pot=u.icon('teapot',cx-size*.37,cy-size/2,size,size);
  tween(pot).repeatForever(tween().to(.64,{angle:15},{easing:'sineInOut'}).delay(.65).to(.64,{angle:0},{easing:'sineInOut'}).delay(.35)).start();
  tween(opacity).repeatForever(tween<UIOpacity>().delay(.49).to(.2,{opacity:220}).delay(.64).to(.2,{opacity:0}).delay(.75)).start();
  u.label(stop?'正在取消匹配…':'正在为您沏茶…',10,cy+size*.64,w-20,40,21);
  if(notice)u.label(notice,15,cy+size*.64+44,w-30,30,15);
  u.button('取消匹配',cx-84,top+span*.82,168,48,cancel,green,'#FFF2CF','',18,stop);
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
