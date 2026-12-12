import {boardFinish,renderBoard} from './BoardCarving';
import type {Board} from './BoardCarving';
import {Surface,ink,paper} from './Surface';
import {trustPlate,trustControls} from './TrustDisplay';
import {resultScreen} from './TeaResult';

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
    const end=h-bottom,mount=game==='xiangqi'?1.14:1.07;
    const size=Math.min(w-396,(end-top-6)/mount),y=(end+top-size)/2;
    const rail=(w-size)/2,center=(top+end)/2;
    u.section('棋席题头',[w,h,top,t.id,t.phase,t.version,t.seats,t.turnDeadline,review,v.data.coins,v.data.points],()=>{
      u.left(t.variant,16,top+4,rail-22,38,31,'#FFEDC6');
      u.left(t.entryMode==='practice'?'练习茶席':t.tierName,17,top+43,rail-24,34,17,'#F6E2B7');
      u.button(done?'规则':'菜单',w-94,top+3,83,44,()=>v.open(done?'rules':'tableMenu'),paper,ink,'',16);
      u.assets(8,end-54,Math.min(334,rail-16),45,v.data);
      for(let i=0;i<2;i++){
        const seat=i===0?t.seat:1-t.seat,p=t.seats?.[seat],cx=i===0?rail/2:w-rail/2,yy=center-69;
        u.skin('jade-pad',cx-85,yy+73,170,60);
        u.avatar(p?.avatar||'guest0',cx-43,yy,86,86,p?.equipped?.frame);
        u.label((i===0?'我 · ':'')+(p?.name||'茶友'),cx-78,yy+84,156,37,17,'#FFF3DA');
        if(p?.trusted||p?.trustee)trustPlate(u,cx-55,yy);
        if(!done&&t.turn===seat)u.turnClock(t.turnDeadline+(t.clockOffset||0),(t.turnSeconds||15)*1000,cx-45,yy-2,90,t.turnDeadline);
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
    u.section('棋席操作',[w,h,end,t.id,t.version,t.turn,done,review,at,t.result,t.perks,v.notice,v.busy,v.data.coins,v.data.points,v.data.bag,v.data.trusted,t.trustDeadline],()=>{
      const x=w-rail+10,cw=rail-20;
      if(!done){
        if(v.data.trusted)trustControls(u,x,end-82,cw,t,()=>v.run({kind:'trustee',room:t.id,enabled:false}));
        else {
          u.skin('jade-pad',x,end-79,cw,70);
          u.label(t.turn===t.seat?'轮到你了':'等候茶友落子',x,end-74,cw,33,18,'#FFF3D6');
          u.label(t.variant==='五子棋'?'轻点交点落子':'按住棋子拖向亮点',x,end-45,cw,26,14,'#F9DC9E');
        }
        return;
      }
      if(review){
        u.label('第 '+at+' / '+b.moves.length+' 手',x,end-143,cw,32,19,'#FFF3D6');
        const width=(cw-6)/2;
        for(const [i,title] of ['上一步','下一步'].entries())u.button(title,x+i*(width+6),end-103,width,46,()=>{
          this.cursor=at+(i?1:-1);v.draw();
        },paper,ink,'',16,i?at===b.moves.length:at===0);
        u.button('返回结算',x,end-52,cw,46,()=>{this.cursor=null;v.draw();});return;
      }
      resultScreen(v,()=>{v.home=true;v.draw();},()=>{this.cursor=0;v.draw();});
    });
  }
}
