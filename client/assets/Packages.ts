import {UIOpacity,Vec3,tween} from 'cc';
import {platform} from './Host';
import {Surface,ink,green,paper} from './Surface';
import {printedFrame} from './PrintedFaces';
import {productArt} from './TeaFortune';
import {itemIcon,viewport} from './HallLetters';

import type {HallView} from './TeaViews';

type Entry={sku:string;qty:number;expiresAt?:string;stackable:boolean};
type Item={sku:string;name:string;icon:string;description:string;color:string;category:string;kind:string;rewards:{type:string;qty:number;weight:number}[]};
type Drop={type:string;qty:number;weight?:number};
const tabs=[['buff','对局增益'],['right','功能权益'],['gift','礼包锦囊'],['style','外观装扮'],['fragment','合成碎片']];
const notes:Record<string,string>={
 'loss-waiver':'输牌后可在结算页选择免扣，不会自动消耗。','double-win':'下一次赢得元宝时自动结算双倍收益。',
 shortticket:'选择茶席入场时使用，可免台费。',teamticket:'够级或保皇真人桌开局时扣除。','high-ticket':'斗茶茶席开局时可替代门票。',invite:'创建普通好友房时优先抵扣。',
 makeup:'可在签到页面补回一天。','ad-free':'激活后每日前三次免看视频。'
};
export function assetIcon(u:Surface,d:any,sku:string,x:number,y:number,size:number){
  if(sku==='porcelain-board')return u.icon('panel-porcelain',x,y,size,size);
  const key=d.inventory?.items.find((i:Item)=>i.sku===sku)?.icon||sku;
  const visual=printedFrame('wear-'+key)?'wear-'+key:printedFrame(key)?key:itemIcon[key]||'ticket';
  const width=key==='back'||key==='royal-back'?size*.72:size;
  return productArt(u,key,visual,x+(size-width)/2,y,width,size);
}

export class Packages {
  category='gift';page=0;selected?:Entry;awards:Drop[]=[];catalog=false;
  constructor(private v:HallView){}
  open(){
    this.v.tab='包裹';this.page=0;this.selected=undefined;this.awards=[];this.catalog=false;
    this.category=this.v.data.stock?.find((r:Entry)=>r.sku==='welcome-box')?'gift':
      this.v.data.inventory?.items.find((i:Item)=>this.v.data.stock?.some((r:Entry)=>r.sku===i.sku))?.category||'gift';
    this.v.draw();
  }
  complete(awards:Drop[]){
    this.awards=awards||[];this.selected=undefined;
    this.v.notice=this.awards.length?'':'操作成功';
  }
  draw(){
    const {ui:u,data:d,w,h,top,bottom}=this.v,end=h-bottom;
    const config:Item[]=d.inventory.items,kind=(sku:string)=>config.find(i=>i.sku===sku);
    u.dim(w,h);u.panel(5,top,w-10,end-top-3);
    u.left('随身包裹',32,top+14,206,49,29);
    u.assets(w-529,top+15,310,45,d);
    u.button(this.catalog?'我的道具':'道具图鉴',w-203,top+16,114,44,()=>{this.catalog=!this.catalog;this.page=0;this.selected=undefined;this.v.draw();},paper,ink);
    u.close(w-75,top+14,()=>this.v.switchTab('首页'));
    const sy=top+77,th=Math.min(62,(end-sy-18)/5);
    tabs.forEach(([key,title],i)=>{
      const on=this.category===key;
      u.button(title,26,sy+i*th,134,th-4,()=>{this.category=key;this.page=0;this.selected=undefined;this.v.draw();},on?green:paper,on?'#FFF0CC':ink);
    });
    const stock:Entry[]=d.stock||[];
    const batch:Entry[]=this.catalog?config.map(i=>stock.find(r=>r.sku===i.sku)||{sku:i.sku,qty:0,stackable:true}):stock;
    const rows=batch.filter(r=>kind(r.sku)?.category===this.category);
    const cols=w>=975?5:4,capacity=cols*2,slots=(r:Entry)=>r.stackable||this.catalog?1:r.qty;
    const total=rows.reduce((n,r)=>n+slots(r),0),pages=Math.max(1,Math.ceil(total/capacity));
    this.page=Math.min(this.page,pages-1);
    const cells:Entry[]=[];
    let skip=this.page*capacity;
    for(const r of rows){
      const n=slots(r);
      if(skip>=n){skip-=n;continue;}
      for(let k=skip;k<n&&cells.length<capacity;k++)cells.push(n===1?r:{...r,qty:1});
      skip=0;if(cells.length===capacity)break;
    }
    const dx=(w-200)/cols,dy=(end-sy-(pages>1?64:20))/2;
    if(!total){
      const cx=(w+144)/2;
      u.icon('bag',cx-59,sy+10,118,118);
      u.label('这一栏暂时没有道具',cx-133,sy+125,266,34,18);
      u.button('去商城看看',cx-85,sy+177,170,48,()=>this.v.open('shop'));
    }
    cells.forEach((r,i)=>{
      const def=kind(r.sku)!,x=177+(i%cols)*dx,y=sy+Math.floor(i/cols)*dy,cw=dx-9,ch=dy-9;
      const expired=!!r.expiresAt&&Date.parse(r.expiresAt)<=Date.now(),size=Math.min(ch-71,cw*.55);
      const hit=u.hit(def.name,x,y,cw,ch,()=>{this.selected=r;this.v.draw();});
      u.skin('jade-pad',x,y,cw,ch).setParent(hit,true);
      u.box('品质印记',x+cw/2-14,y+32,28,3,def.color,'',1).setParent(hit,true);
      u.label(def.name,x+8,y+8,cw-16,26,17,'#FFF4CC').setParent(hit,true);
      assetIcon(u,d,r.sku,x+(cw-size)/2,y+37,size).setParent(hit,true);
      u.label(expired?'已到期':'详情 ›',x+9,y+ch-35,cw*.45,23,14,'#FFEAAB').setParent(hit,true);
      u.label('× '+r.qty+(r.sku==='porcelain-shard'?'/10':''),x+cw*.48,y+ch-36,cw*.46,24,18,'#FFFFFF').setParent(hit,true);
      if(expired)hit.addComponent(UIOpacity).opacity=120;
    });
    if(pages>1){
      u.button('上一页',w/2-88,end-61,110,44,()=>{this.page--;this.v.draw();},paper,ink,'',16,!this.page);
      u.label((this.page+1)+' / '+pages,w/2+24,end-61,90,44,16);
      u.button('下一页',w/2+116,end-61,110,44,()=>{this.page++;this.v.draw();},paper,ink,'',16,this.page+1===pages);
    }
    if(this.selected&&kind(this.selected.sku)){
      const entry=this.selected,current=stock.find(r=>r.sku===entry.sku&&r.expiresAt===entry.expiresAt);
      if(!current&&!this.catalog)this.selected=undefined;
      else this.detail(kind(entry.sku)!,{...entry,qty:current?.qty??0});
    }
    if(this.awards.length)this.reward();
  }
  private detail(item:Item,stock:Entry){
    const v=this.v,{ui:u,w,h,top,bottom,data:d}=v;
    const sku=item.sku,end=h-bottom,x=w-460,y=top+4;
    u.dim(w,h);u.panel(x,y,460,end-y);
    u.close(w-60,y+14,()=>{this.selected=undefined;v.draw();});
    assetIcon(u,d,sku,x+30,y+24,83);
    u.left(item.name,x+130,y+21,260,40,23,item.color);
    u.left(stock.expiresAt?'有效至 '+new Date(Date.parse(stock.expiresAt)+28800000).toISOString().slice(0,16).replace('T',' '):'持有 × '+stock.qty,x+130,y+65,293,28,15);
    const text=sku==='ad-pass'?(d.inventory.adMode==='extra'?'今日视频次数用完后，用券再看一次。':'用券直接领取一次视频补给。'):item.description||notes[sku]||'可在指定场景使用。';
    u.left(text,x+30,y+112,400,46,17);
    if(item.rewards.length){
      u.left(item.kind==='random'?'全部奖品与掉率':'固定包含',x+30,y+159,400,30,18);
      viewport(u,y+191,w,Math.max(48,end-y-276),0,()=>{},()=>{
        item.rewards.forEach((r,i)=>{
          const name=r.type==='coins'?'金元宝':r.type==='points'?'乐悠积分':d.inventory.items.find((a:Item)=>a.sku===r.type)?.name;
          assetIcon(u,d,r.type,x+32,i*41,35);
          u.left(name+' × '+r.qty,x+78,i*41,250,38,16);
          u.label(item.kind==='random'?(r.weight/100).toFixed(2)+'%':'100%',w-115,i*41,87,38,16);
        });return item.rewards.length*41;
      });
    }
    const use=(text?:string)=>v.run({kind:'useItem',sku,revision:d.inventory.version,text});
    const worn=Object.values(d.equipped).includes(sku);
    let go:(()=>void)|undefined,label='使用';
    if(item.kind!=='item'){label='开启';go=()=>use();}
    else if(sku==='lucky-hand'){label=d.swap?'取消换手':'下局换手';go=()=>use();}
    else if(sku==='horn')go=()=>platform().api.showModal({title:'茶馆寄语',editable:true,placeholderText:'最多 40 个字',success:(r:any)=>{if(r.confirm&&r.content)use(r.content);}});
    else if(sku==='porcelain-shard'){label='合成 · 10 枚';if(stock.qty>=10)go=()=>use();}
    else if(['frame','first-frame','rich-frame','back','royal-back','bubble','vip-bubble','play-effect','porcelain-board','wood-board','marble-board'].includes(sku)){label=worn?'卸下':'装备';go=()=>v.run({kind:'equip',sku,wear:!worn});}
    else if(sku==='style-trial')go=()=>use();
    else if(sku==='ad-pass')go=()=>v.open('fuel');
    else if(sku==='invite')go=()=>v.open('friend');
    else if(sku==='makeup')go=()=>v.open('signin');
    else if(['shortticket','teamticket','high-ticket'].includes(sku))go=()=>{v.chosen=sku==='teamticket'?'够级':'斗地主';v.tier=sku==='high-ticket'?2:0;v.open('tier');};
    else label='在对应场景生效';
    u.button(stock.qty?label:'尚未拥有',x+100,end-71,260,48,()=>{this.selected=undefined;go?.();},green,'#FFF4DA','',19,!stock.qty||!go||!!stock.expiresAt&&Date.parse(stock.expiresAt)<=Date.now());
  }
  private reward(){
    const v=this.v,{w,h,ui:u,data:d,top,bottom}=v,cy=(h+top-bottom)/2;
    u.dim(w,h);
    const rays=u.icon('rays',w/2-265,cy-265,530,530);rays.addComponent(UIOpacity).opacity=137;
    const chest=u.icon('open',w/2-72,cy-72,144,144);
    chest.setScale(.55,.55,1);
    tween(chest).to(.2,{scale:new Vec3(1,1,1)},{easing:'backOut'}).to(.12,{scale:new Vec3(.01,.01,1)}).call(()=>chest.destroy()).start();
    u.label('恭喜获得',0,cy-163,w,60,38,'#8A4C1B');
    u.label('恭喜获得',0,cy-166,w,60,38,'#FFE295');
    const list=this.awards,cols=Math.min(6,list.length),step=Math.min(150,(w-44)/cols);
    viewport(u,cy-92,w,200,0,()=>{},()=>{
      list.forEach((a,i)=>{
        const x=w/2-cols*step/2+i%cols*step,y=Math.floor(i/cols)*156;
        const tile=u.skin('jade-pad',x+4,y,step-8,146);
        assetIcon(u,d,a.type,x+step/2-40,y+7,80).setParent(tile,true);
        const name=a.type==='coins'?'金元宝':a.type==='points'?'乐悠积分':d.inventory.items.find((n:Item)=>n.sku===a.type)?.name;
        u.label(name,x+9,y+88,step-18,23,15,'#FFF3DB').setParent(tile,true);
        u.label('× '+a.qty,x,y+109,step,31,21,'#FFE098').setParent(tile,true);const pos=tile.position.clone();tile.setPosition(pos.x-w,pos.y);tween(tile).delay(.26+i*.025).to(.39,{position:pos},{easing:'backOut'}).start();
      });return Math.ceil(list.length/cols)*156;
    });
    u.button('收下',w/2-104,cy+112,208,50,()=>{this.awards=[];v.draw();},'gold','#662D07');
  }
}
