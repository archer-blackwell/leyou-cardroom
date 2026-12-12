import {EventTouch,Label,Node,tween,UITransform,Vec3} from 'cc';
import {Surface,green,ink} from './Surface';
import {defaultLevels,type Levels,type AudioManager} from './Sound';

export type AudioKey='master'|'music'|'sound'|'voice';
export interface MixerView {
  ui:Surface;data:any;audio:AudioManager;busy:boolean;animatedSwitch:AudioKey|'';
  run(cmd:any):void;
}
export function mixer(v:MixerView,x:number,y:number,width:number,dark=false){
  const {ui:u,data:d}=v,levels:Levels=d.levels??defaultLevels;
  const color=dark?'#F3EAD0':ink;
  const send=(updates:object)=>{
    if(!v.busy)v.run({kind:'audio',music:d.music,sound:d.sound,voice:d.voice??d.sound,levels,...updates});
  };
  const rows=[['master','总音量'],['music','背景音乐'],['sound','牌局音效'],['voice','语音播报']] as const;
  rows.forEach(([key,title],i)=>{
    const on=key==='master'?!levels.muted:d[key];
    const top=y+i*52,rx=x+width-53;
    const switcher=u.hit(title,rx-5,top,58,50,()=>{
      if(v.busy)return;
      v.animatedSwitch=key;
      send(key==='master'?{levels:{...levels,muted:on}}:{[key]:!on});
    });
    u.left(title,x,top,82,50,17,color);
    u.box('玉扣槽',rx,top+12,46,26,on?'#427567':'#8C9086','#AAB79A',13,true).setParent(switcher,true);
    const knob=u.box('瓷珠',rx+(on?22:3),top+15,20,20,'#F8EFDA','#D2C3A4',10,true);
    knob.setParent(switcher,true);
    if(v.animatedSwitch===key){
      const end=knob.position.clone();knob.setPosition(end.x+(on?-19:19),end.y);
      tween(knob).to(.18,{position:end},{easing:'sineOut'}).start();
    }
    const left=x+89,span=width-204,cy=top+25;
    const track=u.box(title+'滑杆',left-10,top,span+20,50,'#00000000');
    u.box('槽',left,cy-4,span,8,dark?'#102E25':'#D7CCB2','#B59C68',4);
    const gain=u.box('音量',left,cy-3,span,6,!on||levels.muted?'#939D91':dark?'#87D9B3':'#287560','',3);
    const thumb=u.box('玉珠',left,cy-10,20,20,'#FFF1D5','#B48649',10,true);
    const number=u.label('',left+span+10,top,46,50,15,color).getComponent(Label)!;
    let current=levels[key];
    const paint=()=>{
      const ratio=current/100;
      number.string=current+'%';
      gain.active=current>0;gain.setScale(ratio,1,1);gain.setPosition(left+span*ratio/2,-cy);
      thumb.setPosition(left+span*ratio,-cy);
    };
    paint();
    const slide=(e:EventTouch)=>{
      e.propagationStopped=true;if(v.busy)return;
      const pos=e.getUILocation(),local=track.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(pos.x,pos.y));
      current=Math.round(Math.max(0,Math.min(1,local.x/span+.5))*100);
      paint();v.audio.preview({...levels,[key]:current});
    };
    track.on(Node.EventType.TOUCH_START,slide);
    track.on(Node.EventType.TOUCH_MOVE,slide);
    track.on(Node.EventType.TOUCH_END,(e:EventTouch)=>{
      slide(e);
      if(current!==levels[key])send({levels:{...levels,[key]:current}});
    });
    track.on(Node.EventType.TOUCH_CANCEL,()=>{current=levels[key];paint();v.audio.preview(levels);});
  });
  u.button('恢复默认',x+(width-144)/2,y+218,144,46,()=>send({levels:defaultLevels,music:true,sound:true,voice:true}),green,'#FFF4D4','',17,v.busy);
}
