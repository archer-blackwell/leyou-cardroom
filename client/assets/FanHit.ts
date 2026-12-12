export const handHitPadding=7;
export interface HandRect{x:number;y:number;w:number;h:number;angle:number}

// Prefer visible ink in paint order. Use the padded margin only in empty
// space, so a neighbour's larger touch target never steals a visible corner.
export function handAt<T extends HandRect>(rects:T[],x:number,y:number,padding=handHitPadding):T|undefined{
  let closest:T|undefined,distance=Infinity;
  for(let i=rects.length-1;i>=0;i--){
    const rect=rects[i],dx=x-rect.x-rect.w/2,dy=rect.y+rect.h/2-y;
    const a=rect.angle*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
    const ox=Math.max(0,Math.abs(dx*cos+dy*sin)-rect.w/2);
    const oy=Math.max(0,Math.abs(dy*cos-dx*sin)-rect.h/2);
    if(!ox&&!oy)return rect;
    const d2=ox*ox+oy*oy;
    if(d2<=padding*padding&&d2<distance){distance=d2;closest=rect;}
  }
  return closest;
}