import {platform} from './Host';
import {uploadPortrait,uploadAvatarBytes} from './Api';
import {Surface,green} from './Surface';

declare const GameGlobal:{leyouAvatarAppId?:string};
export const regions=['山东','湖南','四川','广东','全国'];
const choose=<T>(xs:T[])=>xs[Math.floor(Math.random()*xs.length)];
const call=(api:any,name:string,options:Record<string,unknown>={})=>new Promise<any>((resolve,reject)=>{
  api[name]({...options,success:resolve,fail:(e:any)=>reject(Error(/cancel/i.test(e?.errMsg||'')?'':'操作未完成，请重试'))});
});
export async function grantedProfile(){
  const api=platform().api;
  try{
    if(!api?.getSetting||!api.getUserInfo)return {};
    const settings=await call(api,'getSetting');
    if(!settings.authSetting?.['scope.userInfo'])return {};
    const {userInfo:u}=await call(api,'getUserInfo');
    return {name:u?.nickName&&!['微信用户','用户','抖音用户','QQ用户'].includes(u.nickName)?u.nickName:'',
      avatarURL:/^https:\/\//.test(u?.avatarUrl||'')?u.avatarUrl:'',phone:/^\+?\d{7,15}$/.test(u?.phoneNumber||'')?u.phoneNumber:''};
  }catch{return {};}
}
async function originalPhoto(api:any){
  if(api.chooseMedia){const row=await call(api,'chooseMedia',{count:1,mediaType:['image'],sourceType:['album','camera']});return row.tempFiles[0].tempFilePath;}
  return (await call(api,'chooseImage',{count:1})).tempFilePaths[0];
}
export async function choosePortrait(){
  const api=platform().api;
  if(!api.cropImage){
    const id=typeof GameGlobal==='undefined'?undefined:GameGlobal.leyouAvatarAppId;
    if(!id||!api.navigateToMiniProgram)throw Error('当前平台未开放方形裁剪，请先选用茶馆头像');
    const request=Date.now().toString(36)+Math.random().toString(36).slice(2);
    const jpg=await new Promise<string>((resolve,reject)=>{
      const done=(event:any)=>{
        api.offShow(done);
        const source=event?.referrerInfo,data=source?.extraData;
        if(source?.appId===id&&data?.request===request&&typeof data.jpeg==='string'&&data.jpeg.length<180000)resolve(data.jpeg);
        else reject(Error(''));
      };
      api.onShow(done);
      api.navigateToMiniProgram({appId:id,path:'pages/avatar/index',extraData:{request},fail:()=>{api.offShow(done);reject(Error('头像选择未打开，请重试'));}});
    });
    return uploadAvatarBytes(jpg);
  }
  const file=await originalPhoto(api);
  const crop=await call(api,'cropImage',{src:file,cropScale:'1:1'});
  return uploadPortrait(crop.tempFilePath||crop.filePath);
}
export async function platformPortrait(url:string){
  const api=platform().api;
  const {tempFilePath}=await call(api,'downloadFile',{url});
  return uploadPortrait(tempFilePath);
}
export type Draft={name:string;region:string;gender:string;avatar:string;phone?:string};
export function profileForm(u:Surface,w:number,d:Draft,redraw:()=>void,upload:()=>void,frame:string|null){
  const x=20,span=w-2*x,previewY=12;
  const repaint=(fn:()=>void)=>{fn();redraw();};
  const bind=(title:string,xx:number,yy:number,ww:number,fn:()=>void)=>{
    const hit=u.hit(title,xx,yy,ww,44,fn);return hit;
  };
  u.cover('terrace',x,previewY,span,124);
  u.box('青山雾',x,previewY,span,124,'#15372C9C','',7);
  u.box('肖像座',x+16,previewY+17,88,88,'#AD915B','#EDDAA2',44,true);
  u.avatar(d.avatar,x+19,previewY+20,82,82,frame||undefined);
  u.left(d.name||'茶馆新客',x+118,previewY+30,span-126,37,24,'#FFF4D4');
  u.left(d.region||'选择地区',x+118,previewY+71,span-126,24,16,'#E0D9BB');
  let y=155;
  u.left('预置头像',x,y,span-120,40,18);
  const uploadBtn=bind('自定义上传',w-x-107,y,107,upload);
  u.label('自定义上传 ›',w-x-107,y,107,44,15,green).setParent(uploadBtn,true);
  y+=47;
  const cols=span>=6*44?6:3;
  const cell=span/cols;
  for(let i=0;i<6;i++){
    const key='guest'+i,xx=x+(i%cols)*cell,yy=y+Math.floor(i/cols)*52;
    const size=Math.min(46,cell-3),px=xx+(cell-size)/2;
    const hit=u.hit('选择头像'+(i+1),xx,yy,cell,48,()=>repaint(()=>{d.avatar=key;}));
    u.box('头像圈',px,yy+1,size,size,d.avatar===key?'#987436':'#D7C9AD','',size/2).setParent(hit,true);
    u.avatar(key,px+3,yy+4,size-6,size-6).setParent(hit,true);
  }
  y+=Math.ceil(6/cols)*52+15;
  u.left('昵称',x,y,span,28,16);y+=29;
  const edit=bind('修改昵称',x,y,span-50,()=>platform().api.showModal({title:'修改昵称',editable:true,placeholderText:d.name||'二至十四个字',success:(r:any)=>{if(r.confirm)repaint(()=>{d.name=String(r.content||'').trim();});}}));
  u.box('题名笺',x,y,span-50,44,'#F3EBD8','#C9B896',7).setParent(edit,true);
  u.left(d.name||'输入昵称',x+11,y,span-76,44,18).setParent(edit,true);
  const dice=bind('随机昵称',w-x-44,y,44,()=>repaint(()=>{d.name=choose(['春水','竹里','山间','晚照','松下','晴川','西窗','云上','南山','柳下'])+choose(['煮茶','听雨','望月','寻梅','品茗','访友','听泉','看云','问松','闻笛'])+choose(['客','人','君','叟','']);}));
  u.box('玉骰',w-x-38,y+7,31,31,'#F6F0DF','#A98A57',7,true).setParent(dice,true);
  for(const [dx,dy] of [[8,8],[22,8],[15,15],[8,22],[22,22]])u.box('朱砂点',w-x-40+dx,y+5+dy,5,5,'#AB4133','',2.5).setParent(dice,true);
  y+=59;
  const field=(label:string,items:string[],value:string,set:(s:string)=>void)=>{
    u.left(label,x,y,span,29,16);y+=31;
    const width=(span-4*(items.length-1))/items.length;
    items.forEach((s,i)=>{
      const xx=x+i*(width+4),on=s===value,n=bind(s,xx,y,width,()=>repaint(()=>set(s)));
      u.box('选项',xx,y+2,width,40,on?'#DFE9D9':'#F3ECDF',on?'#799379':'#D7CEB8',6).setParent(n,true);
      u.label(s,xx,y,width,44,16,on?green:'#5C6558').setParent(n,true);
    });y+=59;
  };
  field('性别',['男','女','保密'],d.gender,val=>{d.gender=val;});
  field('所在地区',regions,d.region,val=>{d.region=val;});
  if(d.phone){u.left('手机号　'+d.phone.replace(/(\d{3})\d{4}(\d{4})$/,'$1****$2'),x,y,span,35,15);y+=38;}
  return y+8;
}
