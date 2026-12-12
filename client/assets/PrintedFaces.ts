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
  const [pieces,stock,wares,furniture,ornaments,gift,outfits,favors]=await Promise.all([
    loadImage('card-impressions.png'),loadImage('card-materials.png'),loadImage('wares.png'),loadImage('tea-joinery.png'),loadImage('tea-ornaments.png'),loadImage('first-tea-gift.jpg'),loadImage('outfits.png'),loadImage('tea-favors.png'),
  ]);
  for(const [page,size,cuts] of [[pieces,layout.impressionSize,layout.impressions],[stock,layout.materialSize,layout.materials]] as const){
    if(page.width!==size[0]||page.height!==size[1])throw Error('牌面素材需要重新载入');
    const tex=texture(page);
    for(const [key,cut] of Object.entries(cuts))storeFrame(tex,key,...cut);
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
