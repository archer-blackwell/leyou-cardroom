import {viewport} from './HallLetters';
import {tween,UIOpacity} from 'cc';
import {Surface,green,ink,card,paper} from './Surface';
import {platform,touristPreview,privacyText,termsText} from './Host';
export const gameNames=['斗地主','跑得快','够级','保皇','血战到底','推倒胡','五子棋','象棋','跳棋'];
const brass='#926B37',quiet='#617368',line='#D2C4A7';
export interface HallView {
  ui:Surface; w:number;h:number;top:number;bottom:number; tab:string;shopPage:string;page:number;region:string;chosen:string;data:any;notice:string;tier:number;previousCoins?:number;previousPoints?:number;
  pickGame(name:string):void;draw():void;run(cmd:any):void;practice():void;enter():void;quickStart():void;open(name:string):void;
}
export function gate(u:Surface,w:number,h:number,bottom:number,stage:string,agreed:boolean,notice:string,progress:number,
    toggle:()=>void,login:()=>void,doc:(v:string)=>void,retry:()=>void){
  u.image('pavilion',0,0,w,h);
  u.image('wordmark',w*.066,h*.19,w*.72,w*.72/6.15);
  const height=stage==='agreement'||stage==='privacy'?265:stage==='login'?219:157;
  const x=14,y=h-height-bottom-12,pw=w-2*x;
  u.box('茶笺',x,y,pw,height,card,'#C9B68F',16,true);
  u.box('笺头',x+19,y+18,26,3,'#A47843','',1);
  const title=({login:'请入茶座',identity:'实名认证',agreement:'用户协议',privacy:'隐私政策',loading:'准备茶座'} as Record<string,string>)[stage];
  u.left(title||'连接牌桌',x+18,y+27,pw-36,38,25);
  if(stage==='login'){
    u.left(notice||'选择当前平台账号入座',x+18,y+66,pw-36,30,15,quiet);
    u.button(platform().name+(touristPreview()?'试玩登录':'登录'),x+18,y+106,pw-36,49,login);
    const prefix='登录即代表同意',one='《用户协议》',and='与',two='《隐私政策》';
    const size=12,parts=[prefix,one,and,two],start=(w-parts.join('').length*size)/2;
    let pos=start;
    for(const [i,text] of parts.entries()){
      const width=text.length*size;
      const label=u.label(text,pos,y+163,width,44,size,'#626961');
      if(i===1||i===3){const link=u.hit(text,pos,y+163,width,44,()=>doc(i===1?'agreement':'privacy'));label.setParent(link,true);}
      pos+=width;
    }
  }else if(stage==='agreement'||stage==='privacy'){
    u.left(stage==='privacy'?privacyText:termsText,x+18,y+71,pw-36,112,17);
    u.button('返回登录',x+18,y+198,pw-36,48,()=>doc('login'));
  }else if(stage==='loading'&&!notice){
    u.left('正在为您连接最近的牌桌…',x+18,y+66,pw-36,32,16,quiet);
    u.box('加载轨道',x+19,y+119,pw-38,5,'#E0D5BC','',2);
    u.box('已载入',x+19,y+119,Math.max(5,(pw-38)*progress),5,green,'',2);
  }else{
    u.left(notice||'请完成平台实名认证后，再回来入座。',x+18,y+61,pw-36,37,16,quiet);
    u.button(stage==='identity'?'重新核验':'点击重试',x+18,y+101,pw-36,44,retry);
  }
}
const tabs=['首页','扑克','麻将','棋类','积分','我的'];
const descriptions=['三人对局 · 经典玩法','三人快局 · 有牌必打','六人组队 · 四副牌','五人对局 · 明保暗保','四川麻将 · 血战到底','广东麻将 · 推倒胡'];
descriptions.push('双人对弈 · 五子连珠','楚河汉界 · 将帅争先','双人星盘 · 跃子入营');
const tileArt=['tile-land','game1','tile-gouji','tile-royal','game4','game5','tile-gomoku','tile-xiangqi','tile-checkers'];

export function nav(v:HallView){
  const {ui:u,w,h,bottom}=v, y=h-bottom-52;
  const dock=u.box('木纹导航',5,y,w-10,52,'#66503A','#B39B74',13,true);
  u.image('walnut',9,y+4,w-18,44).setParent(dock,true);
  const width=(w-18)/tabs.length;
  tabs.forEach((name,i)=>{
    const x=9+i*width,active=v.tab===name;
    const hit=u.hit(name,x,y,width,52,()=>{v.tab=name;v.notice='';v.draw();});
    if(active)u.box('所在页',x+(width-49)/2,y+2,49,48,'#406951','#B89E69',12,true).setParent(hit,true);
    (name==='棋类'?u.icon('carver-amber',x+(width-23)/2,y+4,23,23):u.image('nav'+(i>3?i-1:i),x+(width-23)/2,y+5,23,21)).setParent(hit,true);
    u.label(name,x,y+27,width,21,15,active?'#FFEFCA':'#E5D8B9').setParent(hit,true);
  });
}
export function hall(v:HallView,games:string[]){
  const {ui:u,w,h,top,bottom,data:d}=v;
  const margin=Math.max(10,Math.round(w*.036)),width=w-2*margin;
  const foot=h-bottom-60,space=foot-top,short=space<545;
  const logoH=short?32:Math.min(59,space*.079);
  u.image('hall-brand',margin,top,logoH*3.64,logoH);
  const profileY=top+logoH+3,profileH=short?46:56;
  const self=u.hit('我的段位和资料',margin,profileY,Math.max(76,w*.32),profileH,()=>v.open('profile'));
  const avatar=short?37:45;
  u.box('段位框',margin,profileY+2,avatar,avatar,'#B99763','#FFF3CE',avatar/2,true).setParent(self,true);
  u.avatar(d.profile.avatar,margin+2,profileY+4,avatar-4,avatar-4,d.equipped?.frame).setParent(self,true);
  const nameX=margin+avatar+4,profileEnd=w*.35;
  u.left(d.profile.name||'听雨',nameX,profileY,profileEnd-nameX,24,17).setParent(self,true);
  u.left('ID '+d.profile.number,nameX,profileY+23,profileEnd-nameX,19,11,quiet).setParent(self,true);
  const start=profileEnd+3;
  u.assets(start,profileY+1,w-margin-start,short?38:44,d,v.previousCoins,v.previousPoints,()=>v.open('recharge'),()=>v.open('shop'));
  const titleY=profileY+profileH+3;
  if(v.tab==='我的'){
    const titleH=short?38:45;
    u.left('我的茶席',margin,titleY,width-80,titleH,24);
    if(d.perks?.vip)u.label('VIP',w-margin-53,titleY,53,titleH,15,'#916C28');
    const y0=titleY+titleH,end=h-bottom-64;
    viewport(u,y0,w,Math.max(52,end-y0),0,()=>{},()=>{
      const tileW=(width-8)/2;
      [[d.shorttickets,'普通场次券','shortticket'],[d.teamtickets,'团队场次券','teamticket']].forEach(([n,title,key],i)=>{
        const x=margin+i*(tileW+8);
        u.box('票夹',x,1,tileW,66,'#EFE7D2','#BAAB87',8,true);
        u.icon(String(key),x+7,13,39,39);u.left(String(title),x+52,4,tileW-58,27,14,quiet);
        u.left(String(n)+' 张',x+52,29,tileW-58,30,20,ink);
      });
      const items=[['个人资料','profile'],['我的装扮','wardrobe'],['来信','mail'],['战绩','history'],['设置','settings']];
      if(d.perks?.vip)items.push(['VIP 专属客服','vipSupport']);
      items.forEach(([name,action],i)=>{
        const yy=81+i*49,n=u.hit(name,margin,yy,width,48,()=>v.open(action));
        u.left(name,margin+5,yy,width-52,48,17,ink).setParent(n,true);
        if(action==='mail'&&d.mailbox?.unread>0)u.box('新来信',margin+46,yy+9,7,7,'#AE5145','',4).setParent(n,true);
        u.label('›',w-margin-29,yy,29,48,21,quiet).setParent(n,true);
        u.box('笺线',margin,yy+47,width,1,'#A89F8470','',0).setParent(n,true);
      });
      return 88+49*items.length;
    });
    return;
  }
  u.left('❧ '+(v.tab==='首页'?'本地茶席':v.tab+'专区'),margin,titleY,width-110,44,20);
  if(['斗地主','跑得快','五子棋','象棋','跳棋'].includes(v.chosen))u.button((d.tiers?.[v.tier]?.name||'竹韵茶席'),w-margin-159,titleY,70,44,()=>v.open('tier'),paper,green,line,14);
  u.button(v.region+' ﹀',w-margin-84,titleY,84,44,()=>v.open('region'),paper,green,line,15);
  const y0=titleY+46,gap=short?5:9,actionY=foot-50;
  const utilityY=actionY-47, gridBottom=utilityY-5;
  const cols=games.length>3?2:1,rows=Math.ceil(games.length/cols);
  const cw=(width-(cols-1)*7)/cols,ch=Math.min(short?90:129,(gridBottom-y0-(rows-1)*gap)/rows);
  games.forEach((name,i)=>{
    const gi=gameNames.indexOf(name),x=margin+(i%cols)*(cw+7),y=y0+Math.floor(i/cols)*(ch+gap);
    const active=name===v.chosen,aw=Math.min(cw*(cols===1?.39:.31),ch*1.4);
    const n=u.box(name,x,y,cw,ch,card,active?green:'#D3BFA0',10,true);
    u.cover(tileArt[gi],x+3,y+3,aw-3,ch-6).setParent(n,true);
    const tx=x+aw+9,tw=cw-aw-14;
    u.left(name,tx,y+ch*.10,tw,ch*.47,cols===1?Math.min(33,ch*.44):22).setParent(n,true);
    u.left(descriptions[gi],tx,y+ch*.55,tw-(cols===1?35:0),ch*.31,cols===1?15:12,quiet).setParent(n,true);
    if(active)u.label('✓',x+cw-28,y+1,24,23,16,green).setParent(n,true);
    u.press(n,()=>v.pickGame(name));
    if(cols===1){
      if(ch>82&&!active)u.label('人气 '+(d.popularity?.[name]||0)+' 局',x+cw-79,y+3,71,18,11,quiet);
      const r=u.hit(name+'规则',x+cw-49,y+ch-44,48,44,()=>{v.chosen=name;v.open('rules');});
      u.label('规则 ›',x+cw-49,y+ch-31,44,26,13,'#695C43').setParent(r,true);
    }
  });
  const utilW=Math.min(90,width*.30);
  if(cols>1)u.button('规则速览',margin,utilityY,utilW,44,()=>v.open('rules'),paper,ink,line,14);
  u.button('好友约局',cols>1?margin+utilW+4:margin,utilityY,utilW,44,()=>v.open('friend'),paper,ink,line,14);
  {const mx=cols===1?margin+utilW+5:w-margin-utilW-50;u.button(cols===1?'✉ 来信':'✉',mx,utilityY,cols===1?72:44,44,()=>v.open('mail'),paper,ink,line,15);
    if(d.mailbox?.unread>0)u.box('未读来信',mx+(cols===1?59:34),utilityY+4,8,8,'#AA4537','',4);}
  u.button('签到福利',w-margin-utilW,utilityY,utilW,44,()=>v.open('signin'),paper,ink,line,15);
  const primaryW=width*.62;
  const fast=u.button('快速开始',margin,actionY,primaryW,47,()=>v.quickStart(),green,'#FFF4D5','',21);
  const glow=u.box('玉边微光',margin+2,actionY+2,primaryW-4,43,'#00000000','#E7DDAB',7);
  glow.setParent(fast,true);const opacity=glow.addComponent(UIOpacity);opacity.opacity=55;
  tween(opacity).repeatForever(tween().to(2.1,{opacity:145},{easing:'sineInOut'}).to(2.1,{opacity:55},{easing:'sineInOut'})).start();
  u.button('AI 练习',margin+primaryW+8,actionY,width-primaryW-8,47,()=>v.practice(),card,ink);
  if(v.notice||d.waiting){
    u.box('消息',margin,top,width,44,'#E6ECDE',line);
    u.label(v.notice||'正在等候同桌牌友…',margin+7,top,width-14,44,16);

  }
}
