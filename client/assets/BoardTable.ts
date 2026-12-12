import {boardFinish,renderBoard} from './BoardCarving';
import type {Board} from './BoardCarving';
import {Surface,ink,paper} from './Surface';
import {trustPlate,trustControls} from './TrustDisplay';
import {lossWaiver} from './TeaFortune';

export const boardNames=['五子棋','象棋','跳棋'];
export const boardRules:Record<string,string[]>={
  五子棋:['双方轮流落一子。','横、竖或斜线连成五子即胜。'],
  象棋:['红方先行，依棋种走子。','将帅不得照面，不能走入将军。','将死或困毙对手即胜。'],
  跳棋:['双方各执十子，目标是对面的营地。','可向相邻空位移动，或隔一子连续跳。','目标营有对手时可换位，十子进营即胜。']
};
interface BoardView {ui:Surface;w:number;h:number;top:number;bottom:number;data:any;busy:boolean;
  notice:string;home:boolean;chosen:string;audio:{cue(s:string):void};draw():void;open(s:string):void;run(c:any):void;
  tableAction(f:()=>void):void;practice():void;enter():void}
export class BoardTable {
  private room='';private cursor:number|null=null;private selected=-1;private seen=0;
  draw(v:BoardView,recovering:boolean){
    const {ui:u,w,h,top,bottom}=v,t=v.data.table,b:Board=t.board;
    v.chosen=t.variant;
    if(this.room!==t.id){this.room=t.id;this.selected=-1;this.cursor=null;this.seen=b.moves.length;}
    const done=t.phase==='done',review=done&&this.cursor!==null,at=review?this.cursor!:b.moves.length;
    const fresh=!recovering&&b.moves.length===this.seen+1;this.seen=b.moves.length;
    if(fresh||v.data.trusted||recovering||t.turn!==t.seat||done)this.selected=-1;
    const game=t.variant==='象棋'?'xiangqi':t.variant==='跳棋'?'checkers':'gomoku';
    const finish=boardFinish(game,v.data.materials,v.data.equipped?.board);
    const waiver=done&&!review&&!!t.perks?.loss&&(t.perks.refunded||v.data.bag?.['loss-waiver']);
    const reserve=waiver?191:done?132:v.data.trusted?100:80;
    const end=h-bottom,mid=top+108;
    const mount=game==='xiangqi'?1.14:1.07;
    const size=Math.max(86,Math.min(w-24,(end-mid-reserve)/mount));
    const y=mid+Math.max(0,(end-mid-size-reserve)/2);
    u.section('棋席题头',[w,h,top,t.id,t.phase,t.version,t.seats,t.turnDeadline,review,v.data.coins,v.data.points],()=>{
      u.left(t.variant,14,top,w*.3,30,24,'#F6ECD5');
      u.left(t.entryMode==='practice'?'练习茶席':t.tierName||'竹韵茶席',14,top+28,w*.27,20,12,'#E8D8B2');
      u.assets(w*.28,top+2,w*.72-60,38,v.data);
      u.button(done?'规则':'菜单',w-55,top,47,44,()=>v.open(done?'rules':'tableMenu'),paper,ink,'',14);
      for(let i=0;i<2;i++){
        const seat=i===0?t.seat:1-t.seat,p=t.seats?.[seat],x=i===0?16:w/2+6,yy=top+50;
        u.avatar(p?.avatar||'guest0',x,yy,38,38,p?.equipped?.frame);
        u.left((i===0?'我 · ':'')+(p?.name||'茶友'),x+43,yy,w/2-67,37,14,'#FFF3DA');
        if(p?.trusted||p?.trustee)trustPlate(u,x,yy);
        if(!done&&t.turn===seat)u.turnClock(t.turnDeadline+(t.clockOffset||0),(t.turnSeconds||15)*1000,x-2,yy-2,42,t.turnDeadline);
      }
    });
    let cells=b.cells;
    if(review){cells=b.initial.slice();for(const m of b.moves.slice(0,at)){if(m.from>=0)cells[m.from]=m.swapped?m.captured:0;cells[m.to]=m.piece;}}
    u.section('棋枰',[w,h,y,size,finish,t.id,t.version,at,review,v.data.trusted,recovering],()=>{
      const interactive=!done&&t.seat===t.turn&&!v.data.trusted&&!recovering;
      renderBoard(u,{game,board:b,cells,style:finish,size,mountHeight:size*mount,left:(w-size)/2,top:y,last:b.moves[at-1]?.to,
        selected:this.selected,fresh:fresh&&!review,interactive,choose:id=>{this.selected=id;},
        move:(from,to)=>{if(!v.busy)v.tableAction(()=>v.run({kind:'move',room:t.id,version:t.version,action:{kind:'board',from,to}}));},
        land:()=>v.audio.cue(game==='xiangqi'?'wood-place':'glass-place')});
    });
    u.section('棋席操作',[w,h,end,t.id,t.version,t.turn,done,review,at,t.result,t.perks,v.notice,v.busy,v.data.trusted,t.trustDeadline],()=>{
      const tip=review?'第 '+at+' / '+b.moves.length+' 手':done?(t.draw?'和棋':t.won?'胜局':'负局'):v.notice||(t.turn===t.seat?(t.variant==='五子棋'?'轮到你 · 轻点交点落子':'轮到你 · 按住棋子拖向亮点'):'等候茶友落子');
      if(done||!v.data.trusted)u.label(tip,14,end-(done?reserve-11:65),w-28,29,18,'#FFF3D6');
      const buttonW=(w-40)/3;
      if(!done){if(v.data.trusted)trustControls(u,18,end-83,w-36,t,()=>v.run({kind:'trustee',room:t.id,enabled:false}));return;}
      if(review){
        const cw=(w-40)/3;
        [['上一步',-1],['下一步',1],['结算',0]].forEach(([label,delta],i)=>u.button(String(label),12+i*(cw+8),end-53,cw,46,()=>{
          this.cursor=delta?at+Number(delta):null;v.draw();},paper,ink,'',16,delta===-1&&at===0||delta===1&&at===b.moves.length));return;
      }
      const result=t.result,amount=result?.amounts?.[t.seat]??(result?.received?result.received[t.seat]-result.paid[t.seat]:result?.bonuses?.[t.seat]??result?.bonus??0);
      if(waiver){u.box('结算笺',14,end-122,w-28,65,paper,'#A78D63',8);lossWaiver(v,14,end-116,w-28);}
      const net=amount+(t.perks?.double||0)+(t.perks?.refunded||0)-(t.fee||0);
      u.label((net>=0?'+':'')+net+' 元宝',14,end-reserve+39,w-28,31,18,'#FFF3D6');
      u.button('回大厅',12,end-51,buttonW,46,()=>{v.home=true;v.draw();},paper,ink);
      u.button('复盘',20+buttonW,end-51,buttonW,46,()=>{this.cursor=0;v.draw();},paper,ink);
      u.button('再来一局',28+buttonW*2,end-51,buttonW,46,()=>t.entryMode==='practice'?v.practice():v.enter());
    });
  }
}
