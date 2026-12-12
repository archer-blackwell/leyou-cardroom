import {personalPages,personalPage,tierSheet,type AudioKey,type Locale} from './AccountPages';
import {grantedProfile,platformPortrait,choosePortrait,type Draft} from './Profile';
import { _decorator, Canvas, Component, director, Director, game, Game, input, Input, Node, ResolutionPolicy, view, tween, UIOpacity, Sprite, Color, Vec3, Tween } from 'cc';
import {watchCanvas} from './CanvasRecovery';
import { AudioManager } from './Sound';
import {TableSpeech,type SeatPhrase} from './TableSpeech';
import {teaPhrases,findTeaPhrase} from './TeaPhrases';
import {flyAttachments,inboxView,type Attachment,type Letter} from './HallLetters';
import { act, actionKey, logoutSession, connect, pref, snapshot,request } from './Api';
import { Surface, green, ink, paper, card, washTint } from './Surface';
import {applyMaterials,tableCloth} from './MaterialSkin';
import {TableMarquee} from './TeaFortune';
import {teaTable} from './TeaTable';
import {isTableDrawer,tableDrawerWidth,tableDrawer,reconnectCover} from './TableDrawer';
import {deskOrder,feedback} from './PlayFeedback';
import {legalSelection,patterns} from './CardRules';
import {face,pip,printedRank} from './Hand';
import {groupAt,popup,reveal,TableMotion} from './TeaMotion';
import {paperDrawers,slideSheet,cardRules} from './TeaSheets';
import {BoardTable,boardNames,boardRules} from './BoardTable';
import {matchingView,hallGuide} from './MatchView';
import {shopScreen,signDrawer,purchaseSheet,firstTeaGift} from './TeaCommerce';
import {gate,hall,nav} from './TeaViews';
import {platform,sandbox} from './Host';
const wx=platform().api;
const {ccclass}=_decorator;

const regions=['山东','湖南','四川','广东','全国'];
const picks:Record<string,string[]>={
  山东:['够级','保皇','斗地主'],湖南:['跑得快','斗地主','保皇'],四川:['血战到底','斗地主','跑得快'],
  广东:['推倒胡','斗地主','跑得快'],全国:['斗地主','跑得快','够级']};
const disclaimer='金元宝仅限游戏内娱乐使用，不具备任何现金价值。';

@ccclass('LeyouTable')
class LeyouTable extends Component {
  private marquee=new TableMarquee();
  ui!:Surface; h=700; w=375; data:any=null; busy=false; polling=false; modal=''; notice=''; region='山东';
  chosen='斗地主';selected:number[]=[];desc=false; leaving=false; home=false; stamp='';handPage=0;openStack='';detailPage=0;
  audio=new AudioManager();private onlineSince=Date.now();private elapsed=0;private lastModal='';private response=0;
  tab='首页';tier=0;adDone=false; private adSeq=0;private adView=''; readonly speech=new TableSpeech();policySeat=0;private riverSeat=0; inviteCode='';
  stage='loading';agreed=false;progress=0;top=52;bottom=14;
  shopPage='功能权益';item='';page=0;observing=false;
  private mask?:Sprite;private sheet?:Node;private drawnModal='';private closing=false;private lastTab='';private readyShown=false;
  effects!:TableMotion;private effectsRoot!:Node;private visualRoom='';private visualMove=0;private localFlight=-1;private calledTick='';private handCenterY=0;private deskCenterY=0;
  private oldPoints?:number;previousCoins?:number;previousPoints?:number;sorting=false;handPositions=new Map<number,Vec3>();
  private assetsReady=false;private signing=false;
  private draft?:Draft;private formRev=0;private prefill:any={};private afterProfile?:()=>void;
  private recommended='扑克';private safeBottom=0;private sentAway=false;private resumeNeeded=false;private pollError='';
  private joining=false;private cancelling=false;private cancelWanted=false;private checkingQueue=false;
  private celebrate=false;private launchId=Date.now().toString(36)+Math.random().toString(36).slice(2);private pendingPopups:any[]=[];private nextPopup:any=null;private queueBusy=false;private guideLobby=false;
  private inboxOpen=false;private mailBlock=0;private mailRows:Letter[]=[];private letter?:Letter;
  private mailEpoch=0;private mailBusy=false;private listOffset=0;private detailOffset=0;
  private mailFlight?:{awards:Attachment[];starts:{type:string;start:Vec3}[];sequence:number};
  offset=0;recordPage=0;records:any[]=[];recordsMore=false;recordsBusy=false;
  private historyEpoch=0;animatedSwitch:AudioKey|''='';
  get profileDraft(){return this.draft;}
  refreshForm(){this.formRev++;this.draw();}
  async uploadPhoto(){
    const d=this.draft;if(!d)return;
    try{const avatar=await choosePortrait();if(this.modal==='profile'&&d===this.draft)d.avatar=avatar;}
    catch(e){if(d===this.draft)this.notice=(e as Error).message;}
    if(d===this.draft)this.refreshForm();
  }
  saveProfile(){if(this.draft)void this.run({kind:'profile',...this.draft});}
  async loadRecords(page:number){
    const serial=++this.historyEpoch;this.recordsBusy=true;this.notice='';this.draw();
    try{const r=await request('/hall/history',{page});if(serial!==this.historyEpoch)return;
      this.recordPage=page;this.records=r.rows;this.recordsMore=r.hasMore;this.offset=0;
    }catch(e){if(serial===this.historyEpoch)this.notice=(e as Error).message;}
    finally{if(serial===this.historyEpoch){this.recordsBusy=false;this.draw();}}
  }
  toggleAudio(key:AudioKey){
    if(this.busy)return;
    const {music,sound,voice}=this.data;this.animatedSwitch=key;
    void this.run({kind:'audio',music,sound,voice:voice??sound,[key]:!this.data[key]});
  }
  sendSupport(){
    wx.showModal({title:'给茶馆留言',editable:true,placeholderText:'请简要描述遇到的问题',success:async(r:any)=>{
      if(!r.confirm||!r.content?.trim())return;
      try{await request('/hall/support',{channel:'standard',key:actionKey(),body:r.content.trim()});this.notice='留言已送达，回复会寄到「来信」。';}
      catch(e){this.notice=(e as Error).message;}this.draw();
    }});
  }
  async logout(){
    if(this.busy)return;this.busy=true;this.draw();
    try{await logoutSession();}catch(e){this.busy=false;this.notice=(e as Error).message;this.draw();return;}
    this.busy=false;pref('leyou.signedOut','1');this.response++;this.historyEpoch++;this.mailEpoch++;this.data=null;
    this.audio.scene(null,'');this.audio.suspendRendering();this.stage='login';this.modal='';
    this.home=false;this.tab='首页';this.inboxOpen=false;this.notice='';this.pendingPopups=[];this.nextPopup=null;
    this.launchId=actionKey();this.draw();
  }
  pickGame(name:string){
    if(this.chosen!==name)this.tier=0;
    this.chosen=name;
    if(name==='斗地主'&&this.guideLobby){
      this.guideLobby=false;pref('tea.hallGuide.'+this.data.profile.number,'1');
    }
    this.enter(false,true);
  }
  open(name:string){
    if(name==='recharge'&&!sandbox){wx.showToast({title:'充值暂未开放',icon:'none'});return;}
    if(name==='wardrobe'){this.shopPage='外观';this.open('shop');return;}
    if(name==='mail'){this.inboxOpen=true;this.modal='';this.letter=undefined;this.mailFlight=undefined;this.mailRows=this.data.mail||[];this.listOffset=0;this.mailBlock=0;void this.fetchLetters(0);return;}
    if(name==='shop'){this.tab='积分';this.modal='';this.notice='';this.page=0;this.home=true;this.draw();return;}

    this.offset=0;this.notice='';if(name!=='purchase')this.page=0;
    if(name==='history'){this.modal=name;this.records=[];this.recordPage=0;this.recordsMore=false;void this.loadRecords(0);return;}
    if(name==='profile'){
      const p=this.data.profile;
      this.draft={name:p.configured?p.name:(this.prefill.name||p.name),gender:p.gender||'保密',region:p.region||'',avatar:(!p.configured&&this.prefill.avatar)||p.avatar||'guest0',phone:p.phone||this.prefill.phone||undefined};
      this.formRev++;
    }
    this.modal=name==='recharge'&&!this.data.profile?.verified?'identity':name;
    this.draw();
  }
  private configured(resume:()=>void){
    if(this.data.profile?.configured)return true;
    this.afterProfile=resume;this.open('profile');return false;
  }
  quickStart(){
    if(!this.configured(()=>this.quickStart()))return;
    const last=this.data.lastCompleted;
    this.chosen=last?.variant||'斗地主';this.tier=last&&!last.social&&!last.practice?last.tier:0;
    this.enter(false,true);
  }
  private stopCanvasWatch?:()=>void;
  private windowWidth=375;private statusTop=20;private capsuleLeft=0;private insetTop=47;private insetBottom=8;
  private recovering=false;
  private transportDown=false;
  private actionUntil=0;
  guideHintVersion=-1;
  private tutorialDoneFor='';
  get actionLocked(){return this.busy||this.recovering||Date.now()<this.actionUntil;}
  tableAction(fn:()=>void){
    if(this.actionLocked)return;
    this.actionUntil=Date.now()+500;
    this.scheduleOnce(()=>this.draw(),.51);
    fn();this.draw();
  }
  tableGuide(t:any){
    const key='tea.first-play.'+this.data.profile.number;
    if(this.data.lastCompleted||this.modal||this.recovering||this.tutorialDoneFor===key||t.phase!=='play'||this.data.trusted||t.turn!==t.seat)return '';
    if(pref(key)){this.tutorialDoneFor=key;return '';}
    if(!t.hints?.some((a:any)=>a.cards?.length)&&!t.hint?.cards?.length)return '';
    return this.guideHintVersion===t.version&&this.selected.length?'出牌':'提示';
  }
  private resetHand(immediate=false){
    this.selected=[];this.openStack='';this.detailPage=0;this.guideHintVersion=-1;
    this.hintKey='';this.hintIndex=0;
    if(immediate){this.handPositions.clear();this.handPage=0;}
  }
  private skipPastEvents(t:any){
    if(!t)return;
    this.eventRoom=t.id;this.eventSeq=t.events?.[t.events.length-1]?.seq||0;
  }
  private networkChange=(e:{isConnected:boolean})=>{
    this.transportDown=!e.isConnected;
    if(!this.data?.table||this.data.table.phase==='done'||this.home)return;
    this.resetHand(true);this.response++;this.resumeNeeded=true;this.recovering=true;this.draw();
    if(e.isConnected)void this.poll();
  };
  private onInvite=(e:any)=>{if(e.query?.invite){this.inviteCode=e.query.invite;this.modal='join';this.draw();}};
  private onTouch=()=>this.audio.unlock();
  private lastBalance?:number; private lastSettled='';
  start(){
    this.resize();wx.onWindowResize?.(this.onResize);view.on('canvas-resize',this.onCanvasResize,this);
    const root=new Node('牌室');this.node.addChild(root);this.ui=new Surface(root);this.ui.onClick=()=>{this.audio.unlock();this.audio.cue('select');};this.effectsRoot=new Node('桌面动效');this.node.addChild(this.effectsRoot);this.effects=new TableMotion(this.effectsRoot,()=>this.ui.layers.get('出牌区'));
    this.ui.onClockTick=(deadline,sec)=>{const id=deadline+':'+sec;if(this.stage==='ready'&&!this.modal&&this.calledTick!==id){this.calledTick=id;this.audio.cue('urgent-tick');}};
    this.region=pref('leyou.region') || '山东';
    this.audio.init();input.on(Input.EventType.TOUCH_START,this.onTouch);
    game.on(Game.EVENT_HIDE,()=>{const room=this.data?.table;if(room&&room.phase!=='done'){this.sentAway=true;void act({kind:'away',room:room.id}).catch(()=>{}).then(()=>{
      if(!this.sentAway){this.resumeNeeded=true;void this.poll();}
    });}if(this.onlineSince)this.elapsed+=Date.now()-this.onlineSince;this.onlineSince=0;},this);
    game.on(Game.EVENT_SHOW,()=>{if(this.sentAway){this.resetHand(true);this.sentAway=false;this.resetHand(true);this.response++;this.resumeNeeded=true;this.recovering=true;this.draw();void this.poll();}if(!this.onlineSince)this.onlineSince=Date.now();},this);
    this.inviteCode=String(wx.getLaunchOptionsSync?.().query?.invite||'');if(this.inviteCode)this.modal='join';
    wx.onShow(this.onInvite);
    wx.onNetworkStatusChange?.(this.networkChange);
    this.stopCanvasWatch=watchCanvas(wx,game.canvas,()=>!!(director.root?.device as {gl?:WebGLRenderingContext})?.gl?.isContextLost(),()=>this.audio.suspendRendering(),()=>this.data?.table?.id);
    this.schedule(()=>void this.refreshBadge(),20);
    this.prepare();this.schedule(()=>{this.poll();if(this.onlineSince && this.elapsed+Date.now()-this.onlineSince>=7200000){this.elapsed=0;this.onlineSince=Date.now();if(this.stage==='ready'){this.modal='rest';this.draw();}}},1);
  }
  private resize(){
    try{
      const info=wx.getWindowInfo?.()||wx.getSystemInfoSync();
      if(info.windowWidth>0&&info.windowHeight>0){
        this.windowWidth=info.windowWidth;
        this.insetBottom=Math.max(0,info.windowHeight-(info.safeArea?.bottom||info.windowHeight));
        const capsule=wx.getMenuButtonBoundingClientRect?.();
        this.statusTop=info.safeArea?.top??0;this.capsuleLeft=capsule?.bottom?(capsule.left??this.windowWidth-100):this.windowWidth;
        this.insetTop=Math.max(capsule?.bottom||0,this.statusTop);
      }
    }catch{/* Keep the last valid safe area during platform interruptions. */}
    view.setDesignResolutionSize(Math.min(this.windowWidth,430),720,ResolutionPolicy.FIXED_WIDTH);
  }
  private onCanvasResize=()=>{if(this.ui)this.scheduleOnce(this.redrawAfterResize,0);};
  private redrawAfterResize=()=>this.draw();
  private onResize=()=>{this.resize();this.onCanvasResize();};
  async prepare(){
    this.stage='loading';this.notice='';this.draw();
    try{
      await this.ui.prepare(n=>{this.progress=n;});
      this.ui.font=wx.loadFont?.('teaPrint/tea-body.ttf')||'sans-serif';this.assetsReady=true;
      this.agreed=pref('tea.consent.v1')==='yes';
      if(this.agreed&&pref('leyou.signedOut')!=='1')await this.load();else{this.stage='login';this.draw();}
      const opacity=this.ui.root.getComponent(UIOpacity)||this.ui.root.addComponent(UIOpacity);
      opacity.opacity=184;tween(opacity).to(.22,{opacity:255},{easing:'sineOut'}).start();
    }catch{this.notice='画面还没准备好，点击重试';this.draw();}
  }
  async load(){
    if(this.signing)return;
    this.signing=true;this.stage='loading';this.notice='';this.draw();
    try{
      this.data=await connect();pref('leyou.signedOut','');this.audio.resumeRendering();this.skipPastEvents(this.data.table);
      this.region=this.data.profile.region||this.region;
      this.recommended=this.data.recommendation||'扑克';
      if(this.recommended==='麻将'){this.tab='麻将';this.chosen=this.region==='广东'?'推倒胡':'血战到底';}
      if(!this.data.profile.configured){
        this.prefill=await grantedProfile();
        if(this.prefill.avatarURL){try{this.prefill.avatar=await platformPortrait(this.prefill.avatarURL);}catch{/* A platform URL can expire. */}}
      }
      this.agreed=true;
      pref('tea.consent.v1','yes');this.stage='ready';
      let renderRoom='';
      try{renderRoom=wx.getStorageSync('tea.renderRoom');if(renderRoom)wx.removeStorageSync('tea.renderRoom');}catch{/* The snapshot already contains the current table. */}
      this.home=this.data.table?.phase==='done'&&this.data.table.id!==renderRoom;
      this.audio.set(this.data.music,this.data.sound,this.data.voice??this.data.sound);
      this.pendingPopups=await request('/hall/queue',{launch:this.launchId});
      void request('/hall/event',{kind:'hall-enter',key:this.launchId}).catch(()=>{});
      this.guideLobby=!this.data.lastCompleted&&!this.data.history?.length&&!pref('tea.hallGuide.'+this.data.profile.number);
    }catch(e){this.stage='retry';this.notice=(e as Error).message;}
    finally{this.signing=false;this.draw();}
  }
  private async nextHallPopup(){
    this.queueBusy=true;
    try{const id=this.pendingPopups[0].id;
      const result=await request('/hall/present',{launch:this.launchId,id});
      if(result.shown){this.pendingPopups.shift();this.nextPopup=result.popup;}
      else this.pendingPopups=await request('/hall/queue',{launch:this.launchId});
    }catch{this.scheduleOnce(()=>{this.queueBusy=false;this.draw();},2);return;}
    this.queueBusy=false;this.draw();
  }
  private async refreshBadge(){
    if(this.stage!=='ready'||this.sentAway||this.transportDown||this.busy||this.modal||this.inboxOpen||!this.data||this.data.waiting||this.data.table?.phase&&this.data.table.phase!=='done')return;
    const previous=this.data;
    try{
      if(this.tab==='积分'){
        const current=await snapshot();
        if(previous===this.data&&!this.busy&&!this.modal&&this.tab==='积分'&&JSON.stringify([current.fortune,current.goods,current.coins,current.points])!==JSON.stringify([previous.fortune,previous.goods,previous.coins,previous.points])){this.data=current;this.draw();}
        return;
      }
      const summary=await request('/hall/unread',{});
      if(previous!==this.data||this.modal||this.busy||!this.isValid)return;
      if(summary.unread!==previous.mailbox?.unread||summary.total!==previous.mailbox?.total||summary.ready!==previous.mailbox?.ready){this.data={...previous,mailbox:summary};this.draw();}
    }catch{/* Opening the inbox also refreshes the badge. */}
  }
  private async fetchLetters(block:number){
    const seq=++this.mailEpoch;this.mailBusy=true;this.notice='';this.draw();
    try{
      const box=await request('/hall/letters',{page:block});if(seq!==this.mailEpoch)return;
      this.mailBlock=block;this.mailRows=box.mail;this.data.mailbox=box.mailbox;
      if(!block)this.data.mail=box.mail;this.listOffset=0;
    }catch(e){if(seq===this.mailEpoch)this.notice=(e as Error).message;}
    finally{if(seq===this.mailEpoch){this.mailBusy=false;this.draw();}}
  }
  private leaveLetter(close:boolean){
    this.mailEpoch++;this.mailBusy=false;this.letter=undefined;this.mailFlight=undefined;this.notice='';
    this.inboxOpen=!close;this.draw();
  }
  private async readLetter(letter:Letter){
    const seq=++this.mailEpoch;this.mailFlight=undefined;this.letter=letter;this.detailOffset=0;this.notice='';
    this.mailBusy=!letter.read;this.draw();if(letter.read)return;
    try{await request('/hall/mail',{mail:letter.id,mode:'read'});if(seq!==this.mailEpoch)return;
      if(!letter.read&&!letter.expired)this.data.mailbox.unread=Math.max(0,this.data.mailbox.unread-1);
      letter.read=true;const cached=this.data.mail?.find((m:Letter)=>m.id===letter.id);if(cached)cached.read=true;
    }catch(e){if(seq===this.mailEpoch)this.notice=(e as Error).message;}
    if(seq===this.mailEpoch){this.mailBusy=false;this.draw();}
  }
  private async collectLetters(mode:'all'|'one',starts:{type:string;start:Vec3}[]){
    if(this.mailBusy)return;
    const seq=++this.mailEpoch,id=this.letter?.id??'';this.mailBusy=true;this.notice='';this.draw();
    try{
      const receipt=await request('/hall/mail',{mail:id,mode});
      const next=await snapshot();
      Object.assign(this.data,{coins:next.coins,points:next.points,bag:next.bag,shorttickets:next.shorttickets,teamtickets:next.teamtickets,mail:next.mail,mailbox:next.mailbox,expiringPoints:next.expiringPoints});
      if(seq!==this.mailEpoch)return;
      const rows=this.mailBlock?(await request('/hall/letters',{page:this.mailBlock})).mail:next.mail;
      if(seq!==this.mailEpoch)return;this.mailRows=rows;
      if(this.letter)this.letter=this.mailRows.find(row=>row.id===id)??{...this.letter,claimed:true};
      this.mailFlight={starts,awards:receipt.awarded||[],sequence:seq};
    }catch(e){if(seq===this.mailEpoch)this.notice=(e as Error).message;}
    finally{if(seq===this.mailEpoch)this.mailBusy=false;this.draw();}
  }
  private drawInbox(){
    const u=this.ui,summary=this.data.mailbox,selected=this.letter;
    const entering=!u.layers.get('收件箱页面'),oldDetail=!!u.layers.get('来信正文');
    const layer=selected?'来信正文':'收件箱页面';
    const n=u.section(layer,[this.w,this.h,this.top,this.bottom,this.mailRows,selected,this.mailBlock,summary,this.data.coins,this.data.points,this.mailBusy,this.notice],()=>{
      inboxView(u,{letters:this.mailRows,selected,block:this.mailBlock,total:summary.total,ready:summary.ready,busy:this.mailBusy,notice:this.notice,
        offset:selected?this.detailOffset:this.listOffset,saveOffset:v=>{if(selected)this.detailOffset=v;else this.listOffset=v;},
        close:()=>this.leaveLetter(true),back:()=>this.leaveLetter(false),read:m=>void this.readLetter(m),turn:block=>void this.fetchLetters(block),
        claim:(mode,starts)=>void this.collectLetters(mode,starts)},this.w,this.h,this.top,this.bottom,this.data);
    });
    if(selected?!oldDetail:entering)reveal(n,selected?14:oldDetail?-12:18);
    const flight=this.mailFlight;if(flight)u.section('来信到账',[flight.sequence],()=>flyAttachments(u,flight.awards,flight.starts,this.w,this.top,this.h));
  }
  async poll(){
    const table=this.data?.table;
    const liveAppearance=(!this.home&&!!table?.board&&table.phase==='done')||this.tab==='积分'&&(!table||this.home);
    if(this.stage!=='ready' || this.transportDown || this.joining || this.cancelling || this.busy || this.polling || this.sentAway || !this.data || (!this.checkingQueue && !this.data.invite && !this.data.waiting && (!table || table.phase==='done') && !liveAppearance)) return;
    const serial=this.response,resume=this.resumeNeeded;
    this.resumeNeeded=false;this.polling=true;
    try{
      const value=await snapshot(resume?undefined:this.data.table);
      if(this.sentAway||this.transportDown||this.busy||serial!==this.response){if(resume)this.resumeNeeded=true;return;}
      if(resume){this.recovering=false;this.resetHand(true);this.skipPastEvents(value.table);}
      const before=this.data.table,next=value.table;
      if(next?.id!==before?.id||(value.trusted&&!this.data.trusted))this.resetHand(true);
      else if(before&&next?.events?.some((e:any)=>e.seq>before.version&&e.seat===before.seat&&e.source==='timeout'))this.resetHand(true);
      if(this.pollError&&this.notice===this.pollError)this.notice='';
      this.pollError='';
      if(value.table?.id&&value.table.id!==this.data.table?.id)this.home=false;
      this.data=value;this.checkingQueue=false;this.draw();
    }catch(e){
      if(this.data.table&&this.data.table.phase!=='done'){this.resetHand(true);this.resumeNeeded=true;this.recovering=true;}
      if(!this.busy&&!this.sentAway&&serial===this.response){this.pollError=(e as Error).message;this.notice=this.pollError;this.draw();}
    }finally{
      this.polling=false;
      if(!this.busy&&!this.sentAway&&this.data?.table&&this.data.table.phase!=='done'&&serial===this.response)
        this.scheduleOnce(()=>this.poll(),this.pollError?1:.05);
    }
  }
  async run(cmd:any,key?:string){
    if(this.busy)return;this.busy=true;this.response++;this.notice='';
    if(['leave','signin','makeup','buy','coupon','shortticket','teamticket'].includes(cmd.kind))this.draw();
    try{
      const previousRoom=this.data?.table?.id;this.data=await act(cmd,key);
      if(cmd.kind==='leave'){this.observing=false;this.recovering=false;this.resumeNeeded=false;}
      if(cmd.kind==='move'||cmd.kind==='leave'||this.data.table?.id!==previousRoom){
        this.resetHand(this.data.table?.id!==previousRoom);
      }
      if(this.data.trusted)this.resetHand(true);
      if(cmd.kind==='profile'){
        this.region=this.data.profile.region;pref('leyou.region',this.region);
        this.modal='';const next=this.afterProfile;this.afterProfile=undefined;
        if(next)this.scheduleOnce(next,0);
        return;
      }
      if(cmd.kind==='adStart'){
        const seq=this.adSeq;
        if(this.modal==='ad'&&cmd.view===this.adView)this.scheduleOnce(()=>{
          if(seq===this.adSeq&&this.modal==='ad'){this.adDone=true;this.draw();}
        },this.data.economy?.mockSeconds??3);
        return;
      }
      if(cmd.kind==='fortune'){this.notice='今日签礼已到账';this.home=true;return;}
      if(cmd.kind==='claimMail'){this.open('mail');return;}
      if(cmd.kind==='practice'||cmd.kind==='regional'||cmd.kind==='match'){this.handPage=0;this.desc=false;if(this.observing&&this.data.table)this.data=await act({kind:'trustee',room:this.data.table.id,enabled:true});}
      if(cmd.kind==='signin'||cmd.kind==='makeup'){
        this.modal='signin';this.item='';this.celebrate=cmd.kind==='signin';this.notice=cmd.kind==='makeup'?'已补签':'';
      }else if(['buy','exchange','adFree'].includes(cmd.kind)&&['purchase','exchange'].includes(this.modal)){
        this.home=true;this.tab='积分';this.modal='';this.notice='已兑换，权益已到账';
      }
      else if(cmd.kind==='equip'){this.notice=cmd.wear?'已装备':'已卸下';this.modal='';}
      else if(cmd.kind==='audio'){this.audio.set(this.data.music,this.data.sound,this.data.voice??this.data.sound);}
      else {this.home=['ad','adPass','adSkip','coupon','signin','shortticket','teamticket','leave','gift','host','join','dismiss'].includes(cmd.kind);this.modal='';}


    }catch(e){this.localFlight=-1;this.notice=(e as Error).message;
      if(cmd.kind==='phrase'&&key)this.speech.clearSeat(this.data.table?.seat,key);
      if(cmd.kind==='move'&&this.notice==='网络开小差了，点击重试'){
        this.resetHand(true);this.resumeNeeded=true;this.recovering=true;this.pollError=this.notice;
      }
      if(cmd.kind==='adStart'&&this.modal==='ad')this.modal='gap';if(this.notice==='请先补给')this.modal='gap';if(this.notice==='请先完成实名认证')this.modal='identity';if(this.notice==='请先选择所在地区')this.open('profile');}
    finally{this.busy=false;this.draw();this.animatedSwitch='';}
  }
  draw(){
    if(!this.ui)return;
    const size=view.getVisibleSize();if(!(size.width>0&&size.height>0))return;
    applyMaterials(this.data?.materials);
    this.ui.layers.begin();this.w=size.width;this.h=size.height;
    this.ui.root.setPosition(-this.w/2,this.h/2);this.effectsRoot.setPosition(-this.w/2,this.h/2);
    const u=this.ui,h=this.h,w=this.w;
    const factor=w/this.windowWidth;
    this.top=Math.max(12,this.insetTop*factor+5);
    this.safeBottom=Math.max(8,this.insetBottom*factor);
    const assetView=this.stage==='ready';
    this.bottom=this.safeBottom+(assetView?26:0);
    this.ui.disabled=this.busy;
    if(this.stage!=='ready'){
      u.section('登录',[w,h,this.stage,this.agreed,this.notice,this.progress],()=>{u.timber(w,h);gate(u,w,h,this.bottom,this.stage,this.agreed,this.notice,this.progress,
        ()=>{this.agreed=!this.agreed;this.draw();},()=>this.load(),v=>{this.stage=v;this.draw();},
        ()=>this.assetsReady?this.load():this.prepare());});u.layers.end();return;
    }
    const queuing=this.joining||this.cancelling||this.data.waiting||this.checkingQueue;
    const t=this.home||queuing?null:this.data?.table;
    if(t&&t.phase!=='done')this.top=Math.max(this.top,this.statusTop*factor+28);
    if(!t&&!this.data.invite&&!queuing&&!this.modal&&!this.inboxOpen&&this.tab!=='积分'){
      if(this.nextPopup){this.modal=this.nextPopup.id==='signin'?'signin':'promotion';}
      else if(this.pendingPopups.length&&!this.queueBusy)void this.nextHallPopup();
    }
    if(t && t.phase!=='done' && !this.modal && !pref('tea.rules.'+(t.variant||'斗地主'))){
      this.chosen=t.variant||'斗地主';this.modal='rules';pref('tea.rules.'+this.chosen,'1');
    }
    this.audio.region=this.region;this.audio.scene(t,this.modal);
    if(t?.transfers?.length&&!this.stamp.startsWith(t.id))this.audio.cue('tribute');
    const key=t?t.id+':'+t.phase:'';
    if(key && key!==this.stamp){
      if(t.phase==='done'){const win=t.variant?t.won:(t.winner===t.landlord)===(t.seat===t.landlord);if(this.lastSettled!==t.id)this.audio.cue(win?'win':'lose');this.lastSettled=t.id;}
      else if(!t.board&&!this.stamp.startsWith(t.id))this.audio.cue(['血战到底','推倒胡'].includes(t.variant)?'wash':['保皇','够级'].includes(t.variant)?'deal-long':'deal');
    }
    this.stamp=key;
    this.speech.enter(t?.id||'');
    if(t?.phrase&&t.phase!=='done'&&!this.recovering){
      for(const phrase of t.phrase.recent||[t.phrase])this.hearPhrase(t,phrase,phrase.at+(t.clockOffset||0));
    }
    if(this.modal==='recharge' && this.lastModal!=='recharge')this.audio.cue('ribbon');
    this.lastModal=this.modal;
    this.previousCoins=this.lastBalance;this.previousPoints=this.oldPoints;
    if(this.lastBalance!==undefined&&(this.data.coins>this.lastBalance||this.data.points>(this.oldPoints??0))&&t?.phase!=='done')this.audio.cue('credit');
    this.lastBalance=this.data.coins;this.oldPoints=this.data.points;
    const personal=personalPages.includes(this.modal);
    if(!personal&&(!this.inboxOpen||t||queuing))u.section('茶馆背景',[w,h,!!t,!!t?.board,!!t?.melds],()=>{if(t?.board){u.cover('pavilion',0,0,w,h);u.box('棋室竹影',0,0,w,h,'#21392FBD','',0);}else if(t)u.icon(tableCloth(!!t.melds),0,0,w,h);else u.cover('hall-room',0,0,w,h);});
    if(personal){
      const entering=this.drawnModal!==this.modal;
      u.section('个人中心页面',[this.modal,w,h,this.top,this.bottom,this.formRev,this.notice,this.data.equipped,this.data.music,this.data.sound,this.data.voice,this.audio.voiceLocale,this.recordPage,this.records,this.recordsBusy,this.busy],()=>personalPage(this,entering));
    }else if(queuing){
      u.section('寻觅茶友',[w,h,this.top,this.bottom,this.chosen,this.cancelWanted,this.cancelling,this.notice],()=>matchingView(u,w,h,this.top,this.bottom,this.chosen,this.cancelWanted||this.cancelling,()=>this.cancelMatch(),this.notice));
    }else if(t&&!this.data.invite)this.table();
    else if(this.inboxOpen)this.drawInbox();
    else {
      const base=u.section('大厅主体',[w,h,this.top,this.bottom,this.tab,this.region,this.chosen,this.tier,this.shopPage,this.page,this.busy,this.data,this.notice],()=>this.pageBody());
      if(!this.data.invite)u.section('大厅导航',[w,h,this.bottom,this.tab],()=>nav(this));
      if(this.lastTab&&this.lastTab!==this.tab)reveal(base,12);
      this.lastTab=this.tab;
      const target=base.getChildByName('斗地主');
      if(this.guideLobby&&this.tab==='首页'&&!this.modal&&target){
        u.section('大厅引导',[w,h,target.position.y],()=>hallGuide(u,w,h,target,()=>this.pickGame('斗地主')));
      }
    }
    if(t&&t.phase!=='done'&&!this.modal&&!this.recovering)this.marquee.draw(u,this.data.fortune,Math.min(w,(this.capsuleLeft||this.windowWidth)*factor),this.statusTop*factor+3);
    const paperPage=personal||(!queuing&&!t&&!this.data.invite&&(this.inboxOpen||this.tab==='积分'));
    if(!paperPage)u.section('页脚底纹',[w,h,this.bottom],()=>u.footerShade(0,w,h,this.bottom,198));
    if(this.modal&&!personal){
      const switched=this.drawnModal!==this.modal;
      u.section('弹窗',[w,h,this.top,this.bottom,this.modal,this.chosen,this.shopPage,this.page,this.item,this.notice,this.adDone,this.riverSeat,this.selected,this.data.coins,this.data.points,this.data.bag,this.nextPopup?.id,this.busy,this.data.trusted,this.data.signin,this.data.expiringPoints,this.data.music,this.data.sound,this.data.voice,this.audio.voiceLocale,this.policySeat,this.formRev,this.data.mail,this.modal==='river'?t?.version:0],()=>this.dialog(switched));
      if(switched)this.effects.clear();
    }
    this.drawnModal=this.modal;
    this.effectsRoot.active=!this.modal;
    if(!this.readyShown){
      this.readyShown=true;
      const cover=u.image('veil',0,0,w,h),sp=cover.getComponent(Sprite)!;
      cover.setParent(this.effectsRoot,true);sp.color=new Color(249,243,229,255);
      tween(sp).to(.26,{color:new Color(249,243,229,0)},{easing:'sineOut'}).call(()=>cover.destroy()).start();
    }
    const reconnecting=t&&t.phase!=='done'&&this.recovering;
    if(reconnecting)u.section('正在重连',[w,h],()=>reconnectCover(u,w,h));
    const drawerPaper=paperDrawers.includes(this.modal);
    const sideMenu=this.data.table&&isTableDrawer(this.modal);
    const footerWidth=sideMenu?tableDrawerWidth(w):w;
    const dimmed=reconnecting||(!drawerPaper&&this.modal&&!personal);
    const footerInk=(paperPage||drawerPaper)&&!sideMenu?(dimmed?'#292820':'#615E54'):'#E3E0D6';
    u.section('资产声明',[w,h,this.bottom,footerWidth,footerInk],()=>{
      u.label(disclaimer,w-footerWidth+3,h-this.bottom+3,footerWidth-6,20,12,footerInk);
    });
    u.layers.end();this.sorting=false;
  }
  pageBody(){
    const u=this.ui,h=this.h,w=this.w;
    if(this.data.invite){
      const f=this.data.invite;u.label('好友约局 · '+f.variant,12,h*.23,w-24,58,26);u.label('房间号 '+f.code,12,h*.33,w-24,52,25);u.label('已入座 '+f.count+' 人',12,h*.41,w-24,44,18);
      u.button('邀请微信好友',24,h*.53,w-48,52,()=>wx.shareAppMessage({title:'来乐悠棋牌室打'+f.variant,query:'invite='+f.code}));
      u.button(f.owner?(f.voucher?'解散并退还好友房券':'解散并返还 120 积分'):'离开房间',24,h*.53+65,w-48,48,()=>this.run({kind:'dismiss'}),card,ink);return;
    }
    if(this.data.table && !this.home){this.table();return;}
    if(this.tab==='积分'){shopScreen(this);return;}
    const games=this.tab==='扑克'?['斗地主','跑得快','够级','保皇']:this.tab==='麻将'?['血战到底','推倒胡']:this.tab==='棋类'?boardNames:[this.recommended==='麻将'?(this.region==='广东'?'推倒胡':'血战到底'):'斗地主'].concat(picks[this.region]||picks.全国).filter((v,i,a)=>a.indexOf(v)===i).slice(0,3);
    if(!games.includes(this.chosen)&&['首页','扑克','麻将','棋类'].includes(this.tab))this.chosen=games[0];
    hall(this,games);
  }
  enter(useTicket=false,quick=false){if(!this.configured(()=>this.enter(useTicket,quick)))return;const tier=(['斗地主','跑得快'].includes(this.chosen)||boardNames.includes(this.chosen))?this.tier:0;
    if(!this.data.profile.verified&&(tier>0||!this.data.profile.localPreview)){this.open('identity');return;}
    if(this.data.coins<(this.data.tiers?.[tier]?.minimum??this.data.base)){this.modal='gap';this.draw();return;}
    this.queueMatch(this.chosen==='斗地主'?{kind:'match',useTicket,tier}:{kind:'regional',variant:this.chosen,practice:false,useTicket,tier});}
  private async queueMatch(cmd:any){
    if(this.joining||this.cancelling||this.busy||this.data.waiting)return;
    void this.audio.prewarm(this.chosen);this.audio.cue('vo-tea');
    this.joining=true;this.cancelWanted=false;this.checkingQueue=false;this.notice='';this.modal='';this.response++;this.draw();
    try{
      this.data=await act(cmd);this.home=!this.data.table||this.data.table.phase==='done';
      this.handPage=0;this.desc=false;this.selected=[];this.openStack='';
    }catch(e){
      this.notice=(e as Error).message;
      this.checkingQueue=this.notice.includes('网络');
      if(this.notice==='请先补给')this.modal='gap';
      if(this.notice==='请先完成实名认证')this.modal='identity';
    }finally{
      this.joining=false;
      if(this.cancelWanted&&(this.data.waiting||this.checkingQueue))await this.cancelMatch();
      else{this.cancelWanted=false;this.draw();}
    }
  }
  private async cancelMatch(){
    this.cancelWanted=true;
    if(this.joining){this.draw();return;}
    if(this.cancelling)return;
    this.cancelling=true;this.response++;this.draw();
    try{
      this.data=await act({kind:'cancel'});this.checkingQueue=false;this.notice='';
      this.home=!this.data.table||this.data.table.phase==='done';
    }catch(e){this.notice=(e as Error).message;this.checkingQueue=true;}
    finally{this.cancelling=false;this.cancelWanted=false;this.draw();}
  }
  practice(){if(!this.configured(()=>this.practice()))return;if(!this.data.profile.verified&&!this.data.profile.localPreview){this.open('identity');return;}void this.audio.prewarm(this.chosen);this.run(this.chosen==='斗地主'?{kind:'practice'}:{kind:'regional',variant:this.chosen,practice:true});}
  dismiss(){
    if(this.closing)return;
    if(personalPages.includes(this.modal)){
      if(this.modal==='profile'){this.afterProfile=undefined;this.draft=undefined;}
      this.historyEpoch++;this.modal='';this.notice='';this.offset=0;this.draw();return;
    }
    this.closing=true;this.adSeq++;
    const modal=this.modal;if(modal==='promotion'||modal==='signin')this.nextPopup=null;
    const finish=()=>{this.closing=false;if(this.modal===modal){this.modal='';this.notice='';}this.draw();};
    if(!this.sheet?.isValid){finish();return;}
    if(this.mask?.isValid)tween(this.mask).to(.15,{color:washTint(0)},{easing:'sineOut'}).start();
    const opacity=this.sheet.getComponent(UIOpacity);if(opacity){Tween.stopAllByTarget(opacity);tween(opacity).to(.15,{opacity:0},{easing:'sineOut'}).start();}
    Tween.stopAllByTarget(this.sheet);
    if(isTableDrawer(modal))tween(this.sheet).by(.15,{position:new Vec3(38,0,0)},{easing:'sineIn'}).start();
    else if(paperDrawers.includes(modal))tween(this.sheet).by(.15,{position:new Vec3(0,-60,0)},{easing:'sineIn'}).start();
    else tween(this.sheet).to(.15,{scale:new Vec3(.8,.8,1)},{easing:'sineOut'}).start();
    this.scheduleOnce(finish,.16);
  }
  dialog(entering:boolean){
    if(this.modal==='tier'){const {sheet,mask}=tierSheet(this,entering);this.sheet=sheet;this.mask=mask;return;}
    if(['signin','purchase','recharge'].includes(this.modal)){
      const layer=this.modal==='signin'?signDrawer(this,entering,this.celebrate):this.modal==='recharge'?firstTeaGift(this,entering):purchaseSheet(this,entering);
      this.sheet=layer.sheet;this.mask=layer.mask;this.celebrate=false;return;
    }
    if(this.data.table&&isTableDrawer(this.modal)){
      const drawer=tableDrawer(this,this.riverSeat,n=>{this.riverSeat=n;this.page=0;this.draw();},entering);
      this.sheet=drawer.sheet;this.mask=drawer.mask;return;
    }
    const u=this.ui,w=this.w,h=this.h;
    if(this.modal==='promotion'&&this.nextPopup){
      const p=this.nextPopup,builtInGift=p.id==='first'&&!p.poster,aspect=builtInGift?1.6:(p.cover_aspect||1.55);
      const artH=Math.min(Math.max(60,h-this.top-this.bottom-146),(w-50)/aspect);
      const artW=Math.min(w-50,artH*aspect),width=Math.min(w-24,Math.max(223,artW+22)),height=artH+126;
      const x=(w-width)/2,y=this.top+(h-this.top-this.bottom-height)/2;
      this.mask=u.dim(w,h);const first=u.root.children.length;
      u.panel(x,y,width,height);u.left(p.id==='first'&&p.name==='首充引导弹窗'?'首充茶礼':p.name,x+20,y+11,width-78,40,22);u.close(x+width-50,y+6,()=>this.dismiss());
      const ax=(w-artW)/2,ay=y+54;
      if(p.poster)u.poster(p.id,p.cover_version||1,p.mime,ax,ay,artW,artH);
      else if(builtInGift)u.icon('gift-case',ax,ay,artW,artH);
      else u.cover('tile-land',ax,ay,artW,artH);
      u.button(p.target==='shop'?'逛积分商城':'查看首充茶礼',x+16,y+height-58,width-32,44,()=>{this.nextPopup=null;this.open(p.target);});
      this.sheet=groupAt(u.root,u.root.children.slice(first),w/2,y+height/2);if(entering){this.mask.color=washTint(0);tween(this.mask).to(.2,{color:washTint()},{easing:'sineOut'}).start();popup(this.sheet,false);}return;
    }
    const left=26,regular=this.modal==='profile'?458:this.modal==='region'?392:this.modal==='shop'?444:this.modal==='river'?462:342;
    const drawer=paperDrawers.includes(this.modal),height=Math.min(this.modal==='rules'?246:regular,h-this.top-this.bottom-12);
    const sheetY=drawer?h-this.bottom-height:this.top+(h-this.bottom-this.top-height)/2;
    const y=sheetY+68;
    const back=()=>this.dismiss();
    this.mask=u.dim(w,h,['rules','phrases'].includes(this.modal)?back:undefined);
    if(entering){this.mask.color=washTint(0);tween(this.mask).to(this.modal==='rest'?.75:.2,{color:washTint()},{easing:'sineOut'}).start();}
    const first=u.root.children.length;
    if(this.modal==='phrases'){
      const x=20,width=w-2*x,lines=teaPhrases(this.data.table.variant||'斗地主',this.region);
      const rowHeight=Math.min(61,Math.floor((height-65)/lines.length));
      const scrollHeight=54+rowHeight*lines.length;
      const sy=h-this.bottom-scrollHeight-5;u.drawerPanel(sy-4,w,h);
      const wash=u.box('水墨语笺',x,sy,width,scrollHeight,'#294D42F5','#B8AD81',14,true);
      for(const dy of [-2,scrollHeight-5]){
        u.box('卷轴',x-3,sy+dy,width+6,8,'#805C3A','#BF9B61',4);
        u.box('轴头',x-7,sy+dy-1,8,10,'#BC9861','',3);
        u.box('轴头',x+width-1,sy+dy-1,8,10,'#BC9861','',3);
      }
      wash.on(Node.EventType.TOUCH_END,(event:any)=>{event.propagationStopped=true;});
      u.left('牌桌快捷语',x+21,sy+8,width-95,38,22,'#FFF2D2');
      const close=u.hit('关闭快捷语',x+width-54,sy+1,50,48,back);
      u.label('×',x+width-51,sy+5,42,38,22,'#EADEC3').setParent(close,true);
      lines.forEach((line,i)=>{
        const yy=sy+49+i*rowHeight;
        const n=u.hit(line.text,x+9,yy,width-18,rowHeight,()=>this.sayPhrase(line.cue));
        u.label(line.icon,x+17,yy+1,32,rowHeight-3,21,'#F4DBA4').setParent(n,true);
        u.left(line.text,x+58,yy+1,width-82,rowHeight-3,19,'#FAF2DF').setParent(n,true);
        if(i<lines.length-1)u.box('墨线',x+58,yy+rowHeight-1,width-85,1,'#C2BDA344','',0).setParent(n,true);
      });
      this.sheet=groupAt(u.root,u.root.children.slice(first),w/2,sy+scrollHeight/2);
      if(entering)slideSheet(this.sheet);
      return;
    }
    const sheet=drawer?u.drawerPanel(sheetY,w,h):u.panel(12,sheetY,w-24,height);
    sheet.on(Node.EventType.TOUCH_END,(e:any)=>{e.propagationStopped=true;});
    u.box('笺头',left,sheetY+21,20,3,'#AA8454','',1);
    const titles:Record<string,string>={exchange:'元宝兑换积分',promotion:this.nextPopup?.name||'茶馆活动',profile:'个人资料',identity:'实名认证',gameEntry:this.chosen,tier:'选择场次',ticket:'选择入场方式',rules:this.chosen+' · 规则速览',friend:'好友约局',join:'加入好友房',ad:'看视频补元宝',history:'最近战绩',gap:'补给后继续',region:'选择地区',exit:'离开团队牌桌',shop:'积分商城',recharge:'首充茶礼',settings:'声音设置',rest:'歇一盏茶',phrases:'牌桌快捷语',beginner:'回初级场',signin:'签到福利',purchase:'确认兑换'};
    u.left(titles[this.modal]||'',left,sheetY+25,w-104,37,23);
    if(this.modal!=='rest')u.close(w-65,sheetY+11,back);
    const btn=(s:string,i:number,fn:()=>void,secondary=false)=>u.button(s,left+12,y+i*52,w-2*left-24,46,fn,secondary?paper:green,secondary?ink:'#FFFFFF',secondary?'#BEAF90':'');

    if(this.modal==='identity'){
      u.label('请在平台完成实名认证后，回来重新核验。',left,y,w-2*left,60,17);
      btn('重新核验',2,async()=>{try{this.data=await snapshot();if(this.data.profile.verified)back();else{this.notice='尚未取得平台实名结果';this.draw();}}catch{this.notice='网络开小差了，点击重试';this.draw();}},true);
    }
    if(this.modal==='ticket'){btn('使用普通场次券',0,()=>this.enter(true));btn('常规入场',1,()=>this.enter(false),true);}
    if(this.modal==='friend'){
      if(['够级','保皇','推倒胡','血战到底'].includes(this.chosen))btn('创建'+this.chosen+'好友房 · '+(this.data.bag?.invite?'使用好友房券':'120 积分'),0,()=>this.run({kind:'host',variant:this.chosen}));
      btn('输入房间号加入',1,()=>wx.showModal({title:'加入好友房',editable:true,placeholderText:'房间号，私密茶席在后面加空格和密码',success:(r:any)=>{if(r.confirm){const [code,password]=r.content.trim().split(/\s+/);this.run({kind:'join',code,password});}}}));
      if(['够级','保皇','推倒胡','血战到底'].includes(this.chosen))btn('自定义茶席 · 2 元宝',2,()=>wx.showActionSheet({itemList:['每手 15 秒','每手 20 秒','每手 30 秒'],success:(s:any)=>wx.showModal({title:'设置茶席密码',editable:true,placeholderText:'请输入 4 至 32 位密码',confirmText:'支付2元宝',success:(r:any)=>{if(r.confirm)this.run({kind:'host',variant:this.chosen,premium:true,password:r.content.trim(),rules:{turnSeconds:[15,20,30][s.tapIndex]}});}})}));
    }
    if(this.modal==='join')btn('加入房间 '+this.inviteCode,0,()=>this.run({kind:'join',code:this.inviteCode}));
    if(this.modal==='rules'){

      (cardRules[this.chosen]||boardRules[this.chosen]||[]).forEach((line,i)=>u.label(line,12,y+i*48,w-24,44,17));
    }
    if(this.modal==='region')regions.forEach((r,i)=>btn(r,i,()=>{this.chosen=picks[r][0];const p=this.data.profile;this.run({kind:'profile',name:p.name,avatar:p.avatar,gender:p.gender,region:r});},true));
    if(this.modal==='gap'){
      const labels=[this.data.perks?.adFreeRemaining>0?'免广告\n领补给':this.data.bag?.['ad-pass']?'用免广告券\n领补给':'看视频\n补元宝','用积分\n换场次券','回初级场\n或 AI 练习'],width=(w-2*left-12)/3;
      if(entering)void request('/hall/event',{kind:'gap',key:Date.now().toString(36)+Math.random().toString(36).slice(2)}).catch(()=>{});
      labels.forEach((label,i)=>u.button(label,left+i*(width+6),y+35,width,84,()=>{
        void request('/hall/event',{kind:['gap-ad','gap-shop','gap-practice'][i],key:Date.now().toString(36)+Math.random().toString(36).slice(2)}).catch(()=>{});
        if(i===0){if(this.data.perks?.adFreeRemaining>0){void this.run({kind:'adSkip'});return;}if(this.data.bag?.['ad-pass']){void this.run({kind:'adPass'});return;}
          if(!this.data.economy.adEnabled){wx.showToast({title:'视频补给暂未开放',icon:'none'});return;}
          this.modal='ad';this.adDone=false;this.adSeq++;
          let device=pref('tea.install');
          if(!device){device=Date.now().toString(36)+Math.random().toString(36).slice(2);pref('tea.install',device);}
          this.adView=Date.now().toString(36)+Math.random().toString(36).slice(2);
          void this.run({kind:'adStart',device,view:this.adView});
        }
        else if(i===1){this.shopPage='功能权益';this.open('shop');return;}else this.modal='beginner';this.draw();
      },'#DAE8DB',ink,'#99B49E',18));
      u.left('本场本金不足，选一种方式继续',left,y-8,w-2*left,38,16);
      u.button('充值',w-left-72,sheetY+height-65,72,44,()=>this.open('recharge'),card,'#696B65','#A6A69C',15);
    }
    if(this.modal==='vipSupport'){
      u.label('专属客服',left,y,w-2*left,48,22,green);btn('留言给专属客服',1,()=>wx.showModal({title:'专属客服留言',editable:true,placeholderText:'回复将发送到您的茶馆收件箱',success:async(r:any)=>{if(!r.confirm||!r.content?.trim())return;
        try{await request('/hall/support',{key:Date.now().toString(36)+Math.random().toString(36).slice(2),body:r.content.trim()});this.notice='留言已送达，请留意茶馆来信';}catch(e){this.notice=(e as Error).message;}this.draw();}}));
    }
    if(this.modal==='rest'){
      u.image('terrace',left,y,w-2*left,65);
      const chime=u.label('♧',w-left-39,y+7,32,42,25,green);
      tween(chime).repeatForever(tween().to(2.1,{angle:4},{easing:'sineInOut'}).to(2.1,{angle:-4},{easing:'sineInOut'})).start();
      u.label('已在线两小时，休息一下眼睛。',left,y+67,w-2*left,34,16);
      btn('挂机观战',2,()=>{if(this.data.table&&this.data.table.phase!=='done'){this.observing=true;this.run({kind:'trustee',room:this.data.table.id,enabled:true});}else{this.observing=true;this.modal='';this.practice();}});
      btn('退出',3,()=>{const exit=wx.exitMiniProgram||wx.exitGame;if(exit)exit.call(wx,{});else{this.stage='login';back();}},true);
    }
    if(this.modal==='ad'){if(this.adDone)btn('领取 300 元宝',0,()=>this.run({kind:'ad',view:this.adView}));else {u.image('terrace',left,y+6,w-2*left,99);u.label('▷　补给视频体验',left,y+114,w-2*left,42,18);}}
    if(this.modal==='exchange'){
      u.label('1 元宝 = 100 积分',left,y,w-left*2,48,22,green);
      const cost=this.data.economy?.exchangeMinimum||1;u.label('确认扣除 '+cost+' 元宝并获得 '+(cost*100)+' 积分？',left,y+52,w-left*2,48,16);
      btn(this.data.coins>=cost?'确认兑换':'元宝不足',2,()=>{if(this.data.coins>=cost)this.run({kind:'exchange',coins:cost});});
    }
    if(this.modal==='beginner'){btn('AI 练习 · 0 元宝可进',0,()=>this.practice());btn('真人场 · 底注 '+this.data.base,1,()=>{this.tier=0;this.enter();});}
    if(this.notice)u.label(this.notice,left,sheetY+height-55,w-2*left,45,15);
    this.sheet=groupAt(u.root,u.root.children.slice(first),w/2,sheetY+height/2);
    if(entering){if(drawer)slideSheet(this.sheet);else popup(this.sheet,this.modal==='rest');}

  }
  private boardView=new BoardTable();
  table(){if(this.data.table?.board)this.boardView.draw(this,this.recovering);else teaTable(this);}
  seatEntryRoom='';
  seatPositions=new Map<number,{x:number;y:number;size:number}>();
  hintKey='';hintIndex=0;
  private eventRoom='';
  private eventSeq=0;
  private deskSpace=64;
  private offlineSeats=new Set<number>();
  private toastSeq=0;
  private toast(text:string){
    this.notice=text;this.draw();const seq=++this.toastSeq;
    this.scheduleOnce(()=>{if(this.toastSeq===seq&&this.notice===text){this.notice='';this.draw();}},1.6);
  }
  sortSound(){this.sorting=true;this.audio.cue('sort');}
  tableEvents(t:any,handY:number,center:number,net=0,available=64){
    this.deskSpace=available;
    this.handCenterY=handY;this.deskCenterY=center;
    if(this.recovering)return;
    const roomChanged=this.visualRoom!==t.id,ended=t.phase==='done',version=t.playedVersion||0;
    if(!this.modal){
      if(ended&&this.visualMove!==-1){
        const won=t.variant?t.won:(t.winner===t.landlord)===(t.seat===t.landlord);
        if(won){this.effects.seal('胜',this.w*.73,center);if(net>0)this.effects.award(this.w*.64,center+20,this.w*.55,handY);}
      }else if(roomChanged&&!ended){
        this.effects.deal(this.w,center,handY,!!t.melds,this.data.equipped?.back);
        const cards=this.ui.layers.get('手牌')?.children||[];
        cards.forEach((node,i)=>{
          const a=node.getComponent(UIOpacity)||node.addComponent(UIOpacity);Tween.stopAllByTarget(a);a.opacity=0;
          tween(a).delay(.095+Math.min(i,15)*.009).to(.085,{opacity:255},{easing:'sineOut'}).start();
        });
      }
      else if(!ended&&!Array.isArray(t.events)&&version>this.visualMove){
        const local=t.lastSeat===t.seat, predicted=local&&this.localFlight===version;
        const sig=t.specialVersion>this.visualMove?({drum:'炸',burn:'烧',guard:'保'} as Record<string,string>)[t.special]||'':'';
        if(!predicted){
          const relative=(t.lastSeat-t.seat+t.counts.length)%t.counts.length;
          const sourceX=local?this.w*.48:relative<=(t.counts.length-1)/2?this.w*.16:this.w*.84;
          this.effects.play(this.w,local?handY:center*.76,center,this.flightFaces(t.last||[],t),sig,sourceX,undefined,false,t.seats?.[t.lastSeat]?.equipped?.effect,()=>this.audio.playSFX(t.melds?'tile':'play'));
          this.audio.cue('flight');
        }else if(sig)this.effects.seal(sig,this.w*.63,center);
      }
    }
    const events=t.events||[];
    const disconnected=new Set<number>();
    (t.seats||[]).forEach((s:any,i:number)=>{
      if(!s.offline)return;
      disconnected.add(i);
      if(!roomChanged&&!this.offlineSeats.has(i)){
        const point=this.seatPositions.get(i);if(point)this.effects.bubble(s.name+'已掉线',point.x,point.y-point.size*.42,this.w);
      }
    });
    this.offlineSeats=disconnected;
    if(this.eventRoom!==t.id){this.eventRoom=t.id;this.eventSeq=0;}
    for(const ev of events){
      if(ev.seq<=this.eventSeq)continue;
      this.eventSeq=ev.seq;
      if(ev.at&&Date.now()-(t.clockOffset||0)-ev.at>4500)continue;
      const pos=(ev.seat>=0&&this.seatPositions.get(ev.seat))||{x:this.w/2,y:center,size:48};
      const legacy=(!ev.pattern&&!t.melds&&ev.kind==='play')?
        (t.team?{kind:'group',high:this.legacyRank(ev.cards[0]),length:ev.cards.length}:patterns(ev.cards)[0]):undefined;
      const info=feedback(ev,!!t.melds,legacy,t.privateReady?.seq,t.seat);
      for(const cue of info.sounds)this.audio.playSFX(cue);
      for(const call of info.voices)this.audio.playVoice(call);
      if(info.win){
        if(ev.faces?.length)this.effects.revealWin(ev.faces,this.w/2,center,this.w,pos.x,pos.y);
        this.effects.bubble(ev.label||ev.value,pos.x,pos.y-pos.size*.5,this.w);
      }else if(ev.kind==='pass'){
        this.effects.bubble('不出',pos.x,pos.y-pos.size*.48,this.w);
      }else if(ev.kind==='play'||ev.kind==='option'&&ev.cards?.length){
        const predicted=ev.seat===t.seat&&this.localFlight===ev.seq;
        if(info.slide)this.audio.playSFX('slide');
        if(!predicted){
          this.effects.halo(pos.x,pos.y,pos.size);
          this.effects.play(this.w,pos.y,center,this.flightFaces(ev.cards,t),'',pos.x,available,info.slide,t.seats?.[ev.seat]?.equipped?.effect,()=>this.audio.playSFX(t.melds?'tile':'play'));
          this.audio.cue('flight');
        }
      }else if(ev.label||ev.value){
        this.effects.bubble(ev.label||ev.value,pos.x,pos.y-pos.size*.48,this.w);
      }
      if(info.impact){
        this.effects.strike(info.impact,this.w*.90,center-18);
        const desk=this.ui.layers.get('出牌区')||this.ui.layers.get('结算');
        if(desk)this.effects.impact(desk);
        this.audio.playSFX(info.impact==='烧牌'?'burn':'drum');
      }else if(ev.special==='guard')this.effects.seal('保',this.w*.62,center);
      else if(info.voices.includes('tribute'))this.audio.playSFX('tribute');
    }
    this.visualRoom=t.id;this.visualMove=ended?-1:version;
  }
  onDestroy(){this.stopCanvasWatch?.();game.targetOff(this);wx.offShow?.(this.onInvite);wx.offNetworkStatusChange?.(this.networkChange);this.audio.dispose();wx.offWindowResize?.(this.onResize);view.off('canvas-resize',this.onCanvasResize,this);this.effects?.dispose();this.ui?.layers.dispose();input.off(Input.EventType.TOUCH_START,this.onTouch);}

  private hearPhrase(t:any,event:SeatPhrase,localAt:number){
    const line=findTeaPhrase(t.variant||'斗地主',event.cue),now=Date.now();
    if(!line||!this.speech.accept(event,line.text,localAt,now))return;
    this.audio.playPhrase(event.cue);
    const until=this.speech.bubbles.get(event.seat)!.until;
    this.scheduleOnce(()=>{
      if(this.data?.table?.id===t.id){
        this.speech.clearSeat(event.seat,event.seq);this.draw();
      }
    },Math.max(.01,(until-now)/1000));
  }
  private sayPhrase(cue:string){
    const t=this.data?.table;
    if(!t||this.busy||this.recovering)return;
    const seq=actionKey(),at=Date.now();
    this.modal='';this.hearPhrase(t,{seq,cue,at,seat:t.seat},at);this.draw();
    void this.run({kind:'phrase',room:t.id,cue},seq);
  }
  showPolicy(seat:number){this.policySeat=seat;this.open('trustInfo');}
  get voiceLocale(){return this.audio.voiceLocale;}
  chooseVoice(locale:Locale){this.audio.setVoiceLocale(locale);this.open(this.modal==='locale'?'settings':'tableMenu');}
  showRiver(){this.riverSeat=this.data.table.seat;this.open('river');}
  selectSound(){this.audio.cue('select');}
  private legacyRank(c:number){return c%54<52?Math.floor(c%54/4):c%54-39;}
  private flightFaces(cards:number[],t:any){
    return deskOrder(cards,!!t.melds).map(c=>t.melds?face(c,t):printedRank(c)+pip(c));
  }
  send(action:any){
    const t=this.data.table;if(this.busy||this.recovering||t.seat!==t.turn)return;
    const op=action.kind==='play'?'出牌':action.kind==='pass'?'过':action.value;
    if(action.kind!=='bid'&&!legalSelection(t,op,action.cards||[])){
      this.toast('牌型不符合规则');return;
    }
    if(action.cards?.length&&['出牌','烧牌','册封','宣点'].includes(op)){
      const faces=this.flightFaces(action.cards,t);
      this.localFlight=t.version+1;this.audio.cue('submit');
      const source=this.seatPositions.get(t.seat);
      const slide=!t.team&&!t.melds&&patterns(action.cards).some(p=>p.kind==='straight'||p.kind==='pairs'||p.kind.startsWith('plane'));
      this.effects.play(this.w,source?.y??this.handCenterY,this.deskCenterY,faces,'',source?.x,this.deskSpace,slide,t.seats?.[t.seat]?.equipped?.effect,()=>this.audio.playSFX(t.melds?'tile':'play'));
      if(source)this.effects.halo(source.x,source.y,source.size);
      this.scheduleOnce(()=>this.audio.cue('flight'),.055);
    }
    const tutorial=this.tableGuide(t)==='出牌'&&action.kind==='play';
    void this.run({kind:'move',room:t.id,version:t.version,action}).then(()=>{
      if(tutorial&&this.data.table?.id===t.id&&this.data.table.events?.some((e:any)=>e.seq===t.version+1&&e.seat===t.seat&&e.kind==='play')){
        this.tutorialDoneFor='tea.first-play.'+this.data.profile.number;pref(this.tutorialDoneFor,'1');this.draw();
      }
    });
  }
}
director.on(Director.EVENT_AFTER_SCENE_LAUNCH,()=>{
  const canvas=director.getScene()?.getComponentInChildren(Canvas);
  if(director.getScene()?.name==='Table' && canvas && !canvas.node.getComponent(LeyouTable))canvas.node.addComponent(LeyouTable);
});
