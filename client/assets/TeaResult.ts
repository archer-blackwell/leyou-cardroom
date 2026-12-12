import {UIOpacity} from 'cc';
import {Surface,ink,paper} from './Surface';
import {lossWaiver} from './TeaFortune';
import {reveal} from './TeaMotion';

interface ResultView {
  ui:Surface;w:number;h:number;top:number;bottom:number;data:any;notice:string;busy:boolean;
  run(action:any):void;practice():void;enter():void;
}
export function resultScreen(v:ResultView,back:()=>void,replay?:()=>void){
  const {ui:u,w,h,top,bottom,data:d}=v,t=d.table,r=t.result,i=t.seat,p=t.perks;
  const win=t.variant?t.won:(t.winner===t.landlord)===(i===t.landlord);
  const net=(r?.amounts?.[i]??(r?.received?r.received[i]-r.paid[i]:r?.bonuses?.[i]??r?.bonus??0))-(t.fee||0)+(p?.double||0)+(p?.refunded||0);
  const offer=!!(p?.loss&&(d.bag?.['loss-waiver']||p.refunded)),cy=(top+h-bottom)/2;
  u.dim(w,h);
  if(win)u.icon('rays',w/2-285,cy-305,570,570).addComponent(UIOpacity).opacity=164;
  const title=t.draw?'平分秋色':win?'本局获胜':'本局结束',y=cy-(offer?188:154);
  u.label(title,0,y+3,w,58,40,'#6B3919');
  u.label(title,0,y,w,58,40,win?'#FFE39A':'#F5E5C6');
  const token=u.skin('jade-pad',w/2-89,y+63,178,104);
  u.icon('ingot',w/2-30,y+69,60,53).setParent(token,true);
  u.label((net>0?'+':'')+net+' 元宝',w/2-85,y+117,170,37,25,win?'#FFDE91':'#FFEFDA').setParent(token,true);
  if(win)reveal(token,-w,0,.48);
  u.box('结算余额',w/2-205,y+171,410,38,'#1C352FC9','',14);
  u.label((p?.double?'双倍卡 +'+p.double+'　':'')+'余额 '+d.coins+' 元宝　·　'+d.points+' 积分'+(t.fee?'　台费 '+t.fee:''),0,y+171,w,38,17,'#FFF5DD');
  if(offer){
    u.panel(w/2-223,y+207,446,101);
    lossWaiver(v,w/2-198,y+232,396);
  }
  const by=y+(offer?318:237),width=replay?172:213,x=w/2-(width+14)*(replay?1.5:1)+7;
  u.button('回大厅',x,by,width,51,back,paper,ink);
  if(replay)u.button('复盘',w/2-width/2,by,width,51,replay,paper,ink);
  u.button('再来一局',w-x-width,by,width,51,()=>t.practice||t.entryMode==='practice'?v.practice():v.enter(),'gold','#5D320C');
  reveal(u.root,0,win?-14:10,.31);

}
