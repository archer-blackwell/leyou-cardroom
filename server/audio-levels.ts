export type Levels={master:number;music:number;sound:number;voice:number;muted:boolean};
export function readLevels(value:unknown={master:100,music:100,sound:100,voice:100,muted:false}):Levels{
  if(!value||typeof value!=='object')throw Error('音量设置无效');
  const {master,music,sound,voice,muted}=value as Levels;
  if(typeof muted!=='boolean'||![master,music,sound,voice].every(n=>Number.isInteger(n)&&n>=0&&n<=100))throw Error('音量设置无效');
  return {master,music,sound,voice,muted};
}
