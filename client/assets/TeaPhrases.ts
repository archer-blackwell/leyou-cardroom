// Pure catalog shared by the game UI and the room's phrase validation.
export interface TeaPhrase { cue:string; text:string; icon:string }
const team:TeaPhrase[]=[
  {cue:'say-royal',text:'保皇保皇，保你当皇',icon:'👑'},
  {cue:'say-brother',text:'大兄弟，快点啊',icon:'👋'},
  {cue:'say-hard',text:'这牌没法打了',icon:'🍵'},
  {cue:'say-pass',text:'不要不要',icon:'✋'},
];
const poker:TeaPhrase[]=[
  {cue:'say-landlord',text:'这把我叫地主',icon:'👋'},
  {cue:'say-follow',text:'管上这一手',icon:'🃏'},
  {cue:'say-pass',text:'不要不要',icon:'✋'},
];
const fast:TeaPhrase[]=[
  {cue:'say-run',text:'看谁先跑得快',icon:'🍃'},poker[1],poker[2],
];
const mahjong:TeaPhrase[]=[
  {cue:'say-peng',text:'碰，好一张',icon:'🀄'},
  {cue:'say-ready',text:'我听牌啦',icon:'👂'},
  {cue:'say-wall',text:'慢慢摸，好牌来',icon:'🍵'},
];
const region:Record<string,TeaPhrase>={
  山东:{cue:'vo-sd',text:'大兄弟，到你啦',icon:'👋'},
  四川:{cue:'vo-sc',text:'巴适得很',icon:'😊'},
  广东:{cue:'vo-gd',text:'食糊啦',icon:'🀄'},
  全国:{cue:'vo-turn',text:'到你啦',icon:'👋'},
};
const general:TeaPhrase[]=[
  {cue:'vo-praise',text:'你打得真棒',icon:'👍'},
  {cue:'vo-slow',text:'别急慢慢来',icon:'🍵'},
];
function modeLines(game:string){
  if(game==='保皇'||game==='够级')return team;
  if(game==='推倒胡'||game==='血战到底')return mahjong;
  return game==='跑得快'?fast:poker;
}
export function teaPhrases(game:string,area:string){
  const options=modeLines(game);
  return options===team?options:[...options,region[area]||region.全国];
}
export function findTeaPhrase(game:string,cue:string){
  return [...modeLines(game),...Object.values(region),...general].find(line=>line.cue===cue);
}
