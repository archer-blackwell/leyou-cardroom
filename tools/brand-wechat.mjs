import { readFileSync,writeFileSync,copyFileSync,cpSync,existsSync,unlinkSync,mkdirSync } from 'node:fs';
import { resolve,join } from 'node:path';
import {createHash} from 'node:crypto';
const out=resolve(process.argv[2]),project=process.argv[3]?resolve(process.argv[3]):resolve(out,'../..');
const file=join(out,'first-screen.js');
let src=readFileSync(file,'utf8');
function change(from,to){
  if(!src.includes(from))throw Error('未识别的微信首屏模板 '+from);
  src=src.replace(from,to);
}
for(const [name,value] of Object.entries({
  useCustomBg:'true',useLogo:'false',useDefaultLogo:'false',bgName:"'landing.jpg'",fitWidth:'false',fitHeight:'false',
  bgColor:'[.957,.929,.855,1]',progressBarColor:'[.19,.38,.31,1]',progressBackground:'[.84,.79,.67,1]'
})){
  const line=src.match(new RegExp('let '+name+' = [^;]+;'))?.[0];
  if(!line)throw Error('微信模板缺少 '+name);
  change(line,'let '+name+' = '+value+';');
}
change('let progress = 0.0;', 'let progress = 0, targetProgress = 0;');
change('    progress = val;', '    targetProgress = val; if (val === 1) progress = 1;');
change('        draw();','        progress += (targetProgress-progress)*0.22;\n        draw();');
change('    initLogoTexture();','    useLogo && initLogoTexture();');
change('        gl.deleteProgram(program);','        useLogo && gl.deleteProgram(program);');
writeFileSync(file,src);
copyFileSync(join(project,'boot/landing.jpg'),join(out,'landing.jpg'));
cpSync(join(project,'ui-licenses'),join(out,'ui-licenses'),{recursive:true});
const layout=JSON.parse(readFileSync(join(project,'assets/resources/tea/playing-pieces.json'),'utf8'));
for(const name of ['poker.png','tiles.png','playing-pieces.png','card-impressions.png','card-materials.png']){
  const hash=createHash('sha256').update(readFileSync(join(project,'print',name))).digest('hex');
  if(hash!==layout.hashes[name])throw Error('牌面图集已过期，请运行 python tools/pack_card_atlas.py');
}
const prints=join(out,'teaPrint');
mkdirSync(prints,{recursive:true});
for(const name of ['card-impressions.png','card-materials.png','wares.png','tea-joinery.png','tea-ornaments.png','first-tea-gift.jpg','outfits.png','tea-favors.png','tea-effects.png','tea-games.jpg','tea-tiers.jpg','tea-icons.png','tea-masks.png','porcelain.jpg'])
  copyFileSync(join(project,'print',name),join(prints,name));
for(const old of ['poker.png','tiles.png','playing-pieces.png','furniture.png']){
  const file=join(prints,old);
  if(existsSync(file))unlinkSync(file);
}
copyFileSync(join(project,'boot/tea-body.ttf'),join(prints,'tea-body.ttf'));
if(existsSync(join(out,'tea-body.ttf')))unlinkSync(join(out,'tea-body.ttf'));
writeFileSync(join(prints,'game.js'),'// Complete playing card and mahjong prints\n');
const manifestFile=join(out,'game.json'),game=JSON.parse(readFileSync(manifestFile,'utf8'));
const directory=join(out,'teaMaterials');
mkdirSync(directory,{recursive:true});
const materials=JSON.parse(readFileSync(join(project,'assets/resources/tea/material-atlas.json'),'utf8'));
for(const {file,hash} of materials.sheets){
  const bytes=readFileSync(join(project,'print',file));
  if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('材质切图与坐标版本不一致 '+file);
  writeFileSync(join(directory,file),bytes);
}
writeFileSync(join(directory,'game.js'),'// Tea table material atlas.\n');
game.deviceOrientation='landscape';
copyFileSync(join(project,'print/courtyard.jpg'),join(prints,'courtyard.jpg'));
game.subpackages=[...(game.subpackages||[]).filter(p=>!['teaPrint','teaMaterials'].includes(p.name)),
  {name:'teaPrint',root:'teaPrint/'},{name:'teaMaterials',root:'teaMaterials/'}];
writeFileSync(manifestFile,JSON.stringify(game,null,2));

const picker=process.env.LEYOU_AVATAR_PICKER_APPID;
if(picker){
  if(!/^wx[0-9a-f]{16}$/.test(picker))throw Error('头像小程序 AppID 格式有误');
  const entry=join(out,'game.js');
  writeFileSync(entry,'GameGlobal.leyouAvatarAppId='+JSON.stringify(picker)+';\n'+readFileSync(entry,'utf8'));
  const config=join(out,'game.json'),manifest=JSON.parse(readFileSync(config,'utf8'));
  manifest.navigateToMiniProgramAppIdList=[...new Set([...(manifest.navigateToMiniProgramAppIdList||[]),picker])];
  writeFileSync(config,JSON.stringify(manifest,null,2));
}
