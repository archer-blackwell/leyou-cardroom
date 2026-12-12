import {EventTouch,Node,Tween,UIOpacity,UITransform,Vec3,tween} from 'cc';
import {Surface} from './Surface';

export interface Move {from:number;to:number;seat:number;piece:number;captured:number;swapped?:boolean}
export interface Board {width:number;height:number;cells:(number|null)[];initial:(number|null)[];legal:Move[];moves:Move[]}
type Game='gomoku'|'xiangqi'|'checkers';
interface Finish {base:string;positive:string;negative:string;silverFirst:boolean}
type Palette=Record<string,Record<string,string>>;
export function boardFinish(game:Game,material:Palette|undefined,equipped?:string):Finish{
  const classic=material?.board?.[game]||'rosewood';
  const skin=equipped==='wood-board'||equipped==='marble-board'||equipped==='porcelain-board'?
    material?.skins?.[equipped]||(equipped==='wood-board'?'walnut':equipped==='porcelain-board'?'porcelain':'marble'):classic;
  const piece=material?.piece?.[game];
  const [positive,negative]=game==='gomoku'?(piece==='jade-obsidian'?['whitejade','obsidian']:['obsidian','whitejade']):
    game==='xiangqi'?(piece==='agate-ink-satin'?['agate-satin','inkjade-satin']:['agate','inkjade']):
    (piece==='glass-lake'?['amethyst','aqua']:['amber','peacock']);
  return {base:skin==='marble'||skin==='porcelain'||skin==='walnut'?skin:'hongmu',positive,negative,silverFirst:material?.ink?.xiangqi==='silver-gold'};
}
interface State {
  game:Game;board:Board;cells:(number|null)[];style:Finish;left:number;top:number;size:number;mountHeight:number;
  last?:number;fresh:boolean;selected:number;interactive:boolean;
  choose:(id:number)=>void;move:(from:number,to:number)=>void;land:()=>void;
}
const point=(x:number,y:number)=>new Vec3(x,y,0);

// The engravings use the same centered 7/8 field as tools/board-art/engrave.py.
export function renderBoard(u:Surface,s:State){
  const {game,board:b,size,cells,style}=s,go=game==='gomoku',chess=game==='xiangqi';
  const base=u.icon('panel-'+style.base,s.left,s.top-(s.mountHeight-size)/2,size,s.mountHeight);base.name='棋枰边框';
  const art=(key:string,x:number,y:number,w:number,h=w,parent=base)=>{
    const n=u.icon(key,0,0,w,h);n.setParent(parent);n.setPosition(x,y);return n;
  };
  art('grid-'+game,0,0,size);
  const step=size*.875/(game==='checkers'?8*Math.sqrt(3):Math.max(b.width,b.height)-1);
  const pts=cells.map((_,i)=>{
    const col=i%b.width-(b.width-1)/2,row=Math.floor(i/b.width)-(b.height-1)/2;
    return game==='checkers'?point(step*(col+row/2),-step*row*Math.sqrt(3)/2):point(step*col,-step*row);
  });
  const d=step*(go?1.05:1.08),pieces=new Map<number,Node>();
  function stone(i:number,value:number){
    const p=pts[i],n=art('carver-'+(value>0?style.positive:style.negative),p.x,p.y,d);
    if(chess){
      const silver=(value>0)===style.silverFirst;
      art('glyph-'+(silver?'silver':'gold')+'-'+(value>0?0:1)+'-'+Math.abs(value),0,d*.025,d*.80,d*.80,n);
    }
    return n;
  }
  const last=s.last;
  if(last!==undefined){const p=pts[last];art('fx-last',p.x,p.y,d*1.32);}
  for(let i=0;i<cells.length;i++){
    const value=cells[i];if(!value)continue;
    const n=stone(i,value);pieces.set(i,n);
    if(i===last&&s.fresh){
      const rest=n.position.clone();n.setPosition(rest.x,rest.y+step*.44);n.setScale(.96,1.035,1);
      tween(n).to(.11,{position:rest},{easing:'quadIn'}).call(()=>{
        s.land();
        const origin=base.position.clone();
        tween(base).to(.025,{position:point(origin.x,origin.y-1.1)}).to(.025,{position:origin}).start();
      }).to(.045,{scale:new Vec3(1.035,.96,1)},{easing:'sineOut'}).to(.085,{scale:Vec3.ONE},{easing:'sineOut'}).start();
    }
  }
  if(game==='checkers'){
    // Drift a small specular highlight across one glass marble per side.
    const keys=[...pieces.keys()];
    for(const side of [1,-1]){
      const i=last!==undefined&&cells[last]===side?last:keys.find(k=>cells[k]===side);
      if(i===undefined)continue;
      const glint=art('fx-star',-d*.16,d*.12,d*.28,d*.28,pieces.get(i));
      const alpha=glint.addComponent(UIOpacity);alpha.opacity=0;
      tween(glint).repeatForever(tween<Node>().set({position:point(-d*.16,d*.12)}).delay(side>0?1.4:2.4).to(1,{position:point(d*.12,d*.22)},{easing:'sineInOut'}).delay(2.2)).start();
      tween(alpha).repeatForever(tween<UIOpacity>().delay(side>0?1.4:2.4).to(.46,{opacity:153}).to(.54,{opacity:0}).delay(2.2)).start();
    }
  }
  if(!s.interactive)return;
  const over=new Node('落点');over.layer=base.layer;base.addChild(over);
  const tr=over.addComponent(UITransform);tr.setContentSize(size,size);
  const legal=new Map<number,Set<number>>();
  for(const m of b.legal){if(!legal.has(m.from))legal.set(m.from,new Set());legal.get(m.from)!.add(m.to);}
  const nearest=(ev:EventTouch)=>{
    const p=ev.getUILocation(),q=tr.convertToNodeSpaceAR(point(p.x,p.y));let best=-1,dist=(step*.59)**2;
    for(let i=0;i<pts.length;i++){if(cells[i]===null)continue;
      const ds=(pts[i].x-q.x)**2+(pts[i].y-q.y)**2;if(ds<dist){dist=ds;best=i;}}
    return best;
  };
  const markers:Node[]=[];
  const shadow=art('fx-shadow',0,0,d*1.30),shine=art('fx-reflection',0,0,d*1.27),hover=art('fx-ripple',0,0,d*1.04);
  shadow.active=shine.active=hover.active=false;
  const shineOpacity=shine.addComponent(UIOpacity);shineOpacity.opacity=168;
  tween(shineOpacity).repeatForever(tween<UIOpacity>().to(1.3,{opacity:238},{easing:'sineInOut'}).to(1.3,{opacity:168},{easing:'sineInOut'})).start();
  let source=-1,down=-1,started=0,dragging=false,preview:Node|null=null,hoverId=-1;
  function highlight(id:number){
    if(hoverId===id)return;
    hoverId=id;hover.active=id>=0;
    if(id>=0){
      hover.setPosition(pts[id]);hover.setScale(.82,.82,1);
      Tween.stopAllByTarget(hover);tween(hover).to(.22,{scale:Vec3.ONE},{easing:'sineOut'}).start();
    }
  }
  function select(id:number){
    if(source===id)return;
    if(source>=0){const prev=pieces.get(source);if(prev){Tween.stopAllByTarget(prev);
      tween(prev).to(.12,{position:pts[source],scale:Vec3.ONE},{easing:'sineOut'}).start();}}
    source=id;s.choose(id);highlight(-1);
    let count=0;
    if(id>=0){
      const p=pts[id],n=pieces.get(id)!;
      for(const target of legal.get(id)||[]){
        const marker=markers[count]||art('fx-socket',0,0,step*.42);
        marker.setPosition(pts[target]);marker.active=true;markers[count++]=marker;
      }
      shadow.setPosition(p.x,p.y-step*.035);shine.setPosition(p.x,p.y+step*.10);
      // Shade the contact patch underneath the lifted counter, leaving the inscription fully visible.
      n.setSiblingIndex(base.children.length-1);Tween.stopAllByTarget(n);
      tween(n).to(.13,{position:point(p.x,p.y+step*.12),scale:new Vec3(1.035,1.035,1)},{easing:'sineOut'}).start();
    }
    markers.slice(count).forEach(n=>n.active=false);
    shadow.active=shine.active=id>=0;
  }
  if(s.selected>=0&&pieces.has(s.selected)&&legal.has(s.selected))select(s.selected);
  function putDown(){
    if(preview){preview.destroy();preview=null;}
    if(source>=0&&dragging){pieces.get(source)!.active=true;
      const p=pts[source];pieces.get(source)!.setPosition(p.x,p.y+step*.12);shine.setPosition(p.x,p.y+step*.1);}
    dragging=false;highlight(-1);
  }
  over.on(Node.EventType.TOUCH_START,(ev:EventTouch)=>{
    down=nearest(ev);started=Date.now();
    if(down<0){select(-1);return;}
    if(!go&&legal.has(down))select(down);
    highlight(legal.get(source)?.has(down)?down:-1);
  });
  over.on(Node.EventType.TOUCH_MOVE,(ev:EventTouch)=>{
    if(down<0)return;
    const i=nearest(ev);
    if(Date.now()-started>=180&&(go||source===down)&&i!==down){
      const p=ev.getUILocation(),q=tr.convertToNodeSpaceAR(point(p.x,p.y));
      if(!dragging){
        dragging=true;preview=go?stone(down,b.moves.length%2===0?1:-1):null;
        if(!go)Tween.stopAllByTarget(pieces.get(source)!);
      }
      const n=preview||pieces.get(source)!;
      n.setPosition(q.x,q.y+step*.13);n.setScale(1.055,1.055,1);
      if(!go)shine.setPosition(q.x,q.y+step*.12);
    }
    highlight(legal.get(source)?.has(i)?i:-1);
  });
  over.on(Node.EventType.TOUCH_CANCEL,()=>{putDown();down=-1;});
  over.on(Node.EventType.TOUCH_END,(ev:EventTouch)=>{
    const to=nearest(ev),valid=down>=0&&(down===to||Date.now()-started>=180)&&legal.get(source)?.has(to);
    putDown();down=-1;
    if(valid){const from=source;select(-1);s.move(from,to);}
  });
}
