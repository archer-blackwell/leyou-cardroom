import test from 'node:test';
import assert from 'node:assert/strict';
import {watchCanvas} from '../client/assets/CanvasRecovery.ts';

function sandbox(){
  const canvas=new EventTarget(),saved=new Map<string,unknown>();
  const events={hide:()=>{},show:()=>{}};
  let restarts=0,silenced=0,exits=0,dialog:any;
  const host={onHide:(fn:()=>void)=>{events.hide=fn;},onShow:(fn:()=>void)=>{events.show=fn;},
    setStorageSync:(key:string,value:unknown)=>saved.set(key,value),getStorageSync:(key:string)=>saved.get(key),
    restartMiniProgram:()=>{restarts++;},exitMiniProgram:()=>{exits++;},showModal:(options:any)=>{dialog=options;}};
  let lost=false;
  const detach=watchCanvas(host,canvas as HTMLCanvasElement,()=>lost,()=>{silenced++;},()=>'table-6');
  return {events,saved,detach,canvas,lose:()=>{lost=true;},counts:()=>[restarts,silenced,exits],dialog:()=>dialog};
}

test('a lost foreground device is muted and restored once with the original table id',t=>{
  const s=sandbox();t.after(s.detach);
  s.canvas.dispatchEvent(new Event('webglcontextlost'));
  s.canvas.dispatchEvent(new Event('webglcontextlost'));s.events.show();
  assert.deepEqual(s.counts(),[1,1,0]);assert.equal(s.saved.get('tea.renderRoom'),'table-6');
});

test('background loss waits for foreground and a second failure requires a deliberate retry',t=>{
  const s=sandbox();t.after(s.detach);
  s.saved.set('tea.renderRestartAt',Date.now());
  s.events.hide();s.lose();s.canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.deepEqual(s.counts(),[0,0,0]);s.events.show();
  assert.deepEqual(s.counts(),[0,1,0]);s.dialog().success({confirm:true});
  assert.deepEqual(s.counts(),[1,1,0]);
});

test('polling detects loss without a DOM event and stops after teardown',t=>{
  t.mock.timers.enable({apis:['setInterval']});
  const s=sandbox();s.lose();t.mock.timers.tick(2000);
  assert.deepEqual(s.counts(),[1,1,0]);s.detach();
  s.canvas.dispatchEvent(new Event('webglcontextlost'));t.mock.timers.tick(4000);
  assert.deepEqual(s.counts(),[1,1,0]);
});