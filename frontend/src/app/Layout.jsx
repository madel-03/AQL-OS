import { PageBoundary } from './PageBoundary';
import { useState } from 'react';
import AppearancePanel from '../features/appearance/AppearancePanel';
import AppIcon from '../components/AppIcon';
import AssistantCompanion from '../components/AssistantCompanion';
import AssistantDocuments from '../features/documents/AssistantDocuments';
import CalendarActionsProvider from '../features/calendar/CalendarActionsProvider';
import { ComputerResult } from '../features/device/ComputerCompanion';
import ConnectedServices from '../features/services/ConnectedServices';
import { ContextReminder } from '../features/studio/ContextNotes';
import Navigation from './Navigation.jsx';
import ProductivityProvider from '../features/productivity/ProductivityProvider';
import { QuickSearch, ActivityStatus } from '../features/productivity/ProductivityTools';
import ReminderCenter from '../features/reminders/ReminderCenter';
import { ScreenRequestDialog } from '../features/device/ScreenRequests';
import WakeAssistant from '../features/voice/WakeAssistant';
import { CompletionNotice, TaskPreview } from '../features/research/ResearchDialogs';
import { StudioDock } from '../features/studio/StudioDock';
import { jarvisStop, jarvisSpeak } from '../features/voice/playback';
import { useLang } from '../lib/lang';
import { pageNames } from './page-names';
import { unlockSpeechAudio } from '../features/voice/speech-audio';
import { speechVoice } from '../features/voice/speech-voice';

export function Layout(props) { return <ProductivityProvider><CalendarActionsProvider><LayoutBody {...props} /></CalendarActionsProvider></ProductivityProvider>; }

function LayoutBody({ page, setPage, displayName, onLogout, onCompose, children }) {
  const { lang, setLang, t } = useLang();
  const [toolsOpen, setToolsOpen] = useState(false);
  const heading = pageNames[page]?.[lang === 'en' ? 1 : 0] || '';
  return (
    <div className="app-shell app-layout background-grid scan-line" style={{ minHeight: '100vh', direction: lang === 'ar' ? 'rtl' : 'ltr', display: 'flex' }}>
      <Navigation page={page} setPage={setPage} displayName={displayName} />
      <div className="app-content" style={{ flex: 1, minWidth: 0, padding: '1.8rem 1.5rem' }}>
        <div className="page-heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.4rem' }}>
          <h2 style={{ margin: 0, color: '#f8fafc', fontSize: '1.6rem', fontWeight: 800 }}>
            <span className="title-icon"><AppIcon name={page} /></span> {heading}
          </h2>
          <button className="page-tools-switch" type="button" aria-expanded={toolsOpen} aria-controls="page-tools" onClick={() => setToolsOpen(!toolsOpen)}>
            {lang === 'ar' ? 'أدوات الصفحة' : 'Page tools'} {toolsOpen ? '−' : '+'}
          </button>
          <div id="page-tools" data-expanded={toolsOpen} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <QuickSearch onNavigate={(id, taskId) => window.dispatchEvent(new CustomEvent('aql-navigate', { detail: { id, taskId } }))} />
            <ActivityStatus />
            <ReminderCenter />
            <ConnectedServices showLectures={page !== 'dashboard'} />
            <WakeAssistant unlockAudio={unlockSpeechAudio} speak={(text, done, onAudioFailure) => { jarvisSpeak(text, lang, done, speechVoice(lang), undefined, onAudioFailure); }} stopSpeech={jarvisStop} />
            <AssistantCompanion compact />
            <AppearancePanel />
            <button data-language-switch onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} style={{ background: 'rgba(0,229,255,0.08)', border: '1px solid rgba(0,229,255,0.3)', color: '#7dd3fc', borderRadius: '999px', padding: '6px 14px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '700' }}>◐ {lang === 'ar' ? 'EN' : 'AR'}</button>
            <span className="hud-chip violet" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><AppIcon name="profile" />{displayName}</span>
            <button onClick={onLogout} style={{ background: 'rgba(255,77,77,0.08)', border: '1px solid rgba(255,77,77,0.35)', color: '#ffb3b3', borderRadius: '999px', padding: '6px 14px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '700' }}>{t('فصل')} ⏻</button>
          </div>
        </div>
        <ContextReminder />
        <div className="page-content" data-page={page} key={page}>
          <PageBoundary lang={lang}>{children}</PageBoundary>
        </div>
        <ComputerResult /><ScreenRequestDialog /><AssistantDocuments /><TaskPreview onContinue={onCompose} />
        <CompletionNotice />
        <StudioDock onReturn={() => setPage('studio')} />
      </div>
    </div>
  );
}
