import { usePageLoad } from '../lib/use-page-load';
import { useState, useCallback, lazy, Suspense } from 'react';
import ResearchProvider from '../features/research/ResearchProvider';
import StudioProvider from '../features/studio/StudioProvider';
import { focusedWeb } from './web-mode';
import HomePage, { DayTools, LibraryCard } from '../features/home/HomePage';
import { API_URL } from '../lib/api-config';
import { useLang } from '../lib/lang';
import { disconnectLocalDevice } from '../features/device/local-device';
import { supabase } from '../lib/supabase';
import { Layout } from './Layout';

const LivingSpace = lazy(() => import('../features/studio/LivingSpace'));
const MindChamber = lazy(() => import('../features/balance/MindChamber'));
const InvestigatePage = lazy(() => import('../features/balance/InvestigatePage'));
const CommitmentsPage = lazy(() => import('../features/commitments/CommitmentsPage'));
const HistoryPage = lazy(() => import('../features/balance/HistoryPage'));
const ProfilePage = lazy(() => import('../features/account/ProfilePage'));
const ChatPage = lazy(() => import('../features/chat/ChatPage'));
const GoalsPage = lazy(() => import('../features/commitments/GoalsPage'));
const ReportsPage = lazy(() => import('../features/balance/ReportsPage'));
const AchievementsPage = lazy(() => import('../features/balance/AchievementsPage'));
const LifeOSPage = lazy(() => import('../features/life/LifeOSPage'));
const ResearchPage = lazy(() => import('../features/research/ResearchPage'));

export function AccountApp({ session }) {
  const { lang } = useLang();
  const [chatDraft, setChatDraft] = useState({ text: '', image: null, key: 0 });
  const [homeQuestion, setHomeQuestion] = useState(null);
  const [page, setPage] = useState('dashboard');
  const [commitments, setCommitments] = useState([]);
  const token = session.access_token;

  const fetchCommitments = useCallback(async (signal) => {
    try {
      const response = await fetch(`${API_URL}/api/commitments`, { headers: { Authorization: `Bearer ${token}` }, signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر جلب الالتزامات');
      if (!signal?.aborted) setCommitments(data.commitments || []);
    } catch (err) { if (!signal?.aborted) console.error(err.message); }
  }, [token]);

  usePageLoad(fetchCommitments);

  const handleLogout = async () => {
    disconnectLocalDevice();
    await supabase.auth.signOut();
  };

  const displayName = session.user.user_metadata?.full_name?.trim() || session.user.email;
  function compose(text, image = null) {
    setChatDraft(previous => ({ text, image, key: previous.key + 1 }));
    setPage('chat');
  }

  function consumeImage(file) {
    setChatDraft(current => current.image === file ? { ...current, image: null } : current);
  }

  const loading = <p role="status">{lang === 'ar' ? 'جارٍ التحميل…' : 'Loading…'}</p>;
  const pages = {
    lectures: <LecturePage />,
    dashboard: (
      <Dashboard displayName={displayName} onNavigate={setPage} commitments={commitments}
        question={homeQuestion} setQuestion={setHomeQuestion} loading={loading} />
    ),
    studio: <LivingSpace onCompose={compose} onNavigate={setPage} />,
    research: <ResearchPage onCompose={compose} />,
    investigate: <InvestigatePage commitments={commitments} onSaved={fetchCommitments} />,
    commitments: <CommitmentsPage commitments={commitments} refresh={fetchCommitments} />,
    history: <HistoryPage />,
    chat: <ChatPage key={chatDraft.key} initialDraft={chatDraft.text} initialImage={chatDraft.image} onConsumeImage={consumeImage} />,
    goals: <GoalsPage />,
    reports: <ReportsPage />,
    achievements: <AchievementsPage />,
    profile: <ProfilePage displayName={displayName} email={session.user.email} onLogout={handleLogout} />,
    lifeos: <LifeOSPage />,
  };

  return (
    <ResearchProvider userId={session.user.id}>
      <StudioProvider userId={session.user.id}>
        <Layout page={page} setPage={setPage} displayName={displayName} onLogout={handleLogout} onCompose={compose}>
          <Suspense fallback={loading}>{pages[page]}</Suspense>
        </Layout>
      </StudioProvider>
    </ResearchProvider>
  );
}

function LecturePage() {
  const { lang } = useLang();
  return <main className="atlas-day" style={{gridTemplateColumns:'1fr',maxWidth:720,marginInline:'auto'}}><LibraryCard en={lang === 'en'} /></main>;
}

function Dashboard({ displayName, onNavigate, commitments, question, setQuestion, loading }) {
  const { lang } = useLang();
  const [showBalance, setShowBalance] = useState(false);
  const consume = () => setQuestion({ text: '', image: null });
  const conversation = question && (
    <Suspense fallback={loading}>
      <ChatPage inline initialDraft={question.text} initialImage={question.image}
        onConsumeQuestion={consume} onConsumeImage={consume} />
    </Suspense>
  );

  return (
    <>
      <HomePage displayName={displayName} onNavigate={onNavigate} conversation={conversation}
        onAsk={(text, image = null) => setQuestion({ text, image })} />
      <details className="balance-disclosure" onToggle={event => setShowBalance(event.currentTarget.open)}>
        <summary>{focusedWeb ? (lang === 'ar' ? 'أدوات تجريبية' : 'Experimental tools') : (lang === 'ar' ? 'توازن حياتك ومؤشراتك' : 'Your life balance & metrics')}</summary>
        {focusedWeb && showBalance && <div className="atlas-day"><DayTools en={lang === 'en'} /></div>}
        {showBalance && <Suspense fallback={loading}><MindChamber commitments={commitments} /></Suspense>}
      </details>
    </>
  );
}
