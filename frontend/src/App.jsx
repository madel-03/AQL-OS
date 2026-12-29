import { useState, useEffect } from 'react';
import Brand from './components/Brand';
import { AccountApp } from './app/AccountApp';
import AppearanceProvider from './features/appearance/AppearanceProvider';
import { FloatingLangButton, AuthScreen } from './features/auth/AuthScreen';
import { useLang } from './lib/lang';
import { LangProvider } from './lib/i18n';
import { disconnectLocalDevice } from './features/device/local-device';
import { supabase } from './lib/supabase';

function App() {
  const [session, setSession] = useState(null);
  const { lang } = useLang();
  const [authReady, setAuthReady] = useState(false);
  const [delayed, setDelayed] = useState(false);

  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    const timeout = setTimeout(() => { if (active) setDelayed(true); }, 12000);
    let userId;
    const updateSession = next => {
      if (userId && userId !== next?.user.id) disconnectLocalDevice();
      userId = next?.user.id;
      clearTimeout(timeout);
      setSession(next);
      setAuthReady(true);
    };
    supabase.auth.getSession().then(({ data }) => {
      if (active && !receivedAuthEvent) updateSession(data.session);
    }).catch(() => {
      if (active && !receivedAuthEvent) setDelayed(true);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      receivedAuthEvent = true;
      if (event === 'SIGNED_OUT') disconnectLocalDevice();
      if (active) updateSession(s);
    });
    return () => { active = false; clearTimeout(timeout); subscription.unsubscribe(); };
  }, []);

  if (!authReady) return <main className="session-wait" dir={lang === 'en' ? 'ltr' : 'rtl'}>
    <Brand />
    <p role="status">{delayed
      ? (lang === 'en' ? 'Still waiting for your session. Check your connection and try again.' : 'تأخر فتح الجلسة. تأكد من الاتصال وأعد المحاولة.')
      : (lang === 'en' ? 'Opening Locken…' : 'جارٍ فتح لوكين…')}</p>
    {delayed && <button type="button" className="studio-text-button" onClick={() => window.location.reload()}>
      {lang === 'en' ? 'Retry' : 'أعد المحاولة'}
    </button>}
  </main>;
  if (!session) return (<><FloatingLangButton /><AuthScreen /></>);
  return <AccountApp key={session.user.id} session={session} />;
}

function AppRoot() {
  return (
    <LangProvider>
      <AppearanceProvider><App /></AppearanceProvider>
    </LangProvider>
  );
}

export default AppRoot;
