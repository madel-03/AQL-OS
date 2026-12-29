import { ProcessingBadge } from '../../components/Privacy';
import { API_URL as API } from '../../lib/api-config';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../lib/lang';
import { createSpeechCapture } from './speech-capture';
function RecordingTimer() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return <time dir="ltr" className="recording-time">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} / 1:30</time>;
}

export default function RecordedVoice({ draft, onDraft, homeMicRef, language, onPhase, onBegin, onCommand, unlockAudio }) {
  const { lang } = useLang(); const en = lang === 'en'; const [phase, setPhase] = useState(draft != null ? 'review' : 'idle');
  const [localText, setLocalText] = useState('');
  const text = onDraft ? draft ?? '' : localText;
  const setText = onDraft ?? setLocalText; const [error, setError] = useState('');
  const review = useRef(null);
  // Audio never goes into storage. Keep it only while the user can review or retry.
  const clip = useRef(null);
  const panel = useRef(null);
  useEffect(() => {
    if (homeMicRef && phase === 'review') review.current?.scrollIntoView({ block: 'center' });
  }, [homeMicRef, phase]);
  const capture = useRef(null), request = useRef(null), alive = useRef(true);
  useEffect(() => { onPhase?.(phase); }, [phase, onPhase]);
  useEffect(() => {
    alive.current = true;
    const interrupt = () => {
      // A draft is plain text. Backgrounding must release the mic without losing edits.
      if (capture.current?.state && capture.current.state !== 'idle') capture.current.cancel();
      request.current?.abort();
      clip.current = null;
      if (alive.current) setPhase(current => current === 'review' ? current : 'idle');
    };
    const hide = () => { if (document.visibilityState === 'hidden') interrupt(); };
    const dialog = panel.current?.closest('dialog');
    dialog?.addEventListener('close', interrupt);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', interrupt);
    window.addEventListener('locken-background', interrupt);
    return () => {
      alive.current = false;
      interrupt();
      dialog?.removeEventListener('close', interrupt);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', interrupt);
      window.removeEventListener('locken-background', interrupt);
    };
  }, []);
  const start = () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { setError(en ? 'Audio recording is unavailable in this browser.' : 'تسجيل الصوت غير متاح في هذا المتصفح.'); return; }
    onBegin(); void unlockAudio?.(); setError('');
    capture.current = createSpeechCapture({ getUserMedia: options => navigator.mediaDevices.getUserMedia(options), Recorder: window.MediaRecorder,
      onState: state => { if (alive.current) { setPhase(state); window.dispatchEvent(new CustomEvent('locken-voice-state', { detail: ['recording', 'requesting'].includes(state) ? 'listening' : 'idle' })); } },
      onLimit: blob => {
        if (!alive.current || document.hidden) return;
        clip.current = blob;
        setPhase('clip');
      },
      onError: reason => {
        if (!alive.current) return;
        if (reason === 'microphone-denied') setError(en ? 'Could not record. Allow microphone access and try again.' : 'تعذّر التسجيل. اسمح بالمايك وجرّب مجددًا.');
        else setError(en ? 'Recording interrupted or empty. Nothing was uploaded. Try again.' : 'انقطع التسجيل أو كان فارغًا. لم يُرفع شيء. جرّب مجددًا.');
      },
    }); void capture.current.start();
  };
  const finish = async () => {
    const controller = new AbortController(); request.current = controller;
    setError('');
    try {
      const blob = clip.current ?? await capture.current.finish();
      if (!blob || !alive.current || controller.signal.aborted) return;
      clip.current = blob;
      setPhase('transcribing');
      const { data } = await supabase.auth.getSession(); if (!data.session) throw new Error(en ? 'Sign in again.' : 'سجّل الدخول مجددًا.');
      const response = await fetch(`${API}/api/speech/transcribe?language=${language === 'en-US' ? 'en' : 'ar'}`, { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': blob.type || 'audio/webm' }, body: blob, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(70000)]) });
      const value = await response.json(); if (!response.ok || typeof value.text !== 'string' || !value.text.trim()) throw new Error(value.error || 'تعذّر تحويل الصوت.');
      if (!alive.current || controller.signal.aborted) return; clip.current = null; setText(value.text.trim()); setPhase('review');
    } catch {
      if (alive.current && !controller.signal.aborted) {
        setError(en ? 'Transcription failed. Retry or cancel to record again.' : 'تعذّر تحويل التسجيل. أعد المحاولة أو ألغِه لتسجيل طلب جديد.');
        setPhase(clip.current ? 'clip' : 'idle');
      }
    }
  };
  // Keep both shortcuts tied to the same microphone owner and review step.
  useImperativeHandle(homeMicRef, () => !['idle', 'recording', 'clip'].includes(phase) ? null : ({
    toggle() {
      if (phase === 'idle' && (!capture.current || capture.current.state === 'idle')) start();
      else if ((phase === 'recording' && capture.current?.state === 'recording') || (phase === 'clip' && clip.current)) void finish();
    },
  }));
  const submit = async () => {
    if (!text.trim()) return;
    const submitted = text;
    setText(null);
    const controller = new AbortController(); request.current = controller; setPhase('processing'); setError('');
    try { await onCommand(text.trim(), controller.signal); if (alive.current && !controller.signal.aborted) { setText(null); setPhase('idle'); } }
    catch (failure) { if (alive.current && !controller.signal.aborted) { setText(submitted); setError(failure.message || (en ? 'No reply received. Review your request.' : 'ما وصل الرد. راجع طلبك.')); setPhase('review'); } }
  };
  const cancel = () => { clip.current = null; request.current?.abort(); capture.current?.cancel(); setText(null); setError(''); setPhase('idle'); };
  const locked = ['requesting', 'finishing', 'transcribing', 'processing'].includes(phase);
  return <section ref={panel} className="recorded-voice" data-recording={phase} aria-label={en ? 'Recorded voice request' : 'طلب صوتي مسجّل'}>
    <p>{en ? 'Your recording goes to the cloud for transcription. Review the text before sending.' : 'يُرسل تسجيلك للسحابة لتحويله إلى نص. راجعه قبل الإرسال.'}</p>
    <ProcessingBadge en={en} /><details className="privacy-details"><summary>{en ? 'Privacy details' : 'تفاصيل الخصوصية'}</summary>{en ? 'Groq transcribes the recording.' : 'يحوّل Groq التسجيل إلى نص.'}</details>
    {phase !== 'review' && <button type="button" className="voice-main-toggle record-toggle" disabled={locked} onClick={phase === 'idle' ? start : finish}>{phase === 'clip' ? (en ? 'Transcribe recording' : 'حوّل التسجيل إلى نص') : phase === 'recording' ? (en ? 'Finish recording' : 'أنهيت كلامي — حوّل التسجيل') : phase === 'requesting' ? (en ? 'Allow microphone…' : 'انتظر إذن المايك…') : phase === 'transcribing' ? (en ? 'Transcribing…' : 'أحوّل التسجيل إلى نص…') : phase === 'processing' ? (en ? 'Processing…' : 'أعالج الطلب…') : phase === 'finishing' ? (en ? 'Finishing…' : 'أنهي التسجيل…') : (en ? 'Record a request' : 'سجّل طلبك')}</button>}
    {phase === 'clip' && <p role="status">{en ? 'Microphone off. Convert before leaving this screen.' : 'توقف المايك. حوّل التسجيل قبل مغادرة الشاشة.'}</p>}
    {phase === 'recording' && <><RecordingTimer /><p role="status">{en ? 'Recording — pauses do not end your request.' : 'أسجّل الآن — الوقفات لا تنهي طلبك.'}</p></>}
    {phase === 'review' && <><label>{en ? 'Review your words' : 'راجع كلامك'}<textarea ref={review} value={text} onChange={event => setText(event.target.value)} rows={4} dir="auto" /></label><button type="button" disabled={!text.trim()} className="voice-main-toggle record-send" onClick={submit}>{en ? 'Send reviewed request' : 'أرسل الطلب بعد المراجعة'}</button></>}
    {phase !== 'idle' && <button type="button" className="voice-settings-link" onClick={cancel}>{en ? 'Cancel' : 'إلغاء'}</button>}
    {error && <p className="voice-inline-error" role="alert">{error}</p>}
  </section>;
}
