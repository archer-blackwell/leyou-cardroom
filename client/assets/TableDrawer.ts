import {audioRows,switchRow,type AudioKey} from './AccountPages';
import {BlockInputEvents,Color,Sprite,tween,Vec3} from 'cc';
import {Surface} from './Surface';
import {putShape} from './Shape';
import {groupAt,reveal} from './TeaMotion';
import {pip,printedRank,tileAspect,pokerAspect} from './Hand';

interface DrawerView {
  ui:Surface;w:number;h:number;top:number;bottom:number;data:any;page:number;
  modal:string;draw():void;dismiss():void;open(name:string):void;run(cmd:any):void;
  showRiver():void;toggleAudio(k:AudioKey):void;animatedSwitch:AudioKey|'';policySeat:number;busy:boolean;notice:string;voiceLocale:string;
  chooseVoice(locale:'auto'|'zh'|'sc'|'gd'):void;
}

const drawerModes=['river','tableMenu','exit','voiceLocale','trustInfo'];
export const isTableDrawer=(modal:string)=>drawerModes.includes(modal);
export const tableDrawerWidth=(w:number)=>Math.min(360,w-36);

export function tableDrawer(v:DrawerView,seat:number,choose:(n:number)=>void,entering:boolean){
  const {ui:u,w,h,data:d}=v,t=d.table;
  const mask=u.dim(w,h,()=>v.dismiss());
  const first=u.root.children.length,width=tableDrawerWidth(w),x=w-width;
  const top=v.top,end=h-v.bottom,inner=width-36,left=x+18;
  const base=u.box('乌木侧屏',x,0,width,h,'#16392FF4','#AE935A',0);
  base.addComponent(BlockInputEvents);
  const grain=u.cover('walnut',x+2,0,width-2,h);
  grain.getComponent(Sprite)!.color=new Color(140,158,136,44);
  u.footerShade(x+5,width-5,h,v.bottom,82);
  u.box('鎏金线',x+4,0,1,h,'#B9A16AAF','',0);
  const link=(title:string,xx:number,yy:number,ww:number,fn:()=>void,off=false)=>{
    const n=u.hit(title,xx,yy,ww,44,()=>{if(!off)fn();});
    u.label(title,xx,yy,ww,44,16,off?'#95A59B':'#F2E2C1').setParent(n,true);
  };
  const titles:Record<string,string>={river:t.board?'行棋记录':'出牌记录',exit:'退出游戏',voiceLocale:'选择牌桌语音',trustInfo:'托管说明'};
  u.left(titles[v.modal]||'牌桌菜单',left,top,inner-48,45,24,'#F6ECCA');
  const close=u.hit('关闭',w-60,top,44,44,()=>v.dismiss());
  u.label('×',w-58,top,40,43,27,'#DDD4B4').setParent(close,true);
  u.box('细金线',left,top+47,inner,1,'#B5A57A80','',0);
  let y=top+58;
  const rowHeight=Math.max(44,Math.min(51,Math.floor((end-y-150)/4)));
  const row=(title:string,act:()=>void,state?:boolean)=>{
    const hit=u.hit(title,left,y,inner,rowHeight,act);
    u.left(title,left+2,y,inner-58,47,18,'#F4ECD7').setParent(hit,true);
    if(state===undefined){
      u.label('›',w-56,y,34,47,23,'#C3B98F').setParent(hit,true);
    }else{
      const xx=w-63,yy=y+12;
      u.box('开关',xx,yy,43,24,state?'#598568':'#57605A','#9A9A7A',12).setParent(hit,true);
      u.box('滑钮',xx+(state?21:3),yy+3,18,18,'#F4E9C8','',9).setParent(hit,true);
    }
    u.box('分隔',left,y+rowHeight-1,inner,1,'#C4B78C35','',0).setParent(hit,true);
    y+=rowHeight;
  };
  if(v.modal==='tableMenu'){
    for(const [key,label] of audioRows){switchRow(u,label,!!d[key],left,y,inner,()=>v.toggleAudio(key),v.animatedSwitch===key,true);y+=50;}
    row('语音口音 · '+(({sc:'四川话',gd:'粤语',zh:'普通话'} as Record<string,string>)[v.voiceLocale]||'跟随地区'),()=>v.open('voiceLocale'));
    row('托管',()=>v.run({kind:'trustee',room:t.id,enabled:!d.trusted}),d.trusted);
    row(t.board?'行棋记录':'出牌记录',()=>v.showRiver());
    row('退出游戏',()=>v.open('exit'));
  }else if(v.modal==='exit'){
    const practice=t.entryMode==='practice';
    const terms=practice?'本局为 AI 练习，退出免扣分，可随时再练。':
      (t.exitPointCost?'本局扣 1 乐悠积分。':'已付门票或台费不退，积分不会扣成负数。')+'退出后 5 分钟内仅可进入 AI 练习。';
    u.left(terms,left,y,inner,66,17,'#E5D4A8');y+=68;
    u.left('离桌后由 AI 代打至本局结束。是否确认退出？',left,y,inner,60,18,'#F4ECD7');y+=65;
    u.button(v.busy?'正在离桌…':'确认退出',left,y,inner,46,()=>{if(!v.busy)v.run({kind:'leave',room:t.id});},undefined,undefined,'',18,v.busy);
    y+=52;row('取消 · 留在牌桌',()=>{if(!v.busy)v.dismiss();});
    if(v.notice)u.left(v.notice,left,y,inner,46,15,'#E9BE9E');
  }else if(v.modal==='voiceLocale'){
    for(const [key,name] of [['auto','跟随所在地区'],['zh','普通话'],['sc','四川话'],['gd','粤语']] as const){
      row(name+(v.voiceLocale===key?'　✓':''),()=>v.chooseVoice(key));
    }
  }else if(v.modal==='trustInfo'){
    const player=t.seats[v.policySeat];
    u.left((player?.name||'牌友')+' · 托管中',left,y,inner,44,20,'#F4ECD7');y+=49;
    u.left(t.melds?'按本桌规则处理定缺、吃碰杠胡和出牌。':'按当局规则选择合法牌型，跟牌时从可用组合中选择，无法跟牌时过牌。',left,y,inner,90,17,'#E5D4A8');y+=94;
    u.left(player?.left?'这位牌友已离桌，由 AI 完成本局。':'玩家恢复连接后可以收回操作权。',left,y,inner,66,16,'#D9E4D4');
  }else if(t.board){
    const steps=t.board.moves,cap=Math.max(1,Math.floor((end-y-55)/33));
    const pages=Math.max(1,Math.ceil(steps.length/cap)),pg=Math.min(v.page,pages-1),last=steps.length-pg*cap;
    const coord=(at:number)=>String.fromCharCode(65+at%t.board.width)+(1+Math.floor(at/t.board.width));
    if(!last)u.left('等待第一手落子',left,y,inner,42,17,'#EBE3C8');
    for(let i=last-1;i>=Math.max(0,last-cap);i--){const m=steps[i];
      u.left('第 '+(i+1)+' 手　'+(t.seats[m.seat]?.name||'茶友')+'　'+(m.from<0?'':coord(m.from)+' → ')+coord(m.to),left,y,inner,32,15,'#F4ECD7');y+=33;}
    if(pages>1){row('第 '+(pg+1)+' / '+pages+' 页　翻页',()=>{v.page=(pg+1)%pages;v.draw();});}
  }else if(t.melds){
    const tabW=inner/4;
    for(let i=0;i<4;i++){
      const label=i===t.seat?'我':t.seats[i].name,xx=left+i*tabW;
      const hit=u.hit(label,xx,y,tabW,44,()=>choose(i));
      u.label(label,xx+1,y,tabW-2,42,15,i===seat?'#FFF0BA':'#C9D6C7').setParent(hit,true);
      if(i===seat)u.box('席位下划线',xx+8,y+39,tabW-16,2,'#D5B679','',1).setParent(hit,true);
    }
    y+=48;
    const tileH=Math.max(19,Math.min(57,Math.floor((end-v.top-235)/3),Math.floor((inner-16)/8/tileAspect)));
    const tileW=tileH*tileAspect;
    const cols=Math.max(1,Math.floor((inner+3)/(tileW+3)));
    const reserve=2*(tileH+5)+52+46;
    const rows=Math.max(1,Math.min(5,Math.floor((end-y-reserve-30)/(tileH+4))));
    const cap=cols*rows,river:string[]=t.rivers?.[seat]||[];
    const pages=Math.max(1,Math.ceil(river.length/cap)),pg=Math.min(v.page,pages-1);
    const last=river.length-pg*cap;
    u.left('已打出 · '+river.length+' 张',left,y,inner,28,16,'#E4CEA3');y+=31;
    river.slice(Math.max(0,last-cap),last).forEach((f,i)=>u.handCard(f,1,0,left+i%cols*(tileW+3),y+Math.floor(i/cols)*(tileH+4),tileW,null,'',false,tileH));
    if(!river.length)u.left('尚未出牌',left,y,inner,34,16,'#D9DDC9');
    y+=rows*(tileH+4)+8;
    u.left('吃碰杠',left,y,inner,25,16,'#E4CEA3');y+=29;
    const melds:string[][]=t.meldFaces?.[seat]||[];
    melds.forEach((group,i)=>group.forEach((f,j)=>u.handCard(f,1,0,left+(i%2)*(inner+4)/2+j*(tileW+1),y+Math.floor(i/2)*(tileH+5),tileW,null,'',false,tileH)));
    if(!melds.length)u.left('尚未吃碰杠',left,y,inner,34,16,'#D9DDC9');
    paging(pg,pages);
  }else{
    const moves=(t.events||[]).filter((ev:any)=>ev.kind==='play'||ev.kind==='pass').slice().reverse();
    const nameW=inner*.29,cardX=left+nameW+4,space=inner-nameW-4,cardW=29;
    const perLine=Math.max(1,Math.floor(space/(cardW+2))),rowH=50;
    const lines:{name:string;cards:number[]}[]=[];
    for(const ev of moves){
      const name=ev.seat===t.seat?'我':t.seats[ev.seat].name;
      if(ev.kind==='pass')lines.push({name,cards:[]});
      else for(let i=0;i<ev.cards.length;i+=perLine)lines.push({name,cards:ev.cards.slice(i,i+perLine)});
    }
    const cap=Math.max(1,Math.floor((end-y-72)/rowH));
    const pages=Math.max(1,Math.ceil(lines.length/cap)),pg=Math.min(v.page,pages-1);
    u.left('最近出牌',left,y,inner,28,16,'#E4CEA3');y+=28;
    lines.slice(pg*cap,(pg+1)*cap).forEach((line,i)=>{
      const yy=y+i*rowH;
      u.left(line.name,left,yy,nameW,rowH,16,'#E6DAB9');
      if(!line.cards.length)u.left('不出',cardX,yy,space,rowH,15,'#CECDB7');
      line.cards.forEach((id,j)=>u.handCard(printedRank(id),1,0,cardX+j*(cardW+2),yy+1,cardW,null,pip(id),false,cardW/pokerAspect));
      u.box('细线',left,yy+rowH-1,inner,1,'#BEA67A46','',0);
    });
    if(!lines.length)u.left('尚未出牌',left,y,inner,40,16,'#D9DDC9');
    paging(pg,pages);
  }
  function paging(pg:number,total:number){
    if(total<2)return;
    link('上一页',left,end-44,70,()=>{v.page=pg-1;v.draw();},pg===0);
    u.label((pg+1)+' / '+total,left+72,end-44,inner-144,44,15,'#D6D6BD');
    link('下一页',w-87,end-44,70,()=>{v.page=pg+1;v.draw();},pg===total-1);
  }
  const sheet=groupAt(u.root,u.root.children.slice(first),x+width/2,h/2);
  if(entering)reveal(sheet,36,0,.22);
  return {sheet,mask};
}

export function reconnectCover(u:Surface,w:number,h:number){
  u.dim(w,h);
  const x=w*.18,y=h*.43,bw=w-2*x;
  u.box('重连笺',x,y,bw,83,'#27473FED','#B49A65',10);
  u.label('重新连接中…',x+5,y+8,bw-10,40,22,'#FFF3D4');
  u.label('正在同步本局牌桌',x+5,y+45,bw-10,27,15,'#D1DBC9');
}

export function handGuide(u:Surface,w:number,h:number,headerBottom:number,x:number,y:number,bw:number,label:string){
  // Keep both the suggested action and the table menu reachable.
  const regions=[[0,headerBottom,w,y-headerBottom],[0,y,x,44],[x+bw,y,w-x-bw,44],[0,y+44,w,h-y-44]];
  for(const [xx,yy,ww,hh] of regions){
    if(ww>0&&hh>0)u.box('引导遮罩',xx,yy,ww,hh,'#1B292948','',0).addComponent(BlockInputEvents);
  }
  const xx=Math.max(4,Math.min(w-123,x+bw/2-60)),yy=y-52;
  u.box('引导签',xx,yy,119,30,'#294D44','#D7BF84',6);
  u.label(label,xx,yy,119,30,15,'#FFF4D3');
  const pointer=u.box('引导手指',x+bw/2-12,y-24,24,26,'#00000000','',0);
  const skin='#FAE8B4',edge='#5B5033';
  putShape(pointer,'袖口',0,8,12,5,2,edge);
  putShape(pointer,'指尖轮廓',0,-6,5.5,14,3,edge);
  putShape(pointer,'掌外沿',1,1,17,13,5,edge);
  putShape(pointer,'指尖',0,-6,3.5,12,2,skin);
  putShape(pointer,'手掌',1,1,15,11,5,skin);
  putShape(pointer,'拇指',-6,2,5,8,2,skin).angle=-23;
  const pos=pointer.position.clone();
  tween(pointer).repeatForever(tween().to(.45,{position:new Vec3(pos.x,pos.y-3)},{easing:'sineOut'}).to(.45,{position:pos},{easing:'sineInOut'})).start();
}
