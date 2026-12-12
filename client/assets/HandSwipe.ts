import {EventTouch,Node,UITransform,tween,Tween,Vec3} from 'cc';
import {strokeFan} from './Fan';
import {handAt,handHitPadding,type HandRect} from './FanHit';

export interface HandHit extends HandRect {node:Node;cards:number[];tap:()=>void}
export function bindHandSwipe(hits:HandHit[],selected:number[],commit:(value:number[])=>void,eligible?:number[],single=false){
  const parent=hits[0]?.node.parent?.getComponent(UITransform);
  if(!parent)return;
  const capture=new Node('手牌触控区');
  capture.layer=parent.node.layer;parent.node.addChild(capture);
  const bounds=capture.addComponent(UITransform);
  const slack=handHitPadding+Math.ceil(Math.max(...hits.map(h=>h.h))*.05);
  const left=Math.min(...hits.map(h=>h.x))-slack,right=Math.max(...hits.map(h=>h.x+h.w))+slack;
  const top=Math.min(...hits.map(h=>h.y))-slack,bottom=Math.max(...hits.map(h=>h.y+h.h))+slack;
  capture.setPosition((left+right)/2,-(top+bottom)/2);bounds.setContentSize(right-left,bottom-top);

  let touch=-1,first:HandHit|undefined,startX=0,startY=0,lastX=0,lastY=0,drag=false,remove=false;
  let current=new Set<number>(),rects:HandHit[]=[];
  const crossed=new Set<Node>();
  const point=(e:EventTouch)=>{const p=e.getUILocation();return parent.convertToNodeSpaceAR(new Vec3(p.x,p.y));};
  function mark(hit:HandHit|undefined){
    if(!hit||crossed.has(hit.node))return;
    crossed.add(hit.node);
    if(!strokeFan(current,hit.cards,remove,single,eligible))return;
    const n=hit.node,prior=hit.cards.some(c=>selected.includes(c)),next=hit.cards.some(c=>current.has(c));
    Tween.stopAllByTarget(n);
    tween(n).to(.075,{position:new Vec3(hit.x+hit.w/2,-hit.y-hit.h/2+(Number(next)-Number(prior))*20,0)},{easing:'sineOut'}).start();
  }
  function cross(x:number,y:number){
    const ticks=Math.max(1,Math.ceil(Math.hypot(x-lastX,y-lastY)/6));
    for(let k=1;k<=ticks;k++)mark(handAt(rects,lastX+(x-lastX)*k/ticks,lastY+(y-lastY)*k/ticks,0));
    lastX=x;lastY=y;
  }
  capture.on(Node.EventType.TOUCH_START,(e:EventTouch)=>{
    if(touch!==-1)return;
    const p=point(e);
    // Snapshot the actual tweened poses at contact. Lifting a card during a
    // stroke must not change which printed indices the finger crosses next.
    rects=hits.map(h=>({...h,x:h.node.position.x-h.w/2,y:-h.node.position.y-h.h/2,angle:h.node.angle}));
    first=handAt(rects,p.x,-p.y);if(!first)return;
    touch=e.getID()??0;startX=lastX=p.x;startY=lastY=-p.y;drag=false;
    crossed.clear();current=new Set(selected);remove=first.cards.some(c=>current.has(c));
  });
  capture.on(Node.EventType.TOUCH_MOVE,(e:EventTouch)=>{
    if(touch!==(e.getID()??0))return;
    const p=point(e);if(!drag&&Math.abs(startX-p.x)<7)return;
    if(!drag)mark(first);drag=true;cross(p.x,-p.y);
  });
  const end=(e:EventTouch,cancelled:boolean)=>{
    if(touch!==(e.getID()??0))return;
    touch=-1;const p=point(e);
    if(drag){cross(p.x,-p.y);commit(Array.from(current));}
    else if(!cancelled&&Math.hypot(p.x-startX,-p.y-startY)<12)first?.tap();
  };
  capture.on(Node.EventType.TOUCH_END,(e:EventTouch)=>end(e,false));
  capture.on(Node.EventType.TOUCH_CANCEL,(e:EventTouch)=>end(e,true));
}