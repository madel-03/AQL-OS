import Brand from '../../components/Brand';
import { useState, useCallback, useRef } from 'react';
import AuthChallenge from './AuthChallenge';
import SignalSculpture from '../../components/SignalSculpture';
import { labelStyle, fieldStyle } from '../../lib/form-styles';
import { useLang } from '../../lib/lang';
import { supabase } from '../../lib/supabase';

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim() || '';

export function FloatingLangButton() {
  const { lang, setLang } = useLang();
  return (
    <button
      onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
      style={{
        position: 'fixed', top: '18px', right: '18px', zIndex: 50,
        background: 'color-mix(in srgb, var(--lk-brass) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)',
        color: 'var(--lk-brass)', borderRadius: '999px', padding: '8px 18px',
        cursor: 'pointer', fontSize: '0.85rem', fontWeight: '700', backdropFilter: 'blur(8px)',
      }}
    >
      ◐ {lang === 'ar' ? 'EN' : 'AR'}
    </button>
  );
}

function AuthLayout({ dir, children }) {
  return <main className="entry-layout" dir={dir}>
    <div className="entry-spread">
      <div className="entry-cover" aria-hidden="true">
        <Brand />
        <SignalSculpture />
      </div>
      <section className="entry-form">{children}</section>
    </div>
  </main>;
}

export function AuthScreen() {
  const { lang, t } = useLang();
  const en = lang === 'en';
  const [mode, setMode] = useState('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState('');
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const [challenge, setChallenge] = useState(null);
  const submitting = useRef(false);
  const challengeId = `${lang}:${challengeAttempt}`;
  const receiveToken = useCallback(token => setChallenge({ id: challengeId, token }), [challengeId]);
  const captchaToken = challenge?.id === challengeId ? challenge.token : '';
  const challengeRequired = Boolean(TURNSTILE_SITE_KEY);
  const challengePending = challengeRequired && !captchaToken;
  const resetChallenge = () => setChallengeAttempt(attempt => attempt + 1);
  const challengeWidget = challengeRequired && <AuthChallenge key={challengeId} siteKey={TURNSTILE_SITE_KEY} lang={lang} onToken={receiveToken} onRetry={resetChallenge} />;

  const box = (kind) => ({
    background: kind === 'err' ? 'color-mix(in srgb, var(--lk-brass) 10%, transparent)' : 'color-mix(in srgb, var(--lk-brass) 10%, transparent)',
    border: `1px solid ${kind === 'err' ? 'color-mix(in srgb, var(--lk-brass) 40%, transparent)' : 'color-mix(in srgb, var(--lk-brass) 40%, transparent)'}`,
    color: kind === 'err' ? 'var(--lk-brass)' : 'var(--lk-brass)',
    borderRadius: '10px', padding: '0.8rem 1rem', marginBottom: '1rem', fontSize: '0.9rem',
  });

  const runAuth = async (action, onSuccess, needsChallenge = true) => {
    if (submitting.current || (needsChallenge && challengePending)) return;
    submitting.current = true;
    setBusy(true); setError(''); setMessage('');
    try {
      const { data, error } = await action(captchaToken ? { captchaToken } : {});
      if (error) throw error;
      onSuccess(data);
    } catch (err) {
      if (err.status === 429) {
        setError(en ? 'Too many attempts. Wait a little and try again.' : 'المحاولات كثيرة. انتظر شوي وجرّب مجددًا.');
      } else if (err.code === 'captcha_failed') {
        setError(en ? 'Verification failed. Complete the new check and try again.' : 'تعذّر التحقق. أكمل التحقق الجديد وجرّب مرة ثانية.');
      } else if (err.message?.endsWith('_SIGNUP_DISPOSABLE_EMAIL')) {
        setError(en ? 'Use a permanent email address you can access.' : 'استخدم بريدًا دائمًا تقدر تفتحه.');
      } else if (err.message?.endsWith('_SIGNUP_NAME_INVALID')) {
        setError(en ? 'Enter a display name of 2–80 characters.' : 'أدخل اسم عرض من حرفين إلى 80 حرفًا.');
      } else if (err.code === 'email_not_confirmed') {
        setEmail(email.trim());
        setPassword('');
        setOtpStep(true);
        setMessage(en ? 'Confirm your email using the code. You can request a new one below.' : 'فعّل بريدك بالرمز. تقدر تطلب رمزًا جديدًا من هنا.');
      } else if (!needsChallenge) {
        setError(en ? 'The code is incorrect or expired. Try again.' : 'الرمز غير صحيح أو منتهي الصلاحية. جرّب مرة ثانية.');
      } else {
        setError(en ? 'Could not complete the request. Check your details and try again.' : 'تعذّر إكمال الطلب. راجع بياناتك وجرّب مرة ثانية.');
      }
    } finally {
      if (needsChallenge) resetChallenge();
      submitting.current = false;
      setBusy(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const address = email.trim();
    const name = fullName.trim();
    if (mode === 'signup') {
      const nameLength = Array.from(name).length;
      if (nameLength < 2 || nameLength > 80 || /\p{Cc}/u.test(name) || !/\p{L}/u.test(name)) {
        setError(en ? 'Enter a display name with letters (2–80 characters).' : 'أدخل اسم عرض فيه حروف وطوله من حرفين إلى 80 حرفًا.');
        return;
      }
      void runAuth(options => supabase.auth.signUp({ email: address, password, options: { ...options, data: { full_name: name } } }), data => {
        if (data.session) return;
        setEmail(address);
        setPassword('');
        setOtpStep(true);
        setMessage(en ? 'Check your email for the verification code.' : 'راجع بريدك للحصول على رمز التفعيل.');
      });
    } else {
      void runAuth(options => supabase.auth.signInWithPassword({ email: address, password, options }), () => {});
    }
  };

  const handleVerifyOtp = (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp)) return;
    void runAuth(() => supabase.auth.verifyOtp({ email, token: otp, type: 'signup' }), () => {
      setMessage(en ? 'Email verified. Signing in…' : 'تم تفعيل بريدك. جارٍ تسجيل الدخول…');
    }, false);
  };

  const resendOtp = () => runAuth(options => supabase.auth.resend({ type: 'signup', email, options }), () => {
    setMessage(en ? 'A new verification code was requested.' : 'تم طلب رمز تفعيل جديد.');
  });

  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  if (otpStep) {
    return (
      <AuthLayout dir={dir}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', marginBottom: '1.4rem' }}>
            <h2 style={{ margin: 0, color: 'var(--lk-ink)' }}>{t('أدخل رمز التفعيل')}</h2>
            <p style={{ margin: 0, color: 'var(--lk-muted)', fontSize: '0.9rem' }}>{t('أرسلنا رمزًا مكونًا من 6 أرقام إلى بريدك')}</p>
          </div>
          {error && <div style={box('err')}>⚠️ {error}</div>}
          {message && <div style={box('ok')}>{message}</div>}
          <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <input aria-label={en ? 'Verification code' : 'رمز التفعيل'} autoComplete="one-time-code" dir="ltr" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) - (digit <= '٩' ? '٠' : '۰').charCodeAt(0))).replace(/\D/g, ''))} placeholder="——————"
              style={{ ...fieldStyle, textAlign: 'center', letterSpacing: '10px', fontSize: '1.4rem', fontWeight: 800 }} />
            <button type="submit" disabled={busy || otp.length !== 6} style={{ padding: '13px', background: 'linear-gradient(90deg,var(--lk-brass),var(--lk-brass))', color: 'white', border: 'none', borderRadius: '10px', fontSize: '1rem', fontWeight: '700', cursor: busy || otp.length !== 6 ? 'not-allowed' : 'pointer', opacity: otp.length !== 6 ? 0.6 : 1 }}>
              {busy ? t('⏳ جاري التحقق...') : t('✅ تفعيل الحساب')}
            </button>
          </form>
          {challengeWidget}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '1.2rem' }}>
            <button onClick={resendOtp} disabled={busy || challengePending} style={{ background: 'none', border: 'none', color: 'var(--lk-brass)', cursor: 'pointer', fontWeight: '700', fontSize: '0.9rem', padding: 0 }}>{t('📬 إعادة إرسال الرمز')}</button>
            <button disabled={busy} onClick={() => { setOtpStep(false); setOtp(''); setError(''); setMessage(''); resetChallenge(); }} style={{ background: 'none', border: 'none', color: 'var(--lk-muted)', cursor: 'pointer', fontWeight: '700', fontSize: '0.9rem', padding: 0 }}>{t('← رجوع')}</button>
          </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout dir={dir}>
        <header className="entry-heading" data-skip-i18n="1">
          <h1>{mode === 'login' ? (en ? 'Welcome back.' : 'حيّاك في لوكين.') : (en ? 'Create an account.' : 'أنشئ حسابك.')}</h1>
          <p>{mode === 'login' ? (en ? 'Sign in to your workspace.' : 'سجّل دخولك لمساحة عملك.') : (en ? 'Use your email to get started.' : 'استخدم بريدك الإلكتروني للبدء.')}</p>
        </header>
        {error && <div style={box('err')}>⚠️ {error}</div>}
        {message && <div style={box('ok')}>{message}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {mode === 'signup' && (
            <div><label htmlFor="auth-name" style={labelStyle}>{en ? 'Display name' : 'اسم العرض'}</label>
              <input id="auth-name" type="text" required autoComplete="name" maxLength={80} value={fullName} onChange={(e) => setFullName(e.target.value)} style={fieldStyle} placeholder={en ? 'Your name' : 'اسمك'} /></div>
          )}
          <div><label htmlFor="auth-email" style={labelStyle}>{t('البريد الإلكتروني')}</label>
            <input id="auth-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} style={fieldStyle} placeholder="you@example.com" /></div>
          <div><label htmlFor="auth-password" style={labelStyle}>{t('كلمة المرور')}</label>
            <input id="auth-password" type="password" required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} style={fieldStyle} placeholder="••••••••" /></div>
          {challengeWidget}
          <button type="submit" disabled={busy || challengePending} style={{ padding: '13px', background: 'linear-gradient(90deg,var(--lk-brass),var(--lk-brass))', color: 'white', border: 'none', borderRadius: '10px', fontSize: '1rem', fontWeight: '700', cursor: busy || challengePending ? 'not-allowed' : 'pointer' }}>
            {busy ? t('⏳ لحظة...') : mode === 'login' ? (en ? 'Sign in' : 'تسجيل الدخول') : (en ? 'Create account' : 'إنشاء حساب')}
          </button>
        </form>
        <p style={{ color: 'var(--lk-muted)', fontSize: '0.9rem', textAlign: 'center', marginTop: '1.2rem', marginBottom: 0 }}>
          {mode === 'login' ? t('ما عندك حساب؟') : t('عندك حساب بالفعل؟')}{' '}
          <button disabled={busy} onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setMessage(''); resetChallenge(); }}
            style={{ background: 'none', border: 'none', color: 'var(--lk-brass)', cursor: 'pointer', fontWeight: '700', fontSize: '0.9rem', padding: 0 }}>
            {mode === 'login' ? t('أنشئ حسابًا') : t('سجّل الدخول')}
          </button>
        </p>
    </AuthLayout>
  );
}
