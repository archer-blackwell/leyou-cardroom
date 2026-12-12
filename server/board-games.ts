import {createHash} from 'node:crypto';

export const boardGames=['五子棋','象棋','跳棋'];
export const isBoardGame=(v:string)=>boardGames.includes(v);
export type BoardPoint=number|null;
export interface Step {from:number;to:number}
export interface BoardMove extends Step {seat:number;piece:number;captured:number;swapped?:boolean;check?:boolean}
export interface Board {
  width:number;height:number;cells:BoardPoint[];initial:BoardPoint[];moves:BoardMove[];positions:string[];
}
const straight=[[0,1],[0,-1],[1,0],[-1,0]];
const diagonal=[[1,1],[1,-1],[-1,-1],[-1,1]];
const hex=[...straight,[1,-1],[-1,1]];
const sign=(seat:number)=>seat===0?1:-1;
const rankOf=(id:number,w:number)=>Math.floor(id/w);
function point(b:Board,x:number,y:number){
  return x>=0&&x<b.width&&y>=0&&y<b.height?y*b.width+x:-1;
}
function offset(b:Board,id:number,dx:number,dy:number){
  return point(b,id%b.width+dx,rankOf(id,b.width)+dy);
}
function position(b:Board,turn:number){
  return createHash('sha256').update(b.cells.join(',')+';'+turn).digest('base64url');
}
export function createBoard(game:string):Board{
  const width=game==='五子棋'?15:game==='象棋'?9:17,height=game==='象棋'?10:width;
  const cells:BoardPoint[]=Array(width*height).fill(0);
  if(game==='象棋'){
    const row=[5,4,3,2,1,2,3,4,5];
    for(const seat of [0,1]){
      const color=sign(seat),at=(x:number,y:number)=>9*(seat===1?y:9-y)+x;
      row.forEach((p,x)=>cells[at(x,0)]=color*p);
      for(const x of [1,7])cells[at(x,2)]=6*color;
      for(const x of [0,2,4,6,8])cells[at(x,3)]=7*color;
    }
  }else if(game==='跳棋'){
    for(let i=0;i<cells.length;i++){
      const q=i%width-8,r=rankOf(i,width)-8,s=-q-r;
      if([q,r,s].filter(n=>Math.abs(n)<=4).length<2)cells[i]=null;
      else cells[i]=r>4?1:r< -4?-1:0;
    }
  }
  const b:Board={width,height,cells,initial:[...cells],moves:[],positions:[]};
  b.positions.push(position(b,0));return b;
}

function checkersSteps(b:Board,from:number){
  const found=new Set<number>(),visited=new Set([from]),queue=[from];
  const color=b.cells[from]!;
  // The final landing may exchange with a camper in our goal. It cannot continue jumping.
  const exchange=(to:number)=>b.initial[from]!==-color&&b.initial[to]===-color&&b.cells[to]===-color;
  for(const [dx,dy] of hex){
    const to=offset(b,from,dx,dy);
    if(b.cells[to]===0||exchange(to))found.add(to);
  }
  // Adjacent moves end the turn. Only landings reached by jumps can be extended.
  for(let i=0;i<queue.length;i++)for(const [dx,dy] of hex){
    const middle=offset(b,queue[i],dx,dy),to=offset(b,queue[i],2*dx,2*dy);
    if(middle===from||!b.cells[middle]||visited.has(to))continue;
    if(exchange(to)){found.add(to);continue;}
    if(b.cells[to]!==0)continue;
    visited.add(to);queue.push(to);found.add(to);
  }
  return [...found];
}

function chineseSteps(b:Board,from:number){
  const piece=b.cells[from]!,color=Math.sign(piece),x=from%9,y=rankOf(from,9),steps:number[]=[];
  const add=(dx:number,dy:number)=>{
    const to=point(b,x+dx,y+dy);
    if(to!==-1&&Math.sign(b.cells[to]!)!==color)steps.push(to);
  };
  const ray=(dx:number,dy:number,cannon:boolean)=>{
    let screen=false;
    for(let d=1;;d++){
      const to=point(b,x+d*dx,y+d*dy);
      if(to<0)break;
      const target=b.cells[to]!;
      if(!target){if(!screen)steps.push(to);continue;}
      if(cannon&&!screen){screen=true;continue;}
      if(Math.sign(target)!==color)steps.push(to);
      break;
    }
  };
  switch(Math.abs(piece)){
    case 1:case 2:
      for(const [dx,dy] of Math.abs(piece)===1?straight:diagonal){
        if(x+dx<3||x+dx>5||(color>0?y+dy<7:y+dy>2))continue;
        add(dx,dy);
      }
      if(Math.abs(piece)===1){
        for(let d=1;;d++){
          const to=point(b,x,y-color*d);if(to<0)break;
          if(b.cells[to]){if(b.cells[to]===-color)steps.push(to);break;}
        }
      }
      break;
    case 3:
      for(const [dx,dy] of diagonal){
        if((color>0?y+2*dy<5:y+2*dy>4)||b.cells[point(b,x+dx,y+dy)]!==0)continue;
        add(2*dx,2*dy);
      }
      break;
    case 4:
      for(const [dx,dy] of straight){
        if(b.cells[point(b,x+dx,y+dy)]!==0)continue;
        for(const side of [-1,1])add(dx*2+dy*side,dy*2+dx*side);
      }
      break;
    case 5:case 6:for(const [dx,dy] of straight)ray(dx,dy,Math.abs(piece)===6);break;
    case 7:add(0,-color);if(color>0?y<=4:y>=5){add(1,0);add(-1,0);}break;
  }
  return steps;
}
function checked(b:Board,seat:number){
  const king=b.cells.indexOf(sign(seat));if(king<0)return true;
  return b.cells.some((v,i)=>!!v&&Math.sign(v)!==sign(seat)&&chineseSteps(b,i).includes(king));
}
function simulate<T>(b:Board,step:Step,value:()=>T,swap=false){
  const {from,to}=step,p=b.cells[from],target=b.cells[to];b.cells[from]=swap?target:0;b.cells[to]=p;
  try{return value();}finally{b.cells[from]=p;b.cells[to]=target;}
}
export function boardSteps(game:string,b:Board,seat:number):Step[]{
  const moves:Step[]=[];
  b.cells.forEach((piece,from)=>{
    if(game==='五子棋'){if(piece===0)moves.push({from:-1,to:from});return;}
    if(!piece||Math.sign(piece)!==sign(seat))return;
    for(const to of game==='跳棋'?checkersSteps(b,from):chineseSteps(b,from)){
      const step={from,to};
      if(game!=='象棋'||simulate(b,step,()=>!checked(b,seat)))moves.push(step);
    }
  });
  return moves;
}

function gomokuLine(b:Board,p:number,color:number,dx:number,dy:number){
  let count=1,ends=0;
  for(const d of [-1,1]){
    let n=1,c;
    while((c=b.cells[offset(b,p,n*d*dx,n*d*dy)])===color)n++;
    count+=n-1;if(c===0)ends++;
  }
  return {count,ends};
}
const axes=[[1,0],[0,1],[1,1],[-1,1]];
function lineScore(b:Board,to:number,color:number){
  return axes.reduce((total,[x,y])=>{
    const {count,ends}=gomokuLine(b,to,color,x,y);
    return total+(count>=5?100000:ends?Math.pow(9,count-1)*ends:0);
  },0);
}
const value=[0,9999,23,24,45,94,48,12];
const hexDistance=(x:number,y:number)=>Math.max(Math.abs(x),Math.abs(y),Math.abs(x+y));
export function boardBot(game:string,b:Board,seat:number):Step{
  const moves=boardSteps(game,b,seat),color=sign(seat);
  if(!moves.length)throw Error('无可用落点');
  let best=moves[0],max=-Infinity;
  for(const m of moves){
    let score=0;
    if(game==='五子棋'){
      score=lineScore(b,m.to,color)*1.14+lineScore(b,m.to,-color);
      score-=.02*(Math.abs(m.to%15-7)+Math.abs(rankOf(m.to,15)-7));
    }else if(game==='象棋'){
      const capture=Math.abs(b.cells[m.to]!),piece=Math.abs(b.cells[m.from]!);
      score=simulate(b,m,()=>{
        const attacked=b.cells.some((v,i)=>!!v&&Math.sign(v)===-color&&chineseSteps(b,i).includes(m.to));
        const advance=(rankOf(m.from,9)-rankOf(m.to,9))*color;
        return value[capture]-(attacked?value[piece]*.8:0)+(checked(b,1-seat)?4:0)
          +advance*(piece===7?2:1)+(4-Math.abs(m.to%9-4))*.25;
      });
    }else{
      const goals=b.initial.flatMap((v,i)=>v===-color&&b.cells[i]!==color?[i]:[]);
      const cost=(p:number)=>Math.min(...goals.map(g=>hexDistance(g%17-p%17,rankOf(g,17)-rankOf(p,17))));
      const fromRow=rankOf(m.from,17),toRow=rankOf(m.to,17);
      score=(cost(m.from)-cost(m.to))*4+(fromRow-toRow)*color*2+cost(m.from)*.22;
      if(b.initial[m.from]===-color&&b.initial[m.to]!==-color)score-=28;
    }
    if(game!=='五子棋'){
      const key=simulate(b,m,()=>position(b,1-seat),game==='跳棋');
      if(b.positions.includes(key))score-=35;
    }
    if(score>max){max=score;best=m;}
  }
  return best;
}

export function takeBoardTurn(game:string,b:Board,seat:number,step:Step){
  if(!Number.isInteger(step.from)||!Number.isInteger(step.to)||!boardSteps(game,b,seat).some(m=>m.from===step.from&&m.to===step.to))
    throw Error('此处不能落子');
  const {from,to}=step,color=sign(seat),piece=from<0?color:b.cells[from]!,captured=b.cells[to]!;
  const swapped=game==='跳棋'&&captured!==0;
  if(from>=0)b.cells[from]=swapped?captured:0;
  b.cells[to]=piece;
  const rec:BoardMove={from,to,seat,piece,captured};
  if(swapped)rec.swapped=true;
  b.moves.push(rec);
  let turn=1-seat,winner:number|null=null,status='等待落子';
  if(game==='五子棋'){
    if(axes.some(([dx,dy])=>gomokuLine(b,to,color,dx,dy).count>=5))winner=seat;
    else if(!b.cells.includes(0))winner=-1;
  }else if(game==='象棋'){
    rec.check=checked(b,turn);
    if(Math.abs(captured)===1||!boardSteps(game,b,turn).length)winner=seat;
    else if(rec.check)status='将军';
  }else{
    if(b.initial.every((v,i)=>v!==-color||b.cells[i]===color))winner=seat;
    else if(swapped&&b.initial.every((v,i)=>v!==color||b.cells[i]===-color))winner=turn;
    else if(!boardSteps(game,b,turn).length){
      if(!boardSteps(game,b,seat).length)winner=-1;
      else{turn=seat;status='对手无路可走，自动跳过';}
    }
  }
  if(game!=='五子棋'){
    const key=position(b,turn),first=b.positions.indexOf(key);
    if(winner===null&&first>=0&&b.positions.lastIndexOf(key)!==first){
      // Repeated perpetual checks lose; other threefold repetitions draw in the tea-room ruleset.
      const cycle=b.moves.slice(first),checker=[0,1].filter(s=>{
        const turns=cycle.filter(m=>m.seat===s);return turns.length>0&&turns.every(m=>m.check);
      });
      winner=game==='象棋'&&checker.length===1?1-checker[0]:-1;
    }
    b.positions.push(key);
    if(winner===null&&game==='象棋'&&b.moves.length>=120&&b.moves.slice(-120).every(m=>!m.captured))winner=-1;
    if(winner===null&&game==='跳棋'&&b.moves.length>=500)winner=-1;
  }
  if(winner!==null)status=winner===-1?'和棋':'对局结束';
  return {turn,winner,status};
}

