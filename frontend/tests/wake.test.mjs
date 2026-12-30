import test from 'node:test';
import assert from 'node:assert/strict';
import { createWakeListener, wakeMatch, validWakeName } from '../src/features/voice/wake-listener.js';
import { spokenToday, voiceIntent } from '../src/features/voice/voice-commands.js';
import { calendarConversation } from '../src/features/calendar/calendar-conversation.js';
const tick = (ms = 12) => new Promise(resolve => setTimeout(resolve, ms));
test('a stable interim-only wake name receives a spoken acknowledgement, including immediate service end', async () => {
  const calls = []; const f = fixture(async (text, meta) => calls.push({ text, wakeOnly: meta.wakeOnly }), { wakeDelay: 12 });
  f.engine.start(); f.instances[0].result('يا لوكين', false); await tick(30);
  assert.deepEqual(calls, [{ text: '', wakeOnly: true }]);
  f.engine.stop();
  const ended = fixture(async (text, meta) => calls.push({ text, wakeOnly: meta.wakeOnly })); ended.engine.start(); ended.instances[0].result('يا لوكين', false); ended.instances[0].onend(); await tick();
  assert.equal(calls.length, 2); assert.equal(calls[1].wakeOnly, true); ended.engine.stop();
});
test('continued speech cancels the interim greeting and never force-closes the microphone', async () => {
  const calls = []; const f = fixture(async (text, meta) => calls.push({ text, wakeOnly: meta.wakeOnly }), { wakeDelay: 30, finalizeDelay: 20, silenceDelay: 10 });
  f.engine.start(); const rec = f.instances[0]; let nativeStops = 0;
  rec.stop = () => { nativeStops++; rec.result('يا لوكين اضف موعد بعد ربع ساعة', true); rec.onend?.(); };
  rec.result('يا لوكين', false); await tick(5); rec.result('يا لوكين اضف موعد بعد ربع ساعة', false); await tick(55);
  assert.equal(nativeStops, 0); assert.deepEqual(calls, []); f.engine.submitCaptured(); await tick(); assert.deepEqual(calls, [{ text: 'اضف موعد بعد ربع ساعة', wakeOnly: false }]); f.engine.stop();
  const stopped = fixture(async () => calls.push('unexpected'), { wakeDelay: 10 }); stopped.engine.start(); stopped.instances[0].result('يا لوكين', false); stopped.engine.hide(); await tick(25); assert.equal(calls.length, 1);
});
test('mobile final result settles even when speechend is never emitted', async () => {
  const calls = []; const { engine, instances } = fixture(async text => calls.push(text), { silenceDelay: 15, continuous: false });
  engine.start(); const rec = instances[0]; assert.equal(rec.continuous, false); rec.onspeechstart(); rec.result('يا لوكين اضف موعد بعد ربع ساعة');
  await tick(55); assert.deepEqual(calls, ['اضف موعد بعد ربع ساعة']); engine.stop();
});
test('unfinished mobile speech survives timeout for explicit submission; ambient text cannot be submitted', async () => {
  const calls = [], captures = []; const { engine, instances, errors } = fixture(async text => calls.push(text), { silenceDelay: 10, utteranceLimit: 30, onCapture: text => captures.push(text) });
  engine.start(); const rec = instances[0]; rec.result('محادثة جانبية', false); assert.equal(engine.submitCaptured('احفظ الموعد'), false);
  rec.result('يا لوكين'); rec.result('اضف موعد بعد 15 دقيقة لمدة نصف ساعة', false);
  await tick(50); assert.equal(calls.length, 0); assert.equal(errors.at(-1), 'speech-incomplete');
  assert.equal(captures.at(-1), 'اضف موعد بعد 15 دقيقة لمدة نصف ساعة'); assert.equal(engine.submitCaptured(), true);
  await tick(); assert.deepEqual(calls, ['اضف موعد بعد 15 دقيقة لمدة نصف ساعة']); assert.equal(engine.submitCaptured(), false); engine.stop();
});
test('confirmation variants save the displayed draft and acknowledgements never re-plan or save', async () => {
  let saves = 0, preparations = 0;
  const actions = { pending: true, plan: { event: { title: 'Gym' } }, confirm: async () => { saves++; return 'Saved'; }, prepare: async () => { preparations++; return { kind: 'clarify', question: '?' }; } };
  for (const text of ['أكدالموعد', 'تأكيد الموعد', 'طيب أكد الموعد', 'يا لوكين أكد الموعد', 'أكد']) assert.equal(await calendarConversation(text, actions), 'Saved', text);
  assert.equal(saves, 5); assert.equal(preparations, 0);
  await calendarConversation('نعم', actions); await calendarConversation('تمام', actions);
  assert.equal(saves, 5); assert.equal(preparations, 0);
  assert.equal(voiceIntent('لا تؤكد الموعد', { calendarPending: true }).type, 'chat');
  assert.equal(voiceIntent('اكد الموعد بعد تغيير الساعة', { calendarPending: true }).type, 'confirmation-unclear');
  for (const text of ['ابغاك تسوي لي موعد بعد خمس دقايق', 'سويلي موعد للنادي', 'ابي موعد تجربة التنبيه بعد ربع ساعة']) assert.equal(voiceIntent(text).type, 'calendar-prepare');
});
test('final speech fragments join before dispatch, and speech activity/interim results prevent early cutoff', async () => {
  const calls = []; const { engine, instances } = fixture(async text => calls.push(text), { silenceDelay: 25 }); engine.start();
  const rec = instances[0]; rec.result('يا لوكين اضف موعد'); await tick(10); assert.equal(calls.length, 0);
  rec.onspeechstart(); await tick(40); assert.equal(calls.length, 0);
  rec.result('بعد خمس دقائق', false); rec.onspeechend(); await tick(40); assert.equal(calls.length, 0);
  rec.result('بعد خمس دقائق لمدة نصف ساعة', true); await tick(45);
  assert.deepEqual(calls, ['اضف موعد بعد خمس دقائق لمدة نصف ساعة']); engine.stop();
});
test('service restart preserves unfinished fragments; stopping discards queued speech', async () => {
  const calls = []; const { engine, instances } = fixture(async text => calls.push(text), { silenceDelay: 35 }); engine.start();
  instances[0].result('يا لوكين اضف موعد'); instances[0].onend(); await tick(8);
  instances.at(-1).result('بكرة الخامسة مساء'); await tick(50); assert.deepEqual(calls, ['اضف موعد بكرة الخامسة مساء']);
  instances.at(-1).result('يا لوكين احذف شي'); engine.stop(); await tick(45); assert.equal(calls.length, 1);
});
test('direct chat microphone captures one complete utterance without a wake name and stops', async () => {
  const calls = []; const { engine, instances } = fixture(async text => calls.push(text), { requireWake: false, silenceDelay: 15 }); engine.start();
  instances[0].result('سوي لي موعد'); instances[0].result('بعد ربع ساعة'); await tick(35);
  assert.deepEqual(calls, ['سوي لي موعد بعد ربع ساعة']); assert.equal(engine.enabled, false); assert.equal(instances.length, 1);
});
test('gym scheduling reaches calendar review in English and Arabic without capturing schedule questions', () => {
  for (const text of ['Can you schedule a gym session starting five minutes from now?', 'Please add Gym five minutes from now', 'Insert a gym session in five minutes', 'حط لي النادي بعد خمس دقائق', 'جدول لي تمرين بكرة']) assert.equal(voiceIntent(text).type, 'calendar-prepare', text);
  assert.equal(voiceIntent('What is my schedule today?').type, 'today');
  assert.equal(voiceIntent('Can you tell me my schedule today?').type, 'today');
  assert.equal(voiceIntent('How can I schedule a workout?').type, 'chat');
  assert.equal(voiceIntent('كيف اضيف موعد في التقويم؟').type, 'chat');
});
test('direct chat uses calendar preparation, clarification and explicit confirmation without claiming a save', async () => {
  const calls = [];
  const actions = { pending: false, prepare: async text => { calls.push(['prepare', text]); return { kind: 'clarify', question: 'How long?' }; }, confirm: async () => { calls.push(['save']); return 'Saved'; } };
  assert.equal(await calendarConversation('Schedule a gym session in five minutes', actions, true), 'How long?');
  assert.deepEqual(calls.map(row => row[0]), ['prepare']);
  actions.pending = true;
  assert.equal(await calendarConversation('Thirty minutes', actions, true), 'How long?');
  assert.equal(await calendarConversation('confirm appointment', actions, true), 'Saved');
  assert.equal(await calendarConversation('Hello', { ...actions, pending: false }, true), null);
});
function fixture(onCommand = async () => {}, options = {}) {
  const instances = [], phases = [], errors = [];
  const engine = createWakeListener({ name: 'لوكين', lang: 'ar-SA', silenceDelay: 0, restartDelay: 2, commandWindow: 40, onCommand, onStatus: value => phases.push(value), onError: value => errors.push(value), createRecognition: () => {
    const rec = { aborted: false, results: [], start() { this.onstart?.(); }, abort() { this.aborted = true; }, result(text, final = true) { const result = [{ transcript: text }]; result.isFinal = final; const index = this.results.length && !this.results.at(-1).isFinal ? this.results.length - 1 : this.results.length; this.results[index] = result; this.onresult?.({ resultIndex: index, results: this.results }); } }; instances.push(rec); return rec;
  }, ...options });
  return { engine, instances, phases, errors };
}
test('wake matching is anchored and word bounded, with Locken spellings and custom names', () => {
  assert.equal(wakeMatch('Hey assistant open calendar', 'Locken'), null);
  assert.equal(wakeMatch('يلوكين', 'لوكين'), '');
  assert.equal(wakeMatch('يا لو كين', 'لوكين'), '');
  assert.equal(wakeMatch('يلوكينان', 'لوكين'), null);
  assert.equal(wakeMatch('يالوكين وش عندي اليوم', 'لوكين'), 'وش عندي اليوم');
  assert.equal(wakeMatch('Hey Locken افتح التقويم', 'لوكين'), 'افتح التقويم');
  assert.equal(wakeMatch('يا لوكين، وش عندي اليوم؟', 'لوكين'), 'وش عندي اليوم');
  assert.equal(wakeMatch('Hey Locken what is on today', 'يا لوكين'), 'what is on today');
  assert.equal(wakeMatch('يا لوكينان', 'لوكين'), null);
  assert.equal(wakeMatch('أنا كنت أتكلم عن لوكين', 'لوكين'), null);
  assert.equal(wakeMatch('يا مساعدي افتح المهام', 'مساعدي'), 'افتح المهام');
  assert.equal(validWakeName(''), false); assert.equal(validWakeName('a'.repeat(31)), false);
});
test('Arabic listening settings and alternative wake spellings work without executing interim speech', async () => {
  const calls = [], heard = []; const { engine, instances } = fixture(async command => calls.push(command), { lang: 'ar-SA', onHeard: text => heard.push(text) });
  engine.start(); const rec = instances[0]; assert.equal(rec.lang, 'ar-SA'); assert.equal(rec.interimResults, true); assert.equal(rec.maxAlternatives, 3);
  rec.result('يا لوكين افتح التقويم', false); assert.equal(calls.length, 0); assert.equal(heard.at(-1), 'يا لوكين افتح التقويم');
  const alternatives = [{ transcript: 'يا جابر افتح التقويم' }, { transcript: 'يا لوكين افتح التقويم' }]; alternatives.isFinal = true;
  rec.onresult({ resultIndex: 0, results: [alternatives] }); await tick(); assert.deepEqual(calls, ['افتح التقويم']); engine.stop();
});
test('no autostart and ambient/interim speech never becomes a command; stop cleans up', async () => {
  const calls = []; const { engine, instances } = fixture(async command => calls.push(command));
  assert.equal(instances.length, 0); engine.start();
  instances[0].result('random conversation'); instances[0].result('يا لوكين افتح المهام', false); assert.equal(calls.length, 0);
  instances[0].result('يا لوكين افتح المهام'); await tick(); assert.deepEqual(calls, ['افتح المهام']); assert.equal(instances[0].aborted, true);
  engine.stop(); const count = instances.length; await tick(); assert.equal(instances.length, count);
});
test('wake-only allows one follow-up after acknowledgement, then requires wake again', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
  const calls = [];
  const { engine, instances } = fixture(async command => { calls.push(command); });
  t.after(() => engine.stop());
  engine.start();
  instances[0].result('يا لوكين');
  await Promise.resolve();
  t.mock.timers.tick(2);
  instances.at(-1).result('وش عندي اليوم');
  await Promise.resolve();
  t.mock.timers.tick(2);
  instances.at(-1).result('هذه محادثة جانبية');
  assert.deepEqual(calls, ['', 'وش عندي اليوم']);
});
test('follow-up window expires instead of treating later speech as commands', async () => {
  const calls = []; const { engine, instances } = fixture(async command => calls.push(command), { commandWindow: 10 }); engine.start();
  instances[0].result('لوكين'); await tick(30); instances.at(-1).result('ambient words'); assert.deepEqual(calls, ['']); engine.stop();
});
test('busy command does not listen to speaker output; hide aborts and prevents late restart', async () => {
  let release, signal;
  const { engine, instances } = fixture((command, context) => { signal = context.signal; return new Promise(resolve => { release = resolve; }); }); engine.start();
  instances[0].result('لوكين وش عندي اليوم'); assert.equal(instances[0].aborted, true);
  await tick(); assert.equal(instances.length, 1); engine.hide(); assert.equal(signal.aborted, true); release(); await tick(); assert.equal(instances.length, 1); assert.equal(engine.enabled, false);
});
test('other microphone/speech pauses recognition, idle resumes, denied permission stops permanently', async () => {
  const { engine, instances, errors } = fixture(); engine.start(); engine.externalVoice('speaking'); assert.equal(instances[0].aborted, true);
  await tick(); assert.equal(instances.length, 1); engine.externalVoice('idle'); await tick(); assert.equal(instances.length, 2);
  instances[1].onerror({ error: 'not-allowed' }); await tick(); assert.equal(engine.enabled, false); assert.deepEqual(errors, ['not-allowed']); assert.equal(instances.length, 2);
});
test('normal recognition ends can reconnect, but network failure never loops', async () => {
  const { engine, instances, errors } = fixture(); engine.start(); instances[0].onend(); await tick(); assert.equal(instances.length, 2);
  instances[1].onerror({ error: 'network' }); await tick(); assert.deepEqual(errors, ['network']); assert.equal(instances.length, 2);
});
test('enabling during existing speech waits without opening the microphone', async () => {
  const { engine, instances } = fixture(async () => {}, { initiallyPaused: true }); engine.start();
  assert.equal(instances.length, 0); engine.externalVoice('idle'); await tick(); assert.equal(instances.length, 1); engine.stop();
});
test('voice intents route tasks for review and today summary excludes completed/future tasks', () => {
  assert.equal(voiceIntent('وش عندي اليوم؟').type, 'today'); assert.equal(voiceIntent('أضف مهمة جديدة').type, 'task-prepare'); assert.equal(voiceIntent('افتح التقويم').id, 'calendar'); assert.equal(voiceIntent('وقف الاستماع').type, 'stop');
  const snapshot = { day: '2026-11-13', tasks: [{ title: 'Due', due_date: '2026-11-13', completed: false }, { title: 'Done', due_date: '2026-11-13', completed: true }, { title: 'Future', due_date: '2026-11-14' }], events: [], calendar: { connected: true } };
  const text = spokenToday(snapshot, true); assert.match(text, /Due/); assert(!text.includes('Done')); assert(!text.includes('Future'));
  const failed = spokenToday({ ...snapshot, errors: { calendar: 'offline', tasks: 'offline' } }, true); assert.match(failed, /could not be read/); assert(!failed.includes('0 appointments')); assert(!failed.includes('0 tasks'));
});
test('calendar action and explicit confirmation are distinguished from conversation', () => {
  assert.equal(voiceIntent('أضف موعد بكرة الخامسة مساءً لمراجعة المشروع').type, 'calendar-prepare');
  assert.equal(voiceIntent('أبغاك تضيف لي موعد اجتماع').type, 'calendar-prepare');
  assert.equal(voiceIntent('أكد الموعد').type, 'calendar-confirm');
  assert.equal(voiceIntent('confirm the appointment').type, 'calendar-confirm');
  assert.equal(voiceIntent('إلغي طلب الموعد').type, 'calendar-cancel');
  assert.equal(voiceIntent('نعم').type, 'chat');
  assert.equal(voiceIntent('متى أؤكد الموعد').type, 'chat');
  assert.equal(voiceIntent('احذف موعد اليوم').type, 'review-required');
});
test('clarification outcomes allow one bounded conversational follow-up', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const calls = [];
  const { engine, instances } = fixture(async command => {
    calls.push(command);
    return { followUp: calls.length === 1 };
  });
  try {
    engine.start();
    instances[0].result('يا لوكين أضف موعد');
    await Promise.resolve();
    t.mock.timers.tick(2);
    assert.equal(instances.length, 2);
    instances[1].result('بكرة الخامسة مساء');
    await Promise.resolve();
    t.mock.timers.tick(2);
    assert.equal(instances.length, 3);
    instances[2].result('محادثة جانبية');
    assert.deepEqual(calls, ['اضف موعد', 'بكرة الخامسة مساء']);
  } finally {
    engine.stop();
    t.mock.timers.reset();
  }
});

test('task execution requires explicit task confirmation', () => {
  assert.equal(voiceIntent('أضف مهمة مراجعة التقرير بكرة').type, 'task-prepare');
  assert.equal(voiceIntent('علم مهمة مراجعة التقرير منجزة').type, 'task-prepare');
  assert.equal(voiceIntent('أكّد المهمة').type, 'task-confirm');
  assert.equal(voiceIntent('نعم').type, 'chat');
  assert.equal(voiceIntent('الغ طلب المهمة').type, 'task-cancel');
});

test('rapid native service endings stop after one recovery instead of reopening the microphone forever', async () => {
  const f = fixture(); f.engine.start(); f.instances[0].onend(); await tick(); assert.equal(f.instances.length, 2);
  f.instances[1].onend(); await tick(30); assert.equal(f.instances.length, 2); assert.equal(f.engine.enabled, false); assert.equal(f.errors.at(-1), 'unstable-recognition');
});
test('duplicate audio idle signals do not reopen an already listening microphone; another owner stops it', async () => {
  const first = fixture(); first.engine.start(); for (let i = 0; i < 10; i++) first.engine.externalVoice('idle'); await tick(); assert.equal(first.instances.length, 1); assert.equal(first.instances[0].aborted, false);
  const second = fixture(); second.engine.start(); assert.equal(first.engine.enabled, false); assert.equal(first.instances[0].aborted, true); second.engine.stop();
});

test('event requests reach calendar review instead of conversational refusal, including missing details', async () => {
  for (const text of ['أضف حدث', 'ممكن تضيف لي حدث', 'أريد إضافة حدث', 'إضافة حدث للنادي', 'Can you add an event for me?', 'Create an event']) {
    assert.equal(voiceIntent(text).type, 'calendar-prepare', text);
    let prepared = 0;
    const reply = await calendarConversation(text, { pending: false, prepare: async () => { prepared++; return { kind: 'clarify', question: 'متى يبدأ الحدث؟' }; }, confirm: () => assert.fail('must not save without confirmation') });
    assert.equal(prepared, 1, text);
    assert.equal(reply, 'متى يبدأ الحدث؟');
  }
  assert.equal(voiceIntent('How can I add an event?').type, 'chat');
  assert.equal(voiceIntent('كيف اضيف حدث؟').type, 'chat');
});

test('near names require an opening greeting and leave the command intact', () => {
  for (const phrase of ['يا لوكن','يا لو كيـن','يالووكيين','يَا لُوكِي','يا لوكان','يا لوقين','يا لوك إن','Hey Loken','Hey Lockin','Hey Lock in']) {
    assert.equal(wakeMatch(phrase + '، افتح التقويم', 'Locken'), 'افتح التقويم', phrase);
  }
  for (const phrase of ['لوكي','لوكن افتح','يا لكن','لو كنت هنا','يا لو كنت','هي تقول يا لوكن','يا لوكينان','Hey looking at','Hey lock the door','Hey login']) {
    assert.equal(wakeMatch(phrase,'لوكين'),null,phrase);
  }
});
test('two final recognition fragments can form a wake phrase', async () => {
  const calls=[];
  const f=fixture(async command=>calls.push(command));
  f.engine.start();
  try {
    f.instances[0].result('يا لو');
    f.instances[0].result('كين افتح التقويم');
    await tick();
    assert.deepEqual(calls,['افتح التقويم']);
  } finally { f.engine.stop(); }
});
