import SignalSculpture from '../../components/SignalSculpture';
import { useLang } from '../../lib/lang';
import AppIcon from '../../components/AppIcon';
import './voice-presence.css';

export default function VoicePresence({ phase, recordingPhase, approval, draft, name, enabled, ready, supported, label, error, heard, reply, onToggle, onSettings, onTestVoice, calendarAction, captureAction, voiceControls, hint, detected }) {
  const { lang } = useLang(); const en = lang === 'en';
  const recording = { requesting: 'starting', recording: 'listening', transcribing: 'processing', review: 'draft', processing: 'processing' };
  const orbState = approval ? 'approval' : draft ? 'draft' : recording[recordingPhase] || phase;
  return <section className={`voice-presence voice-${phase}`} data-phase={phase} data-skip-i18n="1" aria-label={en ? 'Floating Orb' : 'الكرة العائمة'}>
    <SignalSculpture state={orbState} indicator />
    <div className="orb-controls">
    <div className="voice-presence-heading"><span className="voice-presence-tag">{en ? 'Floating Orb' : 'الكرة العائمة'}</span><button className="voice-settings" onClick={onSettings} aria-label={en ? 'Voice settings' : 'إعدادات الصوت'}><AppIcon name="more" /></button></div>
    {!voiceControls && <><h2>{phase === 'off' ? (en ? `Hey ${name}` : `يا ${name}`) : label}</h2>
    <p className="voice-presence-hint">{hint || (phase === 'off' ? (en ? 'One call. A little help with your day.' : 'نادني، وخلّنا نشوف وش عندك اليوم.') : phase === 'waiting' ? (en ? `Say “Hey ${name}, what is on today?”` : `قل: «يا ${name}، وش عندي اليوم؟»`) : phase === 'speaking' ? (en ? 'I’m talking. The microphone is paused.' : 'أتحدث معك. المايك متوقف أثناء الرد.') : ['processing', 'executing'].includes(phase) ? (en ? 'A moment, I’m getting your answer.' : 'لحظة، أرتّب لك الإجابة.') : phase === 'command' ? (en ? 'Go ahead with your question.' : 'قل سؤالك، أنا معك.') : (en ? 'You control when the microphone is on.' : 'أنت تتحكم بتشغيل المايك وإيقافه.'))}</p></>}
    {voiceControls || <div className="voice-presence-actions"><button className={`voice-main-toggle ${enabled ? 'is-enabled' : ''}`} disabled={!ready || (!supported && !enabled)} onClick={onToggle}><AppIcon name={enabled ? 'close' : 'mic'} />{enabled ? (en ? 'Stop listening' : 'أوقف الاستماع') : (en ? 'Talk to me' : 'كلّمني')}</button><button className="voice-settings-link" onClick={onSettings}>{en ? 'Settings' : 'الإعدادات'}</button></div>}
    {(enabled || voiceControls) && <button className="voice-settings-link wake-test-voice" disabled={!['off', 'waiting', 'command'].includes(phase)} onClick={onTestVoice}>{en ? 'Test voice reply' : 'اختبر الرد الصوتي'}</button>}
    {error && <p className="voice-inline-error" role="alert">{error}</p>}{!supported && <p className="voice-inline-error">{en ? 'Speech recognition is unavailable in this browser.' : 'التعرف على الصوت غير متاح في هذا المتصفح.'}</p>}
    {calendarAction}
    {captureAction}
    {enabled && ['waiting', 'command'].includes(phase) && detected && <p className="wake-detected">{en ? 'Microphone heard: ' : 'المايك التقط: '}<span dir="auto">{detected}</span></p>}
    {heard && <p className="voice-last-request" dir="auto">“{heard}”</p>}
    {reply && <details className="voice-inline-reply"><summary>{en ? 'Read the last reply' : 'اقرأ آخر رد'}</summary><p dir="auto">{reply}</p></details>}
    {!voiceControls && <small className="voice-brief-privacy">{en ? 'Opt-in mic · Browser speech may use the cloud · Stops when this page is hidden.' : 'المايك يعمل بتفعيلك فقط. التعرف في المتصفح قد يعالج الصوت عبر الإنترنت. إخفاء الصفحة يوقف الاستماع.'}</small>}
    </div>
  </section>;
}
