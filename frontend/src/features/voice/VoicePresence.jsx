import SignalSculpture from '../../components/SignalSculpture';
import { useLang } from '../../lib/lang';
import AppIcon from '../../components/AppIcon';
import './voice-presence.css';

export default function VoicePresence({ phase, recordingPhase, approval, draft, canWake, cloudOption, cloud, phrase, speechLanguage, onLanguage, onRecord, recordingBusy, enabled, ready, supported, label, error, heard, reply, onToggle, onSettings, onTestVoice, calendarAction, captureAction, voiceControls, hint, detected }) {
  const { lang } = useLang(); const en = lang === 'en';
  const active = !voiceControls && enabled;
  const englishMic = speechLanguage === 'en-US';
  const tip = phase === 'waiting' ? (englishMic ? '“Hey Locken, what’s on my schedule today?”' : '«يا لوكين، وش عندي اليوم؟»')
    : phase === 'speaking' ? (en ? 'Microphone paused while Locken speaks.' : 'المايك متوقف أثناء الرد.')
    : phase === 'command' ? (en ? 'Go ahead with your question.' : 'تفضّل، قل سؤالك.')
    : '';
  const recording = { requesting: 'starting', recording: 'listening', transcribing: 'processing', review: 'draft', processing: 'processing' };
  const orbState = approval ? 'approval' : draft ? 'draft' : recording[recordingPhase] || phase;
  return <section className={`voice-presence voice-${phase}`} data-phase={phase} data-skip-i18n="1" aria-label={en ? 'Floating Orb' : 'الكرة العائمة'}>
    <SignalSculpture state={orbState} indicator />
    <div className="orb-controls">
    <div className="wake-bar">
      {canWake && <button type="button" className={`wake-home-button${active ? ' is-enabled' : ''}`}
        aria-pressed={active} disabled={!ready || recordingBusy} onClick={onToggle}>
        <AppIcon name={active ? 'close' : 'mic'} />
        {active ? (en ? 'Stop listening' : 'أوقف الاستماع') :
          <span>{en ? 'Enable ' : 'فعّل نداء '}<bdi>{en ? `“${phrase}”` : `«${phrase}»`}</bdi></span>}
      </button>}
      <select className="wake-home-language" aria-label={en ? 'Listening and reply language' : 'لغة السماع والرد'}
        title={en ? 'Listening and reply language' : 'لغة السماع والرد'}
        value={speechLanguage} onChange={onLanguage} disabled={active || recordingBusy || !ready}>
        <option value="ar-SA">العربية</option>
        <option value="en-US">English</option>
      </select>
      {!voiceControls && !enabled && <button type="button" className="wake-record-mode" onClick={onRecord} disabled={!ready}>
        {en ? 'Record a request' : 'سجّل طلبًا'}
      </button>}
      <button type="button" className="wake-home-options" onClick={onSettings}
        title={en ? 'Voice settings' : 'إعدادات الصوت'} aria-label={en ? 'Voice settings' : 'إعدادات الصوت'}>
        <AppIcon name="sliders" />{!canWake && <span>{en ? 'Voice settings' : 'إعدادات الصوت'}</span>}
      </button>
    </div>
    {!voiceControls && phase !== 'off' && <div role="status" className="wake-live">
      <strong>{label}</strong>{(hint || tip) && <span dir="auto">{hint || tip}</span>}
    </div>}
    {cloud || (!canWake && cloudOption) ? null : canWake ? <small className="voice-brief-privacy">{en
      ? 'Listening stops when you hide this page. Your browser may process speech online.'
      : 'إخفاء الصفحة يوقف الاستماع. قد يعالج المتصفح الصوت عبر الإنترنت.'}</small>
      : <p className="wake-unavailable">{en
        ? `“${phrase}” is unavailable here. Try another browser or record a request for a spoken reply.`
        : `نداء «${phrase}» غير متاح هنا. جرّب متصفحًا آخر أو سجّل طلبك وأرسله عشان تسمع رد لوكين.`}</p>}
    {cloudOption}
    {voiceControls}
    {(active || voiceControls) && <button className="voice-settings-link wake-test-voice" disabled={recordingBusy || !['off', 'waiting', 'command'].includes(phase)} onClick={onTestVoice}>{en ? 'Test voice reply' : 'اختبر الرد الصوتي'}</button>}
    {error && <p className="voice-inline-error" role="alert">{error}</p>}{!supported && <p className="voice-inline-error">{en ? 'Audio recording is also unavailable.' : 'التسجيل الصوتي غير متاح أيضًا.'}</p>}
    {calendarAction}
    {captureAction}
    {enabled && ['waiting', 'command'].includes(phase) && detected && <p className="wake-detected">{en ? 'Microphone heard: ' : 'المايك التقط: '}<span dir="auto">{detected}</span></p>}
    {heard && <p className="voice-last-request" dir="auto">“{heard}”</p>}
    {reply && <details className="voice-inline-reply"><summary>{en ? 'Read the last reply' : 'اقرأ آخر رد'}</summary><p dir="auto">{reply}</p></details>}
    </div>
  </section>;
}
