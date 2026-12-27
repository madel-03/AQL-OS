// Exercise the Android and web outputs in isolated contexts. No account or microphone required.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync, readdirSync, mkdirSync } from 'node:fs'
import { join, extname, resolve, sep } from 'node:path'
import { loadEnv } from 'vite'
const puppeteer = createRequire(new URL('../../backend/package.json', import.meta.url))('puppeteer')
const projectId = new URL(loadEnv('production', process.cwd()).VITE_SUPABASE_URL).hostname.split('.')[0]
const types = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.webmanifest':'application/manifest+json',
  '.png':'image/png', '.ttf':'font/ttf', '.webp':'image/webp', '.svg':'image/svg+xml' }
mkdirSync('releases', {recursive:true})
const browser = await puppeteer.launch({headless:'shell', pipe:true, args:['--disable-background-networking']})
try {
  for (const [lang, width, height, output] of [['ar',360,800,process.env.LOCKEN_APK_ASSETS || '.mobile/bundle/assets'],['en',390,844,'dist']]) {
    if (output !== 'dist' && process.argv.includes('--voice-only')) continue
    const root = resolve(output)
    const js = readdirSync(join(root,'assets')).filter(f => f.endsWith('.js')).map(f => readFileSync(join(root,'assets',f),'utf8')).join('')
    assert.ok(!js.includes('http://localhost:5000'))
    const server = createServer((req,res) => {
      const path = new URL(req.url,'http://localhost').pathname
      const file = join(root,path === '/' ? 'index.html' : path.slice(1))
      try {
        if (!file.startsWith(root+sep)) throw Error()
        const data = readFileSync(file)
        res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
        res.end(data)
      } catch {res.writeHead(404).end()}
    })
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
    const context = await browser.createBrowserContext()
    try {
      const origin = 'http://127.0.0.1:'+server.address().port
      const page = await context.newPage()
      const errors = []
      page.on('pageerror',error=>errors.push(error.message))
      page.setDefaultTimeout(11000)
      await page.setRequestInterception(true)
      page.on('request',req=>req.url().startsWith(origin+'/') || req.url().startsWith('data:') ? req.continue() : req.abort())
      await page.setViewport({width,height,isMobile:true,hasTouch:true})
      await page.evaluateOnNewDocument((lang,projectId) => {
        if (location.search === '?signedOut') {
          localStorage.clear()
          localStorage.setItem('locken-lang',lang)
          return
        }
        window.testVoice = {opened:0,stopped:0,uploads:0}
        Object.defineProperty(navigator, 'mediaDevices', {configurable:true, value:{
          getUserMedia:async()=> {
            window.testVoice.opened++
            return {getTracks:()=>[{stop:()=>window.testVoice.stopped++}]}
          }
        }})
        window.MediaRecorder = class {
          static isTypeSupported() { return true }
          start() { this.state='recording' }
          stop() {
            this.state='inactive'
            this.ondataavailable?.({data:new Blob(['sample'])})
            this.onstop?.()
          }
        }
        const exp = Math.floor(Date.now()/1000) + 3600
        const id = '11111111-1111-4111-8111-111111111111'
        localStorage.setItem('locken-lang',lang)
        localStorage.setItem('sb-'+projectId+'-auth-token',JSON.stringify({
          user:{id,email:'qa@example.com',role:'authenticated',aud:'authenticated',user_metadata:{full_name:lang === 'ar'?'نورة':'Noura'}},
          expires_in:3600,expires_at:exp,refresh_token:'test',access_token:btoa('{}')+'.'+btoa(JSON.stringify({exp,sub:id}))+'.test'
        }))
        window.wakeTest = {starts:[],spoken:[],played:0}
        if (lang === 'en') {
          localStorage.setItem('locken-wake-name:'+id+':mode', 'push')
          window.SpeechRecognition = class {
            start() {
              window.recognition = this
              window.wakeTest.starts.push(this.lang)
              this.onstart?.()
            }
            abort() { if (window.recognition === this) window.recognition = null }
            stop() { this.abort() }
          }
          window.HTMLMediaElement.prototype.play = async function () {
            if (!this.onended) return
            window.wakeTest.played++
            this.onplay?.()
            setTimeout(()=>this.onended?.(),30)
          }
        }
        window.fetch = async (input, options) => {
          const url = new URL(input.url||input,location.href)
          if (url.pathname === '/api/tts') {
            window.wakeTest.spoken.push(JSON.parse(options.body))
            return Response.json({audio:btoa('test'),mime:'audio/mpeg'})
          }
          if (url.pathname === '/api/speech/transcribe') {
            window.testVoice.uploads++
            return Response.json({text:'Draft to review'})
          }
          const result = ['/api/research', '/api/tasks'].includes(url.pathname) ? {tasks:[]} : []
          return new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json'}})
        }
      },lang,projectId)
      await page.goto(origin)
      const check = async name => {
        await page.waitForSelector('[data-page="'+name+'"]',{visible:true})
        await page.evaluate(()=>document.fonts.ready)
        await new Promise(resolve=>setTimeout(resolve,380))
        const info = await page.evaluate(()=>({
          dir:document.documentElement.dir, overflow:document.documentElement.scrollWidth-innerWidth,
          dock:document.querySelector('.home-mobile-dock').getBoundingClientRect().bottom<=innerHeight+1
        }))
        console.log(lang, name, info)
        await page.screenshot({path:'releases/'+(lang+'-')+name+'.png'})
        assert.ok(!await page.evaluate(()=>document.body.innerText.includes('Cannot read properties')))
        assert.equal(info.dir,lang==='ar'?'rtl':'ltr')
        assert.ok(info.overflow<=1 && info.dock)
      }
      await page.waitForSelector('#home-assistant-input')
      await check('dashboard')
      if (output === 'dist') {
        await page.waitForSelector('.wake-home-button:enabled')
        assert.deepEqual(await page.evaluate(()=>window.wakeTest.starts),[])
        await page.select('.wake-home-language','ar-SA')
        assert.match(await page.$eval('.wake-home-button',b=>b.innerText),/يا لوكين/)
        await page.setViewport({width:1440,height:940,isMobile:true,hasTouch:true})
        await page.waitForFunction(()=>document.querySelector('.wake-home-button')?.textContent.includes('يا لوكين'))
        await page.evaluate(()=>window.scrollTo(0,0))
        await page.screenshot({path:'releases/wake-desktop.png'})
        await page.click('.wake-home-button')
        await page.waitForSelector('[data-phase=waiting]')
        assert.deepEqual(await page.evaluate(()=>window.wakeTest.starts),['ar-SA'])
        await page.evaluate(()=>{
          const result = Object.assign([{transcript:'يا لوكين'}],{isFinal:true})
          window.recognition.onresult({results:[result],resultIndex:0})
        })
        await page.waitForFunction(()=>window.wakeTest.played>0 && window.wakeTest.starts.length===2)
        const {spoken} = await page.evaluate(()=>window.wakeTest)
        assert.equal(spoken[0].lang,'ar')
        assert.match(spoken[0].text,/تفضّل/)
        await page.waitForSelector('[data-phase=command]')
        await page.click('.wake-home-button')
        await page.waitForSelector('[data-phase=off]')
        assert.equal(await page.evaluate(()=>window.recognition),null)
        await page.click('.wake-home-button')
        await page.waitForSelector('[data-phase=waiting]')
        await page.evaluate(()=>window.recognition.onerror({error:'network'}))
        await page.waitForSelector('[data-phase=error] .voice-inline-error')
        await page.click('.wake-record-mode')
        await page.waitForSelector('.orb-controls .record-toggle')
        await page.setViewport({width,height,isMobile:true,hasTouch:true})
        console.log('Wake from recording, Arabic reply, follow-up listening, stop and network fallback OK')
      }
      const go = id=>page.click('.home-mobile-dock [data-destination="'+id+'"]')
      const back = ()=>page.evaluate(()=>window.dispatchEvent(new Event('locken-back',{cancelable:true})))
      await go('chat')
      await page.waitForSelector('#chat-compose')
      await check('chat')
      await page.click('.chat-composer button[aria-label="Talk to Locken"], .chat-composer button[aria-label="تكلّم مع لوكين"]')
      await page.waitForSelector('.mobile-recorder[open] .record-toggle',{visible:true})
      assert.equal(await page.evaluate(()=>window.testVoice.opened),0)
      const record = '.mobile-recorder[open] .record-toggle'
      await page.click(record)
      await page.waitForSelector('.mobile-recorder [data-recording="recording"]')
      await page.evaluate(()=>window.dispatchEvent(new Event('locken-background')))
      await page.waitForSelector('.mobile-recorder [data-recording="idle"]')
      assert.deepEqual(await page.evaluate(()=>window.testVoice),{opened:1,stopped:1,uploads:0})
      await page.click(record)
      await page.waitForSelector('.mobile-recorder [data-recording="recording"]')
      await page.click(record)
      await page.waitForSelector('.mobile-recorder textarea')
      assert.equal(await page.$eval('.mobile-recorder textarea',node=>node.value),'Draft to review')
      assert.deepEqual(await page.evaluate(()=>window.testVoice),{opened:2,stopped:2,uploads:1})
      assert.equal(await back(),false)
      await page.waitForSelector('.mobile-recorder[open]',{hidden:true})
      assert.equal(await back(),false)
      await page.waitForSelector('#home-assistant-input')
      for (const id of ['studio','research']) { await go(id); await check(id) }
      if (output==='dist') {
        await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active)
        await page.setOfflineMode(true)
        await page.reload({waitUntil:'domcontentloaded'})
        await page.waitForSelector('#home-assistant-input')
        console.log('offline shell OK')
        await page.setOfflineMode(false)
        await page.evaluateOnNewDocument(()=>{
          window.SpeechRecognition = undefined
          window.webkitSpeechRecognition = undefined
        })
        await page.reload({waitUntil:'domcontentloaded'})
        await page.waitForSelector('.orb-controls .wake-cloud-start', {visible:true})
        assert.equal(await page.evaluate(()=>window.testVoice.opened),0)
        assert.equal(await page.evaluate(()=>window.testVoice.uploads),0)
        await page.evaluateOnNewDocument(()=>{window.AudioWorkletNode=undefined})
        await page.reload({waitUntil:'domcontentloaded'})
        await page.waitForSelector('.wake-unavailable', {visible:true})
        await page.waitForSelector('.orb-controls .record-toggle', {visible:true})
        assert.equal(await page.$('.wake-home-button'),null)
        assert.equal(await page.evaluate(()=>window.testVoice.opened),0)
        console.log('Unavailable browser displays recording fallback, mic still off')
      } else assert.equal(await page.evaluate(async()=> (await navigator.serviceWorker.getRegistrations()).length),0)
      if (output !== 'dist') {
        await page.goto(origin+'/?signedOut')
        await page.waitForSelector('#auth-email')
        await page.waitForSelector('.entry-form button[type=submit]:disabled')
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
        console.log('Sign in is gated without a challenge token.')
      }
      assert.deepEqual(errors,[])
    } finally { await context.close(); server.close() }
  }
} finally {await browser.close()}
