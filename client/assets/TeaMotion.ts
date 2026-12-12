import {Color,Label,Layers,Node,NodePool,Sprite,tween,Tween,UIOpacity,UITransform,Vec3} from 'cc';

import {printedFrame} from './PrintedFaces';
import {playFinish} from './MaterialSkin';
import {deskSpread} from './PlayFeedback';
import {paintCard} from './CardFace';
import {putShape} from './Shape';
import {pokerAspect,tileAspect,isTileFace} from './Hand';

const ease={easing:'backOut' as const};
export function reveal(node:Node,dx=0,dy=0,duration=.24){
  const pos=node.position.clone(),alpha=node.getComponent(UIOpacity)||node.addComponent(UIOpacity);
  Tween.stopAllByTarget(alpha);alpha.opacity=0;
  node.setPosition(pos.x+dx,pos.y+dy);
  tween(node).to(duration,{position:pos},ease).start();tween(alpha).to(duration,{opacity:255},ease).start();
}
export function groupAt(parent:Node,children:Node[],x:number,y:number){
  const n=new Node('内容');n.layer=Layers.Enum.UI_2D;parent.addChild(n);n.setPosition(x,-y);
  n.addComponent(UITransform);for(const child of children)child.setParent(n,true);
  return n;
}
export function popup(sheet:Node,rest:boolean){
  const alpha=sheet.getComponent(UIOpacity)||sheet.addComponent(UIOpacity);
  alpha.opacity=0;tween(alpha).to(rest?.85:.23,{opacity:255},ease).start();
  const f=rest?.95:.8;sheet.setScale(f,f,1);
  tween(sheet).to(rest?.85:.23,{scale:new Vec3(1,1,1)},{easing:rest?'sineOut':'backOut'}).start();
}
export class TableMotion {
  private pool=new NodePool();private active=new Set<Node>();
  constructor(private stage:Node,private landingArea?:()=>Node|undefined){}
  private token(text:string,x:number,y:number,stamp=false){
    let node=this.pool.get();
    if(!node){
      node=new Node('飞牌');node.layer=Layers.Enum.UI_2D;node.addComponent(UITransform).setContentSize(39,43);
      const base=new Node('底纹');base.layer=node.layer;node.addChild(base);base.addComponent(UITransform);
      const face=new Node('牌文');face.layer=node.layer;node.addChild(face);
      const label=face.addComponent(Label);label.fontSize=18;label.lineHeight=23;label.isBold=true;
      face.getComponent(UITransform)!.setContentSize(36,39);
    }
    const print=node.getChildByName('牌身');if(print)print.active=false;
    this.stage.addChild(node);this.active.add(node);node.setPosition(x,-y);node.setScale(1,1,1);node.angle=0;
    const base=node.getChildByName('底纹')!;
    for(const child of base.children)child.active=false;
    if(text){
      putShape(base,'印底',0,0,36,38,5,stamp?'#486E60':'#FEF9E8');
      putShape(base,'印边',0,0,36,38,5,'#AB936A',true);
    }
    const label=node.getChildByName('牌文')!.getComponent(Label)!;
    label.node.active=!!text;label.color=new Color().fromHEX(stamp?'#FCEDD4':'#2D5043');
    label.string=text;label.fontSize=18;label.lineHeight=23;label.node.getComponent(UITransform)!.setContentSize(36,39);
    return node;
  }
  private spriteToken(key:string,x:number,y:number,w:number,h:number){
    const n=this.token('',x,y),base=n.getChildByName('底纹')!;
    let art=base.getChildByName('切图');
    if(!art){art=new Node('切图');art.layer=n.layer;base.addChild(art);art.addComponent(UITransform);art.addComponent(Sprite);}
    art.active=true;
    const sprite=art.getComponent(Sprite)!;
    sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.spriteFrame=printedFrame(key)||null;
    art.getComponent(UITransform)!.setContentSize(w,h);return n;
  }
  private card(face:string,x:number,y:number,back=false,backSku:string|boolean=false){
    const n=this.token('',x,y);
    let piece=n.getChildByName('牌身');
    if(!piece){
      piece=new Node('牌身');n.addChild(piece);piece.layer=n.layer;piece.addComponent(UITransform);
    }
    piece.active=true;
    const suit=face.match(/[♠♥♣♦]$/)?.[0]||'';
    const height=52,width=height*(isTileFace(face)?tileAspect:pokerAspect);
    piece.getComponent(UITransform)!.setContentSize(width,height);
    paintCard(piece,suit?face.slice(0,-1):face,suit,1,0,width,height,back,false,'',backSku,false);
    return n;
  }
  private release(n:Node){if(this.active.delete(n))this.pool.put(n);}
  deal(w:number,sourceY:number,handY:number,tiles:boolean,backSku?:string){
    for(let i=0;i<4;i++){
      const n=this.card(tiles?'麻将背':'牌背',w/2,sourceY,true,backSku);n.setScale(.65,.65,1);
      tween(n).delay(i*.028).to(.16,{position:new Vec3(w*(.22+i*.17),-handY),scale:new Vec3(.84,.84,1)},ease).call(()=>this.release(n)).start();
    }
  }
  play(w:number,fromY:number,toY:number,faces:string[],special:string,fromX=w*.48,available=64,slide=false,effectSku?:string,onLanding?:()=>void){
    const aspect=isTileFace(faces[0]||'')?tileAspect:pokerAspect;
    const layout=deskSpread(faces.length,w,available,aspect);
    for(const [i,face] of faces.entries()){
      const point=layout.points[i],size=layout.h/52;
      const n=this.card(face,fromX,fromY);
      n.angle=slide?0:-5;n.setScale(.68,.68,1);
      const step=slide?.025:.012,delay=Math.min(i*step,i/Math.max(1,faces.length-1)*.24);
      const landX=w/2+point.x,landY=-toY-point.y;
      const clearance=Math.min(11,layout.h*.20);
      tween(n).delay(delay).to(.135,{position:new Vec3(landX,landY+clearance),angle:0,scale:new Vec3(size,size,1)},ease)
        .to(.055,{position:new Vec3(landX,landY),scale:new Vec3(size*1.025,size*.976,1)},{easing:'quadIn'})
        .call(()=>{
          if(i!==0)return;
          onLanding?.();
          const desk=this.landingArea?.();
          if(desk)this.impact(desk,.05);
        })
        .to(.075,{scale:new Vec3(size,size,1)},{easing:'sineOut'})
        .call(()=>this.release(n)).start();
    }
    const finish=playFinish(effectSku);
    if(finish){
      for(let i=0;i<3;i++){
        const x=w*.17-i*3,y=toY+8-i*4,n=this.spriteToken('finish-'+finish,x,y,11-i,13-i);
        n.angle=-22-i*13;n.setSiblingIndex(0);
        tween(n).delay(.15+i*.045).to(.26,{position:new Vec3(x-3,-y+9,0),angle:n.angle+12},ease)
          .to(.13,{scale:new Vec3(.2,.2,1)},ease).call(()=>this.release(n)).start();
      }
    }
    if(special)this.strike(special,w*.90,toY);
  }
  strike(name:string,x:number,y:number){
    const n=this.token(name==='烧牌'?'烧':'震',x,y,true);
    const base=n.getChildByName('底纹')!;
    putShape(base,'印底',0,0,55,55,7,'#7F4439F5');
    putShape(base,'印边',0,0,51,51,5,'#D8B47C',true);
    putShape(base,'印内线',0,0,44,44,3,'#D8B47C',true);
    const label=n.getChildByName('牌文')!.getComponent(Label)!;
    label.fontSize=30;label.lineHeight=32;label.node.getComponent(UITransform)!.setContentSize(44,44);
    n.angle=-9;n.setScale(1.45,1.45,1);
    tween(n).to(.105,{scale:new Vec3(.96,.96,1)},ease).to(.075,{scale:new Vec3(1,1,1)},ease)
      .delay(.36).call(()=>this.release(n)).start();
  }
  revealWin(faces:string[],x:number,y:number,w:number,originX:number,originY:number){
    const layout=deskSpread(faces.length,w,87,tileAspect);
    for(const [i,face] of faces.entries()){
      const n=this.card(face,originX,originY),point=layout.points[i],s=layout.h/52;
      n.setScale(s*.83,s*.15,1);
      tween(n).delay(i*.016).to(.24,{position:new Vec3(x+point.x,-y-point.y),scale:new Vec3(s,s,1)},ease)
        .delay(.93).call(()=>this.release(n)).start();
    }
    for(let i=0;i<6;i++){
      const dx=(i-2.5)*w*.07;
      const n=this.token('',x+dx,y-35-(i%2)*5);
      putShape(n.getChildByName('底纹')!,'金花',0,0,i%2+2,5,2,'#EDCF90');
      n.angle=i*23;
      tween(n).delay(i*.042).to(.48,{position:new Vec3(x+dx+5,-y+5),angle:n.angle+38,scale:new Vec3(.45,.45,1)},ease)
        .call(()=>this.release(n)).start();
    }
  }
  seal(text:string,x:number,y:number){
    const n=this.token(text,x,y,true);n.setScale(1.18,1.18,1);n.angle=-6;
    tween(n).to(.18,{scale:new Vec3(1,1,1)},ease).delay(.48).call(()=>this.release(n)).start();
  }
  halo(x:number,y:number,size:number){
    const n=this.token('',x,y),base=n.getChildByName('底纹')!,d=size*1.02;
    putShape(base,'座位环',0,0,d,d,d/2,'#F0D390D2',true);
    putShape(base,'环内沿',0,0,d-2,d-2,(d-2)/2,'#F0D390A8',true);
    tween(n).to(.23,{scale:new Vec3(1.14,1.14,1)},ease).delay(.08).call(()=>this.release(n)).start();
  }
  bubble(text:string,x:number,y:number,width:number){
    const w=Math.min(130,Math.max(45,text.length*14+18));
    const n=this.token(text,Math.max(w/2+4,Math.min(width-w/2-4,x)),y-10,true);
    const base=n.getChildByName('底纹')!;
    for(const child of base.children)child.active=false;
    putShape(base,'气泡尖',0,-9,8,8,0,'#F6EBD5').angle=45;
    putShape(base,'气泡',0,1,w,22,9,'#F6EBD5');
    const l=n.getChildByName('牌文')!.getComponent(Label)!;l.fontSize=14;l.lineHeight=18;l.color=new Color().fromHEX('#365545');
    l.node.getComponent(UITransform)!.setContentSize(w-4,21);
    n.setScale(.88,.88,1);tween(n).to(.12,{scale:new Vec3(1,1,1)},ease).delay(2).call(()=>this.release(n)).start();
  }
  impact(table:Node,length=.10){
    const p=table.position.clone();
    const amplitude=length<=.05?.85:1.7;
    tween(table).to(length*.25,{position:new Vec3(p.x,p.y-amplitude)}).to(length*.35,{position:new Vec3(p.x,p.y+amplitude*.4)}).to(length*.4,{position:p}).start();
  }
  award(x:number,y:number,targetX:number,targetY:number){
    const n=this.token('宝',x,y,true);n.setScale(.65,.65,1);
    tween(n).delay(.32).to(.36,{position:new Vec3(targetX,-targetY),scale:new Vec3(.42,.42,1)},ease).call(()=>this.release(n)).start();
  }
  clear(){for(const n of Array.from(this.active)){Tween.stopAllByTarget(n);this.release(n);}}
  dispose(){this.clear();this.pool.clear();}
}
