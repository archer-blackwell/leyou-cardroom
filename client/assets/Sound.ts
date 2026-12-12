declare const wx:any, tt:any, qq:any;
export const defaultLevels={master:100,music:100,sound:100,voice:100,muted:false};
export type Levels=typeof defaultLevels;
type Pack='tea'|'teaShort'|'teaRoyal'|'teaGouji'|'teaMahjong';
type Clip={pack:Pack;file:string};
const loop:Record<Pack,string>={tea:'lobby',teaShort:'short',teaRoyal:'long',teaGouji:'long',teaMahjong:'mahjong'};
function packFor(table:any):Pack{
  if(!table||['五子棋','象棋','跳棋'].includes(table.variant))return 'tea';
  if(table.variant==='保皇')return 'teaRoyal';
  if(table.variant==='够级')return 'teaGouji';
  if(table.variant==='推倒胡'||table.variant==='血战到底')return 'teaMahjong';
  return 'teaShort';
}

export type Emotion='neutral'|'warm'|'excited';
interface VoiceLine {mode:'poker'|'all'|'team'|'royal'|'gouji'|'mahjong';emotion:Emotion;zh:string;gd:string;sc:string}
export const voiceLines:Record<string,VoiceLine>={};
function line(key:string,mode:VoiceLine['mode'],emotion:Emotion,zh:string,gd=zh,sc=zh){
  voiceLines[key]={mode,emotion,zh,gd,sc};
}
const ranks=['3','4','5','6','7','8','9','10','J','Q','K','A','2','小王','大王'];
const chinese=['三','四','五','六','七','八','九','十','勾','圈','凯','尖','二','小王','大王'];
const cantonese=['三','四','五','六','七','八','九','十','積','女','傾','煙士','二','細鬼','大鬼'];
for(const [i,rank] of ranks.entries()){
  line('single-'+rank,'poker','neutral',chinese[i],cantonese[i]);
  line('pair-'+rank,'poker','neutral','对'+chinese[i],'一對'+cantonese[i]);
}
line('group','poker','neutral','一组牌','一手牌');
line('straight','poker','warm','顺子','一条顺');
line('pairs','poker','warm','连对','连对');
line('plane','poker','excited','飞机','飞机');
line('three-one','poker','neutral','三带一');
line('three-two','poker','neutral','三带二');
line('triple','poker','neutral','三张','三条');
line('four-singles','poker','neutral','四带两单');
line('four-pairs','poker','neutral','四带两对');
line('bomb','poker','excited','炸弹');
line('rocket','poker','excited','王炸','王炸');
line('pass','all','warm','不出','唔出');
line('trustee','all','warm','我先托管一下','我托管先');
line('tribute','team','neutral','进贡');
line('burn','gouji','excited','烧牌');
line('men','gouji','excited','闷牌');
line('declare','gouji','neutral','宣点');
line('appoint','royal','neutral','册封侍卫');
line('guard-open','royal','warm','明保');
line('guard-hidden','royal','neutral','暗保');
line('special-card','royal','excited','特画');
line('tile-pass','mahjong','neutral','过','過','过');
line('chi','mahjong','neutral','吃','上','吃');
line('peng','mahjong','warm','碰','碰','碰起');
line('gang','mahjong','excited','杠','槓','杠起');
line('open-kong','mahjong','warm','明杠','明槓','明杠');
line('concealed-kong','mahjong','warm','暗杠','暗槓','暗杠');
line('added-kong','mahjong','warm','补杠','補槓','补杠');
line('self-win','mahjong','excited','自摸','自摸','自摸了');
line('dealt-in','mahjong','neutral','放铳了','放銃','点炮了');
line('ordinary-win','mahjong','warm','胡牌','食糊','胡咯');
line('discard-win','mahjong','excited','胡了','食糊','胡咯');
line('rob-win','mahjong','excited','抢杠胡','搶槓糊','抢杠胡');
line('ready','mahjong','warm','听牌了','叫糊喇','下叫了');
line('round-end','mahjong','warm','本局结束','打完呢鋪','这盘打完了');
line('draw-game','mahjong','warm','流局','流局','黄庄了');
line('phrase-peng','mahjong','warm','碰，好一张','碰，呢隻好','碰，好一张');
line('phrase-ready','mahjong','warm','我听牌啦','我叫糊喇','我下叫咯');
line('phrase-wall','mahjong','warm','慢慢摸，好牌来','慢慢摸，靚牌嚟','慢慢摸嘛，好牌来');
const numerals='一二三四五六七八九';
for(const [s,suit] of ['万','筒','条'].entries()){
  for(const [i,digit] of Array.from(numerals).entries()){
    const name=digit+suit;
    line('tile-'+(s*9+i),'mahjong','neutral',name,digit+['萬','筒','索'][s],
      s===2&&i===0?'幺鸡':i===0?'幺'+suit:name);
  }
}
for(const [i,name] of ['东风','南风','西风','北风','红中','发财','白板'].entries()){
  line('tile-'+(27+i),'mahjong','neutral',name,['東風','南風','西風','北風','紅中','發財','白板'][i]);
}
export type VoiceLocale='auto'|'zh'|'sc'|'gd';

export function usesVoice(pack:Pack,line:VoiceLine){
  if(line.mode==='all')return pack==='tea';
  if(line.mode==='poker')return pack==='teaShort'||pack==='teaRoyal'||pack==='teaGouji';
  if(line.mode==='team')return pack==='teaRoyal'||pack==='teaGouji';
  return pack===({royal:'teaRoyal',gouji:'teaGouji',mahjong:'teaMahjong'} as const)[line.mode];
}
export function voiceFile(key:string,locale:string){
  return 'voice/'+locale+'/'+voiceLines[key].emotion+'/'+key+'.mp3';
}

export class AudioManager {
  private get host(){
    if(typeof wx!=='undefined'&&wx?.createInnerAudioContext)return wx;
    if(typeof tt!=='undefined'&&tt?.createInnerAudioContext)return tt;
    return typeof qq==='undefined'?undefined:qq;
  }
  private packs=new Set<Pack>();
  private loading=new Set<Pack>();
  private warmWait=new Map<Pack,((ok:boolean)=>void)[]>();
  private requested=new WeakSet<object>();
  private primed=new Map<string,{ctx:any;failed?:()=>void}>();
  private retryAfter=new Map<Pack,number>();
  private contexts=new Map<string,any>();
  private mode:Pack='tea';private musicPack:Pack='tea';
  private room='';private duck=false;private modal='';private enabled=false;private gesture=false;
  private renderSuspended=false;
  private foreground=true;private interrupted=false;private disposed=false;
  private bg:any=null;private bgPath='';private bgPlaying=false;
  private phrase:any=null;private phraseSeq=0;private phrasePaused=false;
  private pendingPhrase?:{name:string;room:string;at:number};
  private speech:any=null;
  private voiceWatchdog?:ReturnType<typeof setTimeout>;
  private voiceQueue:{cue:string;at:number;standard?:boolean}[]=[];
  private recordings=new Map<Pack,Set<string>>();
  private pending:{name:string;clip:Clip;room:string;at:number}[]=[];
  music=true;sound=true;voice=true;region='山东';voiceLocale:VoiceLocale='auto';
  levels={...defaultLevels};
  private weights=new WeakMap<object,number>();
  private gain(track:'music'|'sound'|'voice'){
    return this.levels.muted?0:this.levels.master*this.levels[track]/10000;
  }
  preview(levels:Levels=defaultLevels){
    this.levels={...levels};
    for(const ctx of this.contexts.values())ctx.volume=(this.weights.get(ctx)??0)*this.gain('sound');
    if(this.phrase)this.phrase.volume=.76*this.gain('voice');
    if(this.speech)this.speech.volume=.85*this.gain('voice');
    if(!this.gain('sound')){this.pending=[];this.stopSFX();}
    if(!this.gain('voice')){this.clearSpeech();this.clearPhrase();}
    this.sync();
  }
  setVoiceLocale(locale:VoiceLocale){
    if(!['auto','zh','gd','sc'].includes(locale))return;
    this.voiceLocale=locale;this.clearSpeech();this.clearPhrase();this.releasePrimed();
    try{this.host?.setStorageSync('leyou.voiceLocale',locale);}catch{}
  }
  private get locale(){return this.voiceLocale==='auto'?({'山东':'sd','四川':'sc','广东':'gd'} as Record<string,string>)[this.region]||'zh':this.voiceLocale;}
  private regionalCalls=new Map<string,boolean>();

  init(){
    if(!this.host)return;
    try{
      this.music=this.host.getStorageSync('leyou.music')!==false;
      this.sound=this.host.getStorageSync('leyou.sound')!==false;
      const saved=this.host.getStorageSync('leyou.levels');
      if(saved){
        try{
          const v=JSON.parse(saved);
          if(typeof v.muted==='boolean'&&['master','music','sound','voice'].every(k=>Number.isInteger(v[k])&&v[k]>=0&&v[k]<=100))this.levels=v;
        }catch{/* Old clients have only the three switches. */}
      }
      const storedVoice=this.host.getStorageSync('leyou.voice');
      this.voice=typeof storedVoice==='boolean'?storedVoice:this.sound;
      const locale=this.host.getStorageSync('leyou.voiceLocale');
      if(['zh','gd','sc','auto'].includes(locale))this.voiceLocale=locale;
    }catch{/* Storage can be unavailable before the first interaction. */}
    if(this.host.setInnerAudioOption){
      try{this.host.setInnerAudioOption({obeyMuteSwitch:true,mixWithOther:true,success:this.enable,fail:this.checkContext});}
      catch{this.checkContext();}
    }else this.checkContext();
    this.host.onTouchStart?.(this.firstTouch);
    this.host.onHide?.(this.hide);this.host.onShow?.(this.show);
    this.host.onAudioInterruptionBegin?.(this.interrupt);this.host.onAudioInterruptionEnd?.(this.resume);
  }
  private enable=()=>{
    if(this.disposed||this.enabled)return;
    this.enabled=true;this.load('tea');this.load(this.mode);
  };
  private checkContext=()=>{
    if(this.enabled||this.disposed||!this.host?.createInnerAudioContext)return;
    const probe=this.host.createInnerAudioContext();
    try{
      if('obeyMuteSwitch' in probe){
        probe.obeyMuteSwitch=true;
        if(probe.obeyMuteSwitch===true)this.enable();
      }
      if(!this.enabled){
        const platform=this.host.getDeviceInfo?.().platform||this.host.getSystemInfoSync?.().platform;
        if(['android','devtools','windows','mac'].includes(platform))this.enable();
      }
    }finally{probe.destroy();}
  };
  private firstTouch=()=>this.unlock();
  private hide=()=>{this.foreground=false;this.silence();};
  private show=()=>{this.foreground=true;this.sync();};
  private interrupt=()=>{this.interrupted=true;this.silence();};
  private resume=()=>{this.interrupted=false;this.sync();};
  suspendRendering(){this.renderSuspended=true;this.silence();}
  resumeRendering(){this.renderSuspended=false;this.sync();}
  private pauseMusic(){this.bgPlaying=false;this.bg?.pause();}
  private silence(){this.pending=[];this.pauseMusic();this.stopEffects();}
  private stopEffects(){this.clearSpeech();this.clearPhrase();this.stopSFX();}
  private stopSFX(){for(const ctx of this.contexts.values())if(!ctx.paused)ctx.stop();}
  unlock(){if(!this.gesture){this.gesture=true;if(!this.enabled)this.checkContext();this.sync();}}
  set(music:boolean,sound:boolean,voice=sound,levels=this.levels){
    this.music=music;this.sound=sound;this.voice=voice;
    try{this.host.setStorageSync('leyou.music',music);this.host.setStorageSync('leyou.sound',sound);this.host.setStorageSync('leyou.voice',voice);this.host.setStorageSync('leyou.levels',JSON.stringify(levels));}catch{/* Account settings remain available. */}
    if(!sound){this.pending=[];this.stopSFX();}
    if(!voice){this.clearSpeech();this.clearPhrase();}this.preview(levels);
  }
  scene(table:any,modal:string){
    const mode=packFor(table),room=table?.id||'',finished=table?.phase==='done';
    if(this.mode!==mode||this.room!==room){
      this.pending=[];this.stopEffects();
      for(const [path,ctx] of this.contexts)if(!path.startsWith('tea/')&&!path.startsWith(mode+'/')){ctx.destroy();this.contexts.delete(path);}
    }
    const musicPack=finished?'tea':mode;
    const changed=this.mode!==mode||this.room!==room||this.musicPack!==musicPack||this.modal!==modal;
    this.mode=mode;this.room=room;this.musicPack=musicPack;
    this.duck=modal==='gap'||modal==='rest';
    const previous=this.modal;this.modal=modal;
    this.load(this.mode);if(changed)this.sync();
    if(this.duck&&previous!==modal)this.cue(modal==='rest'?'rest':'bubble');
  }
  prewarm(variant:string):Promise<boolean>{
    const pack=packFor({variant});
    if(pack!=='teaMahjong')this.releasePrimed();
    if(!this.enabled)this.checkContext();
    if(!this.enabled||this.disposed)return Promise.resolve(false);
    const prepare=(ready:boolean)=>{
      if(!ready||this.disposed)return false;
      for(const name of pack==='tea'?['wood-place','glass-place']:['deal','play','sort'])this.effect(this.clip(name,pack));
      if(pack==='teaMahjong'&&this.voice){
        for(const key of ['peng','ordinary-win']){
          const clip=this.clip('line:'+key,pack),path=clip.pack+'/'+clip.file;
          if(!this.primed.has(path)){
            const item:{ctx:any;failed?:()=>void}={ctx:null};
            item.ctx=this.source(path,()=>item.failed?.());this.primed.set(path,item);
          }
        }
      }
      return true;
    };
    if(this.packs.has(pack))return Promise.resolve(prepare(true));
    if((this.retryAfter.get(pack)||0)>Date.now())return Promise.resolve(false);
    return new Promise(resolve=>{
      const pending=this.warmWait.get(pack)||[];pending.push(ok=>resolve(prepare(ok)));
      this.warmWait.set(pack,pending);this.load(pack);
    });
  }
  private settleWarm(pack:Pack,ok:boolean){
    for(const done of this.warmWait.get(pack)||[])done(ok);
    this.warmWait.delete(pack);
  }
  private load(pack:Pack){
    if(!this.enabled||this.packs.has(pack)||this.loading.has(pack)||(this.retryAfter.get(pack)||0)>Date.now())return;
    this.loading.add(pack);
    this.host.loadSubpackage({name:pack,success:()=>{
      this.loading.delete(pack);
      if(this.disposed)return;
      this.packs.add(pack);
      try{
        const json=this.host.getFileSystemManager?.().readFileSync(pack+'/voices.json','utf8');
        if(json)this.recordings.set(pack,new Set(JSON.parse(json)));
      }catch{/* A host without file-system access can still play the default Mandarin take. */}
      this.settleWarm(pack,true);this.nextSpeech();this.flushPhrase();
      if(pack==='tea'){
        this.effect({pack,file:'deal.wav'});this.effect({pack,file:'play.wav'});
      }else if(pack===this.mode){
        this.effect(this.clip('deal'));this.effect(this.clip('play'));
      }
      this.sync();
      const ready=this.pending.filter(item=>item.clip.pack===pack);
      this.pending=this.pending.filter(item=>item.clip.pack!==pack);
      for(const item of ready)if(item.room===this.room&&Date.now()-item.at<3000&&this.canSound())this.play(item.name,item.clip);
    },fail:()=>{
      this.settleWarm(pack,false);this.loading.delete(pack);this.retryAfter.set(pack,Date.now()+2000);
      this.pending=this.pending.filter(item=>item.clip.pack!==pack);
      this.voiceQueue=this.voiceQueue.filter(item=>this.clip(item.cue).pack!==pack);
      this.nextSpeech();
    }});
  }
  private start(ctx:any){this.requested.add(ctx);ctx.play();}
  private source(path:string,failed?:()=>void){
    const ctx=this.host.createInnerAudioContext({useWebAudioImplement:false});
    let copied=false;
    ctx.obeyMuteSwitch=true;
    ctx.onError?.(()=>{
      const bg=ctx===this.bg,spoken=ctx===this.phrase||ctx===this.speech;
      const active=bg?this.bgPlaying&&this.music:spoken?this.canSpeak():this.canSound()&&this.contexts.get(path)===ctx;
      // Some native players cannot open a relative file in a loaded subpackage.
      // Copy only a failing, requested clip to the host's private audio cache.
      const fs=this.host.getFileSystemManager?.(),root=this.host.env?.USER_DATA_PATH;
      if(!copied&&active&&this.requested.has(ctx)&&fs?.copyFileSync&&root){
        copied=true;
        const local=root+'/leyou-'+path.replace(/\//g,'_');
        try{fs.copyFileSync(path,local);ctx.src=local;ctx.play();return;}catch{}
      }
      if(bg)this.bgPlaying=false;
      failed?.();
    });
    ctx.src=path;return ctx;
  }
  private sync(){
    const path=this.musicPack+'/'+loop[this.musicPack]+'.mp3';
    if(this.bg&&this.bgPath!==path){this.bg.destroy();this.bg=null;this.bgPath='';this.bgPlaying=false;}
    if(this.renderSuspended||!this.enabled||!this.gesture||!this.music||!this.gain('music')||!this.foreground||this.interrupted||!this.packs.has(this.musicPack)){
      this.pauseMusic();return;
    }
    if(!this.bg){this.bg=this.source(path);this.bgPath=path;this.bg.loop=true;}
    this.bg.volume=(this.duck ? .075 : .30)*this.gain('music');if(!this.bgPlaying){this.bgPlaying=true;this.start(this.bg);}
  }
  private clip(name:string,pack=this.mode):Clip{
    const team=pack==='teaRoyal'||pack==='teaGouji';
    if(name.startsWith('line:')){
      const key=name.slice(5),target=voiceLines[key].mode==='all'?'tea':pack;
      const locale=this.locale;
      const local=locale?voiceFile(key,locale):'';
      const manifest=this.recordings.get(target);
      const supplied=manifest?manifest.has(local):locale==='gd'||locale==='sc'&&voiceLines[key].mode==='mahjong';
      const file=supplied?local:voiceFile(key,'zh');
      return {pack:target,file};
    }
    if(name==='ready-chime'||name==='end-chime')return {pack:'teaMahjong',file:name+'.wav'};
    if(name==='slide')return {pack,file:'slide.wav'};
    if(name.startsWith('call-')){
      const region=this.locale==='zh'?'':this.locale;
      const file=name+(region?'-'+region:'')+'.mp3';
      if(region&&this.packs.has('tea')){
        if(!this.regionalCalls.has(file)){
          let found=false;
          try{const fs=this.host.getFileSystemManager?.();if(fs){fs.accessSync('tea/'+file);found=true;}}catch{/* common recording */}
          this.regionalCalls.set(file,found);
        }
        if(this.regionalCalls.get(file))return {pack:'tea',file};
      }
      return {pack:'tea',file:name+'.mp3'};
    }
    if(name.startsWith('vo-'))return {pack:'tea',file:name+'.mp3'};
    if(name.startsWith('say-'))return {pack,file:name+'.mp3'};
    if(['deal','deal-long','wash'].includes(name)){
      const file=pack==='teaRoyal'?'deal-long':pack==='teaGouji'?'gouji-shuffle':pack==='teaMahjong'?'wash':'deal';
      return {pack,file:file+'.wav'};
    }
    if(name==='play'||name==='tile')return {pack,file:(team?'team-play':pack==='teaMahjong'?'tile':'play')+'.wav'};
    if(name==='sort')return {pack,file:(team?'team-sort':pack==='teaMahjong'?'tile-sort':'sort')+'.wav'};
    if(['drum','tribute','burn','guard'].includes(name))return {pack,file:name+'.wav'};
    return {pack:'tea',file:name+'.wav'};
  }
  private effect(clip:Clip){
    const path=clip.pack+'/'+clip.file;
    if(!this.contexts.has(path))this.contexts.set(path,this.source(path));
    return this.contexts.get(path);
  }
  private audible(){return !this.renderSuspended&&this.enabled&&this.gesture&&this.foreground&&!this.interrupted&&!this.disposed;}
  private canSound(){return this.audible()&&this.sound&&this.gain('sound')>0;}
  private canSpeak(){return this.audible()&&this.voice&&this.gain('voice')>0;}
  playSFX(name:string){
    if(name==='slide'&&(this.mode==='tea'||this.mode==='teaMahjong'))return;
    this.cue(name);
  }
  playVoice(key:string){
    if(key==='pass'&&this.mode==='teaMahjong')key='tile-pass';
    const line=voiceLines[key];
    if(!line||(line.mode!=='all'&&!usesVoice(this.mode,line)))return;
    this.enqueueSpeech('line:'+key);
  }
  private enqueueSpeech(cue:string){
    if(!this.canSpeak())return;
    // Short queues preserve the order of simultaneous burn/block or multiple wins.
    if(this.voiceQueue.length===4)this.voiceQueue.shift();
    this.voiceQueue.push({cue,at:Date.now()});this.nextSpeech();
  }
  private clearSpeech(){
    this.voiceQueue=[];
    clearTimeout(this.voiceWatchdog);
    const ctx=this.speech;this.speech=null;
    if(ctx){ctx.stop();ctx.destroy();}
  }
  private nextSpeech(){
    if(this.speech||!this.canSpeak())return;
    while(this.voiceQueue.length&&Date.now()-this.voiceQueue[0].at>8000)this.voiceQueue.shift();
    const item=this.voiceQueue[0];
    if(!item){this.flushPhrase();return;}
    const clip=this.clip(item.cue);
    if(item.standard&&item.cue.startsWith('line:'))clip.file=voiceFile(item.cue.slice(5),'zh');
    if(!this.packs.has(clip.pack)){
      if((this.retryAfter.get(clip.pack)||0)>Date.now()){this.voiceQueue.shift();this.nextSpeech();}
      else this.load(clip.pack);
      return;
    }
    this.voiceQueue.shift();
    let ctx:any;
    const failed=()=>{
      if(!ctx||this.speech!==ctx)return;
      if(item.cue.startsWith('line:')&&!clip.file.startsWith('voice/zh/'))this.voiceQueue.unshift({...item,standard:true});
      finish();
    };
    const finish=()=>{
      if(this.speech!==ctx)return;
      this.speech=null;clearTimeout(this.voiceWatchdog);ctx.destroy();this.nextSpeech();
    };
    if(this.phrase&&!this.phrasePaused){this.phrase.pause();this.phrasePaused=true;}
    const path=clip.pack+'/'+clip.file,primed=this.primed.get(path);
    if(primed){this.primed.delete(path);primed.failed=failed;ctx=primed.ctx;}
    else ctx=this.source(path,failed);
    this.speech=ctx;ctx.volume=.85*this.gain('voice');
    ctx.onEnded?.(finish);
    this.voiceWatchdog=setTimeout(finish,7000);this.start(ctx);
  }
  private clearPhrase(){
    this.pendingPhrase=undefined;this.phrasePaused=false;this.phraseSeq++;
    const ctx=this.phrase;this.phrase=null;
    if(ctx){ctx.stop();ctx.destroy();}
  }
  playPhrase(name:string){
    if(!/^(vo|say)-/.test(name)||!this.canSpeak())return;
    this.clearPhrase();this.pendingPhrase={name,room:this.room,at:Date.now()};this.flushPhrase();
  }
  private flushPhrase(){
    if(!this.canSpeak()||this.speech||this.voiceQueue.length)return;
    if(this.phrasePaused&&this.phrase){
      this.phrasePaused=false;this.start(this.phrase);return;
    }
    const item=this.pendingPhrase;
    if(!item)return;
    if(item.room!==this.room||Date.now()-item.at>3000){this.pendingPhrase=undefined;return;}
    const key='phrase-'+item.name.slice(4);
    const cue=this.mode==='teaMahjong'&&item.name.startsWith('say-')&&voiceLines[key]?'line:'+key:item.name;
    const clip=this.clip(cue);
    if(!this.packs.has(clip.pack)){this.load(clip.pack);return;}
    this.pendingPhrase=undefined;
    const seq=this.phraseSeq;
    const finish=()=>{
      if(seq!==this.phraseSeq)return;
      this.clearPhrase();
    };
    const ctx=this.source(clip.pack+'/'+clip.file,finish);
    this.phrase=ctx;ctx.volume=.76*this.gain('voice');ctx.onEnded?.(finish);this.start(ctx);
  }
  cue(name:string){
    if(name.startsWith('vo-')||name.startsWith('say-')){this.playPhrase(name);return;}
    if(name.startsWith('call-')){this.enqueueSpeech(name);return;}
    if(!this.canSound())return;
    const clip=this.clip(name);
    if(this.packs.has(clip.pack)){this.play(name,clip);return;}
    // Late taps and countdown ticks must never play in a later turn.
    if(!['select','submit','slide','flight','tick','urgent-tick','sort','play','tile'].includes(name)){
      this.pending=this.pending.filter(item=>item.name!==name).slice(-3);
      this.pending.push({name,clip,room:this.room,at:Date.now()});
    }else if(this.packs.has('tea')&&name==='play'){this.play(name,{pack:'tea',file:'play.wav'});}
    this.load(clip.pack);
  }
  private play(name:string,clip:Clip){
    const ctx=this.effect(clip);
    if(!ctx.paused)ctx.stop();
    const weight=(name==='tick'||name==='urgent-tick')?.27:name==='select'||name==='flight'?.43:.69;
    this.weights.set(ctx,weight);ctx.volume=weight*this.gain('sound');
    this.start(ctx);
  }
  private releasePrimed(){for(const p of this.primed.values())p.ctx.destroy();this.primed.clear();}
  dispose(){
    this.releasePrimed();this.disposed=true;for(const pack of this.warmWait.keys())this.settleWarm(pack,false);this.silence();this.bg?.destroy();
    for(const ctx of this.contexts.values())ctx.destroy();
    this.contexts.clear();
    this.host.offTouchStart?.(this.firstTouch);
    this.host.offHide?.(this.hide);this.host.offShow?.(this.show);
    this.host.offAudioInterruptionBegin?.(this.interrupt);this.host.offAudioInterruptionEnd?.(this.resume);
  }
}

export { AudioManager as Sound };
