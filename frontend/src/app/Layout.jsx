import { PageBoundary } from './PageBoundary';
import { useRef, useState } from 'react';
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
import { lockenStop, lockenSpeak } from '../features/voice/playback';
import { useLang } from '../lib/lang';
import { pageNames } from './page-names';
import { unlockSpeechAudio } from '../features/voice/speech-audio';
import { speechVoice } from '../features/voice/speech-voice';

export function Layout(props) { return <ProductivityProvider><CalendarActionsProvider><LayoutBody {...props} /></CalendarActionsProvider></ProductivityProvider>; }

function LayoutBody({ page, setPage, displayName, onLogout, onCompose, children }) {
  const { lang, setLang, t } = useLang();
  const recorderRef = useRef(null);
  const homeMicRef = import.meta.env.LOCKEN_ANDROID && page === 'dashboard' ? recorderRef : null;
  const [toolsOpen, setToolsOpen] = useState(false);
  const heading = pageNames[page]?.[lang === 'en' ? 1 : 0] || '';
  return (
    <div className="app-shell app-layout background-grid scan-line" style={{ minHeight: '100vh', direction: lang === 'ar' ? 'rtl' : 'ltr', display: 'flex' }}>
      <Navigation homeMicRef={homeMicRef} toolsOpen={toolsOpen} toggleTools={() => setToolsOpen(!toolsOpen)} page={page} setPage={setPage} displayName={displayName} />
      <div className="app-content" style={{ flex: 1, minWidth: 0, padding: '1.8rem 1.5rem' }}>
        <div className="page-heading" data-core={["dashboard","chat","studio","research"].includes(page)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.4rem' }}>
          <h2 style={{ margin: 0, color: 'var(--lk-ink)', fontSize: '1.6rem', fontWeight: 800 }}>
            <span className="title-icon"><AppIcon name={page} /></span> {heading}
          </h2>
          <div id="page-tools" data-expanded={toolsOpen} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <QuickSearch onNavigate={(id, taskId) => window.dispatchEvent(new CustomEvent('locken-navigate', { detail: { id, taskId } }))} />
            <ActivityStatus />
            <ReminderCenter />
            <ConnectedServices showLectures={page !== 'dashboard' && page !== 'research'} />
            <WakeAssistant homeMicRef={homeMicRef} unlockAudio={unlockSpeechAudio} speak={(text, done, onAudioFailure) => { lockenSpeak(text, lang, done, speechVoice(lang), undefined, onAudioFailure); }} stopSpeech={lockenStop} />
            <AssistantCompanion compact />
            <AppearancePanel />
            <button data-language-switch onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} style={{ background: 'color-mix(in srgb, var(--lk-brass) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--lk-brass) 30%, transparent)', color: 'var(--lk-brass)', borderRadius: '999px', padding: '6px 14px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '700' }}>◐ {lang === 'ar' ? 'EN' : 'AR'}</button>
            <span className="hud-chip violet" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><AppIcon name="profile" />{displayName}</span>
            <button onClick={onLogout} style={{ background: 'color-mix(in srgb, var(--lk-brass) 8%, transparent)', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', color: 'var(--lk-brass)', borderRadius: '999px', padding: '6px 14px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: '700' }}>{t('فصل')} ⏻</button>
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
