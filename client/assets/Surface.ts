import {materialRevision} from './MaterialSkin';
import {putShape} from './Shape';
import { Color, Label, Layers, Node, UITransform, tween, resources, SpriteFrame, Texture2D, Sprite, Prefab, instantiate, Vec3, Tween, UIOpacity, BlockInputEvents, Rect, Size } from 'cc';
import {UILayers} from './UILayers';
import {origin} from './Api';
import {assetManager,ImageAsset} from 'cc';
import {paintCard} from './CardFace';
import {preparePrint,printedFrame} from './PrintedFaces';
export const ink='#25463F', green='#295F53', paper='#F6EFDF', card='#FFFAED';
export const washTint=(opacity=158)=>new Color(0,0,0,opacity);
export class Surface {
  root:Node;
  readonly layers:UILayers;
  constructor(root:Node){this.root=root;this.layers=new UILayers(root);}
  section(name:string,key:any,draw:()=>void){
    return this.layers.section(name,materialRevision()+':'+JSON.stringify(key),node=>{
      const prev=this.root;this.root=node;try{draw();}finally{this.root=prev;}
    });
  }
  private static frames=new Map<string,SpriteFrame>();
  static art(key:string):Promise<SpriteFrame>{
    const cached=Surface.frames.get(key);if(cached)return Promise.resolve(cached);
    return new Promise((ok,fail)=>resources.load('tea/'+key+'/texture',Texture2D,(err,tex)=>{
      if(err){fail(err);return;}
      let frame=Surface.frames.get(key);
      if(!frame){frame=new SpriteFrame();frame.texture=tex;Surface.frames.set(key,frame);}
      ok(frame);
    }));
  }
  private prefab:Prefab|null=null;
  private cardPrefab:Prefab|null=null;
  private static crops=new Map<string,SpriteFrame>();
  edge=0;
  font='TeaBody';
  accent='#B88A4C';
  disabled=false;
  async prepare(progress:(n:number)=>void){
    const images=['paper','pavilion','terrace','felt','veil','wordmark','hall-brand','hall-room',
      'tile-gomoku','tile-xiangqi','tile-checkers',
      'walnut','footer-shade','button-jade','button-celadon','button-rice','tile-gouji','tile-royal','tile-land',
      ...Array.from({length:6},(_,i)=>'guest'+i),...Array.from({length:5},(_,i)=>'nav'+i),
      ...Array.from({length:6},(_,i)=>'game'+i)];
    let done=0;const advance=()=>progress(++done/(images.length+3));
    const load=(key:string)=>new Promise<Prefab>((ok,fail)=>resources.load('tea/'+key,Prefab,(err,p)=>err?fail(err):ok(p)));
    await Promise.all([preparePrint().then(advance),...images.map(key=>Surface.art(key).then(advance)),
      load('TeaButton').then(p=>{this.prefab=p;advance();}),load('PlayingCard').then(p=>{this.cardPrefab=p;advance();})]);
  }
  private place(n:Node,x:number,y:number,w:number,h:number){
    n.layer=Layers.Enum.UI_2D;this.root.addChild(n);n.setPosition(x+w/2,-y-h/2);
    (n.getComponent(UITransform)||n.addComponent(UITransform)).setContentSize(w,h);return n;
  }
  box(name:string,x:number,y:number,w:number,h:number,fill:string,stroke='',radius=10,fromPrefab=false,poolCard=false) {
    const factory=()=>fromPrefab&&this.prefab?instantiate(this.prefab):new Node(name);
    const n=this.place(poolCard?this.layers.acquire(factory):factory(),x,y,w,h);
    n.name=name;
    if(fromPrefab){
      putShape(n,'柔影',0,-3,w+2,h+1,radius,'#3A301D19');
      putShape(n,'近影',0,-1.5,w+1,h+1,radius,'#3A301D19');
    }
    if(fill!=='#00000000')putShape(n,'底色',0,0,w,h,radius,fill);
    if(stroke)putShape(n,'镶边',0,0,w,h,radius,stroke,true);
    return n;
  }
  image(key:string,x:number,y:number,w:number,h:number){
    const n=this.place(new Node(key),x,y,w,h),f=Surface.frames.get(key);
    if(f){const sp=n.addComponent(Sprite);sp.sizeMode=Sprite.SizeMode.CUSTOM;sp.spriteFrame=f;n.getComponent(UITransform)!.setContentSize(w,h);}
    return n;
  }
  poster(id:string,version:number,mime:string,x:number,y:number,w:number,h:number){
    const node=this.cover('hall-room',x,y,w,h);
    assetManager.loadRemote<ImageAsset>(origin+'/poster/'+encodeURIComponent(id)+'?v='+version,{ext:mime==='image/jpeg'?'.jpg':mime==='image/webp'?'.webp':'.png'},(err,img)=>{
      if(err||!node.isValid)return;const tex=new Texture2D();tex.image=img;const frame=new SpriteFrame();frame.texture=tex;const scale=Math.min(w/img.width,h/img.height);
      node.getComponent(Sprite)!.spriteFrame=frame;node.getComponent(UITransform)!.setContentSize(img.width*scale,img.height*scale);
      node.once(Node.EventType.NODE_DESTROYED,()=>{frame.destroy();tex.destroy();});
    });return node;
  }
  avatar(key:string,x:number,y:number,w:number,h:number,frameSku?:string){
    const decorate=(portrait:Node)=>{
      if(!frameSku||!printedFrame('wear-'+frameSku))return portrait;
      const size=Math.min(w,h)*1.12,cx=x+w/2,cy=y+h/2;
      const frame=this.icon('wear-'+frameSku,cx-size/2,cy-size/2,size,size);frame.setParent(portrait,true);
      const glint=this.icon('rays',cx+size*.19,cy-size*.46,size*.23,size*.23);
      glint.setParent(frame,true);const shine=glint.addComponent(UIOpacity);
      tween(shine).repeatForever(tween<UIOpacity>().to(1,{opacity:95}).to(1,{opacity:220})).start();
      return portrait;
    };
    if(!/^\/avatar\/[0-9a-f]{64}\.jpg$/.test(key||''))return decorate(this.image(/^guest[0-5]$/.test(key)?key:'guest0',x,y,w,h));
    const n=this.image('guest0',x,y,w,h);
    assetManager.loadRemote<ImageAsset>(origin+key,{ext:'.jpg'},(err,img)=>{
      if(err||!n.isValid)return;
      let frame=Surface.frames.get(key);
      if(!frame){const tex=new Texture2D();tex.image=img;frame=new SpriteFrame();frame.texture=tex;Surface.frames.set(key,frame);}
      const sp=n.getComponent(Sprite);if(sp){sp.spriteFrame=frame;n.getComponent(UITransform)!.setContentSize(w,h);}
    });
    return decorate(n);
  }
  cover(key:string,x:number,y:number,w:number,h:number){
    const node=this.image(key,x,y,w,h),sprite=node.getComponent(Sprite),source=Surface.frames.get(key);
    if(!sprite||!source)return node;
    const texture=source.texture,r=w/h,tw=texture.width,th=texture.height;
    const cw=Math.min(tw,th*r),ch=cw/r,id=key+':'+Math.round(cw)+':'+Math.round(ch);
    let frame=Surface.crops.get(id);
    if(!frame){frame=new SpriteFrame();frame.texture=texture;
      frame.rect=new Rect(Math.round((tw-cw)/2),Math.round((th-ch)/2),Math.max(1,Math.round(cw)),Math.max(1,Math.round(ch)));
      frame.originalSize=new Size(frame.rect.width,frame.rect.height);Surface.crops.set(id,frame);}
    sprite.spriteFrame=frame;node.getComponent(UITransform)!.setContentSize(w,h);return node;
  }
  hit(name:string,x:number,y:number,w:number,h:number,fn:()=>void){
    const n=this.place(this.prefab?instantiate(this.prefab):new Node(name),x,y,w,h);n.name=name;this.press(n,fn,this.disabled);return n;
  }
  timber(w:number,h:number){this.box('纸底',0,0,w,h,paper,'',0);this.image('paper',0,0,w,h);}
  dim(w:number,h:number,close?:()=>void){
    const mask=this.image('veil',-this.edge,0,w+this.edge*2,h),sprite=mask.getComponent(Sprite)!;sprite.type=Sprite.Type.TILED;sprite.color=washTint();
    if(close)mask.on(Node.EventType.TOUCH_END,close);mask.addComponent(BlockInputEvents);return sprite;
  }
  onClick?:()=>void;
  press(n:Node,fn:()=>void,disabled=false){
    if(disabled)return;
    const base=n.scale.clone(),sprite=n.getComponentInChildren(Sprite),original=sprite?.color.clone();
    const feedback=(down:boolean)=>{
      Tween.stopAllByTarget(n);
      if(sprite&&original)sprite.color=down?new Color(original.r*.86,original.g*.86,original.b*.86,original.a):original;
      const anim=tween(n);
      if(down)anim.to(.065,{scale:new Vec3(base.x*.95,base.y*.95,1)},{easing:'sineOut'});
      else anim.to(.09,{scale:new Vec3(base.x*1.023,base.y*1.023,1)},{easing:'sineOut'}).to(.075,{scale:base},{easing:'sineInOut'});
      anim.start();
    };
    n.on(Node.EventType.TOUCH_START,()=>feedback(true));n.on(Node.EventType.TOUCH_CANCEL,()=>feedback(false));
    n.on(Node.EventType.TOUCH_END,(event:any)=>{event.propagationStopped=true;feedback(false);this.onClick?.();fn();});
  }
  left(value:string,x:number,y:number,w:number,h:number,size=18,color=ink){
    const n=this.label(value,x,y,w,h,size,color);n.getComponent(Label)!.horizontalAlign=Label.HorizontalAlign.LEFT;return n;
  }
  label(value:string,x:number,y:number,w:number,h:number,size=18,color=ink){
    const n=new Node(value);n.layer=Layers.Enum.UI_2D;this.root.addChild(n);n.setPosition(x+w/2,-y-h/2);
    const t=n.addComponent(Label);t.fontFamily=this.font;t.string=value;t.isBold=size>=21;t.fontSize=size;t.lineHeight=size+4;t.color=new Color().fromHEX(color);
    t.horizontalAlign=Label.HorizontalAlign.CENTER;t.verticalAlign=Label.VerticalAlign.CENTER;
    t.overflow=Label.Overflow.SHRINK;n.getComponent(UITransform)!.setContentSize(w,h);return n;
  }
  ring(deadline:number,duration:number,x:number,y:number){
    const hourglass=this.icon('hourglass',x,y,27,27);
    tween(hourglass).by(Math.min(duration,Math.max(0,deadline-Date.now()))/1000,{angle:180}).start();
    return hourglass;
  }
  onClockTick?:(deadline:number,remaining:number)=>void;
  turnClock(deadline:number,duration:number,x:number,y:number,size:number,turnKey=deadline){
    if(!deadline||duration<=0)return;
    const xx=x+size*.53,yy=y-7;
    const n=this.box('出牌倒计时',xx,yy,48,27,'#FFF4DDEE','#BB8643',12);
    const timer=this.icon('hourglass',xx+2,yy+2,23,23);timer.setParent(n,true);
    const digits=this.label('',xx+22,yy,23,27,17,ink);digits.setParent(n,true);
    const label=digits.getComponent(Label)!;label.isBold=true;
    let last=-1;
    const tick=()=>{
      const sec=Math.max(0,Math.min(Math.ceil(duration/1000),Math.ceil((deadline-Date.now())/1000)));
      if(sec===last)return;last=sec;label.string=String(sec);
      if(sec<=5&&sec>0){
        label.color=new Color().fromHEX('#A73D2D');
        digits.setScale(1.16,1.16,1);tween(digits).to(.2,{scale:new Vec3(1,1,1)},{easing:'sineOut'}).start();
        this.onClockTick?.(turnKey,sec);
      }
    };
    tick();tween(timer).repeatForever(tween<Node>().delay(1.5).by(.4,{angle:180},{easing:'sineInOut'})).start();
    tween(n).to(Math.max(.01,(deadline-Date.now())/1000),{},{onUpdate:tick}).start();
  }
  amount(previous:number|undefined,value:number,x:number,y:number,w:number,h:number,size:number,color:string){
    const node=this.left(String(value),x,y,w,h,size,color);
    const digits=node.getComponent(Label)!;digits.fontFamily=this.font;digits.isBold=true;
    if(previous!==undefined&&value>previous){
      const label=node.getComponent(Label)!,counter={n:previous};label.string=String(previous);
      tween(counter).to(.24,{n:value},{easing:'sineOut',onUpdate:()=>{if(node.isValid)label.string=String(Math.round(counter.n));}}).start();
    }
  }
  icon(key:string,x:number,y:number,w:number,h:number){
    const n=this.place(new Node(key),x,y,w,h),s=n.addComponent(Sprite);
    s.sizeMode=Sprite.SizeMode.CUSTOM;s.spriteFrame=printedFrame(key)||null;
    n.getComponent(UITransform)!.setContentSize(w,h);return n;
  }
  photo(key:string,x:number,y:number,w:number,h:number,focus=.5){
    const f=printedFrame(key)!;
    const {x:ox,y:oy,width:tw,height:th}=f.rect;
    const scale=Math.max(w/tw,h/th),cw=Math.round(w/scale),ch=Math.round(h/scale);
    const id=key+'-'+cw+'-'+ch+'-'+focus;
    let cut=Surface.crops.get(id);
    if(!cut){
      cut=new SpriteFrame();cut.packable=false;cut.texture=f.texture;
      cut.rect=new Rect(ox+Math.floor((tw-cw)/2),oy+Math.floor((th-ch)*focus),cw,ch);
      cut.originalSize=new Size(cw,ch);Surface.crops.set(id,cut);
    }
    const node=this.icon(key,x,y,w,h);node.getComponent(Sprite)!.spriteFrame=cut;return node;
  }
  skin(key:string,x:number,y:number,w:number,h:number,fromPrefab=false){
    const n=this.place(fromPrefab&&this.prefab?instantiate(this.prefab):new Node(key),x,y,w,h);
    const f=printedFrame(key);
    if(!f)return n;
    if(key==='牌影'){const sp=n.addComponent(Sprite);sp.sizeMode=Sprite.SizeMode.CUSTOM;sp.spriteFrame=f;sp.type=Sprite.Type.SLICED;return n;}
    const edge=key==='gold-frame'?42:key==='panel'?27:key.endsWith('Strip')?63:22;
    f.insetLeft=f.insetRight=edge;f.insetTop=f.insetBottom=key==='gold-frame'?38:key.endsWith('Strip')?70:key==='panel'?24:13;
    const s=n.addComponent(Sprite);s.sizeMode=Sprite.SizeMode.CUSTOM;s.spriteFrame=f;s.type=Sprite.Type.SLICED;
    n.getComponent(UITransform)!.setContentSize(w,h);return n;
  }
  panel(x:number,y:number,w:number,h:number){
    const n=this.skin('panel',x,y,w,h);n.name='茶笺弹窗';return n;
  }
  drawerPanel(y:number,w:number,h:number){
    // Extend the lower nine-slice border beyond the viewport; the paper runs under the home indicator.
    const panel=this.panel(0,y,w,h-y+24);
    panel.addComponent(BlockInputEvents);return panel;
  }
  footerShade(x:number,w:number,h:number,bottom:number,opacity:number){
    const feather=24;
    const shade=this.image('footer-shade',x-this.edge,h-bottom-feather,w+this.edge*2,bottom+feather);
    const sprite=shade.getComponent(Sprite)!;
    sprite.spriteFrame!.insetTop=32;sprite.type=Sprite.Type.SLICED;
    sprite.color=new Color(37,40,32,opacity);
  }
  badge(count:number,x:number,y:number){
    const dot=this.box('未读',x,y,21,21,'#C53520','#FFDF9E',10);
    this.label(count>99?'99+':String(count),x,y,21,21,13,'#FFFFFF').setParent(dot,true);
    return dot;
  }
  close(x:number,y:number,fn:()=>void){
    const n=this.hit('关闭',x,y,44,44,fn);
    this.icon('jade-seal',x+6,y+6,32,32).setParent(n,true);
    const mark=this.label('×',x+6,y+5,32,32,20,'#FFF2CE');
    mark.getComponent(Label)!.isBold=true;mark.setParent(n,true);return n;
  }
  assets(x:number,y:number,w:number,h:number,d:any,oldCoins?:number,oldPoints?:number,onAdd?:()=>void,onShop?:()=>void){
    const gap=5,width=(w-gap)/2;
    for(let i=0;i<2;i++){
      const px=x+i*(width+gap),iconSize=Math.min(h-3,width*.29,38);
      const plate=this.skin(i?'pointStrip':'coinStrip',px,y,width,h);
      plate.name=i?'积分账户':'元宝账户';
      const icon=this.icon(i?'leaf':'ingot',px+2,y+(h-iconSize)/2,iconSize,iconSize);
      icon.name=i?'乐悠积分图标':'金元宝图标';icon.setParent(plate,true);
      const left=px+iconSize+3,r=(!i&&onAdd?15:4);
      if(h>=32)this.left(i?'乐悠积分':'金元宝',left,y+2,width-iconSize-5,14,10,i?'#CBE1CE':'#F4DDA4').setParent(plate,true);
      this.amount(i?oldPoints:oldCoins,i?d.points:d.coins,left,y+(h>=32?13:1),Math.max(20,width-iconSize-r-1),h-(h>=32?14:2),Math.min(22,h*.49),i?'#D9F0CD':'#FFE4A3');
      if(!i&&onAdd){
        const button=this.hit('充值',px+width-44,y+(h-44)/2,44,44,onAdd);
        const cy=y+h/2;this.box('嵌入加号',px+width-16,cy-6,12,12,'#516852','#9C996C',6).setParent(button,true);
        this.label('+',px+width-16,cy-7,12,14,12,'#E8D6A3').setParent(button,true);
      }else if(i&&onShop)this.hit('查看积分',px,y+(h-44)/2,width,44,onShop);
      if(i&&d.expiringPoints?.amount>0)this.box('积分快到期',px+width-10,y+4,7,7,'#B65B45','#F4D6AA',3.5);
    }
  }
  handCard(face:string,count:number,selected:number,x:number,y:number,w:number,act:(()=>void)|null,suit='',back=false,h=65,special=false,backSku:string|boolean=false,appointable=false){
    const n=this.place(this.layers.acquire(()=>instantiate(this.cardPrefab!)),x,y,w,h);n.name=face;
    const prefixed=/^[♠♥♣♦]/.test(face);
    paintCard(n,prefixed?face.slice(1):face,prefixed?face[0]:suit,count,selected,w,h,back,special,this.font,backSku,appointable);
    if(act)this.press(n,act);return n;
  }
  button(title:string,x:number,y:number,w:number,h:number,fn:()=>void,fill=green,color='#FFFFFF',stroke='',size=18,disabled=false){
    const off=disabled||this.disabled;
    const key=off?'disabled':fill==='gold'?'gold-action':fill===green?'jade':'rice';
    const n=printedFrame(key)?this.skin(key,x,y,w,h,true):
      this.box(title,x,y,w,h,off?'#D9D6C9':fill,stroke,8,true);
    n.name=title;
    const shadow=printedFrame('牌影');
    if(shadow){const shade=this.skin('牌影',x-3,y,w+6,h+7);shade.setSiblingIndex(n.getSiblingIndex());}
    const label=this.label(title,x+3,y+1,w-6,h-2,size,off?'#45483E':color);label.getComponent(Label)!.isBold=true;label.setParent(n,true);
    this.press(n,fn,off);return n;
  }
}
