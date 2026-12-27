// Only the verification widget runs here. No credentials, session or return URL.
(() => {
  const values = new URLSearchParams(location.hash.slice(1))
  const state = values.get('state') || ''
  const sitekey = values.get('key') || ''
  const en = values.get('lang') === 'en'
  const status = document.querySelector('[role=status]')
  const retry = document.querySelector('button')
  if (en) {
    document.documentElement.lang = 'en'
    document.documentElement.dir = 'ltr'
    document.querySelector('h1').textContent = 'Locken.'
    status.textContent = 'Verifying…'
    retry.textContent = 'Try again'
  }
  if (!/^[0-9a-f-]{36}$/i.test(state) || !/^[a-zA-Z0-9_-]{8,100}$/.test(sitekey)) {
    status.textContent = en ? 'Start verification in Locken.' : 'ابدأ التحقق من تطبيق لوكين.'
    return
  }
  const reload = () => location.reload()
  const slow = setTimeout(() => {
    status.textContent = en ? 'Still waiting. If the check is missing, try again.' : 'إذا ما ظهر مربع التحقق، أعد المحاولة.'
    retry.onclick = reload
    retry.hidden = false
  }, 15000)
  let phase = 'loading'
  function failed() {
    clearTimeout(slow)
    phase = 'failed'
    status.textContent = en ? 'Verification did not finish. Please try again.' : 'لم يكتمل التحقق. أعد المحاولة.'
    retry.textContent = en ? 'Try again' : 'إعادة المحاولة'
    retry.onclick = reload
    retry.hidden = false
  }
  function complete(proof) {
    if (phase !== 'checking') return
    if (typeof proof !== 'string' || !proof || proof.length > 2048) return failed()
    clearTimeout(slow)
    phase = 'returning'
    const destination = 'locken-check://result?' + new URLSearchParams({state,proof})
    status.textContent = en ? 'Verification complete. Returning to Locken…' : 'تم التحقق. جارٍ الرجوع إلى لوكين…'
    // Some mobile browsers only open an app scheme in response to a tap.
    retry.textContent = en ? 'Return to Locken' : 'الرجوع إلى لوكين'
    retry.onclick = () => location.replace(destination)
    retry.hidden = false
    try { location.replace(destination) } catch { /* The return button remains available. */ }
  }
  const script = document.createElement('script')
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  script.onerror = failed
  // Dynamically inserted scripts are asynchronous. Render directly on load.
  script.onload = () => {
    if (phase !== 'loading') return
    phase = 'checking'
    try {
      window.turnstile.render('#check', {
        sitekey, language: en ? 'en' : 'ar', theme:'dark',
        size: window.innerWidth < 320 ? 'compact' : 'flexible',
        appearance: 'always', 'response-field': false, retry: 'never',
        'before-interactive-callback': () => {
          if (phase !== 'checking') return
          clearTimeout(slow)
          status.textContent = en ? 'Complete the check below.' : 'أكمل التحقق في المربع أدناه.'
        },
        'error-callback': failed, 'expired-callback': failed, 'timeout-callback': failed,
        callback: complete,
      })
    } catch { failed() }
  }
  document.head.append(script)
})()
