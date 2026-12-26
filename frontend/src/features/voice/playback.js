import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { speechAudioElement } from './speech-audio';
import { speechLanguage, speechVoice } from './speech-voice';

let lockenAudio = null;

let lockenSession = 0;

let lockenController = null;

let cancelPlayback = null;

export const voiceState = (state) => window.dispatchEvent(new CustomEvent('locken-voice-state', { detail: state }));

function b64ToBlob(base64, type) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

function pcmToWav(base64, sampleRate) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const buffer = new ArrayBuffer(44 + bytes.length);
  const view = new DataView(buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF'); view.setUint32(4, 36 + bytes.length, true); writeStr(8, 'WAVE');
  writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  writeStr(36, 'data'); view.setUint32(40, bytes.length, true);
  new Uint8Array(buffer, 44).set(bytes);
  return new Blob([buffer], { type: 'audio/wav' });
}

export function lockenStop() {
  voiceState('idle');
  lockenSession++;
  lockenController?.abort();
  lockenController = null;
  cancelPlayback?.();
  cancelPlayback = null;
  if (lockenAudio) { lockenAudio.pause(); lockenAudio = null; }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function chunkText(text, max = 1800) {
  const chunks = []; let current = '';
  for (const word of String(text).trim().split(/\s+/)) {
    if (!word) continue;
    if (word.length > max) {
      if (current) { chunks.push(current); current = ''; }
      for (let i = 0; i < word.length; i += max) chunks.push(word.slice(i, i + max));
    } else if (current && current.length + word.length + 1 > max) { chunks.push(current); current = word; }
    else current += `${current ? ' ' : ''}${word}`;
  }
  if (current) chunks.push(current);
  return chunks;
}

function playChunkLocal(chunk, signal, selectedVoice) {
  return new Promise((resolve) => {
    if (signal.aborted || !('speechSynthesis' in window)) return resolve(false);
    const parts = chunkText(chunk, 160).filter((part) => part.trim());
    if (!parts.length) return resolve(false);
    const [language, region, voiceId] = selectedVoice.split('-');
    const locale = `${language}-${region}`;
    const name = voiceId?.replace(/Neural$/, '').toLowerCase();
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find((voice) => voice.name.includes(selectedVoice))
      || voices.find((voice) => name && voice.lang.toLowerCase().startsWith(language) && voice.name.toLowerCase().split(/\W+/).includes(name))
      || voices.find((voice) => voice.lang === locale)
      || voices.find((voice) => voice.lang.startsWith(locale.slice(0, 2)));
    let done = 0; let failed = false;
    const resumeTimer = setInterval(() => {
      if (window.speechSynthesis.speaking) window.speechSynthesis.resume();
    }, 8000);
    const cleanup = () => {
      clearInterval(resumeTimer);
      signal.removeEventListener('abort', cleanup);
      resolve(!failed && !signal.aborted);
    };
    signal.addEventListener('abort', cleanup, { once: true });
    const finish = () => {
      done++;
      if (done === parts.length) cleanup();
    };
    parts.forEach((p) => {
      const u = new SpeechSynthesisUtterance(p.trim());
      u.pitch = 1; u.rate = 1;
      u.lang = locale;
      if (preferred) u.voice = preferred;
      u.onend = finish; u.onerror = () => { failed = true; finish(); };
      u.onstart = () => voiceState('speaking');
      window.speechSynthesis.speak(u);
    });
  });
}

async function prepareChunkTTS(chunk, lang, voice, signal) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (signal.aborted) return null;
    const ctrl = new AbortController();
    const abort = () => ctrl.abort();
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(abort, 60000);
    try {
      const headers = await getAuthHeaders();
      if (signal.aborted) return null;
      const res = await fetch(`${API_URL}/api/tts`, {
        method: 'POST', headers, signal: ctrl.signal,
        body: JSON.stringify({ text: chunk, lang, voice }),
      });
      if (res.status === 429) { await new Promise((r) => setTimeout(r, 1500)); continue; }
      const json = await res.json();
      if (!res.ok || !json.audio) return null;
      const isMpeg = (json.mime || '').includes('mpeg');
      return isMpeg ? b64ToBlob(json.audio, 'audio/mpeg') : pcmToWav(json.audio, Number(((json.mime || '').match(/rate=(\d+)/) || [])[1] || 24000));
    } catch {
      if (signal.aborted) return null;
      await new Promise((r) => setTimeout(r, 800));
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
  return null;
}

function playPreparedAudio(blob, signal) {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = speechAudioElement() || new Audio(); audio.src = url;
    let finished = false;
    const finish = (ok = false) => {
      if (finished) return;
      finished = true;
      audio.onended = audio.onerror = null;
      audio.pause();
      if (lockenAudio === audio) lockenAudio = null;
      if (cancelPlayback === cancel) cancelPlayback = null;
      signal.removeEventListener('abort', cancel);
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    const cancel = () => finish(false);
    lockenAudio = audio;
    cancelPlayback = cancel;
    signal.addEventListener('abort', cancel, { once: true });
    audio.onended = () => finish(true);
    audio.onplay = () => voiceState('speaking');
    audio.onerror = () => finish(false);
    audio.play().catch(cancel);
  });
}

export function lockenSpeak(text, lang, onEnd, voice, onFallback, onAudioFailure) {
  lockenStop();
  voiceState('thinking');
  const my = lockenSession;
  const controller = new AbortController();
  lockenController = controller;
  const { signal } = controller;
  const spokenText = String(text || '');
  const spokenLanguage = speechLanguage(spokenText, lang);
  const selectedVoice = speechVoice(spokenLanguage, voice);
  (async () => {
    const chunks = chunkText(spokenText);
    let pending = chunks.length ? prepareChunkTTS(chunks[0], spokenLanguage, selectedVoice, signal) : null;
    for (let i = 0; i < chunks.length; i++) {
      if (my !== lockenSession) return;
      const blob = await pending;
      if (my !== lockenSession) return;
      pending = i + 1 < chunks.length ? prepareChunkTTS(chunks[i + 1], spokenLanguage, selectedVoice, signal) : null;
      const ok = blob && await playPreparedAudio(blob, signal);
      if (my !== lockenSession) return;
      if (!ok) {
        onFallback?.();
        const localPlayed = await playChunkLocal(chunks[i], signal, selectedVoice);
        if (!localPlayed && !signal.aborted) { onAudioFailure?.(); break; }
      }
      if (my !== lockenSession) return;
    }
    if (my === lockenSession) { voiceState('idle'); onEnd && onEnd(); }
  })().catch(() => { if (my === lockenSession && !signal.aborted) { onAudioFailure?.(); voiceState('idle'); onEnd?.(); } });
}
