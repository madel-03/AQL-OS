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
const preview = process.argv.includes('--web-only')
const shots = preview ? '.mobile/quality/web/' : 'releases/'
mkdirSync(shots, {recursive:true})
const browser = await puppeteer.launch({headless:'shell', pipe:true, args:['--disable-background-networking']})
try {
  for (const [lang, width, height, output] of [...(preview ? [['ar',360,800,'dist']] : []),['ar',360,800,process.env.LOCKEN_APK_ASSETS || '.mobile/bundle/assets'],['en',390,844,'dist']]) {
    if (output !== 'dist' && (preview || process.argv.includes('--voice-only'))) continue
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
          // An offline widget fixture can load its API but never paint an iframe.
          window.widgetChecks = []
          window.turnstile = {
            render(node, options) { window.widgetChecks.push(options); return window.widgetChecks.length },
            remove() {},
          }
          const timer = window.setTimeout.bind(window)
          window.setTimeout = (fn, ms, ...args) => timer(fn, ms === 15000 ? 100 : ms, ...args)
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
            if (window.failTranscription) return Response.json({error:'Busy'}, {status:503})
            return Response.json({text:'Draft to review'})
          }
          if (url.pathname === '/api/lectures/analyze') {
            window.analysisCount = (window.analysisCount || 0) + 1
            const result = {summary:'Solar lecture', explanation:'Light', questions:'Quiz',
              reviewNotes:'Done', sources:[{ref:'p1',text:'Sun'}], warnings:[], models:[]}
            return new Response(JSON.stringify({result})+'\n')
          }
          if (url.pathname === '/api/chat' && options?.method === 'POST') {
            window.testPosts = (window.testPosts || 0)+1
            return Response.json({error:'Offline test'}, {status:503})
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
        await page.screenshot({path:shots+(lang+'-')+name+'.png'})
        assert.ok(!await page.evaluate(()=>document.body.innerText.includes('Cannot read properties')))
        assert.equal(info.dir,lang==='ar'?'rtl':'ltr')
        assert.ok(info.overflow<=1 && info.dock)
      }
      await page.waitForSelector('#home-assistant-input')
      await check('dashboard')
      if (preview && lang === 'ar') {
        await page.click('.home-mobile-dock [data-destination="lectures"]')
        await check('lectures')
        await page.setViewport({width:1360,height:860})
        await page.click('.atlas-routes [data-destination="dashboard"]')
        await check('dashboard')
        continue
      }
      if (output !== 'dist') {
        const orb = '.home-mic-orb'
        const brand = '.atlas-brand'
        const homeRecording = phase => page.waitForSelector('.orb-controls [data-recording="'+phase+'"]',{visible:true})
        const stats = () => page.evaluate(()=>window.testVoice)
        await page.waitForSelector(orb+':enabled',{visible:true})
        assert.deepEqual(await stats(),{opened:0,stopped:0,uploads:0})
        await page.tap(orb)
        await homeRecording('recording')
        await page.waitForSelector(orb+'[aria-pressed=true]')
        assert.deepEqual(await stats(),{opened:1,stopped:0,uploads:0})
        await page.waitForFunction(()=> {
          const cancel = document.querySelector('.orb-controls .recorded-voice .voice-settings-link')
          const box = cancel?.getBoundingClientRect()
          return box && document.elementFromPoint(box.x+box.width/2,box.y+box.height/2) === cancel
        })
        await page.screenshot({path:'releases/android-mic-recording.png'})
        await page.tap(orb)
        await homeRecording('review')
        assert.equal(await page.$eval('.orb-controls textarea',el=>el.value),'Draft to review')
        await page.type('.orb-controls textarea','!')
        const edited = await page.$eval('.orb-controls textarea',node=>node.value)
        await page.evaluate(()=>window.dispatchEvent(new Event('locken-background')))
        await homeRecording('review')
        assert.equal(await page.$eval('.orb-controls textarea',node=>node.value),edited)
        assert.equal(await page.evaluate(()=>window.testPosts || 0),0)
        await page.tap(brand)
        assert.deepEqual(await stats(),{opened:1,stopped:1,uploads:1})
        await homeRecording('review')
        await page.click('.orb-controls .recorded-voice .voice-settings-link')
        await homeRecording('idle')
        await page.tap(brand)
        await homeRecording('recording')
        assert.deepEqual(await stats(),{opened:2,stopped:1,uploads:1})
        await page.evaluate(()=>window.dispatchEvent(new Event('locken-background')))
        await homeRecording('idle')
        assert.deepEqual(await stats(),{opened:2,stopped:2,uploads:1})
        await page.evaluate(()=>{
          window.originalMic = navigator.mediaDevices.getUserMedia
          navigator.mediaDevices.getUserMedia = async () => {throw new DOMException('denied','NotAllowedError')}
        })
        await page.tap(orb)
        await page.waitForSelector('.orb-controls .recorded-voice [role=alert]',{visible:true})
        await homeRecording('idle')
        await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=window.originalMic})
        await page.tap(orb)
        await homeRecording('recording')
        await page.click('.orb-controls .recorded-voice .voice-settings-link')
        await homeRecording('idle')
        assert.deepEqual(await stats(),{opened:3,stopped:3,uploads:1})
        await page.evaluate(()=>{
          const original = window.originalTimeout = window.setTimeout.bind(window)
          window.setTimeout = (fn,ms,...args)=>original(fn,ms===90000 ? 100 : ms,...args)
          window.failTranscription = true
        })
        await page.tap(orb)
        await homeRecording('clip')
        assert.deepEqual(await stats(),{opened:4,stopped:4,uploads:1})
        await page.tap(orb)
        await page.waitForSelector('.orb-controls .recorded-voice [role=alert]',{visible:true})
        await homeRecording('clip')
        assert.deepEqual(await stats(),{opened:4,stopped:4,uploads:2})
        await page.evaluate(()=>{window.failTranscription=false})
        await page.click('.orb-controls .record-toggle')
        await homeRecording('review')
        assert.deepEqual(await stats(),{opened:4,stopped:4,uploads:3})
        await page.click('.orb-controls .recorded-voice .voice-settings-link')
        await homeRecording('idle')
        await page.tap(orb)
        await homeRecording('clip')
        await page.evaluate(()=>window.dispatchEvent(new Event('locken-background')))
        await homeRecording('idle')
        assert.deepEqual(await stats(),{opened:5,stopped:5,uploads:3})
        await page.evaluate(()=>{
          window.testVoice={opened:0,stopped:0,uploads:0}
          window.setTimeout=window.originalTimeout
        })
        console.log('Recording limit, explicit transcription retry and audio cleanup OK')
        console.log('Android orb, wordmark, transcription review, background, denial, retry and cancel OK')
      }
      if (output === 'dist') {
        assert.equal(await page.$('.home-mic-orb'), null)
        await page.waitForSelector('.wake-home-button:enabled')
        assert.deepEqual(await page.evaluate(()=>window.wakeTest.starts),[])
        await page.select('.wake-home-language','ar-SA')
        assert.match(await page.$eval('.wake-home-button',b=>b.innerText),/يا لوكين/)
        await page.setViewport({width:1440,height:940,isMobile:true,hasTouch:true})
        await page.waitForFunction(()=>document.querySelector('.wake-home-button')?.textContent.includes('يا لوكين'))
        await page.evaluate(()=>window.scrollTo(0,0))
        await page.screenshot({path:shots+'wake-desktop.png'})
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
      await page.click('.mobile-recorder .record-send')
      await page.waitForSelector('.mobile-recorder[open] [role="alert"]')
      assert.equal(await page.$eval('.mobile-recorder textarea',node=>node.value),'Draft to review')
      assert.equal(await page.evaluate(()=>window.testPosts),1)
      assert.equal(await back(),false)
      await page.waitForSelector('.mobile-recorder[open]',{hidden:true})
      await page.type('#chat-compose','متابعة')
      await page.click('.chat-composer button[type="submit"]:not([value="product"])')
      await page.waitForFunction(()=>window.testPosts===2 && !document.querySelector('#chat-compose').disabled)
      assert.equal(await page.$eval('#chat-compose',node=>node.value),'متابعة')
      assert.equal(await page.evaluate(()=>window.testPosts),2)
      assert.equal(await back(),false)
      await page.waitForSelector('#home-assistant-input')
      await page.click('.library-preview .lecture-trigger')
      const lecture = '.lecture-dialog[open] '
      await page.waitForSelector(lecture+'input[type=file]')
      await page.evaluate(selector => {
        const original = IDBObjectStore.prototype.put
        IDBObjectStore.prototype.put = function(...args) {
          if (this.name !== 'lectures') return original.apply(this,args)
          IDBObjectStore.prototype.put = original
          throw new DOMException('Storage full', 'QuotaExceededError')
        }
        const input = document.querySelector(selector)
        const files = new DataTransfer()
        files.items.add(new File(['%PDF-1.4 fixture'], 'solar.pdf', {type:'application/pdf'}))
        input.files = files.files
        input.dispatchEvent(new Event('change', {bubbles:true}))
      },lecture+'input[type=file]')
      await page.click(lecture+'.lecture-consent input')
      await page.click(lecture+'button.services-primary')
      await page.waitForSelector(lecture+'.lecture-save-warning button:enabled')
      assert.equal(await page.$eval(lecture+'input[type=file]',node=>node.files.length),0)
      assert.equal(await page.$eval(lecture+'button.services-primary',node=>node.disabled),true)
      await page.click(lecture+'.lecture-save-warning button')
      await page.waitForSelector(lecture+'.saved-lectures small[role=status]')
      assert.equal(await page.$$eval(lecture+'.saved-lectures .studio-actions',nodes=>nodes.length),1)
      assert.equal(await page.evaluate(()=>window.analysisCount),1)
      await page.click(lecture+'header button')
      await page.waitForFunction(()=>document.querySelector('.library-preview p')?.textContent.includes('solar.pdf'))
      console.log('Library recovered from quota failure with one local copy and a single upload')
      if (output === 'dist') {
        assert.equal(await page.$$eval('.home-mobile-dock [data-destination="research"]', nodes => nodes.length), 0)
        await go('lectures')
        await check('lectures')
      }
      for (const id of ['studio','research']) {
        if (output === 'dist') {
          await page.click('.atlas-directory')
          await page.click('#locken-navigation [data-destination="'+id+'"]')
        } else await go(id)
        await check(id)
      }
      // A delayed list request must never replace newer data or reopen the preview in a loop.
      await page.evaluate(()=>{
        const request = window.fetch
        const store = Storage.prototype.setItem
        Storage.prototype.setItem = function(key,value) {
          if (key.startsWith('locken-research-')) throw new DOMException('Quota','QuotaExceededError')
          return store.call(this,key,value)
        }
        const task = {id:'11223344-1111-4111-8111-111111111111',topic:'Solar energy',status:'queued',
          created_at:new Date().toISOString(),sources:[]}
        window.researchTest = {posts:0,details:0}
        window.fetch = async (input, options)=>{
          const url = new URL(input.url||input,location.href)
          if (url.pathname === '/api/research') {
            if (options?.method === 'POST') {
              window.researchTest.posts++
              return Response.json({id:task.id})
            }
            if (!window.researchTest.posts) {
              await new Promise(resolve=>{window.finishOldList=resolve})
              return Response.json({tasks:[]})
            }
            return Response.json({tasks:[task]})
          }
          if (url.pathname === '/api/research/'+task.id) {
            window.researchTest.details++
            return Response.json({...task,status:'searching'})
          }
          return request(input,options)
        }
        window.dispatchEvent(new Event('online'))
      })
      await page.waitForFunction(()=>typeof window.finishOldList==='function')
      await page.type('#chat-task-prompt','Solar energy')
      await page.click('.task-launcher .launch-button')
      await page.waitForSelector('.task-preview[open]')
      await page.waitForSelector('.work-card')
      await page.evaluate(()=>window.finishOldList())
      await new Promise(resolve=>setTimeout(resolve,300))
      const researchStats = await page.evaluate(()=>window.researchTest)
      assert.equal(researchStats.posts,1)
      assert.ok(researchStats.details>=1 && researchStats.details<=2)
      assert.equal(await page.$eval('#chat-task-prompt',el=>el.value),'')
      assert.equal(await page.$eval('.work-card h3',el=>el.textContent),'Solar energy')
      await page.click('.task-preview[open] header button')
      console.log('Research ignores stale lists, full storage and mismatched progress without duplicate jobs')
      if (output==='dist') {
        await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active)
        await page.setOfflineMode(true)
        await page.reload({waitUntil:'domcontentloaded'})
        await page.waitForSelector('#home-assistant-input')
        await page.waitForFunction(()=>document.querySelector('.library-preview p')?.textContent.includes('solar.pdf'))
        console.log('offline shell and saved lecture OK')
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
        await page.waitForSelector('.auth-challenge button',{visible:true})
        await page.click('.auth-challenge button')
        await page.waitForFunction(()=>window.widgetChecks.length===2)
        await page.evaluate(()=>window.widgetChecks[0].callback('stale'))
        assert.equal(await page.$eval('.entry-form button[type=submit]',node=>node.disabled),true)
        await page.evaluate(()=>window.widgetChecks[1].callback('local-fixture'))
        await page.waitForSelector('.entry-form button[type=submit]:enabled')
        await page.evaluate(()=>window.widgetChecks[1]['expired-callback']())
        await page.waitForSelector('.entry-form button[type=submit]:disabled')
        await page.waitForSelector('.auth-challenge button',{visible:true})
        console.log('Sign-in gating, stalled widget recovery, stale tokens and expiry OK')
      }
      assert.deepEqual(errors,[])
    } finally { await context.close(); server.close() }
  }
} finally {await browser.close()}
