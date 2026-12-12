import {showroomBoard,cardBack,playFinish} from './MaterialSkin';
import {Label,Mask,Node,UITransform,Vec3,tween} from 'cc';
import {Surface,ink,green,paper} from './Surface';
import {viewport} from './HallLetters';

type Host={ui:Surface;w:number;h:number;top:number;bottom:number;data:any;notice:string;busy:boolean;page:number;item:string;draw():void;run(command:any):void};

export function productArt(u:Surface,sku:string,fallback:string,x:number,y:number,w:number,h:number){
  if(sku==='wood-board'||sku==='marble-board'){
    const size=Math.min(w,h);
    return u.icon('swatch-'+showroomBoard(sku),x+(w-size)/2,y+(h-size)/2,size,size);
  }
  if(sku==='back'||sku==='royal-back')return u.icon('back-'+cardBack(sku),x,y,w,h);
  if(sku==='play-effect')return u.icon('finish-'+playFinish(sku),x,y,w,h);
  return u.icon(fallback,x,y,w,h);
}
export function fortunePanel(v:Host,y:number,end:number){
  const {ui:u,w}=v,f=v.data.fortune;
  if(!f?.enabled)return;
  const margin=Math.max(15,w*.045),width=w-2*margin;
  const viewing=v.page===1;
  if(viewing){
    u.left('奖品与掉率',margin,y,width-78,44,20);
    u.button('返回',w-margin-70,y,70,44,()=>{v.page=0;v.draw();},paper,ink,'',15);
    viewport(u,y+49,w,Math.max(45,end-y-49),0,()=>{},()=>{
      f.prizes.forEach((p:any,i:number)=>{
        const rowY=i*48;
        u.left(p.name+' × '+p.quantity,margin+4,rowY,width*.57,44,17,ink);
        u.label((p.weight/100).toFixed(2)+'%',w-margin-85,rowY,85,44,17,green);
        u.box('笺线',margin,rowY+46,width,1,'#B6A37A7F','',0);
      });
      return 48*f.prizes.length;
    });return;
  }
  const h=end-y;
  const hero=Math.min(222,Math.max(0,h-136)),start=y+Math.max(0,(h-hero-136)*.32);
  if(hero>=42){
    u.box('签架',margin,start,width,hero,'#786447','#BFA46F',6,true);
    u.cover('pavilion',margin+3,start+3,width-6,hero-6);
    u.box('绢幕',margin+3,start+3,width-6,hero-6,'#E4DEB96E','',2);
    const art=Math.min(166,width*.54,hero*.9);
    u.icon('fortune-slip',(w-art)/2,start+(hero-art)/2,art,art);
  }
  const status=f.today?'今日签礼 · '+f.today.name+' × '+f.today.quantity:'每日可免费求签一次';
  const actionY=start+hero+5;
  u.label(v.notice||status,margin,actionY,width,36,17,ink);
  u.button(f.today?'今日已领':'求一支茶签',margin+width*.1,actionY+37,width*.8,45,()=>v.run({kind:'fortune',revision:f.version}),green,'#FBF1DB','',18,!!f.today||v.busy);
  const link=u.hit('奖品列表与具体掉率',margin,actionY+84,width,44,()=>{v.page=1;v.draw();});
  u.label('奖品列表与具体掉率 ›',margin,actionY+84,width,44,16,green).setParent(link,true);
}
export function lossWaiver(v:Pick<Host,'ui'|'data'|'busy'|'run'|'notice'>,x:number,y:number,w:number){
  const t=v.data.table,p=t?.perks;
  if(!p?.loss||(!p.refunded&&!v.data.bag?.['loss-waiver']))return;
  if(p.refunded){v.ui.label('免扣分券已返还 '+p.refunded+' 元宝',x,y,w,50,16,green);return;}
  v.ui.label(v.notice||'是否使用免扣分券免除本局扣除？',x,y-8,w,25,14,ink);
  v.ui.button('使用免扣分券',x+w*.17,y+17,w*.66,44,()=>v.run({kind:'lossWaiver',room:t.id}),green,'#FAEACC','',16,v.busy);
}
type Notice={id:string;body:string};
export class TableMarquee {
  private seen=new Set<string>();
  private playing:Notice|null=null;
  private next=0;
  draw(u:Surface,f:any,w:number,y:number){
    const notices:Notice[]=f?.notices||[];
    if(this.playing&&!notices.some(n=>n.id===this.playing!.id))this.playing=null;
    if(!this.playing&&Date.now()>=this.next){
      this.playing=notices.find(n=>!this.seen.has(n.id))||null;
      if(this.playing)this.next=Date.now()+f.intervalSeconds*1000;
    }
    const item=this.playing;if(!item)return;
    u.section('茶馆通告',[item.id,w,y,f.repeats],()=>{
      const x=12,width=w-2*x,height=22;
      const bar=u.box('茶讯',x,y,width,height,'#2A322BDD','',5);
      const clip=new Node('通告裁切');clip.layer=bar.layer;bar.addChild(clip);
      clip.addComponent(UITransform).setContentSize(width-10,height);
      clip.addComponent(Mask);
      const text=u.label(item.body,0,0,1,height,14,'#F8E6B8');text.setParent(clip);
      const label=text.getComponent(Label)!;label.overflow=Label.Overflow.NONE;label.enableWrapText=false;label.updateRenderData(true);
      const span=text.getComponent(UITransform)!.width;
      const from=new Vec3((width+span)/2,0,0),to=new Vec3(-from.x,0,0),duration=Math.max(4,(width+span)/64);
      text.setPosition(from);
      tween(text).repeat(f.repeats,tween<Node>().set({position:from}).to(duration,{position:to})).call(()=>{
        tween(bar).by(.22,{position:new Vec3(0,height,0),scale:new Vec3(0,-1,0)},{easing:'sineIn'}).call(()=>{
          bar.active=false;this.seen.add(item.id);this.playing=null;
          if(this.seen.size>128)this.seen.delete(this.seen.values().next().value!);
        }).start();
      }).start();
    });
  }
}
