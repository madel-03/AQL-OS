import { useState } from 'react';
import AssistantAttachment from '../chat/AssistantAttachment';
import { ComposerImage, ImageConsent } from '../chat/ComposerImage';
import { pastedImage } from '../chat/composer-image';
import { requestDocument } from '../documents/assistant-documents';
import { TodayCard } from '../productivity/ProductivityTools';
import { useLang } from '../../lib/lang';
import AppIcon from '../../components/AppIcon';
import SignalSculpture from '../../components/SignalSculpture';

export default function HomePage({ displayName, onAsk, conversation, onNavigate }) {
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
      <div className="hero-copy">
        <p className="personal-greeting">{en ? 'Hey' : 'أهلًا'} <bdi>{displayName?.split('@')[0]}</bdi></p>
        <h1 id="home-assistant-title">{en ? 'What shall we do' : 'وش ننجز'} <em>{en ? 'today?' : 'اليوم؟'}</em></h1>
        {!conversation && <form className="task-launcher" onPaste={paste} onSubmit={event => {
          event.preventDefault();
          const text = command.trim();
          if (image) {
            if (imageConsent) onAsk(text, image);
            return;
          }
          if (!text) return;
          onAsk(text);
        }}>
          <label className="sr-only" htmlFor="home-assistant-input">{en ? 'Ask AQL' : 'اطلب من عقل'}</label>
          <textarea id="home-assistant-input" maxLength={1500} value={command} onChange={event => setCommand(event.target.value)} placeholder={en ? 'Try: show my daily report…' : 'جرّب: طلع لي تقرير اليوم…'} />
          {image && <div className="composer-image-row">
            <ComposerImage file={image} en={en} onRemove={() => { setImage(null); setImageConsent(false); setImageError(''); }} />
            <ImageConsent checked={imageConsent} onChange={setImageConsent} en={en} />
          </div>}
          {imageError && <p role="alert">{imageError}</p>}
          <div className="launcher-bottom"><AssistantAttachment draft={command} /><button className="launch-button" disabled={image ? !imageConsent : !command.trim()}>{en ? 'Ask AQL' : 'اطلب من عقل'} ↗</button></div>
        </form>}
      </div>
      <div className="atlas-print"><SignalSculpture /></div>
    </section>
    {conversation}
    <nav className="atlas-shortcuts" aria-label={en ? 'Workspaces' : 'مساحات العمل'}>
      {[['chat','chat','المحادثة','Conversation'],['studio','projects','مساحة العمل','Workspace'],['research','investigate','البحث والمكتبة','Research & library']].map(([id,icon,ar,english]) => <button key={id} onClick={() => onNavigate(id)}><AppIcon name={icon}/><strong>{en ? english : ar}</strong><span aria-hidden="true">↗</span></button>)}
    </nav>
    <div className="atlas-day"><section id="home-day" className="home-day" aria-label={en ? 'My day' : 'يومي'}>
      <TodayCard onNavigate={(id, taskId) => window.dispatchEvent(new CustomEvent('aql-navigate', { detail: { id, taskId } }))} />
      <button className="secondary-action" onClick={() => void requestDocument(en ? 'show my daily report' : 'طلع لي تقرير اليوم', en)}>{en ? 'Open daily report' : 'طلع لي تقرير اليوم'} ↗</button>
    </section><div id="aql-voice-stage" className="voice-stage-slot" /></div>
  </main>;
}
