import { useLang } from '../../lib/lang';
import { useStudio } from './studio-context';

export function StudioDock({ onReturn }) {
  const { lang } = useLang(); const en = lang === 'en'; const studio = useStudio();
  if (!studio.state.focus && !studio.audioOn && !studio.notice) return null;
  const focus = studio.state.focus;
  const time = `${Math.floor(studio.remaining / 60).toString().padStart(2, '0')}:${Math.floor(studio.remaining % 60).toString().padStart(2, '0')}`;
  return <aside className={`studio-dock ${focus?.phase === 'review' ? 'dock-review' : ''}`} data-skip-i18n="1" aria-label={en ? 'Focus and sound controls' : 'التحكم بالتركيز والصوت'}>
    {focus && <><button className="dock-open" onClick={() => { studio.setTab('focus'); onReturn(); }}><span>{focus.phase === 'review' ? (en ? 'What did you finish?' : 'وش أنجزت؟') : `${focus.phase === 'paused' ? 'Ⅱ' : '◷'} ${time}`}</span><small>{focus.label}</small></button>{focus.phase !== 'review' && <button className="studio-text-button" onClick={focus.phase === 'running' ? studio.pauseFocus : studio.resumeFocus} aria-label={en ? (focus.phase === 'running' ? 'Pause focus session' : 'Resume focus session') : (focus.phase === 'running' ? 'إيقاف جلسة التركيز مؤقتًا' : 'استئناف جلسة التركيز')}>{focus.phase === 'running' ? 'Ⅱ' : '▶'}</button>}</>}
    {studio.audioOn && <button className="studio-text-button" onClick={studio.stopAudio}>{en ? 'Sound off ■' : 'إيقاف الصوت ■'}</button>}
    {studio.notice && <p role="status">{studio.notice}</p>}
  </aside>;
}
