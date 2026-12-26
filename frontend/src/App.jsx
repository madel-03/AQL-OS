import { useState, useEffect } from 'react';
import { AccountApp } from './app/AccountApp';
import AppearanceProvider from './features/appearance/AppearanceProvider';
import { FloatingLangButton, AuthScreen } from './features/auth/AuthScreen';
import { LangProvider } from './lib/i18n';
import { disconnectLocalDevice } from './features/device/local-device';
import { supabase } from './lib/supabase';

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    let active = true;
    let receivedAuthEvent = false;
    let userId;
    const updateSession = next => {
      if (userId && userId !== next?.user.id) disconnectLocalDevice();
      userId = next?.user.id;
      setSession(next);
      setAuthReady(true);
    };
    supabase.auth.getSession().then(({ data }) => {
      if (active && !receivedAuthEvent) updateSession(data.session);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, s) => {
      receivedAuthEvent = true;
      if (event === 'SIGNED_OUT') disconnectLocalDevice();
      if (active) updateSession(s);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  if (!authReady) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: 'var(--lk-muted)' }}>⏳ لوكين يتحقق من الهوية...</div>;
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
