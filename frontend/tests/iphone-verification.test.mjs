import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../public/locken-check.js', import.meta.url), 'utf8')
const state = '58DE9771-F757-4DD9-B43A-0C10A56391E5'
const validHash = '#state=' + state + '&key=0123456789'

function page(hash = validHash, width = 390) {
  const status = {}, button = { hidden: true }, callbacks = new Set()
  const controls = { status, button, destinations: [], reloads: 0 }
  const window = { innerWidth: width, turnstile: {
    ready() { throw Error('The async script does not support ready()') },
    render(selector, options) {
      assert.equal(selector, '#check')
      controls.widget = options
    }
  } }
  const context = {
    window, URLSearchParams,
    setTimeout: fn => { callbacks.add(fn); return fn },
    clearTimeout: fn => callbacks.delete(fn),
    location: {
      hash,
      replace: url => controls.destinations.push(url),
      reload: () => controls.reloads++
    },
    document: {
      documentElement: {},
      querySelector: selector => selector === 'button' ? button : selector === 'h1' ? {} : status,
      createElement: () => ({}),
      head: { append: script => { controls.script = script } }
    }
  }
  runInNewContext(source, context)
  return { controls, window, elapsed: () => callbacks.forEach(fn => fn()) }
}

test('iPhone renders after asynchronous script load and returns only to the app', () => {
  const { controls: c, elapsed } = page(validHash + '&return=https://invalid.example')
  c.script.onload()
  assert.equal(c.widget.appearance, 'always')
  assert.equal(c.widget.size, 'flexible')
  assert.equal(c.destinations.length, 0)
  c.widget['before-interactive-callback']()
  elapsed()
  assert.match(c.status.textContent, /أكمل التحقق/)
  c.widget.callback('abc+test/=')
  elapsed()
  assert.equal(c.button.hidden, false)
  const url = new URL(c.destinations[0])
  assert.equal(url.protocol, 'locken-check:')
  assert.equal(url.host, 'result')
  assert.deepEqual([...url.searchParams], [['state',state],['proof','abc+test/=']])
  c.widget.callback('ignored')
  assert.equal(c.destinations.length, 1)
  c.button.onclick()
  assert.equal(c.destinations[1], c.destinations[0])
})

test('slow loading gives a retry and still accepts a delayed successful check', () => {
  const { controls: c, elapsed } = page(validHash + '&lang=en', 300)
  elapsed()
  assert.equal(c.button.hidden, false)
  assert.match(c.status.textContent, /waiting/)
  c.script.onload()
  assert.equal(c.widget.size, 'compact')
  c.widget.callback('test')
  assert.equal(c.destinations.length, 1)
})

test('failed script, missing API, render exceptions and rejected checks all allow retry', () => {
  for (const scenario of ['network','missing','throw','timeout','rejected','empty','expired']) {
    const { controls: c, window, elapsed } = page()
    if (scenario === 'network') c.script.onerror()
    else {
      if (scenario === 'missing') delete window.turnstile
      if (scenario === 'throw') window.turnstile.render = () => { throw Error('blocked') }
      c.script.onload()
      if (scenario === 'timeout') c.widget['timeout-callback']()
      if (scenario === 'rejected') c.widget['error-callback']('200500')
      if (scenario === 'empty') c.widget.callback('')
      if (scenario === 'expired') c.widget['expired-callback']()
    }
    elapsed()
    c.widget?.callback('late')
    assert.equal(c.button.hidden, false, scenario)
    c.button.onclick()
    assert.equal(c.reloads, 1, scenario)
    assert.equal(c.destinations.length, 0, scenario)
  }
})

test('verification never loads without a valid state and key', () => {
  for (const hash of ['', '#key=0123456789', '#state='+state, '#state=bad&key=0123456789']) {
    assert.equal(page(hash).controls.script, undefined)
  }
})
