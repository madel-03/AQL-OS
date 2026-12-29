import { focusedWeb } from './web-mode';
import Brand from '../components/Brand';
import { useProductivity } from '../features/productivity/productivity-context';
import { pageNames } from './page-names';
import { useEffect, useRef, useState } from 'react';
import { useLang } from '../lib/lang';
import { useStudio } from '../features/studio/studio-context';
import AppIcon from '../components/AppIcon';
import './navigation.css';

export default function Navigation({ homeMicRef, page, setPage, displayName, toolsOpen, toggleTools }) {
  const { lang } = useLang(); const en = lang === 'en'; const studio = useStudio(); const [open, setOpen] = useState(false);
  const productivity = useProductivity();
  const menu = useRef(null); const drawer = useRef(null);
  const close = () => { setOpen(false); menu.current?.focus(); };
  useEffect(() => { if (!open) return; const previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; drawer.current?.querySelector('button')?.focus(); return () => { document.body.style.overflow = previous; }; }, [open]);
  useEffect(() => {
    const back = event => {
      const dialog = Array.from(document.querySelectorAll('dialog[open]')).at(-1);
      if (dialog) {
        if (dialog.requestClose) dialog.requestClose();
        else if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      } else if (open) close();
      else if (toolsOpen) toggleTools();
      else if (page !== 'dashboard') {
        setPage('dashboard');
        window.scrollTo({ top: 0 });
      } else return;
      event.preventDefault();
    };
    window.addEventListener('locken-back', back);
    return () => window.removeEventListener('locken-back', back);
  }, [open, toolsOpen, toggleTools, page, setPage]);
  const choose = (id, tool = false) => {
    if (tool) studio.setTab(id);
    setPage(tool ? 'studio' : id); if (open) close();
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    const navigate = event => {
      const { id, taskId } = event.detail || {};
      if (taskId) productivity?.setTaskTarget(taskId);
      if (pageNames[id]) { setPage(id); window.scrollTo({ top: 0 }); }
      else if (['tasks','calendar','projects','desk','device','focus','ideas','memory','ambience'].includes(id)) {
        studio.setTab(id); setPage('studio'); window.scrollTo({ top: 0 });
      }
    }; window.addEventListener('locken-navigate', navigate); return () => window.removeEventListener('locken-navigate', navigate);
  }, [setPage, studio, productivity]);
  const logoMic = homeMicRef && !open;
  const toggleLogoMic = () => {
    if (!homeMicRef.current) return;
    window.scrollTo(0, 0);
    homeMicRef.current.toggle();
  };
  const item = (id, ar, english, tool = false) => {
    const active = tool ? page === 'studio' && studio.state.tab === id : page === id;
    return <button key={id} className={`navigation-link nav-btn ${active ? 'active' : ''}`} title={en ? english : ar} aria-current={active ? (tool ? 'location' : 'page') : undefined} data-destination={id} onClick={() => choose(id, tool)}><AppIcon name={id} /><span>{en ? english : ar}</span>{active && <i />}</button>;
  };
  const core = (focusedWeb ? ['dashboard','chat','lectures'] : ['dashboard','chat','research','studio']).map(id => item(id,...pageNames[id]));
  return <>
    <header className="atlas-bar" data-skip-i18n="1">
      <button type="button" className="atlas-brand" onClick={logoMic ? toggleLogoMic : () => choose('dashboard')}
        aria-label={logoMic ? (en ? 'Start or finish a voice request' : 'بدء طلب صوتي أو إنهاؤه') : (en ? 'Locken home' : 'رئيسية لوكين')}>
        <Brand />
      </button>
      <nav className="atlas-routes" aria-label={en ? 'Sections' : 'الأقسام'}>{core}
        <div className="desk-links">{!focusedWeb && <>{item('tasks','المهام','Tasks',true)}{item('calendar','التقويم','Calendar',true)}</>}{item('profile',...pageNames.profile)}</div>
      </nav>
      <div className="atlas-actions">
      <button className="page-tools-switch" type="button" aria-expanded={toolsOpen} aria-controls="page-tools" onClick={toggleTools} aria-label={en ? 'Page tools' : 'أدوات الصفحة'} title={en ? 'Page tools' : 'أدوات الصفحة'}><AppIcon name="sliders" /><span>{en ? 'Tools' : 'الأدوات'}</span></button>
      <button className="atlas-directory" ref={menu} aria-label={focusedWeb ? (en ? 'Experimental tools' : 'أدوات تجريبية') : (en ? 'Open navigation' : 'فتح القائمة')} aria-expanded={open} aria-controls="locken-navigation" onClick={() => setOpen(!open)}><AppIcon name={open ? 'close' : 'menu'} />{focusedWeb ? (en ? 'Experimental tools' : 'أدوات تجريبية') : (en ? 'Directory' : 'الفهرس')}</button>
      </div>
    </header>
    <nav className="home-mobile-dock" style={focusedWeb ? { gridTemplateColumns: 'repeat(3,minmax(0,1fr))' } : undefined} aria-label={en ? 'Quick navigation' : 'التنقل السريع'} data-skip-i18n="1">
      {core}
    </nav>
    {open && <button className="navigation-backdrop" aria-label={en ? 'Close navigation' : 'إغلاق القائمة'} onClick={close} />}
    <aside ref={drawer} id="locken-navigation" className={`locken-navigation ${open ? 'is-open' : ''}`} data-skip-i18n="1" onKeyDown={event => { if (event.key === 'Escape') close(); if (open && event.key === 'Tab') { const buttons = [...drawer.current.querySelectorAll('button, summary')].filter(element => element.getClientRects().length); const first = buttons[0]; const last = buttons.at(-1); if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); } } }}>
      <div className="navigation-brand"><Brand /><small>{en ? 'Your workspace' : 'مساحة لأفكارك.'}</small></div>
      <nav aria-label={en ? 'Main navigation' : 'القائمة الرئيسية'}>
        <div className="navigation-group">{core}{focusedWeb && ['research','studio'].map(id => item(id,...pageNames[id]))}</div>
        <div className="navigation-group"><h3>{en ? 'YOUR DAY' : 'يومك'}</h3>{item('tasks', 'المهام', 'Tasks', true)}{item('calendar', 'التقويم', 'Calendar', true)}{item('focus', 'التركيز', 'Focus', true)}</div>
        <div className="navigation-group"><h3>{en ? 'YOUR SPACE' : 'مساحتك'}</h3>{item('projects', 'المشاريع', 'Projects', true)}{item('desk', 'الملاحظات والملفات', 'Notes & files', true)}{item('device', 'خدمات الجهاز', 'Device services', true)}</div>
        <details className="navigation-more" open={['investigate', 'commitments', 'history', 'goals', 'reports', 'achievements', 'lifeos'].includes(page) || undefined}><summary><AppIcon name="more" />{en ? 'Extras & labs' : 'إضافات ومختبر'}</summary><div>{['goals', 'commitments', 'lifeos', 'investigate', 'reports', 'history', 'achievements'].map(id => item(id, ...pageNames[id]))}</div></details>
      </nav>
      <div className="navigation-account">{item('profile', 'حسابي', 'My account')}<small>{displayName}</small></div>
    </aside>
  </>;
}
