// A lost WebGL device cannot draw its own recovery dialog. Relaunching the
// mini game creates a fresh device and restores the table from the server.
export function watchCanvas(host:any,canvas:HTMLCanvasElement|null,deviceLost:()=>boolean,
  silence:()=>void,room:()=>string|undefined){
  let foreground=true,pending=false,disposed=false,lossSeen=false,retryAt=0;
  const exit=()=>{(host.exitMiniProgram||host.exitGame)?.call(host,{});};
  const later=()=>{pending=false;retryAt=Date.now()+8000;};
  const prompt=()=>{
    if(disposed)return;
    const supported=typeof host.restartMiniProgram==='function';
    try{
      host.showModal({title:'恢复牌桌画面',content:supported?'重新打开后，会为您接回当前牌局。':'请退出后重新打开小游戏，牌局进度会保留。',
        confirmText:supported?'重新打开':'退出重进',cancelText:'离开',showCancel:supported,fail:later,
        success:(r:{confirm:boolean})=>{if(disposed)return;if(supported&&r.confirm)restart();else exit();}});
    }catch{later();}
  };
  const restart=()=>{
    if(disposed)return;
    if(!foreground){later();return;}
    try{host.setStorageSync('tea.renderRestartAt',Date.now());}catch{/* Storage is optional. */}
    try{host.restartMiniProgram({fail:prompt});}catch{prompt();}
  };
  const recover=()=>{
    if(disposed||pending||!foreground||Date.now()<retryAt)return;
    pending=true;
    try{silence();}catch{/* Native audio may already be interrupted. */}
    let recent=false;
    try{
      recent=Date.now()-Number(host.getStorageSync('tea.renderRestartAt')||0)<60000;
      const id=room();if(id)host.setStorageSync('tea.renderRoom',id);
    }catch{/* The signed-in session can also recover from its full snapshot. */}
    if(recent||!host.restartMiniProgram)prompt();else restart();
  };
  const lost=()=>{lossSeen=true;recover();};
  const check=()=>{if(!disposed&&foreground&&!pending&&(lossSeen||deviceLost()))lost();};
  const show=()=>{foreground=true;check();},hide=()=>{foreground=false;};
  canvas?.addEventListener?.('webglcontextlost',lost);
  host.onHide?.(hide);host.onShow?.(show);
  const timer=setInterval(check,2000);
  return ()=>{
    disposed=true;clearInterval(timer);canvas?.removeEventListener?.('webglcontextlost',lost);
    host.offHide?.(hide);host.offShow?.(show);
  };
}