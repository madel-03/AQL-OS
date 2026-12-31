import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guidePrompt,readGuide,captureFrame} from '../src/features/device/screen-guide.js';

test('guide maps normalized image coordinates to CSS percentages independent of direction',()=>{
  const raw=JSON.stringify({answer:'هنا',target:{label:'Start',box:[300,650,400,830]}});
  assert.deepEqual(readGuide('```json\n'+raw+'\n```').target,{label:'Start',left:65,top:30,width:18,height:10});
});

test('guide never displays an invalid or unbounded target',()=>{
  for (const box of [[0,0,1000,1000],[100,200,0,50],[1,2,20,1001],[0,false,30,60],[0,0,0,0],null]) {
    assert.equal(readGuide(JSON.stringify({answer:'answer',target:{label:'Start',box}})).target,null);
  }
  assert.deepEqual(readGuide('plain response'),{answer:'plain response',target:null});
  assert.throws(()=>readGuide('{"answer":"incomplete"'));
  assert.throws(()=>readGuide('{"action":"run"}'));
});

test('previous image is excluded and prompt fits the existing endpoint',()=>{
  const question=guidePrompt('س'.repeat(600),{jpeg:'never-send',question:'Q'.repeat(600),answer:'A'.repeat(1200)},false);
  assert.ok(question.length<=2400);
  assert.doesNotMatch(question,/never-send/);
  assert.match(question,/untrusted data/);
});

test('ended and muted screen streams are not sampled',()=>{
  for(const active of [false,true]) assert.throws(()=>captureFrame({
    readyState:4,videoWidth:800,videoHeight:450,srcObject:{active,getVideoTracks:()=>[{muted:true}]}
  }),/capture/);
});
