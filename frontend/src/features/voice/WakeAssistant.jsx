import { API_URL as API } from '../../lib/api-config';
import { requestAssistantTool } from '../../lib/assistant-tools';
import { openMusicRequest } from '../studio/music';
import RecordedVoice from './RecordedVoice';
import CapturedSpeech from './CapturedSpeech';
import { pendingCalendarReply } from '../calendar/calendar-conversation';
import useTaskActions from '../productivity/use-task-actions';
import VoiceTaskCard from './VoiceTaskCard';
import { describeTaskPlan } from './voice-task';
import useCalendarActions from '../calendar/use-calendar-actions';
import VoiceCalendarCard from './VoiceCalendarCard';
import { describeCalendarPlan } from './voice-calendar';
import { createPortal } from 'react-dom';
import VoicePresence from './VoicePresence';
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../../lib/lang';
import { useProductivity } from '../productivity/productivity-context';
import { useStudio } from '../studio/studio-context';
import { supabase } from '../../lib/supabase';
import { createWakeListener, validWakeName, wakeMatch } from './wake-listener';
import { spokenToday, voiceIntent } from './voice-commands';
import AppIcon from '../../components/AppIcon';
import { cloudRecognitionFactory } from './cloud-wake';
import wakeWorklet from './wake-pcm.js?url&no-inline';
import './wake.css';

async function transcribeWake(blob, signal, language) {
  const { data } = await supabase.auth.getSession();
  if (!data.session || signal.aborted) throw new Error('No active session');
  const result = await fetch(`${API}/api/speech/transcribe?language=${language}`, {
    method: 'POST', body: blob,
    headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': blob.type },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)])
  });
  if (result.status === 422) return '';
  if (!result.ok) throw new Error('Transcription unavailable');
  return (await result.json()).text?.trim();
}
export default function WakeAssistant({ homeMicRef, speak, stopSpeech, unlockAudio }) {
  const { lang } = useLang(); const en = lang === 'en'; const data = useProductivity(); const studio = useStudio();
  const calendarActions = useCalendarActions(lang);
  const taskActions = useTaskActions(lang);
  const [interactionMode, setInteractionMode] = useState(() => import.meta.env.LOCKEN_NATIVE || !(window.SpeechRecognition || window.webkitSpeechRecognition) || window.matchMedia('(pointer: coarse)').matches ? 'push' : 'wake'); const interaction = useRef(0);
  const [captured, setCaptured] = useState('');
  const [speechLanguage, setSpeechLanguage] = useState(en ? 'en-US' : 'ar-SA'); const [detected, setDetected] = useState('');
  const voiceLang = speechLanguage === 'en-US' ? 'en' : 'ar';
  const name = voiceLang === 'en' ? 'Locken' : 'لوكين';
  const phrase = voiceLang === 'en' ? 'Hey Locken' : 'يا لوكين'; const [phase, setPhase] = useState('off'); const [error, setError] = useState(''); const [heard, setHeard] = useState(''); const [reply, setReply] = useState(''); const [ready, setReady] = useState(false);
  const dialog = useRef(null); const listener = useRef(null); const callbacks = useRef(null); const storage = useRef(''); const speaking = useRef(false);
  const otherVoice = useRef('idle'); const replyCancel = useRef(null);
  const [cloud, setCloud] = useState(false);
  const [offerCloud, setOfferCloud] = useState(!!navigator.brave);
  const cloudTimer = useRef(null);
  const [stage, setStage] = useState(null);
  useEffect(() => { const sync = () => { const target = document.getElementById('locken-voice-stage'); setStage(previous => previous === target ? previous : target); }; const observer = new MutationObserver(sync); observer.observe(document.getElementById('root'), { childList: true, subtree: true }); const frame = requestAnimationFrame(sync); return () => { observer.disconnect(); cancelAnimationFrame(frame); }; }, []);
  const enabled = !['off', 'hidden', 'error'].includes(phase);
  const browserWake = !import.meta.env.LOCKEN_NATIVE && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const cloudAvailable = (!import.meta.env.LOCKEN_NATIVE || import.meta.env.LOCKEN_ANDROID) && !!(navigator.mediaDevices?.getUserMedia && window.AudioContext && window.AudioWorkletNode && AbortSignal.any && AbortSignal.timeout);
  const supported = browserWake || cloudAvailable;
  useEffect(() => { callbacks.current = { speak, stopSpeech, data, studio, lang, voiceLang, calendarActions, taskActions, name }; }, [speak, stopSpeech, data, studio, lang, voiceLang, calendarActions, taskActions, name]);
  useEffect(() => { let active = true; supabase.auth.getSession().then(({ data: auth }) => { if (!active) return; storage.current = `locken-wake-name:${auth.session?.user.id || 'local'}`; try { const savedLanguage = localStorage.getItem(`${storage.current}:speech-language`); if (['ar-SA', 'en-US'].includes(savedLanguage)) setSpeechLanguage(savedLanguage); const mode = localStorage.getItem(`${storage.current}:mode`); if (mode === 'push' || (mode === 'wake' && supported)) setInteractionMode(mode); } catch { /* optional preference */ } setReady(true); }); return () => { active = false; }; }, [supported]);
  const emit = state => { if (state === 'idle' && otherVoice.current !== 'idle' && !speaking.current) return; const event = new CustomEvent('locken-voice-state', { detail: state }); event.lockenWake = true; window.dispatchEvent(event); };
  const stop = () => { interaction.current++; replyCancel.current?.(); listener.current?.stop(); listener.current = null; if (speaking.current) callbacks.current?.stopSpeech(); speaking.current = false; setPhase('off'); emit('idle'); };
  useEffect(() => {
    const voice = event => { if (!event.lockenWake) { otherVoice.current = event.detail; listener.current?.externalVoice(event.detail); } };
    const claim = () => { otherVoice.current = 'listening'; listener.current?.externalVoice('listening'); };
    const hidden = event => { if (event.type === 'pagehide' || event.type === 'locken-background' || document.visibilityState === 'hidden') { listener.current?.hide(); replyCancel.current?.(); if (speaking.current) callbacks.current?.stopSpeech(); speaking.current = false; emit('idle'); } };
    window.addEventListener('locken-voice-state', voice); window.addEventListener('locken-mic-claim', claim); document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', hidden); window.addEventListener('locken-background', hidden);
    return () => { listener.current?.stop(); listener.current = null; replyCancel.current?.(); if (speaking.current) callbacks.current?.stopSpeech(); window.removeEventListener('locken-voice-state', voice); window.removeEventListener('locken-mic-claim', claim); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', hidden); window.removeEventListener('locken-background', hidden); emit('idle'); };
  }, []);
  useEffect(() => { listener.current?.stop(); replyCancel.current?.(); if (speaking.current) callbacks.current?.stopSpeech(); speaking.current = false; }, [lang]);
  const say = (text, signal) => new Promise(resolve => {
    if (signal.aborted) return resolve();
    replyCancel.current?.();
    setReply(text); setPhase('speaking'); speaking.current = true;
    let finished = false; let timer;
    const done = () => { if (finished) return; finished = true; clearTimeout(timer); signal.removeEventListener('abort', abort); if (replyCancel.current === abort) replyCancel.current = null; speaking.current = false; resolve(); };
    const abort = () => { if (speaking.current) callbacks.current.stopSpeech(); done(); };
    replyCancel.current = abort; signal.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => { setError(callbacks.current.lang === 'en' ? 'Speech took too long. The reply remains available as text.' : 'استغرق الصوت وقتًا طويلًا. الرد متاح أمامك مكتوبًا.'); abort(); }, 120000);
    try { callbacks.current.speak(text, done, () => { setError(callbacks.current.lang === 'en' ? 'Audio playback failed. Tap Test voice reply, then check media volume and site sound permissions.' : 'تعذّر تشغيل الرد الصوتي. اضغط اختبر الرد الصوتي وتأكد من صوت الوسائط وإذن الصوت للموقع.'); done(); }); }
    catch { setError(callbacks.current.lang === 'en' ? 'Audio could not start. Read the reply below.' : 'تعذّر بدء الصوت. تقدر تقرأ الرد أدناه.'); done(); }
  });
  const executeCommand = async (command, { signal, wakeOnly }) => {
        const current = callbacks.current; const english = current.voiceLang === 'en';
        if (wakeOnly) return say(english ? 'Yes? What can I help you with?' : 'تفضّل، وش تحتاج؟', signal);
        setHeard(command); setError('');
        const documentReply = await requestAssistantTool(command, english, signal);
        if (signal.aborted) return;
        if (documentReply) return say(documentReply, signal);
        const musicReply = openMusicRequest(command, english);
        if (musicReply) return say(musicReply, signal);
        const intent = voiceIntent(command, { calendarPending: current.calendarActions.pending, taskPending: current.taskActions.pending });
        if (intent.type === 'confirmation-unclear') return say(english ? 'Please say confirm appointment or confirm task clearly, or use the confirmation button. Nothing has been saved.' : 'قل أكّد الموعد أو أكّد المهمة بوضوح، أو اضغط زر التأكيد. ما حفظت شيئًا.', signal);
        if (intent.type === 'stop') { stop(); return; }
        if (intent.type === 'today') { const snapshot = await current.data.refresh(); if (!signal.aborted) await say(spokenToday(snapshot, english), signal); return; }
        if (intent.type === 'navigate') { window.dispatchEvent(new CustomEvent('locken-navigate', { detail: { id: intent.id } })); await say(english ? 'Opened it for you.' : 'فتحتها لك.', signal); return; }
        if (intent.type === 'task-confirm') { setPhase('processing'); const result = await current.taskActions.confirm(signal); if (!signal.aborted) await say(result, signal); return; }
        if (intent.type === 'task-cancel') { const uncertain = current.taskActions.uncertain; const cancelled = current.taskActions.cancel(); await say(!cancelled ? (english ? 'Please wait for the running request.' : 'انتظر نتيجة الطلب الجاري.') : uncertain ? (english ? 'Cancelled retry. Check your tasks: the previous save was uncertain.' : 'ألغيت إعادة المحاولة. راجع مهامك لأن الحفظ السابق غير مؤكد.') : (english ? 'Cancelled the pending task request.' : 'ألغيت طلب المهمة المعلّق.'), signal); return; }
        if (intent.type === 'task-prepare' || (current.taskActions.pending && intent.type === 'chat')) {
          if (current.calendarActions.pending || current.calendarActions.uncertain) return say(english ? 'Confirm or cancel the pending appointment first.' : 'أكّد أو ألغِ طلب الموعد المعلّق أولًا.', signal);
          const proposal = await current.taskActions.prepare(command, signal, { followUp: intent.type === 'chat' }); if (signal.aborted || proposal.kind === 'cancelled') return;
          await say(proposal.kind === 'task' ? describeTaskPlan(proposal, english, current.name) : (proposal.question || proposal.message), signal);
          return { followUp: proposal.kind === 'task' || proposal.kind === 'clarify' };
        }
        if (intent.type === 'calendar-confirm') { setPhase('executing'); const result = await current.calendarActions.confirm(signal); if (!signal.aborted) await say(result, signal); return; }
        if (intent.type === 'calendar-cancel') { const pending = current.calendarActions.pending; const uncertain = current.calendarActions.uncertain; const cancelled = current.calendarActions.cancel(); await say(!cancelled ? (english ? 'A save is already running. Please wait for its result.' : 'الحفظ قيد التنفيذ؛ انتظر نتيجته.') : uncertain ? (english ? 'Cancelled the retry. Check Google Calendar: the previous save was uncertain. No event was deleted.' : 'ألغيت إعادة المحاولة. راجع تقويم Google لأن الحفظ السابق غير مؤكد. ما حذفت أي موعد.') : pending ? (english ? 'Cancelled the unsaved appointment request. No Google event was deleted.' : 'ألغيت طلب الموعد غير المحفوظ. ما حذفت أي موعد من Google.') : (english ? 'There is no pending appointment request.' : 'ما فيه طلب موعد ينتظر التأكيد.'), signal); return; }
        if (intent.type === 'calendar-prepare' || (current.calendarActions.pending && intent.type === 'chat')) {
          if (current.taskActions.pending || current.taskActions.uncertain) return say(english ? 'Confirm or cancel the pending task first.' : 'أكّد أو ألغِ طلب المهمة المعلّق أولًا.', signal);
          if (intent.type === 'chat') { const guidance = pendingCalendarReply(command, current.calendarActions, english); if (guidance !== null) { await say(guidance, signal); return { followUp: true, followUpMs: 30000 }; } }
          const proposal = await current.calendarActions.prepare(command, signal, { followUp: intent.type === 'chat' }); if (signal.aborted || proposal.kind === 'cancelled') return;
          await say(proposal.kind === 'event' ? describeCalendarPlan(proposal, english, current.name) : (proposal.question || proposal.message), signal);
          return { followUp: proposal.kind === 'event' || proposal.kind === 'clarify', followUpMs: 30000 };
        }
        if (intent.type === 'review-required') return say(english ? 'Changes and execution need review in their tool. No action has been performed.' : 'الإضافة والتعديل والتنفيذ تحتاج مراجعتك داخل الأداة. ما نفّذت أي تغيير.', signal);
        if (command.length > 1500) return say(english ? 'Please ask a shorter question.' : 'اختصر سؤالك شوي لو سمحت.', signal);
        const { data: auth } = await supabase.auth.getSession(); if (signal.aborted) return;
        if (!auth.session) throw new Error('Signed out');
        const response = await fetch(`${API}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.session.access_token}` }, body: JSON.stringify({ message: command, lang: current.voiceLang, memory: current.studio?.memoryForChat || [], voice_mode: true }), signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]) });
        const value = await response.json(); if (!response.ok || !value.reply) throw new Error(english ? 'No reply received. Your draft is ready to review.' : 'ما وصل الرد. تقدر تراجع طلبك وتحاول مرة ثانية.');
        if (!signal.aborted) await say(value.reply, signal);
      };
  const executeRecorded = async (text, signal) => {
    const turn = interaction.current; const matched = wakeMatch(text, name); const command = matched === null ? text : matched;
    try { await executeCommand(command, { signal, wakeOnly: !command.trim() }); }
    finally { if (turn === interaction.current) setPhase('off'); }
  };
  const switchMode = mode => { stop(); setInteractionMode(mode); setError(''); try { localStorage.setItem(`${storage.current}:mode`, mode); } catch { /* local preference */ } };
  const [voiceDraft, setVoiceDraft] = useState(null);
  const [recordingPhase, setRecordingPhase] = useState('idle');
  const recordingBusy = interactionMode === 'push' && (recordingPhase !== 'idle' || enabled);
  const chooseLanguage = event => {
    const value = event.target.value;
    setSpeechLanguage(value);
    try { localStorage.setItem(`${storage.current}:speech-language`, value); } catch { /* optional */ }
  };
  const modeButtons = <div className="voice-mode-options">
    <button disabled={recordingBusy || !ready} aria-pressed={interactionMode === 'push'} onClick={() => switchMode('push')}>{en ? 'Record a request' : 'تحدث بالضغط'}</button>
    {supported && <button disabled={recordingBusy || !ready} aria-pressed={interactionMode === 'wake'} onClick={() => switchMode('wake')}>{en ? 'Wake by name' : 'نداء بالاسم'}</button>}
  </div>;
  const recordedControl = <RecordedVoice draft={voiceDraft} onDraft={setVoiceDraft} homeMicRef={stage ? homeMicRef : null} onPhase={setRecordingPhase} language={speechLanguage} onBegin={stop} onCommand={executeRecorded} unlockAudio={unlockAudio} />;
  const start = (useCloud = false) => {
    if (!ready || recordingBusy) return;
    if (interactionMode === 'push' && supported) switchMode('wake');

    if (!supported) return setError(en ? 'Speech recognition is unavailable in this browser. Use a supported browser or the chat microphone.' : 'التعرف على الصوت غير متاح في هذا المتصفح. جرّب متصفحًا داعمًا أو مايك المحادثة.');
    if (!validWakeName(name)) return setError(en ? 'Use a name of 2–30 characters, up to three words.' : 'اكتب اسمًا من حرفين إلى ٣٠ حرفًا، بحد أقصى ثلاث كلمات.');
    void unlockAudio?.();
    stop(); setError(''); setHeard(''); setReply(''); setDetected('');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    setCloud(useCloud);
    const createRecognition = useCloud ? cloudRecognitionFactory({
      worklet: wakeWorklet, transcribe: (blob, signal) => transcribeWake(blob, signal, voiceLang)
    }) : () => new SR();
    if (useCloud) cloudTimer.current = setTimeout(() => {
      stop();
      setError(en ? 'Cloud listening ended after one minute.' : 'انتهت دقيقة النداء السحابي.');
    }, 60000);
    listener.current = createWakeListener({ name: name.trim(), lang: speechLanguage, onHeard: text => setDetected(text), onCapture: text => setCaptured(text), continuous: true, initiallyPaused: otherVoice.current !== 'idle', createRecognition, ...(useCloud ? { silenceDelay: 0, restartDelay: 150, commandWindow: 16000 } : {}),
      onStatus: next => {
        if (['hidden', 'off', 'error'].includes(next)) { clearTimeout(cloudTimer.current); setCloud(false); }
        setPhase(next); if (['waiting', 'command', 'starting'].includes(next)) emit('listening'); else if (next === 'processing') emit('thinking'); else if (['off', 'hidden', 'error'].includes(next)) emit('idle'); },
      onError: (code, context) => {
        if (!useCloud && ['network', 'service-not-allowed', 'unstable-recognition', 'start-failed'].includes(code)) setOfferCloud(true);
        const messages = {
          'cloud-failed': en ? 'Cloud transcription failed. Sign in again or try later.' : 'تعذّر تحويل الصوت سحابيًا. تأكد من تسجيل الدخول وحاول مجددًا.',
          'cloud-limit': en ? 'Cloud listening ended after six clips.' : 'انتهى النداء السحابي بعد ستة مقاطع.',
          'unstable-recognition': en ? 'Your browser keeps ending the microphone session. Automatic retries stopped. Choose Record a request for a stable recording.' : 'المتصفح يقطع جلسة المايك باستمرار. أوقفت إعادة المحاولة. اختر تحدث بالضغط لتسجيل الطلب كاملًا.', 'speech-incomplete': en ? 'The browser did not finish recognition. Review the captured text and use the send button.' : 'المتصفح ما أنهى التعرف. راجع النص الملتقط واضغط خلصت كلامي لإرساله.', 'not-allowed': en ? 'Microphone permission was denied. Allow it in site settings, then enable listening again.' : 'لم يُسمح بالمايك. اسمح له من إعدادات الموقع ثم فعّل الاستماع مجددًا.', 'service-not-allowed': en ? 'Voice activation is blocked. Check microphone permissions or choose Record a request.' : 'النداء محجوب. تحقق من أذونات المايك أو اختر «سجّل طلبًا».', network: en ? 'Browser speech could not connect. Try cloud listening or record a request.' : 'تعذّر اتصال المتصفح بخدمة الصوت. جرّب النداء السحابي أو سجّل طلبًا.', 'audio-capture': en ? 'No usable microphone was found.' : 'لم يُعثر على مايك متاح.' };
        setError(messages[code] || (en ? 'The voice request could not complete. Try again.' : 'تعذّر إكمال الطلب الصوتي. جرّب مجددًا.'));
        if (code === 'command-failed' && context?.signal && !context.signal.aborted) return say(voiceLang === 'en' ? 'I could not complete that request. Please try again.' : 'ما قدرت أكمل طلبك. جرّب مرة ثانية.', context.signal);
      },
      onCommand: executeCommand,
    }); listener.current.start();
  };
  const toggle = () => {
    if (enabled) return stop();
    if (browserWake) return start();
    setOfferCloud(true);
    dialog.current.showModal();
  };
  const preferCloud = cloudAvailable && (offerCloud || !browserWake);
  const cloudOption = preferCloud && !recordingBusy && ready && (
    cloud && enabled ? <p className="wake-cloud-live" role="status">{en ? 'Cloud listening · up to 1 minute' : 'النداء السحابي مفعّل · حتى دقيقة'}</p>
      : !enabled && <div className="wake-cloud">
        <strong>{en ? 'Call ' : 'نادِ '}<bdi>{en ? `“${phrase}”` : `«${phrase}»`}</bdi></strong>
        <p>{en
          ? 'Cloud listening sends up to 6 short sound clips for transcription, even before the wake phrase. It stops after 1 minute or when you hide this page.'
          : 'يرسل النداء السحابي حتى ٦ مقاطع صوتية قصيرة لتحويلها إلى نص، حتى قبل النداء. يتوقف بعد دقيقة أو عند إخفاء الصفحة.'}</p>
        <button type="button" className="studio-primary wake-cloud-start" onClick={() => start(true)}>
          {en ? 'Allow cloud listening for 1 minute' : 'اسمح بالنداء السحابي لدقيقة'}
        </button>
      </div>
  );
  const testVoice = () => { if (recordingBusy) return; setError(''); if (interactionMode === 'push') { void executeRecorded('', new AbortController().signal); } else listener.current?.acknowledge(); void unlockAudio?.(); };
  const submitCapture = text => { if (listener.current?.submitCaptured(text)) setError(''); };
  const labels = { off: en ? 'Call Locken' : 'نادِ لوكين', starting: en ? 'Starting microphone…' : 'أفتح المايك…', waiting: en ? `Listening for “${phrase}”` : `أنتظر «${phrase}»`, command: en ? 'Go ahead, I’m listening' : 'تفضّل، أسمع سؤالك', processing: en ? 'Preparing your answer…' : 'أجهّز إجابتك…', executing: en ? 'Saving appointment…' : 'أحفظ الموعد…', speaking: en ? 'Speaking…' : 'أتحدث…', 'paused-audio': en ? 'Paused for other audio' : 'متوقف أثناء الصوت الآخر', hidden: en ? 'Stopped in background' : 'توقّف في الخلفية', error: en ? 'Microphone stopped' : 'المايك متوقف' };
  if (['waiting', 'command'].includes(phase) && calendarActions.plan) labels[phase] = calendarActions.uncertain ? (en ? 'Save needs verification' : 'الحفظ يحتاج تأكّد') : (en ? 'Awaiting appointment confirmation' : 'بانتظار تأكيد الموعد');
  return <div className="wake-assistant" data-skip-i18n="1"><button className={`wake-trigger ${enabled ? 'wake-on' : ''}`} onClick={() => dialog.current.showModal()} aria-label={en ? 'Voice wake settings' : 'إعدادات النداء الصوتي'}><AppIcon name="mic" /><span>{labels[phase]}</span></button>{enabled && <button className="wake-stop" aria-label={en ? 'Stop wake listening' : 'إيقاف الاستماع للنداء'} onClick={stop}>■</button>}
    {stage && createPortal(<VoicePresence
      canWake={enabled || (browserWake && !preferCloud)} cloudOption={cloudOption} cloud={cloud} phrase={phrase} speechLanguage={speechLanguage}
      onLogoMic={homeMicRef ? () => homeMicRef.current?.toggle() : null}
      onLanguage={chooseLanguage} onRecord={() => switchMode('push')}
      recordingBusy={recordingBusy}
      recordingPhase={interactionMode === 'push' ? recordingPhase : null} approval={!!(calendarActions.plan || taskActions.plan)} draft={enabled && !!captured} voiceControls={interactionMode === 'push' ? recordedControl : undefined} onTestVoice={testVoice} captureAction={enabled && captured ? <CapturedSpeech text={captured} onSubmit={submitCapture} /> : null} detected={detected} phase={phase} enabled={enabled} ready={ready} supported={interactionMode === 'push' ? !!window.MediaRecorder : supported} label={interactionMode === 'push' && phase === 'off' ? (en ? 'Your voice, one complete request.' : 'صوتك، طلب كامل.') : labels[phase]} error={error} heard={heard} reply={reply} onToggle={toggle} onSettings={() => dialog.current.showModal()} hint={interactionMode === 'push' ? (en ? 'Record, finish when ready, then review the text.' : 'سجّل، وأنهِ التسجيل بنفسك، ثم راجع النص.') : ['waiting', 'command'].includes(phase) && calendarActions.plan ? (en ? `Review the details, then say “${phrase}, confirm the appointment.”` : `راجع التفاصيل، ثم قل «${phrase}، أكّد الموعد».`) : undefined} calendarAction={<><VoiceCalendarCard actions={calendarActions} name={name} /><VoiceTaskCard actions={taskActions} name={name} /></>} />, stage)}
    <dialog ref={dialog} className="wake-dialog" aria-labelledby="wake-title"><header><h2 id="wake-title">{en ? 'Say my name. I’m here.' : 'نادني، وأنا معك.'}</h2><button className="studio-text-button" aria-label={en ? 'Close' : 'إغلاق'} onClick={() => dialog.current.close()}>×</button></header><p className="studio-muted">{supported ? (en ? 'Enable listening for this session, then say the phrase and your question. The microphone stays off on reload.' : 'فعّل الاستماع لهذه الجلسة، ثم قل عبارة النداء وسؤالك. المايك لا يعمل تلقائيًا بعد تحديث الصفحة.') : (en ? 'Wake by name is unavailable here. Record a request and send it for a spoken reply.' : 'النداء بالاسم غير متاح هنا. سجّل طلبًا وأرسله لتسمع الرد.')}</p>{modeButtons}{cloudOption}{interactionMode === 'push' && !stage && recordedControl}{interactionMode === 'push' && stage && <p className="studio-muted">{en ? 'The recording controls are on the home screen.' : 'أزرار التسجيل موجودة على الشاشة الرئيسية.'}<button className="studio-text-button" onClick={() => dialog.current.close()}>{en ? 'Back to recording' : 'ارجع للتسجيل'}</button></p>}{supported && <label>{en ? 'Wake phrase' : 'عبارة النداء'}<input name="wake-name" dir="auto" value={phrase} readOnly /></label>}<label>{en ? 'Listening language (separate from interface)' : 'لغة السماع (مستقلة عن الواجهة)'}<select name="wake-speech-language" value={speechLanguage} disabled={enabled || recordingBusy || !ready} onChange={chooseLanguage}><option value="ar-SA">العربية — السعودية</option><option value="en-US">English — US</option></select></label>{supported && <p className="studio-muted">{en ? 'Stop listening to change the language. The reply follows your listening language.' : 'أوقف الاستماع لتغيير اللغة. الرد الصوتي يتبع لغة السماع.'}</p>}{enabled && <p className="wake-detected" role="status">{en ? 'Microphone heard: ' : 'المايك التقط: '}<span dir="auto">{detected || (en ? 'Waiting for speech…' : 'أنتظر كلامك…')}</span></p>}<VoiceCalendarCard actions={calendarActions} name={name} /><VoiceTaskCard actions={taskActions} name={name} />{enabled && <CapturedSpeech text={captured} onSubmit={submitCapture} />}{supported && <p className="wake-example" dir="auto">{voiceLang === 'en' ? '“Hey Locken, what is on my schedule today?”' : '«يا لوكين، وش عندي اليوم؟»'}</p>}<p className="studio-muted">{en ? 'Try: add an appointment tomorrow at 5 PM to review my project, then say confirm the appointment. For tasks, say add task review report tomorrow, then confirm task.' : 'جرّب: أضف موعد بكرة الساعة ٥ مساءً لمراجعة المشروع، ثم قل أكّد الموعد. وللمهام قل: أضف مهمة مراجعة التقرير بكرة، ثم أكّد المهمة.'}</p>{supported && !preferCloud && <details className="wake-privacy-details"><summary>{en ? 'Microphone & privacy details' : 'تفاصيل المايك والخصوصية'}</summary><p className="wake-privacy">{en ? 'While enabled, the browser continuously uses your microphone to detect the name. Its recognition service may receive audio even before the name. Locken sends your post-wake request to answer it or prepare an appointment or task; your day summary uses calendar/tasks directly. Reply text also goes through the existing speech synthesis service. Recognition pauses during replies, and stops when this page is hidden or closed.' : 'أثناء التفعيل يستخدم المتصفح المايك باستمرار لالتقاط النداء. خدمة التعرف في المتصفح قد تستقبل الصوت حتى قبل الاسم. لوكين يرسل طلبك بعد النداء للإجابة أو تجهيز الموعد والمهمة؛ ملخص اليوم يُقرأ من التقويم والمهام مباشرة. نص الرد يمر أيضًا عبر خدمة توليد الصوت المستخدمة في لوكين. يتوقف الالتقاط أثناء الرد، ويُغلق عند إخفاء الصفحة أو إغلاقها.'}</p></details>}<div className="studio-actions">{interactionMode === 'wake' && ((browserWake && !preferCloud) || enabled) && <button className="studio-primary" disabled={!ready} onClick={toggle}>{enabled ? (en ? 'Stop listening' : 'أوقف الاستماع') : (en ? 'Enable microphone and listening' : 'فعّل المايك والاستماع')}</button>}<button className="studio-text-button wake-test-voice" disabled={interactionMode === 'wake' ? !enabled || !['waiting', 'command'].includes(phase) : recordingBusy} onClick={testVoice}>{en ? 'Test voice reply' : 'اختبر الرد الصوتي'}</button><span className="wake-phase" role="status">{labels[phase]}</span></div>{interactionMode === 'wake' && !supported && <p className="studio-warning">{en ? 'Speech recognition is not supported in this browser.' : 'متصفحك لا يدعم التعرف على الصوت.'}</p>}{phase === 'hidden' && <p className="studio-muted">{en ? 'Enable listening again after returning to the page.' : 'فعّل الاستماع مجددًا بعد العودة للصفحة.'}</p>}{error && <p role="alert" className="studio-warning">{error}</p>}{heard && <section><small>{en ? 'Your request' : 'طلبك'}</small><p dir="auto">{heard}</p></section>}{reply && <section className="wake-reply" aria-live="polite"><small>{en ? 'Locken’s reply' : 'رد لوكين'}</small><p dir="auto">{reply}</p></section>}</dialog>
  </div>;
}
