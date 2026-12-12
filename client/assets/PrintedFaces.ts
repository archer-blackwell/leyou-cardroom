import {ImageAsset, JsonAsset, Rect, resources, Size, SpriteFrame, Texture2D} from 'cc';
import {loadMaterialAtlas} from './MaterialAtlas';
import {platform} from './Host';

type Cut = [number,number,number,number];
interface PrintLayout {image:string;width:number;height:number;impressions:Record<string,Cut>;impressionSize:[number,number];materials:Record<string,Cut>;materialSize:[number,number]}
const frames=new Map<string,SpriteFrame>();
let loading:Promise<void>|undefined;

function loadImage(file:string):Promise<ImageAsset>{
  return new Promise((ok,fail)=>{
    const image=platform().api.createImage();
    image.onload=()=>ok(new ImageAsset(image));
    image.onerror=fail;
    image.src='teaPrint/'+file;
  });
}
function loadLayout():Promise<PrintLayout>{
  return new Promise((ok,fail)=>resources.load('tea/playing-pieces',JsonAsset,(err,asset)=>{
    if(err)fail(err);else ok(asset.json as PrintLayout);
  }));
}
function texture(img:ImageAsset){
  const tex=new Texture2D();
  tex.image=img;
  tex.setWrapMode(Texture2D.WrapMode.CLAMP_TO_EDGE,Texture2D.WrapMode.CLAMP_TO_EDGE);
  return tex;
}
function storeFrame(tex:Texture2D,key:string,x:number,y:number,width:number,height:number){
  const frame=new SpriteFrame();
  frame.packable=false;
  frame.texture=tex;
  frame.rect=new Rect(x,y,width,height);
  frame.originalSize=new Size(width,height);
  frames.set(key,frame);return frame;
}
function icons(img:ImageAsset,rows:string[][],width:number,height:number){
  const tex=texture(img);
  rows.forEach((row,y)=>row.forEach((key,x)=>storeFrame(tex,key,x*width,y*height,width,height)));
}

async function loadPrint(){
  const [,layout]=await Promise.all([
    new Promise<void>((ok,fail)=>platform().api.loadSubpackage({name:'teaPrint',success:ok,fail})),
    loadLayout(),loadMaterialAtlas(texture,storeFrame),
  ]);
  const [pieces,stock,wares,furniture,ornaments,gift,outfits,favors,lobby,games,tiers,skills,effects,masks,porcelain]=await Promise.all([
    loadImage('card-impressions.png'),loadImage('card-materials.png'),loadImage('wares.png'),loadImage('tea-joinery.png'),loadImage('tea-ornaments.png'),loadImage('first-tea-gift.jpg'),loadImage('outfits.png'),loadImage('tea-favors.png'),
    loadImage('courtyard.jpg'),loadImage('tea-games.jpg'),loadImage('tea-tiers.jpg'),loadImage('tea-icons.png'),loadImage('tea-effects.png'),loadImage('tea-masks.png'),loadImage('porcelain.jpg'),
  ]);
  for(const [page,size,cuts] of [[pieces,layout.impressionSize,layout.impressions],[stock,layout.materialSize,layout.materials]] as const){
    if(page.width!==size[0]||page.height!==size[1])throw Error('牌面素材需要重新载入');
    const tex=texture(page);
    for(const [key,cut] of Object.entries(cuts))storeFrame(tex,key,...cut);
  }
  storeFrame(texture(lobby),'lake',0,0,1280,720);
  const art=texture(games);
  ['斗地主','够级','保皇','血战到底','推倒胡','跑得快','五子棋','象棋','跳棋'].forEach((key,i)=>storeFrame(art,'game-'+key,i%3*384+3,Math.floor(i/3)*384+3,378,378));
  const seats=texture(tiers);
  for(let i=0;i<4;i++)storeFrame(seats,'tier-'+i,i*320+3,3,314,634);
  icons(skills,[['mail','bag','shop','friends'],['chest','open','tea','keeper'],['shard','horn','ticket','hourglass'],['dice','pouch','quest','settings']],192,192);
  const fx=texture(effects);
  storeFrame(fx,'rays',0,0,254,254);
  storeFrame(fx,'gold-frame',264,17,238,224);
  storeFrame(fx,'gold-action',13,265,233,230);
  storeFrame(fx,'jade-pad',263,265,236,230);
  storeFrame(texture(porcelain),'panel-porcelain',0,0,porcelain.width,porcelain.height);
  const plates=texture(masks);
  let x=0,y=0,row=0;
  for(const r of [48,40,32,24,20,16,12,10,8,6,5,4,3,2,0]){
    const edge=r+1,side=2*edge+1,cell=side+2;
    for(const type of ['fill','line']){
      if(x+cell>512){x=0;y+=row;row=0;}
      const frame=storeFrame(plates,type+r,x+1,y+1,side,side);
      frame.insetLeft=frame.insetRight=frame.insetTop=frame.insetBottom=edge;
      x+=cell;row=Math.max(row,cell);
    }
  }
  const shadow=frames.get('牌影')!;
  shadow.insetLeft=shadow.insetRight=shadow.insetTop=shadow.insetBottom=18;
  icons(wares,[['ingot','leaf','lantern','teapot'],['back','frame','bubble','makeup'],['invite','coupon','shortticket','teamticket']],192,192);
  icons(favors,[['ad-pass','double-win','loss-waiver','fortune-slip']],160,160);
  const wardrobe=texture(outfits);
  for(const [index,sku] of ['frame','first-frame','rich-frame'].entries())storeFrame(wardrobe,'wear-'+sku,index*160,0,160,160);
  storeFrame(wardrobe,'wear-back',2,163,152,212);
  storeFrame(wardrobe,'wear-royal-back',163,163,152,212);
  storeFrame(wardrobe,'wear-play-effect',348,196,100,100);
  const wood=texture(furniture);
  storeFrame(wood,'panel',0,0,160,110);
  storeFrame(wood,'jade',256,0,256,64);
  storeFrame(wood,'rice',512,0,256,64);
  storeFrame(wood,'disabled',0,192,256,64);
  storeFrame(wood,'coinStrip',256,192,256,192);
  storeFrame(wood,'pointStrip',512,192,256,192);
  const seals=texture(ornaments);
  storeFrame(seals,'lamp-lit',0,0,112,176);
  storeFrame(seals,'lamp-ink',112,0,112,176);
  storeFrame(seals,'jade-seal',224,0,96,96);
  storeFrame(texture(gift),'gift-case',0,0,gift.width,gift.height);
}
export function preparePrint():Promise<void>{
  if(!loading)loading=loadPrint().catch(err=>{loading=undefined;throw err;});
  return loading;
}
export function printedFrame(key:string){
  return frames.get(key);
}
