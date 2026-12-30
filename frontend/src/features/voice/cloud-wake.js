// A short, explicitly enabled session. Detect sound locally and upload only
// bounded utterances. Preserve a small lead-in so the first syllable survives.
export function speechGate(rate) {
  let frames = [], audible = 0, quiet = 0, speaking = false;
  let floor = 0.0025, buffered = 0;
  let steady = 0, baseline = 0;
  return frame => {
    if (!frame.length) return;
    let power = 0;
    for (const sample of frame) power += sample * sample;
    const rms = Math.sqrt(power / frame.length);
    // A steady low hum at startup can exceed the initial threshold. Learn
    // it before it fills the session with 12-second clips of room noise.
    if (!baseline || Math.abs(rms - baseline) > baseline * 0.12) {
      baseline = rms;
      steady = 0;
    }
    steady += frame.length;
    if (speaking && baseline < 0.025 && steady > rate * 1.25 && steady >= audible) {
      floor = baseline;
      frames = []; buffered = audible = quiet = 0; speaking = false;
      return;
    }
    // Track room noise only between utterances. A softer release threshold
    // keeps trailing consonants without retriggering on every breath.
    const threshold = Math.max(0.0045, floor * 2.4);
    const loud = rms > threshold * (speaking ? 0.68 : 1);
    if (!speaking && !loud) {
      floor += (rms - floor) * (1 - Math.exp(-frame.length / (rate * 0.45)));
    }
    frames.push(frame);
    buffered += frame.length;
    if (loud) { audible += frame.length; quiet = 0; }
    else quiet += frame.length;
    if (!speaking) {
      if (quiet > rate * 0.07) audible = 0;
      if (audible >= rate * 0.12) speaking = true;
      else while (buffered > rate * 0.45 && frames.length > 1) buffered -= frames.shift().length;
      return;
    }
    if (quiet < rate * 0.85 && buffered < rate * 12) return;
    const clip = frames;
    frames = []; buffered = audible = quiet = 0; speaking = false;
    return clip;
  };
}

export function waveBlob(frames, rate) {
  const size = frames.reduce((bytes, frame) => bytes + frame.length * 2, 0);
  const view = new DataView(new ArrayBuffer(44 + size));
  const label = (offset, value) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  const number = (offset, value) => view.setUint32(offset, value, true);
  label(0, 'RIFF'); number(4, size + 36); label(8, 'WAVEfmt '); number(16, 16);
  number(20, 0x00010001); number(24, rate); number(28, rate * 2);
  number(32, 0x00100002); label(36, 'data'); number(40, size);
  let peak = 0;
  for (const frame of frames) for (const value of frame) peak = Math.max(peak, Math.abs(value));
  const gain = peak ? Math.min(4, Math.max(1, 0.72 / peak)) : 1;
  let offset = 44;
  for (const frame of frames) for (const value of frame) {
    view.setInt16(offset, Math.max(-1, Math.min(1, value * gain)) * 32767, true);
    offset += 2;
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

// Compatible with createWakeListener. The request budget belongs to the
// session, including after the listener restarts for the follow-up question.
export function cloudRecognitionFactory({ worklet, transcribe, limit = 6 }) {
  let remaining = limit;
  return () => {
    const controller = new AbortController();
    const { signal } = controller;
    let stream, context, input, pending = false;
    const results = [];
    return {
      abort() {
        controller.abort();
        if (input) { input.port.onmessage = null; input.disconnect(); }
        stream?.getTracks().forEach(track => track.stop());
        if (context && context.state !== 'closed') void context.close().catch(() => {});
      },
      async start() {
        if (!remaining) return this.onerror?.({ error: 'cloud-limit' });
        try {
          context = new AudioContext({ sampleRate: 16000 });
          await context.resume();
          if (signal.aborted) return;
          await context.audioWorklet.addModule(worklet);
          if (signal.aborted) return;
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          });
          if (signal.aborted) return this.abort();
          for (const track of stream.getTracks()) track.onended = () => this.onerror?.({ error: 'audio-capture' });
          const rate = context.sampleRate;
          const collect = speechGate(rate);
          input = new AudioWorkletNode(context, 'locken-input');
          input.port.onmessage = async ({ data }) => {
            if (signal.aborted || pending) return;
            const frames = collect(data);
            if (!frames) return;
            if (!remaining) return this.onerror?.({ error: 'cloud-limit' });
            remaining--;
            pending = true;
            try {
              const transcript = await transcribe(waveBlob(frames, rate), signal);
              if (signal.aborted || !transcript) return;
              const resultIndex = results.length;
              results.push(Object.assign([{ transcript }], { isFinal: true }));
              this.onresult?.({ resultIndex, results });
            } catch {
              if (!signal.aborted) this.onerror?.({ error: 'cloud-failed' });
            } finally {
              pending = false;
              if (!remaining && !signal.aborted) this.onerror?.({ error: 'cloud-limit' });
            }
          };
          context.createMediaStreamSource(stream).connect(input).connect(context.destination);
          this.onstart?.();
        } catch (error) {
          if (!signal.aborted) this.onerror?.({ error: error.name === 'NotAllowedError' ? 'not-allowed' : 'audio-capture' });
        }
      }
    };
  };
}
