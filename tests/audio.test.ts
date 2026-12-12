import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';

import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {Sound,AudioManager,usesVoice,voiceFile,voiceLines} from '../client/assets/Sound.ts';
import {teaPhrases,findTeaPhrase} from '../client/assets/TeaPhrases.ts';

class FakeAudio {
  src='';obeyMuteSwitch=false;paused=true;volume=1;loop=false;plays=0;
  private ended=()=>{};private error=()=>{};
  onEnded(cb:()=>void){this.ended=cb;}
  onError(cb:()=>void){this.error=cb;}
  finish(){this.paused=true;this.ended();}
  fail(){this.paused=true;this.error();}
  play(){assert.ok(this.obeyMuteSwitch);this.paused=false;this.plays++;}
  pause(){this.paused=true;}
  stop(){this.paused=true;}
  destroy(){this.stop();}
}
function harness(t:any,delay=false,nativeGesture=false){
  const events:Record<string,()=>void>={},requests=new Map<string,()=>void>();
  const saved=new Map<string,boolean>(),tracks:FakeAudio[]=[];
  const wx={
    getStorageSync:(key:string)=>saved.get(key),setStorageSync:(key:string,value:boolean)=>saved.set(key,value),
    setInnerAudioOption:(o:any)=>{assert.equal(o.obeyMuteSwitch,true);o.success();},
    createInnerAudioContext:()=>{const ctx=new FakeAudio();tracks.push(ctx);return ctx;},
    loadSubpackage:(o:any)=>{requests.set(o.name,o.success);if(!delay)o.success();},
    onHide:(cb:()=>void)=>events.hide=cb,onShow:(cb:()=>void)=>events.show=cb,
    onAudioInterruptionBegin:(cb:()=>void)=>events.interrupt=cb,onAudioInterruptionEnd:(cb:()=>void)=>events.end=cb,
  };
  if(nativeGesture)Object.assign(wx,{setInnerAudioOption:undefined,onTouchStart:(cb:()=>void)=>events.touch=cb});
  Object.assign(globalThis,{wx});t.after(()=>Reflect.deleteProperty(globalThis,'wx'));
  const player=new Sound();player.init();
  return {player,events,requests,saved,tracks};
}
test('按需下载桌面音效、开局预热、独立静音与前后台中断',t=>{
  const {player,events,requests,saved,tracks}=harness(t);
  assert.deepEqual([...requests.keys()],['tea']);
  assert.deepEqual(tracks.map(c=>c.src),['tea/deal.wav','tea/play.wav']);
  assert.ok(tracks.every(c=>c.paused));
  player.unlock();const bg=tracks.at(-1)!;assert.equal(bg.src,'tea/lobby.mp3');
  player.scene(null,'gap');assert.ok(bg.volume<.1);assert.equal(tracks.at(-1)!.src,'tea/bubble.wav');
  player.scene(null,'');assert.ok(bg.volume>.2);
  events.interrupt();events.hide();events.end();assert.ok(bg.paused);
  events.show();assert.equal(bg.paused,false);
  player.set(false,true);assert.ok(bg.paused);player.cue('vo-sd');assert.equal(tracks.at(-1)!.paused,false);
  player.set(true,false);assert.ok(tracks.find(c=>c.src==='tea/vo-sd.mp3')!.paused);
  for(const [variant,path] of [['保皇','teaRoyal/long.mp3'],['够级','teaGouji/long.mp3'],['推倒胡','teaMahjong/mahjong.mp3'],['斗地主','teaShort/short.mp3']]){
    player.scene({phase:'play',variant},'');assert.equal(tracks.at(-1)!.src,path);
  }
  assert.equal(saved.get('leyou.music'),true);assert.equal(saved.get('leyou.sound'),false);
  player.dispose();
});
test('小游戏仅提供上下文静音开关时，原生首次触摸可解锁声音',t=>{
  const {player,tracks,events}=harness(t,false,true);
  assert.ok(tracks.every(c=>c.paused));events.touch();player.cue('select');
  assert.ok(tracks.some(c=>c.src==='tea/select.wav'&&c.plays===1));
  assert.ok(tracks.some(c=>c.src==='tea/lobby.mp3'&&!c.paused));
  player.dispose();
});
test('广东过牌取粤语语音，缺少地区录音时使用通用点数音轨',t=>{
  const {player,tracks}=harness(t);
  (globalThis as any).wx.getFileSystemManager=()=>({accessSync:(path:string)=>{
    if(path!=='tea/call-pass-gd.mp3')throw Error('missing');
  }});
  player.region='广东';player.unlock();player.cue('call-pass');player.cue('call-K');
  tracks.at(-1)!.finish();
  assert.ok(tracks.some(c=>c.src==='tea/call-pass-gd.mp3'&&c.plays===1));
  assert.ok(tracks.some(c=>c.src==='tea/call-K.mp3'&&c.plays===1));
  player.dispose();
});
test('切桌丢弃未下载的旧语音和过期提示，补包后的首局发牌可听',t=>{
  const {player,requests,tracks}=harness(t,true);
  requests.get('tea')!();player.unlock();
  player.scene({id:'a',variant:'够级'},'');player.cue('say-brother');
  player.scene({id:'b',variant:'保皇'},'');player.cue('deal-long');
  requests.get('teaGouji')!();requests.get('teaRoyal')!();
  assert.ok(tracks.some(c=>c.src==='teaRoyal/deal-long.wav'&&c.plays===1));
  assert.ok(!tracks.some(c=>c.src==='teaGouji/say-brother.mp3'));
  player.cue('submit');player.cue('flight');player.cue('play');player.cue('tick');
  for(const f of ['tea/submit.wav','tea/flight.wav','teaRoyal/team-play.wav','tea/tick.wav']){
    assert.ok(tracks.some(c=>c.src===f&&c.plays===1&&!c.paused),f);
  }
  player.set(true,false);player.cue('tick');assert.ok(tracks.find(c=>c.src==='tea/tick.wav')!.paused);
  player.dispose();
});
test('微信音频分包包含每个玩法使用的曲目、术语及专属音效',t=>{
  mkdirSync('.local',{recursive:true});const output=mkdtempSync(join('.local','audio-test-'));
  t.after(()=>rmSync(output,{recursive:true,force:true}));
  writeFileSync(join(output,'game.json'),'{"subpackages":[{"name":"cards","root":"cards/"}]}');
  mkdirSync(join(output,'cards'));
  execFileSync(process.execPath,['tools/pack-audio.mjs',output]);
  const manifest=JSON.parse(readFileSync(join(output,'game.json'),'utf8'));
  assert.equal(manifest.subpackages.length,6);
  const voicePaths=new Set<string>();
  const {player,tracks}=harness(t);player.unlock();
  for(const [variant,extra] of [['保皇',['guard','tribute']],['够级',['burn','tribute']],['斗地主',['drum']],['跑得快',[]],['推倒胡',[]],['血战到底',[]]] as const){
    player.scene({id:variant,variant},'');
    for(const key of ['deal','play','sort','select','submit','flight','tick','urgent-tick','call-K','call-pass','call-bomb',...extra])player.cue(key);
    const lines=teaPhrases(variant,'广东');assert.equal(lines.length,4);
    for(const line of lines){assert.equal(findTeaPhrase(variant,line.cue)?.text,line.text);player.cue(line.cue);}
  }
  assert.ok(!findTeaPhrase('推倒胡','say-royal'));assert.ok(!findTeaPhrase('够级','say-peng'));
  for(const pack of ['tea','teaShort','teaGouji','teaRoyal','teaMahjong'] as const){
    const files:string[]=JSON.parse(readFileSync(join(output,pack,'voices.json'),'utf8'));
    for(const [k,line] of Object.entries(voiceLines)){
      const path=voiceFile(k,'zh');assert.equal(files.includes(path),usesVoice(pack,line),pack+'/'+k);
      if(pack==='teaMahjong'&&line.mode==='mahjong'){
        for(const loc of ['zh','gd','sc']){
          const rel=voiceFile(k,loc);
          assert.ok(files.includes(rel),rel);assert.ok(readFileSync(join(output,pack,rel)).length>500);
        }
      }
      if(files.includes(path)){voicePaths.add(k);assert.ok(readFileSync(join(output,pack,path)).length>500);}
    }
  }
  assert.equal(voicePaths.size,Object.keys(voiceLines).length);
  assert.ok(!existsSync(join(output,'tea','long.mp3')));
  for(const c of tracks)assert.ok(existsSync(join(output,c.src)),c.src);
  player.dispose();
});

test('语义报牌按桌型、地区和语气选择，连对叠纸声与语音可同时起播',t=>{
  const {player,tracks}=harness(t);
  assert.ok(player instanceof AudioManager);
  const local=voiceFile('pair-K','gd');
  (globalThis as any).wx.getFileSystemManager=()=>({readFileSync:(p:string)=>{
    assert.equal(p,'teaShort/voices.json');return JSON.stringify([local]);
  }});
  player.region='广东';player.unlock();player.scene({variant:'斗地主',id:'test'},'');
  player.playVoice('pair-K');
  assert.equal(tracks.at(-1)?.src,'teaShort/'+local);
  player.playSFX('slide');assert.equal(tracks.at(-1)?.src,'teaShort/slide.wav');
  player.playVoice('plane');
  assert.ok(!tracks.some(c=>c.src.includes('plane.mp3')));
  tracks.find(c=>c.src.endsWith('/pair-K.mp3'))!.finish();
  assert.equal(tracks.at(-1)?.src,'teaShort/voice/zh/excited/plane.mp3');
  player.playVoice('gang');tracks.at(-1)!.finish();
  assert.ok(!tracks.some(c=>c.src.endsWith('/gang.mp3')));
  player.dispose();
});
test('烧牌和闷牌顺播、切桌和关闭语音会清队列，音轨错误也能释放下一条',t=>{
  const {player,tracks}=harness(t);player.unlock();player.scene({variant:'够级',id:'A'},'');
  const calls=()=>tracks.filter(c=>c.src.includes('/voice/'));
  player.playVoice('burn');player.playVoice('men');
  assert.deepEqual(calls().map(c=>c.src),['teaGouji/voice/zh/excited/burn.mp3']);
  calls()[0].finish();assert.equal(calls().at(-1)?.src,'teaGouji/voice/zh/excited/men.mp3');
  player.playVoice('single-A');player.scene({variant:'血战到底',id:'B'},'');
  calls()[1].finish();assert.equal(calls().length,2);
  player.playVoice('discard-win');player.playVoice('discard-win');
  calls().at(-1)!.fail();assert.equal(calls().length,4);
  player.playVoice('trustee');player.set(true,false);calls().at(-1)!.finish();assert.equal(calls().length,4);
  player.dispose();
});
test('队列上限四句，分包未就绪和中断期间的旧报牌不会在另一桌恢复',t=>{
  const {player,tracks,requests,events}=harness(t,true);
  player.unlock();player.scene({id:'1',variant:'保皇'},'');player.playVoice('appoint');
  player.scene({id:'2',variant:'够级'},'');
  for(const n of [3,4,5,6,7,8])player.playVoice('single-'+n);
  requests.get('teaRoyal')!();requests.get('teaGouji')!();
  const calls=()=>tracks.filter(c=>c.src.includes('/voice/'));
  assert.ok(calls()[0].src.endsWith('single-5.mp3'));
  calls()[0].finish();assert.ok(calls()[1].src.endsWith('single-6.mp3'));
  events.interrupt();events.end();calls()[1].finish();
  assert.equal(calls().length,2);player.dispose();
});

test('够级宣点和保皇册封按玩法独立播报，普通话过牌使用不出',t=>{
  const {player,tracks}=harness(t);player.unlock();
  assert.equal(voiceLines.declare.zh,'宣点');
  assert.equal(voiceLines.appoint.zh,'册封侍卫');
  assert.equal(voiceLines.pass.zh,'不出');
  for(const [game,pack,key,other] of [
    ['够级','teaGouji','declare','appoint'],['保皇','teaRoyal','appoint','declare']
  ]){
    player.scene({id:game,variant:game},'');
    player.playVoice(other);
    assert.ok(!tracks.some(c=>c.src===pack+'/'+voiceFile(other,'zh')));
    player.playVoice(key);
    assert.equal(tracks.at(-1)?.src,pack+'/'+voiceFile(key,'zh'));
  }
  player.dispose();
});test('匹配预热复用同包、保持大厅音乐、首手复用已准备的麻将声',async t=>{
  const {player,tracks,requests}=harness(t,true);requests.get('tea')!();player.unlock();
  const first=player.prewarm('血战到底'),second=player.prewarm('推倒胡');
  requests.get('teaMahjong')!();assert.deepEqual(await Promise.all([first,second]),[true,true]);
  assert.ok(tracks.find(c=>c.src==='tea/lobby.mp3'&&!c.paused));
  const tile=tracks.find(c=>c.src==='teaMahjong/tile.wav')!;assert.equal(tile.plays,0);
  const preloaded=tracks.find(c=>c.src.endsWith('/warm/peng.mp3'));assert.ok(preloaded);assert.equal(preloaded.plays,0);
  player.scene({id:'M',variant:'血战到底'},'');player.playVoice('peng');assert.equal(preloaded.plays,1);player.playSFX('tile');
  assert.equal(tile.plays,1);assert.equal(tracks.filter(c=>c.src===tile.src).length,1);
  player.dispose();
});
test('三路开关独立、切换地区可覆盖自动推荐、报牌优先且快捷语仅保留最新一句',t=>{
  const {player,tracks,saved}=harness(t);
  player.unlock();player.scene({id:'M',variant:'推倒胡'},'');
  player.set(false,false,true);player.region='广东';player.setVoiceLocale('sc');player.playVoice('tile-18');
  const report=tracks.at(-1)!;assert.ok(report.src.endsWith('/sc/neutral/tile-18.mp3'));
  player.playSFX('tile');assert.equal(tracks.at(-1),report);
  player.playPhrase('say-peng');player.playPhrase('say-ready');assert.equal(tracks.at(-1),report);
  report.finish();const phrase=tracks.at(-1)!;assert.ok(phrase.src.endsWith('/sc/warm/phrase-ready.mp3'));
  player.playVoice('ready');assert.ok(phrase.paused);tracks.at(-1)!.finish();assert.equal(phrase.paused,false);
  player.set(true,true,false);assert.equal(phrase.paused,true);player.playSFX('ready-chime');
  const ready=tracks.at(-1)!;assert.equal(ready.src,'teaMahjong/ready-chime.wav');
  player.playVoice('tile-33');player.playPhrase('say-wall');assert.equal(tracks.at(-1),ready);
  assert.equal(saved.get('leyou.voice'),false);assert.equal(saved.get('leyou.music'),true);
  player.set(false,false,true);player.setVoiceLocale('auto');player.playVoice('tile-33');
  assert.ok(tracks.at(-1)!.src.endsWith('/gd/neutral/tile-33.mp3'));
  player.dispose();
});
test('原生播放相对路径失败只重试本机缓存一次，画布恢复后重新播放背景声',t=>{
  const {player,tracks}=harness(t);const copies:string[]=[];
  Object.assign((globalThis as any).wx,{env:{USER_DATA_PATH:'wxfile://usr'},getFileSystemManager:()=>({
    copyFileSync:(path:string)=>copies.push(path)
  })});player.unlock();player.scene({id:'M',variant:'推倒胡'},'');player.playVoice('peng');
  const ctx=tracks.at(-1)!;ctx.fail();assert.deepEqual(copies,['teaMahjong/voice/zh/warm/peng.mp3']);
  assert.match(ctx.src,/^wxfile:\/\/usr/);assert.equal(ctx.plays,2);ctx.fail();assert.equal(copies.length,1);
  player.suspendRendering();assert.ok(tracks.every(c=>c.paused));player.resumeRendering();
  assert.ok(tracks.find(c=>c.src==='teaMahjong/mahjong.mp3'&&!c.paused));player.dispose();
});


test('总控与分轨实时调节，静音后不补播，重建与默认恢复保留原始混音',t=>{
  const {player,tracks}=harness(t);
  const levels={master:50,sound:80,music:60,voice:40,muted:false};
  player.unlock();
  const bg=tracks.at(-1)!;
  player.set(true,true,true,levels);
  assert.ok(Math.abs(bg.volume-.09)<1e-6);
  player.cue('play');const fx=tracks.find(x=>x.src==='tea/play.wav')!;
  assert.ok(Math.abs(fx.volume-.276)<1e-6);
  player.cue('vo-sd');const phrase=tracks.at(-1)!;
  assert.ok(Math.abs(phrase.volume-.152)<1e-6);
  player.preview({...levels,voice:0,music:20,sound:40});
  assert.ok(phrase.paused);assert.ok(Math.abs(bg.volume-.03)<1e-6);
  assert.ok(Math.abs(fx.volume-.138)<1e-6);
  player.preview({...levels,muted:true});assert.ok(bg.paused&&fx.paused);
  player.cue('play');player.cue('vo-sd');assert.ok(tracks.every(c=>c.paused));
  player.dispose();
  const restored=new AudioManager();restored.init();restored.unlock();
  assert.deepEqual(restored.levels,levels);
  const current=tracks.at(-1)!;
  restored.set(true,true,true,{master:100,sound:100,music:100,voice:100,muted:false});
  assert.equal(current.volume,.30);restored.dispose();
});
