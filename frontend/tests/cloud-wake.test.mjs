import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speechGate, waveBlob, cloudRecognitionFactory } from '../src/features/voice/cloud-wake.js';

const quiet = new Float32Array(1024);
const sound = new Float32Array(1024).fill(.12);

test('steady fan noise does not consume the listening budget',()=>{
  const gate=speechGate(16000);
  const fan=new Float32Array(1024).fill(.009);
  for(let i=0;i<230;i++) assert.equal(gate(fan),undefined);
  for(let i=0;i<5;i++) gate(sound);
  let clip;
  for(let i=0;i<16;i++) clip ||= gate(fan);
  assert.ok(clip?.includes(sound));
});

test('silence and clicks do not produce clips and speech has bounded lead-in and duration', async () => {
  const collect = speechGate(16000);
  for (let i = 0; i < 200; i++) assert.equal(collect(i === 12 ? sound : quiet), undefined);
  for (let i = 0; i < 8; i++) assert.equal(collect(sound), undefined);
  let clip;
  for (let i = 0; i < 14; i++) clip ||= collect(quiet);
  assert.ok(clip.length < 30 && clip.includes(sound));
  const wav = waveBlob(clip,16000);
  const header = new DataView(await wav.arrayBuffer());
  assert.equal(header.getUint32(24,true),16000);
  assert.equal(header.getUint32(40,true),clip.length * 2048);
  assert.equal(header.getUint16(34,true),16);
  let count = 0;
  while (!collect(sound) && count < 200) count++;
  assert.equal(count,187);
});

test('stop during the microphone prompt releases late access without sending data', async t => {
  let giveAccess, closed = 0, stopped = 0;
  const fake = (key, value) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable:true, value});
    t.after(()=>original ? Object.defineProperty(globalThis,key,original) : delete globalThis[key]);
  };
  fake('AudioContext',class {
    audioWorklet = {addModule:async()=>{}};
    async resume() {}
    async close() { this.state = 'closed'; closed++; }
  });
  fake('navigator',{mediaDevices:{getUserMedia:()=>new Promise(resolve=>{giveAccess=resolve;})}});
  const rec = cloudRecognitionFactory({transcribe:()=>assert.fail()})();
  const running = rec.start();
  await new Promise(resolve=>setImmediate(resolve));
  rec.abort();
  giveAccess({getTracks:()=>[{stop:()=>stopped++}]});
  await running;
  assert.equal(closed,1);
  assert.equal(stopped,1);
});

test('quiet voice survives brief gaps after room noise, without triggering on a click',async()=>{
  const gate=speechGate(16000);
  const noise=new Float32Array(1024).fill(.002);
  const soft=new Float32Array(1024).fill(.007);
  for(let i=0;i<35;i++) assert.equal(gate(i===8?sound:noise),undefined);
  for(const f of [soft,noise,soft,soft,soft]) assert.equal(gate(f),undefined);
  let clip;
  for(let i=0;i<16;i++) clip ||= gate(noise);
  assert.ok(clip.includes(soft));
  const wav=new DataView(await waveBlob([soft],16000).arrayBuffer());
  assert.ok(wav.getInt16(44,true)>800);
  const loud=new DataView(await waveBlob([new Float32Array([.9,-.9])],16000).arrayBuffer());
  assert.equal(loud.getInt16(44,true),Math.trunc(.9*32767));
});
