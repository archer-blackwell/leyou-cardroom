// Waiters contain no game data. Each wake obtains a new snapshot scoped to the authenticated player.
const listeners=new Map<string,Set<()=>void>>();
export function notifyRoom(room:string){
  for(const wake of listeners.get(room)??[])wake();
}
export function notifyAllRooms(){
  for(const room of listeners.keys())notifyRoom(room);
}
export function listenRoom(room:string){
  let resolve!:()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  const group=listeners.get(room)??new Set<()=>void>();listeners.set(room,group);
  group.add(resolve);
  const timer=setTimeout(resolve,1500);
  return {promise,close(){
    clearTimeout(timer);group.delete(resolve);
    if(!group.size)listeners.delete(room);
  }};
}
