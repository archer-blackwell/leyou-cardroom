import {Color,Node,Rect,Size,Sprite,SpriteFrame,Texture2D,UITransform} from 'cc';

// A filled Cocos Graphics owns a large dedicated vertex/index buffer. These
// nine-slice masks keep the UI and pooled decorations on one shared texture.
const radii=[48,40,32,24,20,16,12,10,8,6,5,4,3,2,0];
const masks=new Map<number,SpriteFrame>();
const clamp=(n:number)=>Math.max(0,Math.min(1,n));

function makeMasks(){
  const width=512,height=256,pixels=new Uint8Array(width*height*4);
  const texture=new Texture2D();
  texture.reset({width,height,format:Texture2D.PixelFormat.RGBA8888});
  texture.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE,Texture2D.WrapMode.CLAMP_TO_EDGE);
  let x=0,y=0,row=0;
  for(const r of radii){
    const inset=r+1,size=2*inset+1,cell=size+2,half=size/2;
    for(const line of [0,1]){
      if(x+cell>width){x=0;y+=row;row=0;}
      // One-pixel extrusion keeps the edges clean under linear filtering.
      for(let j=-1;j<=size;j++)for(let i=-1;i<=size;i++){
        const dx=Math.abs(Math.max(0,Math.min(size-1,i))+.5-half)-(half-r);
        const dy=Math.abs(Math.max(0,Math.min(size-1,j))+.5-half)-(half-r);
        const distance=Math.hypot(Math.max(0,dx),Math.max(0,dy))+Math.min(0,Math.max(dx,dy))-r;
        const coverage=clamp(.5-distance)-(line?clamp(-.5-distance):0);
        const pos=((y+1+j)*width+x+1+i)*4;
        pixels[pos]=pixels[pos+1]=pixels[pos+2]=255;pixels[pos+3]=Math.round(255*coverage);
      }
      const frame=new SpriteFrame();frame.packable=false;frame.texture=texture;
      frame.rect=new Rect(x+1,y+1,size,size);frame.originalSize=new Size(size,size);
      frame.insetLeft=frame.insetRight=frame.insetTop=frame.insetBottom=inset;
      masks.set(r*2+line,frame);x+=cell;row=Math.max(row,cell);
    }
  }
  texture.uploadData(pixels);
}

export function putShape(parent:Node,name:string,x:number,y:number,w:number,h:number,r:number,color:string,line=false):Node{
  if(!masks.size)makeMasks();
  const limit=Math.max(0,Math.min(r,w/2,h/2));
  const radius=radii.reduce((best,n)=>Math.abs(n-limit)<Math.abs(best-limit)?n:best);
  let node=parent.getChildByName(name);
  if(!node){node=new Node(name);parent.addChild(node);node.layer=parent.layer;node.addComponent(UITransform);node.addComponent(Sprite);}
  const sprite=node.getComponent(Sprite)!;
  sprite.sizeMode=Sprite.SizeMode.CUSTOM;sprite.type=Sprite.Type.SLICED;
  sprite.spriteFrame=masks.get(radius*2+Number(line))!;sprite.color=new Color().fromHEX(color);
  node.active=true;node.setPosition(x,y);node.getComponent(UITransform)!.setContentSize(w,h);
  return node;
}