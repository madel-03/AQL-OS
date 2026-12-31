import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { API_URL } from '../../lib/api-config';
import { getAuthHeaders } from '../../lib/api';
import { cloudRecognitionFactory } from '../voice/cloud-wake';
import { claimMicrophone } from '../voice/microphone-owner';
import { lockenSpeak, lockenStop } from '../voice/playback';
import { unlockSpeechAudio } from '../voice/speech-audio';
import { transcribeWake } from '../voice/transcribe';
import worklet from '../voice/wake-pcm.js?url&no-inline';
import { captureFrame, guidePrompt, readGuide } from './screen-guide';
import './watch.css';

function ScreenIcon() {
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8M12 17v4H8M16 21h-4"/>
    <path d="m14 11 8 5-4 1-2 4z"/>
  </svg>;
}

function stopInput(s) {
  clearTimeout(s.timer);
  s.listener?.abort();
  s.listener = null;
}

function silence(s) {
  s.voice = null;
  stopInput(s);
  s.release?.();
  s.release = null;
  if (s.speaking) lockenStop();
  s.speaking = false;
}

function dispose(s) {
  if (!s) return;
  s.controller.abort();
  silence(s);
  s.stream?.getTracks().forEach(track => track.stop());
  s.video.srcObject = null;
}

export default function WatchWithMe({ en }) {
  const dialog = useRef(null);
  const video = useRef(null);
  const current = useRef(null);
  const [phase, setPhase] = useState('off');
  const [mic, setMic] = useState(false);
  const [draft, setDraft] = useState('');
  const [frame, setFrame] = useState('');
  const [turn, setTurn] = useState(null);
  const [error, setError] = useState('');
  const t = (ar, english) => en ? english : ar;
  const lang = en ? 'en' : 'ar';
  const active = !['off','picking'].includes(phase);
  const loading = ['loading','analyzing','transcribing','opening'].includes(phase);
  const canShare = Boolean(navigator.mediaDevices?.getDisplayMedia);
  const canTalk = !!(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode && window.AudioContext);
  const labels = {
    loading: t('أجهّز المعاينة…','Preparing preview…'), opening: t('أفتح المايك…','Starting microphone…'),
    listening: t('أسمعك الآن','Listening'), transcribing: t('أفهم سؤالك…','Transcribing…'),
    analyzing: t('أراجع اللقطة…','Reviewing frame…'), speaking: t('لوكين يتحدث','Speaking'),
    ready: t('المشاركة نشطة','Sharing active')
  };

  function end() {
    const s = current.current;
    current.current = null;
    dispose(s);
    setPhase('off'); setFrame(''); setDraft(''); setError(''); setTurn(null); setMic(false);
  }

  useEffect(() => {
    const hide = () => {
      const s = current.current;
      if (!s || !document.hidden || !s.voice) return;
      silence(s);
      setMic(false);
      setPhase(p => p === 'analyzing' ? p : 'ready');
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', end);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', end);
      const s = current.current;
      current.current = null;
      dispose(s);
    };
  }, []);

  async function share() {
    const s = { controller: new AbortController(), video: video.current };
    current.current = s;
    setPhase('picking'); setError('');
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, selfBrowserSurface: 'exclude' });
      if (current.current !== s) { stream.getTracks().forEach(track => track.stop()); return; }
      s.stream = stream;
      stream.getVideoTracks()[0].addEventListener('ended', () => { if (current.current === s) end(); }, { once: true });
      s.video.srcObject = stream;
      setPhase('loading');
      let timeout;
      try {
        await Promise.race([s.video.play(), new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('capture')), 16000);
        })]);
      } finally { clearTimeout(timeout); }
      if (current.current === s) setPhase('ready');
    } catch (e) {
      if (current.current !== s) return;
      end();
      setError(e.name === 'NotAllowedError' ? t('ما بدأت المشاركة. اختر تبويبًا أو نافذة للمحاولة مجددًا.','Sharing did not start. Choose a tab or window to retry.')
        : t('تعذرت المشاركة. تحقق من أذونات المتصفح.','Cannot share. Check browser permissions.'));
    }
  }

  function pause(s, reason = '') {
    if (s !== current.current) return;
    silence(s);
    setMic(false); setError(reason);
    setPhase(p => p === 'analyzing' ? p : 'ready');
  }

  function listen(s) {
    if (!s.voice || s !== current.current) return;
    if (document.hidden || !s.remaining) { pause(s); return; }
    setPhase('opening');
    const listener = s.listener = s.voice();
    listener.onstart = () => {
      if (s.listener === listener) setPhase('listening');
    };
    listener.onresult = event => {
      if (s.listener !== listener) return;
      const question = event.results[event.resultIndex][0].transcript;
      stopInput(s);
      s.remaining--;
      void ask(s, question);
    };
    listener.onerror = ({ error }) => {
      if (s.listener !== listener) return;
      pause(s, error === 'cloud-failed' ? t('تعذّر تحويل الصوت. جرّب الكتابة.','Transcription failed. Try typing.')
        : t('تعذّر تشغيل المايك. تأكد من إذن الموقع.','Microphone unavailable. Check site permission.'));
    };
    s.timer = setTimeout(() => pause(s, t('توقف الاستماع بعد دقيقة.','Listening paused after one minute.')), 60000);
    void listener.start();
  }

  function voiceToggle() {
    const s = current.current;
    if (!s) return;
    if (s.voice || s.speaking) { pause(s); return; }
    void unlockSpeechAudio();
    setError(''); setMic(true);
    s.release = claimMicrophone(() => pause(s));
    s.remaining = 6;
    s.voice = cloudRecognitionFactory({ worklet, transcribe: async (blob, signal) => {
      if (!signal.aborted) setPhase('transcribing');
      const text = await transcribeWake(blob, signal, lang);
      if (!text && !signal.aborted) setPhase('listening');
      return text;
    } });
    listen(s);
  }

  function say(s, answer) {
    s.speaking = true;
    setPhase('speaking');
    lockenSpeak(answer, lang, () => {
      if (!s.speaking || current.current !== s) return;
      s.speaking = false;
      if (s.voice) listen(s);
      else setPhase('ready');
    }, undefined, undefined, () => pause(s, t('تعذّر تشغيل الصوت. الرد مكتوب أدناه.','Playback failed. Read the answer below.')));
  }

  async function ask(s, text) {
    const question = text.trim().slice(0, 600);
    if (!question || !s || s !== current.current || s.busy) return;
    s.busy = true;
    const { signal } = s.controller;
    setError(''); setPhase('analyzing'); setDraft('');
    setTurn({ question });
    try {
      const jpeg = captureFrame(s.video);
      setFrame(jpeg);
      const headers = await getAuthHeaders();
      if (!headers.Authorization?.trim().startsWith('Bearer ')) throw new Error('401');
      const response = await fetch(API_URL + '/api/desktop/answer', {
        method: 'POST', headers, signal: AbortSignal.any([signal, AbortSignal.timeout(42000)]),
        body: JSON.stringify({ jpeg, question: guidePrompt(question, s.previous, en) })
      });
      if (!response.ok) throw new Error(String(response.status));
      const result = readGuide((await response.json()).reply);
      if (signal.aborted) return;
      s.previous = { question, answer: result.answer };
      setTurn({ question, ...result });
      if (!document.hidden) say(s, result.answer);
      else setPhase('ready');
    } catch (e) {
      if (signal.aborted) return;
      setDraft(question); setFrame(''); setTurn(null);
      const errors = {
        401: t('جدّد تسجيل الدخول.','Sign in again.'),
        429: t('بلغت حد الاستخدام. حاول لاحقًا.','Usage limit reached. Try later.'),
        capture: t('اللقطة غير متاحة. تأكد أن المشاركة نشطة.','No frame available. Check sharing.')
      };
      setPhase('ready');
      pause(s, errors[e.message] || t('تعذر تحليل اللقطة. أعد المحاولة.','Could not analyze the frame. Try again.'));
    } finally { s.busy = false; }
  }

  const target = frame && turn?.target;
  return <>
    <button type="button" className="watch-launch" onClick={() => dialog.current.showModal()}>
      <ScreenIcon />{t('شوف معي','Watch with me')}
    </button>
    {createPortal(<dialog className="watch-panel" ref={dialog} dir={en ? 'ltr' : 'rtl'} data-skip-i18n="1"
      aria-labelledby="watch-heading" onClose={end} onCancel={end}>
      <header><h2 id="watch-heading"><ScreenIcon/>{t('شوف معي','Watch with me')}</h2>
        {active && <span role="status">{labels[phase]}</span>}
        <button type="button" onClick={() => { end(); dialog.current.close(); }}>{active ? t('إنهاء المشاركة','End sharing') : t('إغلاق','Close')}</button>
      </header>
      {!active && <section className="watch-intro">
        <h3>{t('خلّنا نشوفها سوا','Let’s look together')}</h3>
        <p>{t('شارك تبويبًا أو نافذة، واسألني بالصوت أو الكتابة. إذا سألت وين تضغط، أحدد لك المكان في صورة هنا.','Share a tab or window and ask by voice or text. I can mark where to click on a snapshot here.')}</p>
        <p>{t('المعاينة محلية. عند كل سؤال يُرسل نصّه ولقطة واحدة وسياق السؤال السابق للسحابة. تجنّب مشاركة معلومات حساسة.','Preview stays local. Each question sends one frame and the previous exchange to the cloud. Avoid sensitive information.')}</p>
        <details><summary>{t('تفاصيل الخصوصية','Privacy details')}</summary>
          <p>{t('يحلّل Gemini اللقطة ويفرّغ Groq السؤال الصوتي. يمر الرد بخدمة النطق. اختر تبويبًا واحدًا لإخفاء باقي شاشتك.','Gemini analyzes the frame and Groq transcribes voice questions. The reply goes to speech synthesis. Share a single tab to keep other windows private.')}</p>
        </details>
        {canShare ? <button className="watch-primary" disabled={phase === 'picking'} onClick={share}>{t('اختر ما تشاركه','Choose what to share')}</button>
          : <p>{t('مشاركة الشاشة تحتاج متصفح كمبيوتر يدعمها واتصالًا آمنًا.','Use a desktop browser with secure screen sharing.')}</p>}
      </section>}
      <div className="watch-body" hidden={!active}>
        <div className="watch-view">
          <video ref={video} autoPlay playsInline muted hidden={!!frame} />
          {frame && <div className="watch-shot">
            <img src={'data:image/jpeg;base64,' + frame} alt={t('لقطة السؤال','Question snapshot')} />
            {target && <span className="watch-box" aria-hidden="true" style={{ left: target.left+'%', top: target.top+'%', width: target.width+'%', height: target.height+'%' }}/>}
          </div>}
        </div>
        <div className="watch-caption">
          <span>{frame ? t('لقطة السؤال','Question snapshot') : t('معاينة مباشرة','Live preview')}</span>
          {target && <strong dir="auto">{target.label}</strong>}
          {frame && <button disabled={phase === 'analyzing'} onClick={() => setFrame('')}>{t('العودة للمباشر','Back to live')}</button>}
        </div>
        <div className="watch-answer" aria-live="polite">
          {turn && <small dir="auto">{turn.question}</small>}
          <p dir="auto">{turn?.answer || (turn ? labels.analyzing : t('جرّب تسألني «وين أضغط عشان أبدأ؟»','Try asking “Where do I click to get started?”'))}</p>
        </div>
        <form onSubmit={event => { event.preventDefault(); void unlockSpeechAudio(); void ask(current.current, draft); }}>
          <input dir="auto" aria-label={t('سؤالك','Question')} value={draft} maxLength={600} placeholder={t('اسأل عن الشاشة الحالية…','Ask about the current screen…')}
            onChange={e => setDraft(e.target.value)} disabled={mic || loading || phase === 'speaking'}/>
          <button className="watch-primary" disabled={!draft.trim() || mic || loading || phase === 'speaking'}>{t('اسأل','Ask')}</button>
          {(canTalk || phase === 'speaking') && <button type="button" className="watch-mic" aria-pressed={mic}
            disabled={!mic && loading} onClick={voiceToggle}>
            {mic ? t('أوقف المحادثة','Stop voice') : phase === 'speaking' ? t('أوقف الصوت','Stop audio') : t('تحدث معي','Talk with me')}</button>}
        </form>
        <small>{t('كل سؤال يأخذ لقطة جديدة. «تحدث معي» يرسل مقاطع صوتية للسحابة ويستمع بعد كل رد حتى ٦ أسئلة. يتوقف المايك عند إخفاء الصفحة.','Each question uses a new frame. Voice sends audio clips to the cloud and listens after each reply for up to 6 questions. Hiding this tab stops the mic.')}</small>
      </div>
      {error && <p role="alert">{error}</p>}
    </dialog>, document.body)}
  </>;
}
