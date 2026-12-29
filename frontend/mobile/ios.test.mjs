import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'

const dir = 'releases/iOS/Locken'
const text = path => readFileSync(path, 'utf8')
const project = text('releases/iOS/Locken.xcodeproj/project.pbxproj')
const files = readdirSync(dir,{recursive:true})
const swift = files.filter(file=>file.endsWith('.swift'))
const source = swift.map(file=>text(join(dir,file))).join('\n')

test('native project contains SwiftUI sources, with every source in the target and no embedded site', () => {
  assert.ok(swift.length >= 7)
  assert.match(source,/import SwiftUI/)
  assert.match(source,/URLSession\(/)
  assert.doesNotMatch(source,/WKWebView|WebKit|loadHTMLString|UIWebView|SFSafariViewController/)
  assert.deepEqual(files.filter(file=>/\.(html?|css|js|jsx|mjs|webmanifest|env)$/i.test(file)),[])
  const objects = new Set([...project.matchAll(/^    ([A-F0-9]{24}) = /gm)].map(m=>m[1]))
  for (const id of project.match(/[A-F0-9]{24}/g)) assert.ok(objects.has(id))
  for (const file of [...swift,'Config.json']) {
    const ref = project.split('\n').find(l=>l.includes('path = '+file+';'))?.trim().split(' ')[0]
    assert.ok(ref,file)
    const build = project.split('\n').find(l=>l.includes('fileRef = '+ref+';'))?.trim().split(' ')[0]
    const phase = file.endsWith('.swift')?'PBXSourcesBuildPhase':'PBXResourcesBuildPhase'
    assert.ok(build && project.split('\n').find(l=>l.includes(phase))?.includes(build),file)
  }
})

test('the native connection file has only public settings, with TLS and no API provider secrets',()=>{
  const cfg = JSON.parse(text(join(dir,'Config.json')))
  assert.deepEqual(Object.keys(cfg).sort(),['api','auth','publicKey','siteKey','verification'])
  for (const endpoint of [cfg.api,cfg.auth,cfg.verification]) assert.equal(new URL(endpoint).protocol,'https:')
  assert.equal(new URL(cfg.verification).pathname,'/locken-check.html')
  assert.ok(cfg.publicKey.startsWith('sb_publishable_') || JSON.parse(Buffer.from(cfg.publicKey.split('.')[1],'base64url')).role === 'anon')
  assert.match(source,/kSecAttrAccessibleWhenUnlockedThisDeviceOnly/)
  assert.match(source,/gotrue_meta_security/)
  assert.doesNotMatch(source,/UserDefaults[^\n]*(?:password|token)/i)
})

test('iPhone routes match the server and recording waits for review',()=>{
  const app = text('../backend/app.js')
  for (const [route, endpoint] of [['chat','chat'], ['tasks','tasks'],['calendar','calendar/events'],['research','research'],['speech','speech/transcribe'],['attachments','attachments'],['lectures','lectures/analyze']]) {
    assert.ok(source.includes('"'+endpoint), endpoint)
    assert.ok(app.includes("'/api/"+route+"'") || text('../backend/routes/'+route+'.js').includes("'/"+route+"'"),route)
  }
  const voice = source.split('func transcribe() async')[1].split('func send()')[0]
  assert.ok(voice.includes('draft =') && !voice.includes('send()'))
  assert.match(source,/if newPhase == \.background \{ voice\.cancel\(\)/)
})

test('verification accepts no arbitrary redirect, no credentials and no empty state',()=>{
  const script = text('public/locken-check.js')
  let loaded, widget, destination
  const context = {
    document:{querySelector:()=>({}),createElement:()=>({}),head:{append:s=>{loaded=s}}},
    location:{hash:'',replace:url=>{destination=url}},URLSearchParams,
    setTimeout, clearTimeout,
    window:{innerWidth:390,turnstile:{render:(_,options)=>{widget=options}}}
  }
  runInNewContext(script,context)
  assert.equal(loaded,undefined)
  const state = '58DE9771-F757-4DD9-B43A-0C10A56391E5'
  context.location.hash = '#key=0123456789&state='+state+'&return=https://invalid.example'
  runInNewContext(script,context)
  assert.equal(new URL(loaded.src).hostname,'challenges.cloudflare.com')
  loaded.onload()
  widget.callback('test+proof=')
  const callback = new URL(destination)
  assert.equal(callback.protocol,'locken-check:')
  assert.equal(callback.host,'result')
  assert.deepEqual([...callback.searchParams],[['state',state],['proof','test+proof=']])
  assert.doesNotMatch(script, /password|access_token|refresh_token/i)
})

test('iOS wake requires an explicit foreground action, stops on exit, and prepares a draft',()=>{
  const view = text(join(dir,'Assistant.swift'))
  const voice = text(join(dir,'Voice.swift'))
  assert.match(view, /phase == \.active/)
  assert.match(view, /onDisappear \{ voice.cancel\(\)/)
  assert.match(voice, /SFSpeechRecognizer.requestAuthorization/)
  assert.match(voice, /input.requiresOnDeviceRecognition = service.supportsOnDeviceRecognition/)
  assert.match(voice, /audio.inputNode.removeTap/)
  assert.match(voice, /45_000_000_000/)
  assert.match(view, /draft = question/)
  assert.doesNotMatch(voice, /URLSession|account\.get|account\.data/)
  for (const language of ['ar','en']) {
    const locale=text(join(dir,language+'.lproj','InfoPlist.strings'))
    for (const permission of ['NSMicrophoneUsageDescription','NSSpeechRecognitionUsageDescription']){
      assert.ok(locale.includes(permission))
      assert.equal(project.split('INFOPLIST_KEY_'+permission+' = ').length,3)
    }
  }
})

test('device export checks iPhone architecture and platform before packaging Payload',()=>{
  const build=text('releases/iOS/build-ipa.sh')
  assert.match(build,/generic\\?\/platform=iOS'/)
  assert.match(build,/CODE_SIGNING_ALLOWED=NO/)
  assert.ok(build.includes('/usr/bin/lipo "$app/Locken" -verify_arch arm64'))
  assert.match(build,/DTPlatformName/)
  assert.match(build,/Payload\/Locken.app/)
  assert.match(build,/unzip -tq/)
})

test('iPhone time limit stops capture without uploading or deleting the review clip', () => {
  const voice = text(join(dir,'Voice.swift'))
  const timer = voice.split('90_000_000_000)')[1].split('} catch')[0]
  assert.ok(timer.includes('self.request == id') && timer.includes('self.stopCapture()'))
  const capture = voice.split('private func stopCapture()')[1].split('func finish()')[0]
  assert.ok(capture.includes('input.stop()') && capture.includes('clip = .ready'))
  assert.doesNotMatch(capture + timer, /removeItem|self\??\.cancel\(|transcribe/)
  const view = text(join(dir,'Assistant.swift'))
  const transcribe = view.split('func transcribe() async')[1].split('func send()')[0]
  assert.ok(transcribe.indexOf('voice.cancel()') > transcribe.indexOf('decode(Transcript.self'))
  assert.ok(view.includes('voice.clip == .ready'))
})

test('iPhone local notes retry uses the same record and does not call the network', () => {
  const library = text(join(dir,'Library.swift'))
  const save = library.split('private func persist(')[1].split('private func analyze()')[0]
  assert.ok(save.includes('account.user?.id == owner') && save.includes('record.store(owner:owner)'))
  assert.ok(save.includes('pendingSave = record') && save.includes('saved.removeAll'))
  assert.doesNotMatch(save, /account\.(get|data)\(|UUID\(\)/)
  assert.ok(library.includes('persist(pending, owner:owner)') && library.includes('unreadable += 1'))
})
