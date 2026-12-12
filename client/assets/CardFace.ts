import {Color, Label, Node, Sprite, Tween, UIOpacity, UITransform, tween} from 'cc';
import {printedFrame} from './PrintedFaces';
import {isTileFace,pokerAspect,tileAspect} from './Hand';

import {cardBase,cardBack} from './MaterialSkin';

function layer(parent:Node,name:string){
  let child=parent.getChildByName(name);
  if(!child){
    child=new Node(name);parent.addChild(child);
    child.addComponent(UITransform);
  }
  child.layer=parent.layer;
  return child;
}

function art(node:Node,key:string,w:number,h:number,x=0,y=0){
  const sprite=node.getComponent(Sprite)||node.addComponent(Sprite);
  sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.trim=false;
  sprite.spriteFrame=printedFrame(key)||null;
  node.getComponent(UITransform)!.setContentSize(w,h);node.setPosition(x,y);
  return sprite;
}

export function paintCard(node:Node,rank:string,suit:string,count:number,selected:number,w:number,h:number,back:boolean,special:boolean,font:string,backSku:string|boolean,appointable:boolean){
  const tile=!suit&&isTileFace(rank),stock='stock-'+cardBase(tile);
  const previousCount=node.getChildByName('手牌枚数');if(previousCount)previousCount.active=false;
  const trim=layer(node,'牌边装饰');trim.setSiblingIndex(0);
  for(const child of trim.children)child.active=false;
  const stack=Math.min(3,Math.max(0,count-1)),step=Math.min(1.3,w*.025);
  const gutter=count>1?3*step:0,aspect=tile?tileAspect:pokerAspect;
  const bodyW=Math.min(w-gutter,h*aspect),bodyH=bodyW/aspect;
  const x=(gutter-bodyW)/2,y=-h/2,cx=x+bodyW/2,cy=y+bodyH/2;
  const shade=layer(node,'实体投影');shade.setSiblingIndex(0);
  const spread=selected?12:7;
  const shadow=art(shade,'牌影',bodyW+spread,bodyH+spread,cx,cy-(selected?5:2));
  shadow.type=Sprite.Type.SLICED;shadow.color=new Color(255,255,255,selected?190:140);
  const shine=layer(trim,'釉面反光');
  const fade=shine.getComponent(UIOpacity)||shine.addComponent(UIOpacity);
  Tween.stopAllByTarget(fade);
  shine.active=!!selected;
  if(selected){
    art(shine,tile?'tile-glow':'card-glow',bodyW+7,bodyH+7,cx,cy);fade.opacity=150;
    tween(fade).repeatForever(tween<UIOpacity>().to(1.3,{opacity:236},{easing:'sineInOut'}).to(1.3,{opacity:150},{easing:'sineInOut'})).start();
  }
  for(let i=stack;i>0;i--){
    const under=layer(trim,'叠印'+i);under.active=true;art(under,stock,bodyW,bodyH,cx-step*i,cy);under.setSiblingIndex(trim.children.length-1);
  }
  const body=layer(node,'材质底座');
  body.setSiblingIndex(2);
  art(body,stock,bodyW,bodyH,cx,cy);
  const reverse=back&&!tile;
  const key=reverse?'back-'+cardBack(backSku):back?'麻将背':rank+suit;
  // A single aligned impression includes both indices and the complete centre design.
  art(layer(node,'中央牌面'),key,bodyW*(reverse?.96:1),bodyH*(reverse?.96:1),cx,cy);
  const plate=layer(node,'叠牌底'),text=layer(node,'叠牌数量');
  const tag=count>1?(selected?selected+'/'+count:'×'+count):special?'特画':appointable?'可封':'';
  plate.active=text.active=!!tag;
  if(!tag)return;
  const bw=Math.min(bodyW*.57,Math.max(20,tag.length*6.3+5)),bh=Math.min(15,Math.max(11,bodyH*.2));
  const bx=x+bodyW-bw/2,by=y+bodyH+bh*.24;
  plate.setPosition(bx,by);text.setPosition(bx,by);text.setSiblingIndex(node.children.length-1);
  art(plate,'stock-label',bw,bh,bx,by);
  const label=text.getComponent(Label)||text.addComponent(Label);
  label.string=tag;label.fontFamily=count>1?'Arial':font;label.isBold=true;label.fontSize=bh-2;label.lineHeight=bh;
  label.color=new Color().fromHEX(special||appointable?'#634820':'#1D3E30');label.enableWrapText=false;
  label.horizontalAlign=Label.HorizontalAlign.CENTER;label.verticalAlign=Label.VerticalAlign.CENTER;
  label.overflow=Label.Overflow.SHRINK;text.getComponent(UITransform)!.setContentSize(bw,bh);
}

// Keep the annotation in the exposed strip, below the printed suit. Never attach
// a counter over another card's index, even on a narrow 22-card row.
export function rackCount(node:Node,count:number,exposed:number,w:number,h:number){
  if(count<2)return;
  const box=layer(node,'手牌枚数');box.active=true;
  const width=Math.min(23,exposed-1.5),height=Math.min(12,Math.max(8,width*.67));
  box.setPosition(-w/2+width/2+.75,-h*.18);
  art(layer(box,'宣纸'),'stock-label',width,height);
  const text=layer(box,'数量'),label=text.getComponent(Label)||text.addComponent(Label);
  label.string='×'+count;label.fontFamily='Arial';label.isBold=true;label.color=new Color().fromHEX('#234536');
  label.enableWrapText=false;label.fontSize=height-1;label.lineHeight=height;
  label.horizontalAlign=Label.HorizontalAlign.CENTER;label.verticalAlign=Label.VerticalAlign.CENTER;
  label.overflow=Label.Overflow.SHRINK;text.getComponent(UITransform)!.setContentSize(width,height);
}
