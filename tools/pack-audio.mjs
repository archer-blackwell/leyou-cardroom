import {existsSync,copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync, unlinkSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {usesVoice,voiceFile,voiceLines} from '../client/assets/Sound.ts';
import {fileURLToPath} from 'node:url';

const source=fileURLToPath(new URL('../client/wechat-audio/',import.meta.url));
const packs={
  tea:['lobby.mp3','wood-place','glass-place','vo-tea.mp3','bubble','rest','ribbon','win','lose','credit','select','submit','flight','tick','urgent-tick',
    ...readdirSync(source).filter(f=>f.startsWith('call-')&&f.endsWith('.mp3')),
    'deal','play','vo-sc.mp3','vo-sd.mp3','vo-gd.mp3','vo-praise.mp3','vo-slow.mp3','vo-turn.mp3'],
  teaShort:['short.mp3','slide','deal','play','sort','drum','say-landlord.mp3','say-follow.mp3','say-pass.mp3','say-run.mp3'],
  teaRoyal:['long.mp3','slide','deal-long','team-play','team-sort','tribute','guard','say-royal.mp3','say-brother.mp3','say-hard.mp3','say-pass.mp3'],
  teaGouji:['long.mp3','slide','gouji-shuffle','team-play','team-sort','tribute','burn','say-royal.mp3','say-brother.mp3','say-hard.mp3','say-pass.mp3'],
  teaMahjong:['mahjong.mp3','ready-chime','end-chime','wash','tile','tile-sort','say-peng.mp3','say-ready.mp3','say-wall.mp3'],
};
const target=resolve(process.argv[2]);
const manifestFile=join(target,'game.json');
const manifest=JSON.parse(readFileSync(manifestFile,'utf8').replace(/^\uFEFF/,''));
manifest.subpackages=(manifest.subpackages||[]).filter(p=>!Object.hasOwn(packs,p.name));
for(const [name,assets] of Object.entries(packs)){
  const dir=join(target,name),files=assets.map(n=>n.includes('.')?n:n+'.wav');
  mkdirSync(dir,{recursive:true});
  for(const file of readdirSync(dir)){
    if(/\.(mp3|wav)$/i.test(file)&&!files.includes(file))unlinkSync(join(dir,file));
  }
  for(const file of files)copyFileSync(join(source,file),join(dir,file));
  const recordings=[];
  for(const [key,line] of Object.entries(voiceLines)){
    if(!usesVoice(name,line))continue;
    for(const locale of ['zh','gd','sd','sc']){
      const rel=voiceFile(key,locale);
      const required=locale==='zh'||locale==='gd'||locale==='sc'&&line.mode==='mahjong';
      if(!required&&!existsSync(join(source,rel)))continue;
      const path=join(dir,rel);
      mkdirSync(dirname(path),{recursive:true});
      copyFileSync(join(source,rel),path);
      recordings.push(rel);
    }
  }
  const index=join(dir,'voices.json');
  if(existsSync(index)){
    // Only clean retired catalog entries from the previous audio build.
    const obsolete=JSON.parse(readFileSync(index,'utf8')).filter(rel=>!recordings.includes(rel));
    for(const rel of obsolete){
      if(!/^voice\/(zh|gd|sd|sc)\/(neutral|warm|excited)\/[\w\-大小王]+\.mp3$/u.test(rel))continue;
      const path=join(dir,rel);if(existsSync(path))unlinkSync(path);
    }
  }
  writeFileSync(index,JSON.stringify(recordings));
  writeFileSync(join(dir,'game.js'),'// Tea-house audio assets\n');
  manifest.subpackages.push({name,root:name+'/'});
}
writeFileSync(manifestFile,JSON.stringify(manifest,null,2));
