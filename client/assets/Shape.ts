import {Color,Node,Sprite,UITransform} from 'cc';
import {printedFrame} from './PrintedFaces';

const radii=[48,40,32,24,20,16,12,10,8,6,5,4,3,2,0];
export function putShape(parent:Node,name:string,x:number,y:number,w:number,h:number,r:number,color:string,line=false):Node{
  const limit=Math.max(0,Math.min(r,w/2,h/2));
  const radius=radii.reduce((best,n)=>Math.abs(n-limit)<Math.abs(best-limit)?n:best);
  let node=parent.getChildByName(name);
  if(!node){node=new Node(name);parent.addChild(node);node.layer=parent.layer;node.addComponent(UITransform);node.addComponent(Sprite);}
  const sprite=node.getComponent(Sprite)!;
  sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.type=Sprite.Type.SLICED;
  sprite.spriteFrame=printedFrame((line?'line':'fill')+radius)??null;sprite.color=new Color().fromHEX(color);
  node.active=true;node.setPosition(x,y);node.getComponent(UITransform)!.setContentSize(w,h);
  return node;
}