import { focusedWeb } from '../../app/web-mode';
import { useEffect, useState } from 'react';
import AssistantAttachment from '../chat/AssistantAttachment';
import WatchWithMe from '../device/WatchWithMe';
import AgentMode from '../agent/AgentMode';
import { ComposerImage, ImageConsent } from '../chat/ComposerImage';
import { pastedImage } from '../chat/composer-image';
import { requestDocument } from '../documents/assistant-documents';
import { TodayCard } from '../productivity/ProductivityTools';
import { useLang } from '../../lib/lang';
import LectureStudio from '../lectures/LectureStudio';
import { useStudio } from '../studio/studio-context';
import { lectureCache } from '../lectures/lecture-cache';
import { ProcessingBadge } from '../../components/Privacy';

export function LibraryCard({ en }) {
  const { userId } = useStudio();
  const [latest, setLatest] = useState(null);
  const [readFailed, setReadFailed] = useState(false);
  useEffect(() => {
    let revision = 0;
    const update = async () => {
      const request = ++revision;
      try {
        const rows = await lectureCache(userId, 'list');
        if (request !== revision) return;
        setLatest(rows[0] || null);
        setReadFailed(false);
      } catch {
        if (request === revision) setReadFailed(true);
      }
    };
    const refresh = () => { if (!document.hidden) void update(); };
    void update();
    window.addEventListener('locken-library-change', update);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      revision++;
      window.removeEventListener('locken-library-change', update);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [userId]);
  return <section className="library-preview">
    <header><h2>{en ? 'Lecture library' : 'المحاضرات المحفوظة'}</h2><ProcessingBadge en={en} /></header>
    {readFailed ? <p role="alert">{en ? 'Unable to read your notes. Open Lectures to retry.' : 'تعذّرت قراءة ملاحظاتك. افتح المحاضرات لإعادة المحاولة.'}</p> : latest?.owner === userId && latest ? <>
      <p dir="auto">{latest.name}</p>
      <small>{en ? 'Saved' : 'حُفظت'} · {new Date(latest.time).toLocaleDateString(en ? 'en-GB' : 'ar-SA-u-ca-gregory')}</small>
    </> : <p>{en ? 'Review a lecture and keep your notes in this browser.' : 'راجع محاضرة واحفظ ملاحظاتك في هذا المتصفح.'}</p>}
    <small>{en ? 'Cloud analysis · Notes saved in this browser' : 'تحليل سحابي · تُحفظ الملاحظات في هذا المتصفح'}</small>
    <LectureStudio />
  </section>;
}

export function DayTools({ en }) {
  return <section id="home-day" className="home-day" aria-label={en ? 'My day' : 'يومي'}>
      <TodayCard onNavigate={(id, taskId) => window.dispatchEvent(new CustomEvent('locken-navigate', { detail: { id, taskId } }))} />
      <button className="secondary-action" onClick={() => void requestDocument(en ? 'show my daily report' : 'طلع لي تقرير اليوم', en)}>{en ? 'Open daily report' : 'طلع لي تقرير اليوم'} ↗</button>
    </section>;
}

export default function HomePage({ displayName, onAsk, conversation }) {
  const { lang } = useLang(); const en = lang === 'en';
  const [command, setCommand] = useState('');
  const [image, setImage] = useState(null);
  const [imageConsent, setImageConsent] = useState(false);
  const [imageError, setImageError] = useState('');

  function paste(event) {
    const file = pastedImage(event);
    if (!file) return;
    if (!file.size || file.size > 12 * 1024 * 1024) {
      setImageError(en ? 'Paste an image up to 12 MB.' : 'الصق صورة بحجم حتى 12 ميغابايت.');
      return;
    }
    setImage(file);
    setImageConsent(false);
    setImageError('');
  }

  return <main className="work-hub" data-skip-i18n="1">
    <section id="home-assistant" className="home-assistant workspace-hero" aria-labelledby="home-assistant-title">
      <div id="locken-voice-stage" className="voice-stage-slot" />
      <div className="hero-copy">
        <p className="personal-greeting">{en ? 'Hey' : 'أهلًا'} <bdi>{displayName?.split('@')[0]}</bdi></p>
        <h1 id="home-assistant-title">{en ? 'How can I help today?' : 'كيف أقدر أساعدك اليوم؟'}</h1>
        {!conversation && <AgentMode en={en} draft={command} setDraft={setCommand} locked={Boolean(image)}>
        <form className="task-launcher" onPaste={paste} onSubmit={event => {
          event.preventDefault();
          const text = command.trim();
          if (image) {
            if (imageConsent) onAsk(text, image);
            return;
          }
          if (!text) return;
          onAsk(text);
        }}>
          <label className="sr-only" htmlFor="home-assistant-input">{en ? 'Ask Locken' : 'اطلب من لوكين'}</label>
          <textarea dir={command ? "auto" : en ? "ltr" : "rtl"} rows="1" id="home-assistant-input" maxLength={1500} value={command} onChange={event => setCommand(event.target.value)} placeholder={en ? 'Ask Locken…' : 'اسأل لوكين…'} />
          {image && <div className="composer-image-row">
            <ComposerImage file={image} en={en} onRemove={() => { setImage(null); setImageConsent(false); setImageError(''); }} />
            <ImageConsent checked={imageConsent} onChange={setImageConsent} en={en} />
          </div>}
          {imageError && <p role="alert">{imageError}</p>}
          <div className="launcher-bottom"><AssistantAttachment draft={command} /><button className="launch-button" disabled={image ? !imageConsent : !command.trim()}>{en ? 'Ask Locken' : 'اطلب من لوكين'} ↗</button></div>
        </form></AgentMode>}
        {focusedWeb && <WatchWithMe en={en} />}
      </div>
    </section>
    {conversation}

    <div className="atlas-day" style={focusedWeb ? { gridTemplateColumns: '1fr', maxWidth: 680, marginInline: 'auto' } : undefined}>{!focusedWeb && <DayTools en={en} />}<LibraryCard en={en} /></div>
  </main>;
}
