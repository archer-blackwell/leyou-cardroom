import {fastStart} from './TeaViews';
import {BlockInputEvents,Node,Sprite,tween} from 'cc';
import {Surface,ink,green} from './Surface';
import {groupAt,reveal} from './TeaMotion';
import {viewport} from './HallLetters';
import {profileForm,type Draft} from './Profile';
import {privacyText,termsText} from './Host';

export const personalPages=['profile','history','settings','policy','agreementInfo','support','logout','locale'];
export type AudioKey='music'|'sound'|'voice';
export const audioRows=[['music','背景音乐'],['sound','牌局音效'],['voice','语音播报']] as const;
export const locales=[['auto','跟随地区'],['zh','普通话'],['sc','四川话'],['gd','粤语']] as const;
export type Locale=typeof locales[number][0];

export function switchRow(u:Surface,title:string,enabled:boolean,x:number,y:number,width:number,action:()=>void,animate=false,dark=false){
  const n=u.hit(title,x,y,width,50,action);
  u.left(title,x+7,y,width-80,50,17,dark?'#F3EAD0':ink).setParent(n,true);
  const bx=x+width-53,by=y+12;
  u.box('玉扣槽',bx,by,46,26,enabled?'#427567':'#8C9086',enabled?'#AAB79A':'#B6B7A8',13,true).setParent(n,true);
  const knob=u.box('瓷珠',bx+(enabled?22:3),by+3,20,20,'#F8EFDA','#D2C3A4',10,true);
  knob.setParent(n,true);
  if(animate){
    const end=knob.position.clone();knob.setPosition(end.x+(enabled?-19:19),end.y);
    tween(knob).to(.18,{position:end},{easing:'sineOut'}).start();
  }
}
interface PersonalView {
  ui:Surface;data:any;w:number;h:number;top:number;bottom:number;modal:string;busy:boolean;notice:string;
  profileDraft?:Draft;offset:number;recordPage:number;records:any[];recordsMore:boolean;recordsBusy:boolean;
  voiceLocale:string;animatedSwitch:AudioKey|'';tier:number;chosen:string;
  open(s:string):void;dismiss():void;toggleAudio(k:AudioKey):void;chooseVoice(l:Locale):void;
  refreshForm():void;uploadPhoto():void;saveProfile():void;loadRecords(page:number):void;
  logout():void;sendSupport():void;enter(ticket?:boolean):void;draw():void;
}
export function personalPage(v:PersonalView,entering:boolean){
  const {ui:u,w,h,top,bottom,modal}=v,end=h-bottom,side=Math.max(16,Math.round(w*.05)),inner=w-2*side;
  const names:Record<string,string>={profile:'个人资料',history:'最近战绩',settings:'设置',policy:'隐私政策',agreementInfo:'用户协议',support:'茶馆客服',logout:'退出登录',locale:'语音口音'};
  const root=u.root;if(!root.getComponent(BlockInputEvents))root.addComponent(BlockInputEvents);u.cover('paper',0,0,w,h);
  u.cover('terrace',0,0,w,top+58);
  u.box('墨青题签',0,0,w,top+58,'#183F36CB','',0);
  const back=()=>['policy','agreementInfo','support','logout','locale'].includes(modal)?v.open('settings'):v.dismiss();
  const hit=u.hit('返回',side-8,top,46,47,back);
  u.label('‹',side-8,top-1,46,44,32,'#F4E9CC').setParent(hit,true);
  u.left(names[modal],side+42,top,inner-48,47,25,'#FFF4D7');
  const body=top+64,scroll=(height:number,fn:()=>number)=>viewport(u,body,w,Math.max(40,height),v.offset,y=>v.offset=y,fn);
  const textRow=(s:string,y:number,action:()=>void,detail='')=>{
    const hit=u.hit(s,side,y,inner,48,action);
    u.left(s,side+6,y,inner-105,48,17,ink).setParent(hit,true);
    u.label(detail+'  ›',w-side-92,y,92,48,15,'#6A7868').setParent(hit,true);
    u.box('细线',side,y+47,inner,1,'#C8BDA77C','',0).setParent(hit,true);
  };
  if(modal==='profile'&&v.profileDraft){
    const d=v.profileDraft;
    scroll(end-body-77,()=>profileForm(u,w,d,()=>v.refreshForm(),()=>v.uploadPhoto(),v.data.equipped?.frame));
    if(v.notice)u.label(v.notice,side,end-79,inner,25,14,'#984D3C');
    u.button('保存资料',side,end-51,inner,46,()=>v.saveProfile(),green,'#FFF5DB','',18,v.busy||!d.name||!d.region);
  }else if(modal==='settings'){
    scroll(end-body-8,()=>{
      u.left('声音',side,7,inner,32,14,'#7B6950');
      audioRows.forEach(([key,s],i)=>switchRow(u,s,!!v.data[key],side,39+i*51,inner,()=>v.toggleAudio(key),v.animatedSwitch===key));
      textRow('语音口音',197,()=>v.open('locale'),locales.find(x=>x[0]===v.voiceLocale)?.[1]);
      u.left('账号与服务',side,266,inner,31,14,'#7B6950');
      [['隐私政策','policy'],['用户协议','agreementInfo'],['联系客服','support'],['退出登录','logout']].forEach(([name,page],i)=>textRow(name,302+48*i,()=>v.open(page)));
      if(v.notice)u.left(v.notice,side,500,inner,35,15,'#984D3C');
      return v.notice?545:510;
    });
  }else if(modal==='locale'){
    locales.forEach(([key,name],i)=>textRow(name,body+12+i*50,()=>v.chooseVoice(key),key===v.voiceLocale?'✓':''));
  }else if(modal==='policy'||modal==='agreementInfo'){
    u.left(modal==='policy'?privacyText:termsText,side,body+6,inner,145,18);
  }else if(modal==='logout'){
    u.left('退出后将返回登录页。再次登录此账号，可继续使用原有资产和装备。',side,body+10,inner,100,18);
    u.button('确认退出登录',side,body+133,inner,47,()=>v.logout());
    textRow('留在茶馆',body+194,()=>v.open('settings'));
    if(v.notice)u.left(v.notice,side,body+248,inner,44,16,'#984D3C');
  }else if(modal==='support'){
    u.left('把遇到的问题告诉茶馆客服。回复将发送到「来信」。',side,body+8,inner,84,18);
    u.button('给客服留言',side,body+111,inner,47,()=>v.sendSupport());
    if(v.notice)u.left(v.notice,side,body+175,inner,52,16);
  }else if(modal==='history'){
    scroll(end-body-62,()=>{
      if(!v.records.length)u.label(v.notice||(v.recordsBusy?'正在取回战绩…':'完成首局后，战绩会记在这里。'),side,34,inner,68,17);
      v.records.forEach((r,i)=>{
        const y=i*94+9;
        const palette=r.outcome==='win'?['胜','#994438','#F0DED0']:r.outcome==='loss'?['负','#667069','#E1E3D9']:r.outcome==='draw'?['和','#746746','#EDE6D3']:['·','#686E63','#E7E6DC'];
        u.box('战绩笺',side,y,inner,83,'#F4EDDC','#D7C8A6',8,true);
        u.box('方印',side+11,y+16,45,47,palette[2],palette[1],4);
        u.label(palette[0],side+11,y+15,45,48,27,palette[1]);
        const x=side+67,amount=r.netCoins,amtW=Math.min(94,inner*.32);
        u.left(r.name,x,y+4,inner-74-amtW,35,19);
        const status=r.status==='left'?'逃跑':r.status==='offline'?'掉线':r.rankLabel||(r.rank?'第'+r.rank+'名':r.outcome==='pending'?'对局进行中':'名次未记录');
        u.left(status,x,y+37,inner-79,21,14,'#596759');
        const when=r.endedAt||r.startedAt;
        const time=when?new Date(new Date(when).getTime()+28800000).toISOString().slice(0,16).replace('T',' '):'时间未记录';
        u.left((!r.endedAt&&r.startedAt?'开局 ':'')+time,x,y+57,inner-78,20,12,'#726F62');
        u.label(amount==null?'—':(amount>0?'+':'')+amount+' 元宝',w-side-amtW-4,y+4,amtW,35,17,amount>0?green:amount<0?'#973D37':'#666B60');
      });return Math.max(115,v.records.length*94+9);
    });
    const prev=v.recordPage>0;
    u.button('上一页',side,end-49,87,44,()=>v.loadRecords(v.recordPage-1),'#EEE5CE',ink,'',15,!prev||v.recordsBusy);
    u.label(String(v.recordPage+1),w/2-30,end-49,60,44,16);
    u.button(v.notice?'重试':'下一页',w-side-87,end-49,87,44,()=>v.loadRecords(v.notice?v.recordPage:v.recordPage+1),'#EEE5CE',ink,'',15,(!v.recordsMore&&!v.notice)||v.recordsBusy);
  }
  if(entering)reveal(root,18,0,.22);
}
export function tierSheet(v:PersonalView,entering:boolean){
  const {ui:u,w,h,top,bottom,data:d}=v,end=h-bottom;
  u.photo('lake',-u.edge,0,w+2*u.edge,h);
  const mask=u.dim(w,h),start=u.root.children.length;
  const ch=end-top-128,cw=Math.min(w*.232,ch*.686),gap=Math.min(23,(w-4*cw)/5);
  const sx=(w-4*cw-gap*3)/2,cy=top+57;
  u.left(v.chosen+'  ·  选择茶席',sx,top,w-sx*2-50,46,26,'#FFF2CB');
  u.close(w-sx-44,top,()=>v.dismiss());
  const selected=v.tier,cards:Node[]=[];
  d.tiers.forEach((t:any,i:number)=>{
    const x=sx+i*(cw+gap),y=cy-(selected===i?7:0);
    const hit=u.hit(t.name,x,y,cw,ch,()=>{if(v.tier===i)v.enter();else{v.tier=i;v.draw();}});
    if(selected===i)u.icon('rays',x-22,y-20,cw+44,ch+44).setParent(hit,true);
    u.photo('tier-'+i,x+4,y+3,cw-8,ch-6,.5).setParent(hit,true);
    u.box('席签',x+4,y+ch*.46,cw-8,ch*.54-3,['#063B32CB','#3F220ECC','#591411C9','#241437CF'][i],'',6).setParent(hit,true);
    u.skin('gold-frame',x-5,y-5,cw+10,ch+10).setParent(hit,true);
    u.label(t.name,x+6,y+ch*.46,cw-12,ch*.115,23,'#FFF0BF').setParent(hit,true);
    u.label('底分',x,y+ch*.565,cw,ch*.08,14,'#FFF2D3').setParent(hit,true);
    u.label(String(t.base),x+6,y+ch*.63,cw-12,ch*.17,43,'#FFDD76').setParent(hit,true);
    u.label('本金 ≥ '+t.minimum+' 元宝',x+9,y+ch*.80,cw-18,ch*.078,15,'#FFF5DE').setParent(hit,true);
    u.label((d.online?.[i]??0)+' 人在线'+(t.fee?' · 台费 '+t.fee:''),x+8,y+ch*.88,cw-16,ch*.075,14,'#E7D8B5').setParent(hit,true);
    if(entering||selected===i)cards.push(hit);
  });
  const team=['保皇','够级'].includes(v.chosen);
  u.left('持有 '+d.coins+' 元宝'+(team?'   团队券 × '+d.teamtickets:''),sx,end-58,232,48,17,'#FFF3CE');
  const high=selected===2&&d.bag?.['high-ticket'];
  if(high||!team&&d.shorttickets)u.button(high?'使用高级场券':'使用普通场次券',w-sx-398,end-59,166,48,()=>v.enter(true),'rice',ink,'',16);
  fastStart(u,w-sx-218,end-61,218,()=>v.enter());
  const sheet=groupAt(u.root,u.root.children.slice(start),w/2,h/2);
  cards.forEach(card=>reveal(card,0,-14,.25));
  if(entering)reveal(sheet,24,0,.25);
  return {mask,sheet};
}
