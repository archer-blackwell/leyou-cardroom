import {Label, Layers, Mask, Node, ScrollView, Sprite, tween, UITransform, Vec2, Vec3} from 'cc';
import {Surface, green, ink, paper} from './Surface';
import {printedFrame} from './PrintedFaces';

export const itemIcon:Record<string,string>={coins:'ingot',points:'leaf','high-ticket':'teamticket','style-trial':'back','first-frame':'frame','rich-frame':'frame','play-effect':'bubble','royal-back':'back','ad-free':'invite'};
const names:Record<string,string>={'first-frame':'首充头像框',coins:'金元宝',points:'乐悠积分',invite:'好友房券',shortticket:'普通场次券',teamticket:'团队场次券',makeup:'补签卡',back:'牌背',bubble:'气泡',frame:'头像框','style-trial':'外观体验券','high-ticket':'高级场券'};
export type Attachment={type:string;qty:number};
export type Letter={id:string;title:string;body:string;sender:string;created:string;expires:string|null;claimed:boolean;expired:boolean;read:boolean;attachments:Attachment[]};
type Flight={type:string;start:Vec3};
export interface InboxState {
  letters:Letter[]; selected?:Letter; block:number; total:number; ready:number; busy:boolean; notice:string;
  offset:number; saveOffset:(offset:number)=>void; close:()=>void; back:()=>void; read:(letter:Letter)=>void;
  turn:(block:number)=>void; claim:(mode:'one'|'all',starts:Flight[])=>void;
}
function date(iso:string){return new Date(Date.parse(iso)+8*3600_000).toISOString().slice(0,10);}
function clipped(value:string,n:number){const chars=Array.from(value);return chars.length<=n?value:chars.slice(0,n-1).join('')+'…';}
function status(m:Letter){return m.expired?'已过期':m.claimed?'已领取':m.attachments.length?'待领取':m.read?'已读':'未读';}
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
function grid(u:Surface,m:Letter,x:number,y:number,w:number,anchors:Map<string,Node>){
  const cols=w<265?2:3,gap=10,side=Math.min(115,Math.floor((w-(cols-1)*gap)/cols));
  m.attachments.forEach((a,i)=>{
    const row=Math.floor(i/cols),len=Math.min(cols,m.attachments.length-row*cols);
    const xx=x+(w-len*side-(len-1)*gap)/2+i%cols*(side+gap),yy=y+row*(side+gap+20),art=Math.round(side*.62);
    u.box('礼格阴影',xx+1,yy+3,side,side,'#6C50282D','',8);
    u.box('礼盒底座',xx,yy,side,side,'#EADABC','#B89A66',8);
    u.box('礼格内衬',xx+4,yy+4,side-8,side-8,'#F6EBD3','#D9C49E',5);
    const icon=u.icon(itemIcon[a.type]||a.type,xx+(side-art)/2,yy+5,art,art);anchors.set(a.type,icon);
    bold(u.label('× '+a.qty,xx,yy+side*.65,side,side*.31,21,ink));
    u.label(names[a.type]||'道具',xx,yy+side+2,side,19,13,'#605844');
    if(m.claimed){const tag=u.box('领取印章',xx+side-49,yy+4,47,21,'#FBEDDBF7','#A65443',3);
      bold(u.label('已领取',xx+side-49,yy+4,47,21,12,'#974D3D')).setParent(tag,true);tag.angle=-7;}
  });
  return y+Math.ceil(m.attachments.length/cols)*(side+gap+20);
}
export function inboxView(u:Surface,s:InboxState,w:number,h:number,top:number,bottom:number,wallet:any){
  const m=s.selected,pad=Math.max(15,Math.round(w*.05)),inner=w-2*pad;
  u.timber(w,h);
  const bar=top+55;
  u.cover('terrace',0,0,w,bar+8);u.box('墨绿题头',0,0,w,bar+8,'#183D35DD','',0);
  if(m){const back=u.hit('返回列表',pad-8,top+2,44,44,s.back);u.label('‹',pad-8,top-1,44,44,35,'#F6EAD1').setParent(back,true);}
  const tx=m?pad+40:pad;
  u.left(m?'来信详情':'茶馆来信',tx,top+2,w-tx-57,44,26,'#FCF2D9');
  const close=u.hit('关闭来信',w-pad-38,top+2,44,44,s.close);u.label('×',w-pad-38,top+2,44,44,25,'#EFE2C8').setParent(close,true);
  const bagWidth=56,assetY=bar+20;
  u.assets(pad,assetY,inner-bagWidth-6,35,wallet);
  const bagX=w-pad-bagWidth;
  const itemCount=Object.values<number>(wallet.bag||{}).reduce((sum,v)=>sum+v,0)+(wallet.shorttickets||0)+(wallet.teamtickets||0);
  u.left('道具',bagX+7,assetY,bagWidth-8,15,11,'#696A54');bold(u.left(String(itemCount),bagX+7,assetY+14,bagWidth-8,21,17,ink));
  const heading=assetY+50,footer=h-bottom-56,bodyTop=m?heading:heading+51,anchors=new Map<string,Node>();
  const sceneRoot=u.layers.screen;
  const collect=(mode:'all'|'one')=>s.claim(mode,Array.from(anchors,([type,n])=>({type,start:sceneRoot.inverseTransformPoint(new Vec3(),n.worldPosition)})));
  if(!m){
    u.left('收件箱 · '+s.total,pad,heading,inner-136,44,20);
    const bulk=u.button('一键领取全部',w-pad-128,heading,128,44,()=>collect('all'),green,paper,'',16,s.busy||!s.ready);anchors.set('all',bulk);
  }
  viewport(u,bodyTop,w,Math.max(58,footer-bodyTop-(s.notice?28:4)),s.offset,s.saveOffset,()=>{
    if(m){
      const tw=inner-32;
      let y=12;const start=u.root.children.length;
      y+=wrapped(u,m.title,pad+16,y,tw,23,ink,true)+7;
      y+=wrapped(u,'发件人  '+m.sender+'    '+date(m.created),pad+16,y,tw,13,'#6A685A')+11;
      u.box('信纸分隔',pad+16,y,tw,1,'#CEBB98','',0);y+=16;
      y+=wrapped(u,m.body,pad+16,y,tw,17,ink)+24;
      if(m.attachments.length){
        u.left('随信附件',pad+16,y,tw,26,16,green);y+=35;
        y=grid(u,m,pad+12,y,inner-24,anchors);
      }
      if(m.expires)y+=wrapped(u,m.expired?'此信已过期':'有效至 '+date(m.expires),pad+16,y+5,tw,12,'#726F64')+9;
      const sheet=u.box('信纸',pad,1,inner,y+12,'#FBF4E5F2','#D5C3A2',7);sheet.setSiblingIndex(start);
      return y+25;
    }
    if(!s.letters.length){u.label(s.busy?'正在取信…':'暂无来信',pad,40,inner,48,17);return 100;}
    const senderW=Math.min(94,inner*.26),timeW=48;
    s.letters.forEach((l,i)=>{
      const y=3+i*72,titleX=pad+senderW+10,tw=inner-senderW-timeW-18;
      const row=u.box(l.title,pad,y,inner,65,l.expired?'#E6E0D4':'#FBF5E7','#DACCAE',7);
      const color=l.expired?'#797970':ink;
      u.left(clipped(l.sender,Math.max(3,Math.floor((senderW-7)/14))),pad+10,y+9,senderW-6,44,14,color).setParent(row,true);
      if(!l.read&&!l.expired)u.box('未读红点',titleX-8,y+20,6,6,'#B15040','',3).setParent(row,true);
      bold(u.left(clipped(l.title,Math.max(3,Math.floor(tw/16))),titleX,y+7,tw,27,16,color)).setParent(row,true);
      u.left(status(l),titleX,y+34,tw,20,13,l.expired?'#77776E':'#76705F').setParent(row,true);
      u.label(date(l.created).slice(5).replace('-','/'),w-pad-timeW-5,y+12,timeW,33,13,'#666A60').setParent(row,true);
      u.press(row,()=>s.read(l),s.busy);
    });return s.letters.length*72+5;
  });
  if(s.notice)u.label(s.notice,pad,footer-27,inner,24,13,'#8E493A');
  if(m?.attachments.length)u.button(m.expired?'已过期':m.claimed?'已领取':'领取附件',pad,footer,inner,46,()=>collect('one'),green,paper,'',18,s.busy||m.claimed||m.expired);
  if(!m&&s.total>24){
    u.button('上一页',pad,footer,84,44,()=>s.turn(s.block-1),paper,ink,'',15,s.busy||!s.block);
    u.label((s.block+1)+' / '+Math.ceil(s.total/24),w/2-40,footer,80,44,14);
    u.button('下一页',w-pad-84,footer,84,44,()=>s.turn(s.block+1),paper,ink,'',15,s.busy||(s.block+1)*24>=s.total);
  }
}
export function flyAttachments(u:Surface,awards:Attachment[],starts:Flight[],w:number,top:number,h:number){
  const pad=Math.max(15,Math.round(w*.05)),bar=w-pad*2-62;
  awards.forEach((a,i)=>{
    const src=starts.find(s=>s.type===a.type)||starts.find(s=>s.type==='all');
    const x=src?.start.x??w/2,y=Math.max(top+115,Math.min(h-66,-(src?.start.y??-h/2)));
    const endX=a.type==='coins'?pad+bar*.24:a.type==='points'?pad+bar*.75:w-pad-28;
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
    tween(gift).delay(Math.min(i,5)*.045).to(.5,{position:new Vec3(endX,-(top+92),0),scale:new Vec3(.27,.27,1)},{easing:'sineInOut'}).call(()=>u.layers.releaseEffect(gift)).start();
  });
}
