import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpeechCapture } from '../src/features/voice/speech-capture.js';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function fixture(options = {}) {
  const states = [], errors = []; let opens = 0, stopped = 0;
  const stream = { getTracks: () => [{ stop() { stopped++; } }] };
  class Recorder {
    static isTypeSupported(type) { return type.startsWith('audio/webm'); }
    constructor() { this.state = 'inactive'; this.mimeType = 'audio/webm;codecs=opus'; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob([new Uint8Array(128)], { type: this.mimeType }) }); this.onstop?.(); }
  }
  const capture = createSpeechCapture({ Recorder, getUserMedia: async () => { opens++; return stream; }, onState: value => states.push(value), onError: value => errors.push(value), ...options });
  return { capture, states, errors, stream, Recorder, opens: () => opens, stops: () => stopped };
}
test('recording keeps one stream through pauses and releases it exactly once after user finish', async () => {
  const f = fixture(); await f.capture.start(); await f.capture.start(); await wait(40);
  assert.equal(f.capture.state, 'recording'); assert.equal(f.opens(), 1); assert.equal(f.stops(), 0);
  const audio = await f.capture.finish(); assert.equal(audio.size, 128); assert.match(audio.type, /webm/); assert.equal(f.stops(), 1); await wait(20); assert.equal(f.opens(), 1);
});
test('cancelling permission pending stops the late stream and never begins recording', async () => {
  let resolve; const f = fixture({ getUserMedia: () => new Promise(done => { resolve = done; }) });
  const start = f.capture.start(); f.capture.cancel(); resolve(f.stream); await start;
  assert.equal(f.capture.state, 'idle'); assert.equal(f.stops(), 1); assert.equal(await f.capture.finish(), null);
});
test('recording ownership switches atomically and time limit releases the mic with a reviewable clip', async () => {
  const first = fixture(); await first.capture.start(); const clips = [];
  const next = fixture({ maxDuration: 10, onLimit: clip => clips.push(clip) }); await next.capture.start();
  assert.equal(first.stops(), 1); assert.equal(first.capture.state, 'idle'); await wait(30);
  assert.equal(next.stops(), 1); assert.equal(clips.length, 1); assert.equal(clips[0].size, 128); assert.equal(next.capture.state, 'idle'); assert.equal(await next.capture.finish(), null);
});

test('an empty recording is reported without an upload, then recording can restart', async () => {
  const { Recorder } = fixture();
  class Silent extends Recorder {
    stop() { this.state = 'inactive'; this.onstop?.(); }
  }
  const f = fixture({ Recorder: Silent });
  await f.capture.start();
  assert.equal(await f.capture.finish(), null);
  assert.deepEqual(f.errors, ['empty-recording']);
  assert.equal(f.stops(), 1);
  await f.capture.start();
  assert.equal(f.capture.state, 'recording');
  f.capture.cancel();
  assert.equal(f.stops(), 2);
});
test('a recorder that never fires stop releases the microphone and ignores late events', async () => {
  const { Recorder } = fixture();
  let late;
  class Stuck extends Recorder {
    stop() { this.state = 'inactive'; late = this.onstop; }
  }
  const f = fixture({ Recorder: Stuck, finishTimeout: 15 });
  await f.capture.start();
  assert.equal(await f.capture.finish(), null);
  assert.equal(f.stops(), 1);
  assert.deepEqual(f.errors, ['recording-failed']);
  await f.capture.start();
  late();
  assert.equal(f.capture.state, 'recording');
  f.capture.cancel();
});
test('an interrupted track cannot submit a partial recording', async () => {
  const { Recorder } = fixture();
  let recorder;
  class Interrupted extends Recorder {
    start() { super.start(); recorder = this; }
  }
  const f = fixture({ Recorder: Interrupted });
  await f.capture.start();
  recorder.stop();
  assert.equal(await f.capture.finish(), null);
  assert.equal(f.stops(), 1);
  assert.deepEqual(f.errors, ['recording-interrupted']);
});
