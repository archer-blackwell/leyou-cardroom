import {ImageAsset,JsonAsset,resources,SpriteFrame,Texture2D} from 'cc';
import {platform} from './Host';

type Rect=[number,number,number,number];
type Sheet={file:string;width:number;height:number;frames:Record<string,Rect>};
type Register=(tex:Texture2D,key:string,x:number,y:number,width:number,height:number)=>SpriteFrame;

export async function loadMaterialAtlas(makeTexture:(img:ImageAsset)=>Texture2D,register:Register){
  const api=platform().api;
  const [sheets]=await Promise.all([
    new Promise<Sheet[]>((resolve,reject)=>resources.load('tea/material-atlas',JsonAsset,(err,a)=>err?reject(err):resolve(a.json.sheets))),
    new Promise<void>((resolve,reject)=>api.loadSubpackage({name:'teaMaterials',success:resolve,fail:reject}))
  ]);
  await Promise.all(sheets.map(async sheet=>{
    const img=await new Promise<ImageAsset>((resolve,reject)=>{
      const image=api.createImage();
      image.onload=()=>resolve(new ImageAsset(image));image.onerror=reject;
      image.src='teaMaterials/'+sheet.file;
    });
    if(img.width!==sheet.width||img.height!==sheet.height)throw Error('桌面美术需要重新载入');
    const texture=makeTexture(img);
    for(const [key,rect] of Object.entries(sheet.frames))register(texture,key,...rect);
  }));
}
