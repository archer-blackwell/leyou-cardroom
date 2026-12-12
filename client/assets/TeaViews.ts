import {Label,tween,UIOpacity} from 'cc';
import {Surface,green,ink,card,paper} from './Surface';
import {platform,touristPreview,privacyText,termsText} from './Host';
export const gameNames=['斗地主','跑得快','够级','保皇','血战到底','推倒胡','五子棋','象棋','跳棋'];
const brass='#926B37',quiet='#617368',line='#D2C4A7';
export interface HallView {
  ui:Surface; w:number;h:number;top:number;bottom:number; tab:string;shopPage:string;page:number;region:string;chosen:string;data:any;notice:string;tier:number;previousCoins?:number;previousPoints?:number;
  switchTab(name:string):void;pickGame(name:string):void;draw():void;run(cmd:any):void;practice():void;enter():void;quickStart():void;open(name:string):void;
}
export function gate(u:Surface,w:number,h:number,bottom:number,stage:string,agreed:boolean,notice:string,progress:number,
    toggle:()=>void,login:()=>void,doc:(v:string)=>void,retry:()=>void){
  u.cover('landing',-u.edge,0,w+u.edge*2,h);
  u.image('wordmark',w*.3,h*.2,w*.4,w*.4/6.15);
  const height=stage==='agreement'||stage==='privacy'?265:stage==='login'?219:157;
  const pw=Math.min(444,w-28),x=(w-pw)/2,y=h-height-bottom-25;
  u.panel(x,y,pw,height);
  u.box('笺头',x+19,y+18,26,3,'#A47843','',1);
  const title=({login:'请入茶座',identity:'实名认证',agreement:'用户协议',privacy:'隐私政策',loading:'准备茶座'} as Record<string,string>)[stage];
  u.left(title||'连接牌桌',x+18,y+27,pw-36,38,25);
  if(stage==='login'){
    u.left(notice||(agreed?'选择当前平台账号入座':'请先阅读并勾选下方协议'),x+18,y+66,pw-36,30,15,quiet);
    u.button(platform().name+(touristPreview()?'试玩登录':'登录'),x+18,y+106,pw-36,49,login,green,'#FFFFFF','',19,!agreed);
    const size=14,parts=['我已阅读并同意','《用户协议》','与','《隐私政策》'];
    const widths=parts.map(text=>text.length*size+8);
    let pos=(w-widths.reduce((a,b)=>a+b)-32)/2;
    const click=u.hit('同意协议',pos-10,y+162,42+widths[0],46,toggle);
    u.box('勾选框',pos,y+174,22,22,agreed?green:'#F8EFDB','#986F3F',5,true).setParent(click,true);
    if(agreed)u.label('✓',pos,y+172,22,25,18,'#FFF8E6').setParent(click,true);
    pos+=32;
    for(const [i,text] of parts.entries()){
      const width=widths[i],link=i===1||i===3;
      const label=u.label(text,pos,y+163,width,44,size,link?green:'#626961');
      label.getComponent(Label)!.enableWrapText=false;
      if(link)label.setParent(u.hit(text,pos,y+163,width,44,()=>doc(i===1?'agreement':'privacy')),true);
      else if(i===0)label.setParent(click,true);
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
const tabs=['首页','扑克','麻将','棋类','我的'];
export function nav(v:HallView){
  if(v.tab==='包裹')return;
  const {ui:u,w,h,bottom}=v;
  const y=h-bottom-57,width=Math.min(w-16,670),x=(w-width)/2;
  const list=v.tab==='积分'?[...tabs.slice(0,4),'积分','我的']:tabs;
  const step=width/list.length;
  u.skin('jade-pad',x-2,y-1,width+4,56);
  list.forEach((name,i)=>{
    const left=x+i*step,active=v.tab===name;
    const hit=u.hit(name,left,y,step,52,()=>v.switchTab(name));
    if(active)u.skin('gold-action',left+3,y+2,step-6,47).setParent(hit,true);
    const ax=left+(step-79)/2;
    if(name==='积分')u.icon('shop',ax,y+9,33,33).setParent(hit,true);
    else if(name==='棋类')u.icon('carver-amber',ax,y+9,33,33).setParent(hit,true);
    else u.image('nav'+(name==='我的'?4:i),ax,y+9,33,33).setParent(hit,true);
    u.label(name,ax+35,y+2,46,48,19,active?'#5D2C0A':'#FFF0C7').setParent(hit,true);
  });
}
const utilities=[['mail','来信','mail'],['bag','包裹','bag'],['shop','商城','shop'],['friends','好友','friend'],['pouch','签到','signin'],['quest','任务','tasks']];
export function hall(v:HallView,games:string[]){
  const {ui:u,w,h,top,bottom,data:d}=v;
  const y=top+2,foot=h-bottom-62,space=foot-y;
  const bar=Math.min(63,space*.16),x=11;
  const self=u.hit('我的段位和资料',x,y,209,bar,()=>v.open('profile'));
  u.skin('jade-pad',x+10,y+2,199,bar-3).setParent(self,true);
  u.avatar(d.profile.avatar,x,y,bar,bar,d.equipped?.frame).setParent(self,true);
  u.left(d.profile.name,x+bar+6,y+4,132,bar*.46,18,'#FFF3CC').setParent(self,true);
  u.left((d.profile.rank||'茶友')+' · '+d.profile.number,x+bar+6,y+bar*.46,130,bar*.42,13,'#EED6A5').setParent(self,true);
  const aw=Math.min(w-515,365);
  if(w>998)u.image('hall-brand',(w+aw)/2-84,y+bar/2-21,158,42);
  u.assets(232,y+5,aw,bar-9,d,v.previousCoins,v.previousPoints,()=>v.open('recharge'),()=>v.open('shop'));
  u.button(v.region+' ›',w-236,y+5,94,bar-10,()=>v.open('region'),paper,green,'',17);
  u.button('规则',w-136,y+5,64,bar-10,()=>v.open('rules'),paper,ink,'',16);
  const gear=u.hit('设置',w-65,y+3,53,bar-6,()=>v.open('settings'));
  u.icon('settings',w-61,y+bar/2-22,44,44).setParent(gear,true);
  const middle=y+bar+14,area=foot-middle-6;
  if(v.tab==='我的'){
    const entries=[['keeper','个人资料','profile'],['bag','我的包裹','bag'],['shop','外观商城','wardrobe'],['mail','茶馆来信','mail'],
      ['quest','最近战绩','history'],['settings','设置','settings'],['friends','客服',d.perks?.vip?'vipSupport':'support'],['tea','好友约局','friend']];
    entries.forEach(([key,title,mode],i)=>{
      const gw=Math.min(205,w/4-13),gh=area/2-7,xx=w/2-2*(gw+10)+5+i%4*(gw+10),yy=middle+Math.floor(i/4)*(gh+9);
      const cell=u.hit(title,xx,yy,gw,gh,()=>v.open(mode));
      u.panel(xx,yy,gw,gh).setParent(cell,true);
      const dim=Math.min(gh-52,108);
      u.icon(key,xx+(gw-dim)/2,yy+12,dim,dim).setParent(cell,true);
      u.label(title,xx+8,yy+gh-43,gw-16,31,19).setParent(cell,true);
    });return;
  }
  const side=Math.min(181,w*.18),actionH=56,gap=14;
  u.skin('jade-pad',10,middle,side,area);
  const uy=middle+12,step=(area-22)/3;
  utilities.forEach(([key,name,mode],i)=>{
    const cw=(side-12)/2,xx=16+(i%2)*cw,s=Math.min(cw-6,step-22),yy=uy+Math.floor(i/2)*step+(step-s-22)/2;
    const hit=u.hit(name,xx,yy,cw,s+22,()=>v.open(mode));
    u.icon(key,xx+(cw-s)/2,yy,s,s).setParent(hit,true);
    u.label(name,xx,yy+s-1,cw,23,16,'#FFF1C9').setParent(hit,true);
    const count=i===0?d.mailbox?.unread:i===4&&!d.signin?.signedToday?1:0;
    if(count)u.badge(count,xx+cw-20,yy).setParent(hit,true);
  });
  const sx=side+29,total=w-sx-14,ch=area-actionH-11,cw=Math.min(ch*1.04,(total-gap*(games.length-1))/games.length);
  const start=sx+(total-cw*games.length-gap*(games.length-1))/2;
  games.forEach((name,i)=>{
    const xx=start+i*(cw+gap),selected=name===v.chosen,yy=middle+(selected?-5:3),height=ch-3;
    const hit=u.hit(name,xx,yy,cw,height,()=>v.pickGame(name));
    if(selected){
      const shine=u.icon('rays',xx-19,yy-18,cw+38,height+36);shine.setParent(hit,true);
      const alpha=shine.addComponent(UIOpacity);
      tween(alpha).repeatForever(tween<UIOpacity>().to(1.4,{opacity:150}).to(1.4,{opacity:250})).start();
    }
    u.skin('jade-pad',xx-2,yy-2,cw+4,height+4).setParent(hit,true);
    u.photo('game-'+name,xx+5,yy+5,cw-10,height-63,.46).setParent(hit,true);
    u.skin('jade-pad',xx+2,yy+height-67,cw-4,65).setParent(hit,true);
    u.skin('gold-frame',xx-4,yy-5,cw+8,height+10).setParent(hit,true);
    u.label(name,xx+9,yy+height-67,cw-18,38,27,'#FFF3C6').setParent(hit,true);
    const team=name==='保皇'||name==='够级';
    u.label(d.tiers[0].minimum+' 元宝起'+(team?' · 团队券':''),xx+30,yy+height-36,cw-60,22,14,'#FFDE8D').setParent(hit,true);
  });
  const ay=foot-59;
  if(d.economy.adEnabled)u.button('添柴加火',sx,ay+1,Math.min(w-385-sx,145),50,()=>v.open('fuel'),paper,ink);
  u.button('AI 练习',w-378,ay+1,135,50,()=>v.practice(),paper,ink);
  fastStart(u,w-232,ay,218,()=>v.quickStart());
}
export function fastStart(u:Surface,x:number,y:number,w:number,go:()=>void){
  const hit=u.button('　 快速开始',x,y,w,52,go,'gold','#673309','',23);
  const tea=u.icon('tea',x+12,y+2,47,47);tea.setParent(hit,true);
  tween(tea).repeatForever(tween<typeof tea>().to(1.4,{angle:8},{easing:'sineInOut'}).to(1.4,{angle:0},{easing:'sineInOut'})).start();
}
