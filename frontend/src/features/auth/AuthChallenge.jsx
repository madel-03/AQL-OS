import { useEffect, useRef, useState } from 'react';

const scriptUrl = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let pendingScript;

function loadTurnstileScript() {
  if (window.turnstile?.render) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      reject(new Error('Turnstile unavailable'));
    };
    const timeout = setTimeout(fail, 12000);
    script.src = scriptUrl;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      if (typeof window.turnstile?.render !== 'function') return fail();
      clearTimeout(timeout);
      resolve(window.turnstile);
    };
    document.head.append(script);
  });
}

function loadTurnstile() {
  if (!pendingScript) {
    pendingScript = loadTurnstileScript().catch(() => loadTurnstileScript()).catch(error => {
      pendingScript = undefined;
      throw error;
    });
  }
  return pendingScript;
}

export default function AuthChallenge({ siteKey, lang, onToken, onRetry }) {
  const container = useRef(null);
  const [status, setStatus] = useState('loading');
  const en = lang === 'en';

  useEffect(() => {
    let disposed = false;
    let turnstile;
    let widget;
    // A loaded API script does not guarantee that the challenge iframe started.
    const slow = setTimeout(() => {
      if (!disposed) setStatus('slow');
    }, 15000);
    const update = (state, token = '') => {
      if (disposed) return;
      if (state !== 'interactive') clearTimeout(slow);
      onToken(token);
      setStatus(previous => previous === 'slow' && state === 'interactive' ? previous : state);
    };
    const fail = () => update('error');
    loadTurnstile().then(api => {
      if (disposed) return;
      turnstile = api;
      setStatus(previous => previous === 'slow' ? previous : 'checking');
      widget = api.render(container.current, {
        sitekey: siteKey,
        language: lang,
        size: container.current.clientWidth < 300 ? 'compact' : 'flexible',
        appearance: 'always',
        'response-field': false,
        'before-interactive-callback': () => update('interactive'),
        callback: token => typeof token === 'string' && token.trim() ? update('ready', token) : fail(),
        'expired-callback': () => update('expired'),
        'timeout-callback': fail,
        'error-callback': fail,
      });
    }).catch(fail);
    return () => {
      disposed = true;
      clearTimeout(slow);
      if (widget != null) turnstile?.remove?.(widget);
    };
  }, [lang, onToken, siteKey]);

  const message = {
    loading: en ? 'Preparing verification…' : 'جارٍ تجهيز التحقق…',
    checking: en ? 'Verifying…' : 'جارٍ التحقق…',
    interactive: en ? 'Complete the check above.' : 'أكمل التحقق في المربع أعلاه.',
    slow: en ? 'Still waiting. If the check is missing, try again.' : 'إذا ما ظهر مربع التحقق، أعد المحاولة.',
    expired: en ? 'Verification expired. Please try again.' : 'انتهت صلاحية التحقق. أعد المحاولة.',
    error: en ? 'Verification could not load.' : 'تعذّر تشغيل التحقق.',
  }[status];
  return <div data-skip-i18n="1" className="auth-challenge">
    <div ref={container} />
    {message && <small role={status === 'error' ? 'alert' : 'status'}>{message}</small>}
    {['slow', 'expired', 'error'].includes(status) &&
      <button type="button" className="studio-text-button" onClick={onRetry}>{en ? 'Retry' : 'أعد المحاولة'}</button>}
  </div>;
}
