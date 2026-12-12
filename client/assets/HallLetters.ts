import {Label, Layers, Mask, Node, ScrollView, Sprite, tween, UIOpacity, UITransform, Vec2, Vec3} from 'cc';
import {Surface, green, ink, paper} from './Surface';
import {printedFrame} from './PrintedFaces';

export const itemIcon:Record<string,string>={coins:'ingot',points:'leaf','high-ticket':'teamticket','style-trial':'back','first-frame':'frame','rich-frame':'frame','play-effect':'bubble','royal-back':'back','ad-free':'invite'};
const names:Record<string,string>={'first-frame':'首充头像框',coins:'金元宝',points:'乐悠积分',invite:'好友房券',shortticket:'普通场次券',teamticket:'团队场次券',makeup:'补签卡',back:'牌背',bubble:'气泡',frame:'头像框','style-trial':'外观体验券','high-ticket':'高级场券'};
export type Attachment={type:string;qty:number};
export type Letter={id:string;title:string;body:string;sender:string;created:string;expires:string|null;claimed:boolean;expired:boolean;read:boolean;attachments:Attachment[]};
type Flight={type:string;start:Vec3};
export interface InboxState {
  letters:Letter[]; selected?:Letter; block:number; total:number; ready:number; busy:boolean; notice:string;
  listOffset:number;saveList:(n:number)=>void; offset:number; saveOffset:(offset:number)=>void; close:()=>void; back:()=>void; read:(letter:Letter)=>void;
  turn:(block:number)=>void; claim:(mode:'one'|'all',starts:Flight[])=>void;
}
function date(iso:string){return new Date(Date.parse(iso)+8*3600_000).toISOString().slice(0,10);}
function clipped(value:string,n:number){const chars=Array.from(value);return chars.length<=n?value:chars.slice(0,n-1).join('')+'…';}
function status(m:Letter){return m.expired?'已过期':m.attachments.length?(m.claimed?'已领取':'待领取'):m.read?'已读':'未读';}
function bold(n:Node){n.getComponent(Label)!.isBold=true;return n;}
export function viewport(u:Surface,top:number,width:number,height:number,offset:number,save:(y:number)=>void,draw:()=>number){
  const page=u.root,clip=new Node('信笺滚动区');clip.layer=Layers.Enum.UI_2D;page.addChild(clip);clip.setPosition(0,-top);
  const rect=clip.addComponent(UITransform);rect.setAnchorPoint(0,1);rect.setContentSize(width,height);clip.addComponent(Mask);
  const content=new Node('信笺内容');content.layer=clip.layer;clip.addChild(content);
  const box=content.addComponent(UITransform);box.setAnchorPoint(0,1);
  let total=0;u.root=content;try{total=draw();}finally{u.root=page;}
  box.setContentSize(width,Math.max(height,total));const scroll=clip.addComponent(ScrollView);
  scroll.content=content;scroll.horizontal=false;scroll.vertical=total>height;scroll.elastic=false;
  if(offset>0&&scroll.vertical)scroll.scrollToOffset(new Vec2(0,Math.min(offset,total-height)));
  clip.on('scrolling',()=>save(scroll.getScrollOffset().y));
}
function wrapped(u:Surface,text:string,x:number,y:number,w:number,size:number,color:string,weight=false){
  const n=u.left(text,x,y,w,32,size,color),l=n.getComponent(Label)!;
  l.overflow=Label.Overflow.RESIZE_HEIGHT;l.enableWrapText=true;l.lineHeight=size+9;l.isBold=weight;l.updateRenderData(true);
  const height=n.getComponent(UITransform)!.height;n.setPosition(x+w/2,-y-height/2);return height;
}
function grid(u:Surface,m:Letter,x:number,y:number,w:number,anchors:Map<string,Node>,wallet:any){
  const cols=Math.min(4,m.attachments.length),gap=10,side=Math.min(115,Math.floor((w-(cols-1)*gap)/cols));
  m.attachments.forEach((a,i)=>{
    const row=Math.floor(i/cols),len=Math.min(cols,m.attachments.length-row*cols);
    const xx=x+(w-len*side-(len-1)*gap)/2+i%cols*(side+gap),yy=y+row*(side+gap+20),art=Math.round(side*.62);
    const def=wallet.inventory?.items.find((item:any)=>item.sku===a.type);
    const key=def?.icon||a.type;
    if(!m.claimed)u.icon('rays',xx-8,yy-8,side+16,side+16);
    u.skin('jade-pad',xx,yy,side,side);

    const icon=u.icon(printedFrame(key)?key:itemIcon[key]||'ticket',xx+(side-art)/2,yy+5,art,art);anchors.set(a.type,icon);
    bold(u.label('× '+a.qty,xx,yy+side*.61,side,side*.31,20,paper));
    u.label(def?.name||names[a.type]||'道具',xx,yy+side+2,side,19,13,'#605844');
    if(m.claimed){icon.addComponent(UIOpacity).opacity=110;const tag=u.box('领取印章',xx+side-49,yy+4,47,21,'#FBEDDBF7','#A65443',3);
      bold(u.label('已领取',xx+side-49,yy+4,47,21,12,'#974D3D')).setParent(tag,true);tag.angle=-7;}
  });
  return y+Math.ceil(m.attachments.length/cols)*(side+gap+20);
}
export function inboxView(u:Surface,s:InboxState,w:number,h:number,top:number,bottom:number,wallet:any){
  const m=s.selected,pad=16,end=h-bottom,split=Math.round(w*.375),body=top+69,footer=end-61;
  const anchors=new Map<string,Node>(),sceneRoot=u.layers.screen;
  const collect=(mode:'all'|'one')=>s.claim(mode,Array.from(anchors,([type,n])=>({type,start:sceneRoot.inverseTransformPoint(new Vec3(),n.worldPosition)})));
  u.dim(w,h);
  u.icon('mail',pad,top,52,52);
  u.left('茶馆来信',pad+62,top,180,51,26,'#FFF2D5');
  u.assets(w/2-141,top+2,282,45,wallet);
  const bulk=u.button('一键领取全部',w-220,top+2,150,46,()=>collect('all'),green,paper,'',16,s.busy||!s.ready);anchors.set('all',bulk);
  u.close(w-58,top+1,s.close);
  u.panel(split,body-7,w-split-12,end-body-1);
  viewport(u,body,split-7,(s.total>24?footer:end-12)-body,s.listOffset,s.saveList,()=>{
    if(!s.letters.length){u.label(s.busy?'正在取信…':'暂无来信',pad,40,split-pad*2,48,17,paper);return 100;}
    s.letters.forEach((l,i)=>{
      const y=3+i*81,tw=split-pad-18,active=m?.id===l.id;
      const row=u.hit(l.title,pad,y,tw,74,()=>s.read(l));
      u.skin(active?'gold-action':'jade-pad',pad,y,tw,74).setParent(row,true);
      if(!l.read&&!l.expired)u.badge(1,pad+6,y+7).setParent(row,true);
      const col=active?'#532709':paper;
      bold(u.left(clipped(l.title,14),pad+31,y+8,tw-105,27,17,col)).setParent(row,true);
      u.left(clipped(l.sender,12),pad+31,y+37,tw-119,24,14,col).setParent(row,true);
      u.label(date(l.created).slice(5).replace('-','/'),pad+tw-71,y+10,59,24,14,col).setParent(row,true);
      u.label(status(l),pad+tw-90,y+38,78,21,14,col).setParent(row,true);
      if(l.expired)row.addComponent(UIOpacity).opacity=135;
    });return s.letters.length*81;
  });
  if(s.total>24){
    u.button('上一页',pad,footer,84,44,()=>s.turn(s.block-1),paper,ink,'',15,s.busy||!s.block);
    u.label((s.block+1)+' / '+Math.ceil(s.total/24),split/2-40,footer,80,44,14,paper);
    u.button('下一页',split-100,footer,84,44,()=>s.turn(s.block+1),paper,ink,'',15,s.busy||(s.block+1)*24>=s.total);
  }
  const tx=split+32,tw=w-tx-45;
  if(!m){
    const cy=(end+body)/2;
    u.icon('mail',tx+tw/2-69,cy-92,138,138);
    u.label(s.letters.length?'选择左侧来信查看详情':'暂时没有新来信',tx,cy+49,tw,40,20);
    return;
  }
  const left=u.root.children.length;
  viewport(u,body+10,w-split-28,footer-body-16,s.offset,s.saveOffset,()=>{
    let y=6;
    y+=wrapped(u,m.title,16,y,tw,24,ink,true)+6;
    y+=wrapped(u,m.sender+'    '+date(m.created),16,y,tw,14,'#6A685A')+8;
    u.box('信纸分隔',16,y,tw,1,'#CEBB98','',0);y+=11;
    y+=wrapped(u,m.body,16,y,tw,17,ink)+11;
    if(m.attachments.length)y=grid(u,m,16,y,tw,anchors,wallet);
    if(m.expires)y+=wrapped(u,m.expired?'此信已过期':'有效至 '+date(m.expires),16,y+5,tw,12,'#726F64')+9;
    return y+15;
  });
  u.root.children[left].setPosition(split+16,-(body+10));
  if(m.attachments.length)u.button(m.expired?'已过期':m.claimed?'已领取':'领取附件',tx+tw/2-114,footer-5,228,44,()=>collect('one'),green,paper,'',18,s.busy||m.claimed||m.expired);
}
export function flyAttachments(u:Surface,awards:Attachment[],starts:Flight[],w:number,top:number,h:number){
  const pad=w/2-141,bar=282;
  awards.forEach((a,i)=>{
    const src=starts.find(s=>s.type===a.type)||starts.find(s=>s.type==='all');
    const x=src?.start.x??w/2,y=Math.max(top+115,Math.min(h-66,-(src?.start.y??-h/2)));
    const endX=a.type==='coins'?pad+bar*.24:a.type==='points'?pad+bar*.75:w/2;
    const key=itemIcon[a.type]||a.type;
    const gift=u.layers.acquireEffect(()=>{
      const tile=u.box('飞行礼格',0,0,72,72,'#F9EED8','#B99A61',7);
      const image=u.icon(key,13,3,46,46);image.name='附件插图';image.setParent(tile,true);
      const count=bold(u.label('',2,47,68,22,17,ink));count.name='到账数量';count.setParent(tile,true);
      return tile;
    });
    gift.setParent(u.root);gift.setPosition(x,-y-5);
    gift.getChildByName('附件插图')!.getComponent(Sprite)!.spriteFrame=printedFrame(key)||null;
    gift.getChildByName('到账数量')!.getComponent(Label)!.string='× '+a.qty;
    tween(gift).delay(Math.min(i,5)*.045).to(.5,{position:new Vec3(endX,-(top+25),0),scale:new Vec3(.27,.27,1)},{easing:'sineInOut'}).call(()=>u.layers.releaseEffect(gift)).start();
  });
}
