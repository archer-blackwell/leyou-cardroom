// A room snapshot may contain messages already heard locally or on an earlier poll.
export interface SeatPhrase {seq:string; cue:string; seat:number; at:number}
export const bubbleMs=2600;

export class TableSpeech {
  private room='';
  private heard=new Map<string,number>();
  bubbles=new Map<number,{seq:string;text:string;until:number}>();

  enter(id:string){
    if(id===this.room)return;
    this.room=id;this.heard.clear();this.bubbles.clear();
  }
  accept(event:SeatPhrase,text:string,localAt:number,now:number){
    for(const [key,until] of this.heard)if(until<=now)this.heard.delete(key);
    if(!Number.isFinite(localAt)||now-localAt>=bubbleMs||this.heard.has(event.seq))return false;
    const until=Math.min(localAt,now)+bubbleMs;
    this.heard.set(event.seq,now+15000);
    const current=this.bubbles.get(event.seat);
    if(current&&current.until>until)return false;
    this.bubbles.set(event.seat,{seq:event.seq,text,until});
    return true;
  }
  clearSeat(seat:number,key:string){
    if(this.bubbles.get(seat)?.seq===key)this.bubbles.delete(seat);
  }
}
