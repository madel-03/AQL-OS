import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speechGate, waveBlob, cloudRecognitionFactory } from '../src/features/voice/cloud-wake.js';

const quiet = new Float32Array(1024);
const sound = new Float32Array(1024).fill(.12);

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
