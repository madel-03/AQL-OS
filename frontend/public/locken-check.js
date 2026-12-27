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
  const failed = () => {
    status.textContent = en ? 'Verification did not finish.' : 'لم يكتمل التحقق.'
    retry.hidden = false
    retry.onclick = () => location.reload()
  }
  const script = document.createElement('script')
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  script.onerror = failed
  script.onload = () => window.turnstile.ready(() => window.turnstile.render('#check', {
    sitekey, language: en ? 'en' : 'ar', theme:'dark', size:'flexible',
    'error-callback': failed, 'expired-callback': failed, 'timeout-callback': failed,
    callback: proof => {
      status.textContent = en ? 'Returning to Locken…' : 'جارٍ الرجوع إلى لوكين…'
      location.replace('locken-check://result?' + new URLSearchParams({state,proof}))
    },
  }))
  document.head.append(script)
})()
