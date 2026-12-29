import SignalSculpture from '../../components/SignalSculpture';
import { useLang } from '../../lib/lang';
import AppIcon from '../../components/AppIcon';
import './voice-presence.css';

export default function VoicePresence({ onLogoMic, phase, recordingPhase, approval, draft, canWake, cloudOption, cloud, phrase, speechLanguage, onLanguage, onRecord, recordingBusy, enabled, ready, supported, label, error, heard, reply, onToggle, onSettings, onTestVoice, calendarAction, captureAction, voiceControls, hint, detected }) {
  const { lang } = useLang(); const en = lang === 'en';
  const active = !voiceControls && enabled;
  const englishMic = speechLanguage === 'en-US';
  const tip = phase === 'waiting' ? (englishMic ? '“Hey Locken, what’s on my schedule today?”' : '«يا لوكين، وش عندي اليوم؟»')
    : phase === 'speaking' ? (en ? 'Microphone paused while Locken speaks.' : 'المايك متوقف أثناء الرد.')
    : phase === 'command' ? (en ? 'Go ahead with your question.' : 'تفضّل، قل سؤالك.')
    : '';
  const recording = { requesting: 'starting', recording: 'listening', clip: 'draft', transcribing: 'processing', review: 'draft', processing: 'processing' };
  const orbState = approval ? 'approval' : draft ? 'draft' : recording[recordingPhase] || phase;
  const recordingNow = recordingPhase === 'recording';
  const micCaption = {
    idle: en ? 'Tap to speak' : 'اضغط وتكلّم',
    requesting: en ? 'Allow microphone access…' : 'بانتظار إذن المايك…',
    recording: en ? 'Recording · Tap to transcribe' : 'أسجّل الآن · اضغط للتحويل إلى نص',
    clip: en ? 'Mic off · Tap to transcribe' : 'المايك متوقف · اضغط للتحويل إلى نص',
    finishing: en ? 'Finishing…' : 'أنهي التسجيل…',
    transcribing: en ? 'Transcribing…' : 'أحوّل التسجيل إلى نص…',
    processing: en ? 'Preparing your reply…' : 'أجهّز الرد…',
    review: en ? 'Review your request below' : 'راجع طلبك بالأسفل',
  };
  const orb = <SignalSculpture state={orbState} indicator />;
  return <section className={`voice-presence voice-${phase}`} data-phase={phase} data-skip-i18n="1" aria-label={en ? 'Floating Orb' : 'الكرة العائمة'}>
    {onLogoMic ? <button type="button" className="home-mic-orb"
      onClick={onLogoMic} aria-pressed={recordingNow} disabled={!['idle', 'recording', 'clip'].includes(recordingPhase)}>
      <span className="home-mic-symbol">
        {orb}
        {recordingNow ? <span className="home-mic-stop" aria-hidden="true" /> : <AppIcon name="mic" />}
      </span>
      <span className="home-mic-label" aria-live="polite">{micCaption[recordingPhase]}</span>
    </button> : orb}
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
    {onLogoMic || cloud || (!canWake && cloudOption) ? null : canWake ? <small className="voice-brief-privacy">{en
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
    {reply && <details className="voice-inline-reply" open={!!voiceControls}><summary>{en ? 'Latest reply' : 'آخر رد من لوكين'}</summary><p dir="auto">{reply}</p></details>}
    </div>
  </section>;
}
