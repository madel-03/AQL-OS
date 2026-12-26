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
import './wake.css';
export default function WakeAssistant({ speak, stopSpeech, unlockAudio }) {
  const { lang } = useLang(); const en = lang === 'en'; const data = useProductivity(); const studio = useStudio();
  const calendarActions = useCalendarActions(lang);
  const taskActions = useTaskActions(lang);
  const [interactionMode, setInteractionMode] = useState(() => window.matchMedia('(pointer: coarse)').matches ? 'push' : 'wake'); const interaction = useRef(0);
  const [captured, setCaptured] = useState('');
  const [speechLanguage, setSpeechLanguage] = useState(en ? 'en-US' : 'ar-SA'); const [detected, setDetected] = useState('');
  const name = en ? 'Locken' : 'لوكين'; const [phase, setPhase] = useState('off'); const [error, setError] = useState(''); const [heard, setHeard] = useState(''); const [reply, setReply] = useState(''); const [ready, setReady] = useState(false);
  const dialog = useRef(null); const listener = useRef(null); const callbacks = useRef(null); const storage = useRef(''); const speaking = useRef(false);
  const otherVoice = useRef('idle'); const replyCancel = useRef(null);
  const [stage, setStage] = useState(null);
  useEffect(() => { const sync = () => { const target = document.getElementById('locken-voice-stage'); setStage(previous => previous === target ? previous : target); }; const observer = new MutationObserver(sync); observer.observe(document.getElementById('root'), { childList: true, subtree: true }); const frame = requestAnimationFrame(sync); return () => { observer.disconnect(); cancelAnimationFrame(frame); }; }, []);
  const enabled = !['off', 'hidden', 'error'].includes(phase);
  const supported = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  useEffect(() => { callbacks.current = { speak, stopSpeech, data, studio, lang, calendarActions, taskActions, name }; }, [speak, stopSpeech, data, studio, lang, calendarActions, taskActions, name]);
  useEffect(() => { let active = true; supabase.auth.getSession().then(({ data: auth }) => { if (!active) return; storage.current = `locken-wake-name:${auth.session?.user.id || 'local'}`; try { const savedLanguage = localStorage.getItem(`${storage.current}:speech-language`); if (['ar-SA', 'en-US'].includes(savedLanguage)) setSpeechLanguage(savedLanguage); const mode = localStorage.getItem(`${storage.current}:mode`); if (['push', 'wake'].includes(mode)) setInteractionMode(mode); } catch { /* optional preference */ } setReady(true); }); return () => { active = false; }; }, []);
  const emit = state => { if (state === 'idle' && otherVoice.current !== 'idle' && !speaking.current) return; const event = new CustomEvent('locken-voice-state', { detail: state }); event.lockenWake = true; window.dispatchEvent(event); };
  const stop = () => { interaction.current++; replyCancel.current?.(); listener.current?.stop(); listener.current = null; if (speaking.current) callbacks.current?.stopSpeech(); speaking.current = false; setPhase('off'); emit('idle'); };
  useEffect(() => {
    const voice = event => { if (!event.lockenWake) { otherVoice.current = event.detail; listener.current?.externalVoice(event.detail); } };
    const claim = () => { otherVoice.current = 'listening'; listener.current?.externalVoice('listening'); };
    const hidden = event => { if (event.type === 'pagehide' || document.visibilityState === 'hidden') { listener.current?.hide(); replyCancel.current?.(); if (speaking.current) callbacks.current?.stopSpeech(); speaking.current = false; emit('idle'); } };
    window.addEventListener('locken-voice-state', voice); window.addEventListener('locken-mic-claim', claim); document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', hidden);
    return () => { listener.current?.stop(); listener.current = null; replyCancel.current?.(); if (speaking.current) callbacks.current?.stopSpeech(); window.removeEventListener('locken-voice-state', voice); window.removeEventListener('locken-mic-claim', claim); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', hidden); emit('idle'); };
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
        const current = callbacks.current; const english = current.lang === 'en';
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
        const response = await fetch(`${API}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.session.access_token}` }, body: JSON.stringify({ message: command, lang: current.lang, memory: current.studio?.memoryForChat || [], voice_mode: true }), signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]) });
        const value = await response.json(); if (!response.ok || !value.reply) throw new Error('Voice answer unavailable');
        if (!signal.aborted) await say(value.reply, signal);
      };
  const executeRecorded = async (text, signal) => {
    const turn = interaction.current; const matched = wakeMatch(text, name); const command = matched === null ? text : matched;
    try { await executeCommand(command, { signal, wakeOnly: !command.trim() }); }
    finally { if (turn === interaction.current) setPhase('off'); }
  };
  const [recordingFallback, setRecordingFallback] = useState(false);
  const switchMode = mode => { stop(); setInteractionMode(mode); setError(''); setRecordingFallback(false); try { localStorage.setItem(`${storage.current}:mode`, mode); } catch { /* local preference */ } };
  const modeButtons = <div className="voice-mode-options"><button aria-pressed={interactionMode === 'push'} onClick={() => switchMode('push')}>{en ? 'Record a request' : 'تحدث بالضغط'}</button><button aria-pressed={interactionMode === 'wake'} onClick={() => switchMode('wake')}>{en ? 'Browser wake name' : 'نداء بالاسم — متصفح'}</button></div>;
  const [recordingPhase, setRecordingPhase] = useState("idle");
  const recordedControl = <RecordedVoice onPhase={setRecordingPhase} language={speechLanguage} onBegin={stop} onCommand={executeRecorded} unlockAudio={unlockAudio} />;
  const start = () => {
    setRecordingFallback(false);
    if (!supported) return setError(en ? 'Speech recognition is unavailable in this browser. Use a supported browser or the chat microphone.' : 'التعرف على الصوت غير متاح في هذا المتصفح. جرّب متصفحًا داعمًا أو مايك المحادثة.');
    if (!validWakeName(name)) return setError(en ? 'Use a name of 2–30 characters, up to three words.' : 'اكتب اسمًا من حرفين إلى ٣٠ حرفًا، بحد أقصى ثلاث كلمات.');
    void unlockAudio?.();
    stop(); setError(''); setHeard(''); setReply(''); setDetected('');
    try { localStorage.setItem(`${storage.current}:speech-language`, speechLanguage); } catch { /* preference only */ }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    listener.current = createWakeListener({ name: name.trim(), lang: speechLanguage, onHeard: text => setDetected(text), onCapture: text => setCaptured(text), continuous: true, initiallyPaused: otherVoice.current !== 'idle', createRecognition: () => new SR(),
      onStatus: next => { setPhase(next); if (['waiting', 'command', 'starting'].includes(next)) emit('listening'); else if (next === 'processing') emit('thinking'); else if (['off', 'hidden', 'error'].includes(next)) emit('idle'); },
      onError: (code, context) => {
        setRecordingFallback(Boolean(window.MediaRecorder && ['network', 'service-not-allowed', 'unstable-recognition'].includes(code)));
        const messages = { 'unstable-recognition': en ? 'Your browser keeps ending the microphone session. Automatic retries stopped. Choose Record a request for a stable recording.' : 'المتصفح يقطع جلسة المايك باستمرار. أوقفت إعادة المحاولة. اختر تحدث بالضغط لتسجيل الطلب كاملًا.', 'speech-incomplete': en ? 'The browser did not finish recognition. Review the captured text and use the send button.' : 'المتصفح ما أنهى التعرف. راجع النص الملتقط واضغط خلصت كلامي لإرساله.', 'not-allowed': en ? 'Microphone permission was denied. Allow it in site settings, then enable listening again.' : 'لم يُسمح بالمايك. اسمح له من إعدادات الموقع ثم فعّل الاستماع مجددًا.', 'service-not-allowed': en ? 'Your browser speech service is unavailable or blocked.' : 'خدمة التعرف الصوتي في المتصفح غير متاحة أو محجوبة.', network: en ? 'The speech service could not connect. Check the browser and network, then try again.' : 'تعذّر اتصال خدمة التعرف الصوتي. تحقق من المتصفح والشبكة ثم جرّب مجددًا.', 'audio-capture': en ? 'No usable microphone was found.' : 'لم يُعثر على مايك متاح.' };
        setError(messages[code] || (en ? 'The voice request could not complete. Try again.' : 'تعذّر إكمال الطلب الصوتي. جرّب مجددًا.'));
        if (code === 'command-failed' && context?.signal && !context.signal.aborted) return say(en ? 'I could not complete that request. Please try again.' : 'ما قدرت أكمل طلبك. جرّب مرة ثانية.', context.signal);
      },
      onCommand: executeCommand,
    }); listener.current.start();
  };
  const testVoice = () => { setError(''); if (interactionMode === 'push') { void executeRecorded('', new AbortController().signal); } else listener.current?.acknowledge(); void unlockAudio?.(); };
  const submitCapture = text => { if (listener.current?.submitCaptured(text)) setError(''); };
  const labels = { off: en ? 'Call Locken' : 'نادِ لوكين', starting: en ? 'Starting microphone…' : 'أفتح المايك…', waiting: en ? `Listening for ${name}` : `أنتظر نداء «${name}»`, command: en ? 'Go ahead, I’m listening' : 'تفضّل، أسمع سؤالك', processing: en ? 'Preparing your answer…' : 'أجهّز إجابتك…', executing: en ? 'Saving appointment…' : 'أحفظ الموعد…', speaking: en ? 'Speaking…' : 'أتحدث…', 'paused-audio': en ? 'Paused for other audio' : 'متوقف أثناء الصوت الآخر', hidden: en ? 'Stopped in background' : 'توقّف في الخلفية', error: en ? 'Microphone stopped' : 'المايك متوقف' };
  if (['waiting', 'command'].includes(phase) && calendarActions.plan) labels[phase] = calendarActions.uncertain ? (en ? 'Save needs verification' : 'الحفظ يحتاج تأكّد') : (en ? 'Awaiting appointment confirmation' : 'بانتظار تأكيد الموعد');
  return <div className="wake-assistant" data-skip-i18n="1"><button className={`wake-trigger ${enabled ? 'wake-on' : ''}`} onClick={() => dialog.current.showModal()} aria-label={en ? 'Voice wake settings' : 'إعدادات النداء الصوتي'}><AppIcon name="mic" /><span>{labels[phase]}</span></button>{enabled && <button className="wake-stop" aria-label={en ? 'Stop wake listening' : 'إيقاف الاستماع للنداء'} onClick={stop}>■</button>}
    {stage && createPortal(<VoicePresence recordingPhase={interactionMode === 'push' ? recordingPhase : null} approval={!!(calendarActions.plan || taskActions.plan)} draft={enabled && !!captured} voiceControls={interactionMode === 'push' ? recordedControl : undefined} onTestVoice={testVoice} captureAction={enabled && captured ? <CapturedSpeech text={captured} onSubmit={submitCapture} /> : error && recordingFallback ? <button type="button" className="voice-settings-link" onClick={() => switchMode('push')}>{en ? 'Switch to recording' : 'حوّل للتسجيل بالضغط'}</button> : null} detected={detected} phase={phase} name={name} enabled={enabled} ready={ready} supported={interactionMode === 'push' ? !!window.MediaRecorder : supported} label={interactionMode === 'push' && phase === 'off' ? (en ? 'Your voice, one complete request.' : 'صوتك، طلب كامل.') : labels[phase]} error={error} heard={heard} reply={reply} onToggle={enabled ? stop : start} onSettings={() => dialog.current.showModal()} hint={interactionMode === 'push' ? (en ? 'Record, finish when ready, then review the text.' : 'سجّل، وأنهِ التسجيل بنفسك، ثم راجع النص.') : ['waiting', 'command'].includes(phase) && calendarActions.plan ? (en ? `Review the details, then say: Hey ${name}, confirm the appointment.` : `راجع التفاصيل، ثم قل: يا ${name}، أكّد الموعد.`) : undefined} calendarAction={<><VoiceCalendarCard actions={calendarActions} name={name} /><VoiceTaskCard actions={taskActions} name={name} /></>} />, stage)}
    <dialog ref={dialog} className="wake-dialog" aria-labelledby="wake-title"><header><h2 id="wake-title">{en ? 'Say my name. I’m here.' : 'نادني، وأنا معك.'}</h2><button className="studio-text-button" aria-label={en ? 'Close' : 'إغلاق'} onClick={() => dialog.current.close()}>×</button></header><p className="studio-muted">{en ? 'Enable listening for this session, then say the name and your question. No automatic microphone activation on reload.' : 'فعّل الاستماع لهذه الجلسة، ثم قل الاسم وسؤالك. المايك لا يعمل تلقائيًا بعد تحديث الصفحة.'}</p>{modeButtons}{interactionMode === 'push' && !stage && recordedControl}{interactionMode === 'push' && stage && <p className="studio-muted">{en ? 'The recording controls are on the home screen.' : 'أزرار التسجيل موجودة على الشاشة الرئيسية.'}<button className="studio-text-button" onClick={() => dialog.current.close()}>{en ? 'Back to recording' : 'ارجع للتسجيل'}</button></p>}<label>{en ? 'Wake name' : 'اسم النداء'}<input name="wake-name" value={name} readOnly /></label><label>{en ? 'Listening language (separate from interface)' : 'لغة السماع (مستقلة عن الواجهة)'}<select name="wake-speech-language" value={speechLanguage} disabled={enabled} onChange={event => setSpeechLanguage(event.target.value)}><option value="ar-SA">العربية — السعودية</option><option value="en-US">English — US</option></select></label><p className="studio-muted">{en ? 'Say “Hey Locken” in English or “يا لوكين” in Arabic. Stop listening to change the language.' : 'لنداء «يا لوكين» اختر العربية حتى لو كانت الواجهة إنجليزية. أوقف الاستماع لتغيير اللغة.'}</p>{enabled && <p className="wake-detected" role="status">{en ? 'Microphone heard: ' : 'المايك التقط: '}<span dir="auto">{detected || (en ? 'Waiting for speech…' : 'أنتظر كلامك…')}</span></p>}<VoiceCalendarCard actions={calendarActions} name={name} /><VoiceTaskCard actions={taskActions} name={name} />{enabled && <CapturedSpeech text={captured} onSubmit={submitCapture} />}<p className="wake-example">{en ? `“Hey ${name}, what is on my schedule today?”` : `«يا ${name}، وش عندي اليوم؟»`}</p><p className="studio-muted">{en ? 'Try: add an appointment tomorrow at 5 PM to review my project, then say confirm the appointment. For tasks, say add task review report tomorrow, then confirm task.' : 'جرّب: أضف موعد بكرة الساعة ٥ مساءً لمراجعة المشروع، ثم قل أكّد الموعد. وللمهام قل: أضف مهمة مراجعة التقرير بكرة، ثم أكّد المهمة.'}</p><details className="wake-privacy-details"><summary>{en ? 'Microphone & privacy details' : 'تفاصيل المايك والخصوصية'}</summary><p className="wake-privacy">{en ? 'While enabled, the browser continuously uses your microphone to detect the name. Its recognition service may receive audio even before the name. Locken sends your post-wake request to answer it or prepare an appointment or task; your day summary uses calendar/tasks directly. Reply text also goes through the existing speech synthesis service. Recognition pauses during replies, and stops when this page is hidden or closed.' : 'أثناء التفعيل يستخدم المتصفح المايك باستمرار لالتقاط النداء. خدمة التعرف في المتصفح قد تستقبل الصوت حتى قبل الاسم. لوكين يرسل طلبك بعد النداء للإجابة أو تجهيز الموعد والمهمة؛ ملخص اليوم يُقرأ من التقويم والمهام مباشرة. نص الرد يمر أيضًا عبر خدمة توليد الصوت المستخدمة في لوكين. يتوقف الالتقاط أثناء الرد، ويُغلق عند إخفاء الصفحة أو إغلاقها.'}</p></details><div className="studio-actions">{interactionMode === 'wake' && <button className="studio-primary" disabled={!ready || (!supported && !enabled)} onClick={enabled ? stop : start}>{enabled ? (en ? 'Stop listening' : 'أوقف الاستماع') : (en ? 'Enable microphone and listening' : 'فعّل المايك والاستماع')}</button>}<button className="studio-text-button wake-test-voice" disabled={interactionMode === 'wake' ? !enabled || !['waiting', 'command'].includes(phase) : phase !== 'off'} onClick={testVoice}>{en ? 'Test voice reply' : 'اختبر الرد الصوتي'}</button><span className="wake-phase" role="status">{labels[phase]}</span></div>{interactionMode === 'wake' && !supported && <p className="studio-warning">{en ? 'Speech recognition is not supported in this browser.' : 'متصفحك لا يدعم التعرف على الصوت.'}</p>}{phase === 'hidden' && <p className="studio-muted">{en ? 'Enable listening again after returning to the page.' : 'فعّل الاستماع مجددًا بعد العودة للصفحة.'}</p>}{error && <p role="alert" className="studio-warning">{error}</p>}{heard && <section><small>{en ? 'Your request' : 'طلبك'}</small><p dir="auto">{heard}</p></section>}{reply && <section className="wake-reply" aria-live="polite"><small>{en ? 'Locken’s reply' : 'رد لوكين'}</small><p dir="auto">{reply}</p></section>}</dialog>
  </div>;
}
