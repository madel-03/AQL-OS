import { useEffect, useRef, useState } from 'react';
import { API_URL } from '../../lib/api-config';
import { getAuthHeaders } from '../../lib/api';
import { ProcessingBadge } from '../../components/Privacy';
import RecordedVoice from '../voice/RecordedVoice';
import { useStudio } from '../studio/studio-context';
import { readRun, updateRun } from './agent-stream';
import './agent.css';

const tools = {
  list_tasks: ['قراءة المهام المفتوحة', 'Read open tasks'], list_calendar: ['قراءة مواعيد الأسبوع', 'Read upcoming events'],
  web_search: ['البحث في الويب', 'Search the web'], find_software: ['البحث عن برنامج', 'Find software'],
  create_task: ['إضافة مهمة', 'Add task'], add_home_task: ['إضافة مهمة منزلية', 'Add household task'],
  create_goal: ['إضافة هدف', 'Create goal'], add_expense: ['تسجيل حركة مالية', 'Record transaction'],
  log_study: ['تسجيل جلسة دراسة', 'Log study session'], mark_contact: ['تحديث آخر تواصل', 'Mark contact'],
  add_commitment: ['إضافة التزام', 'Add commitment'], reduce_hours: ['تقليل الساعات', 'Reduce hours'],
  archive_commitment: ['أرشفة التزام', 'Archive commitment'],
};
const fields = {
  query: 'البحث', purpose: 'الغرض', platform: 'النظام', title: 'العنوان', due_date: 'الاستحقاق', notes: 'الملاحظات',
  amount: 'المبلغ', category: 'الفئة', kind: 'النوع', priority: 'الأولوية', subject: 'المادة', duration_minutes: 'المدة بالدقائق',
  person_name: 'الاسم', hours_per_week: 'ساعات أسبوعيًا', new_hours: 'الساعات الجديدة', intensity: 'الشدة', type: 'النوع', time_slot: 'الفترة',
};
const phases = {
  calendar: ['تعذّرت قراءة المواعيد. تحقق من ربط التقويم.', 'Cannot read events. Check your calendar connection.'],
  planning: ['أرتّب خطوات طلبك…', 'Planning…'], reading: ['أجمع المعلومات…', 'Gathering information…'],
  summarizing: ['ألخّص النتائج…', 'Summarizing…'], review: ['راجع التغيير التالي', 'Review the next change'],
  confirming: ['أنفّذ الخطوة المعتمدة…', 'Applying approved change…'], checking: ['أتحقق من الحالة…', 'Checking status…'],
  cancelling: ['ألغي المتبقي…', 'Cancelling remaining steps…'], cancelled: ['توقفت. الخطوات المكتملة باقية.', 'Stopped. Completed changes remain.'],
  done: ['اكتملت الخطة', 'Plan complete'], question: ['أحتاج توضيحك', 'One more detail'],
  failed: ['تعذّر تنفيذ الخطوة. توقفت الخطة.', 'Step failed. Plan stopped.'],
  interrupted: ['تم التغيير، وتعذّر تجهيز باقي الخطوات.', 'Saved this change. Remaining steps could not be prepared.'],
  unavailable: ['انتهت صلاحية الطلب أو لم يعد متاحًا.', 'Approval expired or unavailable.'],
  uncertain: ['النتيجة غير مؤكدة. راجع سجلاتك قبل تكرار الطلب.', 'Outcome unknown. Check your records before repeating.'],
  check: ['تعذّر تأكيد النتيجة. تحقّق قبل المتابعة.', 'Outcome not confirmed. Check before continuing.'],
  error: ['تعذّر إكمال الخطة. لم تُنفّذ تغييرات.', 'Plan stopped. No changes made.'],
  limit: ['وصلت للحد اليومي.', 'Daily limit reached.'], no_results: ['ما لقيت نتائج. جرّب بحثًا أدق.', 'No results. Try a more specific search.'],
};
const blank = { steps: [], completed: [] };
const endpoint = API_URL + '/api/agent';

function Review({ next, en, decide }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.min(300, Math.max(0, Math.ceil((Date.parse(next.expires_at) - now) / 1000)));
  return <div className="agent-decision">
    <small>{seconds ? (en ? 'Expires in ' : 'تنتهي الموافقة خلال ') + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : en ? 'Expired' : 'انتهت المهلة'}</small>
    <button type="button" onClick={() => decide('cancel')}>{en ? 'Stop here' : 'أوقف هنا'}</button>
    <button type="button" className="agent-primary" disabled={!seconds} onClick={() => decide('confirm')}>{en ? 'Approve this step' : 'وافق على هذه الخطوة'}</button>
  </div>;
}

function AgentPanel({ en, draft, setDraft, storageKey, resumeId }) {
  const [run, setRun] = useState(blank);
  const initialReview = useRef(resumeId);
  const [busy, setBusy] = useState(false);
  const [voice, setVoice] = useState(false);
  const active = useRef(null);
  const language = Number(en);
  const { steps, next, completed, phase } = run;

  function remember(id) {
    try {
      if (id) sessionStorage.setItem(storageKey, id);
      else sessionStorage.removeItem(storageKey);
    } catch { /* Review still works for the current view. */ }
  }

  async function start(input) {
    const message = input.trim();
    if (!message || active.current) return;
    if (message.length > 2000) throw new Error(en ? 'Shorten your request to 2000 characters.' : 'اختصر طلبك إلى ٢٠٠٠ حرف.');
    setVoice(false);
    setDraft(message);
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setRun({ ...blank, phase: 'planning', message });
    try {
      const response = await fetch(endpoint + '/run', {
        method: 'POST', headers: await getAuthHeaders(),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]),
        body: JSON.stringify({ message, lang: en ? 'en' : 'ar', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      await readRun(response, value => {
        if (controller.signal.aborted) return;
        if (value.type === 'review') remember(value.next.id);
        setRun(previous => updateRun(previous, value));
      });
    } catch (error) {
      setRun(previous => ({ ...previous, phase: controller.signal.aborted ? 'cancelled' : error.message === 'limit' ? 'limit' : 'error' }));
    } finally {
      active.current = null;
      setBusy(false);
    }
  }

  async function decide(action, id = next?.id) {
    if (active.current || !id) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    const confirm = action === 'confirm';
    setRun(previous => ({ ...previous, phase: confirm ? 'confirming' : action === 'cancel' ? 'cancelling' : 'checking' }));
    try {
      const response = await fetch(endpoint + (confirm ? '/confirm' : '/review/' + encodeURIComponent(id)), {
        method: confirm ? 'POST' : action === 'cancel' ? 'DELETE' : 'GET',
        headers: await getAuthHeaders(), body: confirm ? JSON.stringify({ id }) : undefined,
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
      });
      if (!response.ok && response.status !== 410) throw new Error();
      const value = await response.json();
      controller.signal.throwIfAborted();
      if (value.status === 'executing') throw new Error();
      remember(value.next?.id);
      if (value.status === 'completed') window.dispatchEvent(new Event('locken-data-changed'));
      setRun(previous => {
        const saved = value.status === 'completed' && previous.next ? [...previous.completed, previous.next.steps[0]] : previous.completed;
        const following = value.next?.steps || [];
        return { ...previous, completed: saved, next: value.next, steps: value.next ? [...saved, ...following] : previous.steps,
          phase: value.next ? 'review' : value.interrupted ? 'interrupted' : value.status === 'completed' ? 'done' : value.status };
      });
    } catch {
      if (!controller.signal.aborted) setRun(previous => ({ ...previous, phase: 'check', checkId: id }));
    } finally {
      if (active.current === controller) { active.current = null; setBusy(false); }
    }
  }

  useEffect(() => {
    if (initialReview.current) void decide('check', initialReview.current);
    return () => { active.current?.abort(); active.current = null; };
    // Restore the approval once, without replaying the original request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const composing = !busy && !next && phase !== 'check';
  return <section className="agent-panel" dir={en ? 'ltr' : 'rtl'} data-skip-i18n="1">
    <div className="agent-note"><ProcessingBadge en={en} /><span>{en ? 'I can search and read relevant tasks or calendar events. Each change needs your approval.' : 'أبحث وأقرأ ما يلزم من مهامك ومواعيدك. كل تغيير يحتاج موافقتك.'}</span></div>
    {run.message && <strong dir="auto">{run.message}</strong>}
    {phase && <p role="status">{phases[run.reason || phase]?.[language]}</p>}
    {steps.length > 0 && <ol>
      {steps.map(({ tool, args }, index) => {
        const receipt = completed[index];
        const current = index === run.active || (next && index === completed.length);
        return <li key={index} aria-current={current ? 'step' : undefined}>
          <div><span>{receipt ? '✓' : index + 1}</span><strong>{tools[tool]?.[language]}</strong>
            {receipt && <small>{en ? 'Completed' : 'اكتملت'} {receipt.count ?? ''}</small>}</div>
          {Object.entries(args).map(([key, value]) => <div className="agent-field" key={key}><small>{en ? key.replaceAll('_', ' ') : fields[key]}</small>
            <bdi>{!en && key === 'kind' ? value === 'income' ? 'دخل' : 'مصروف' : value}</bdi></div>)}
          {receipt?.links?.map(({ title, url }, i) => /^https?:\/\//i.test(url) && <a key={i} href={url} target="_blank" rel="noopener noreferrer" dir="auto">{title} ↗</a>)}
          {current && phase === 'review' && <Review key={next.id} next={next} en={en} decide={decide} />}
        </li>;
      })}
    </ol>}
    {run.summary && <p dir="auto">{run.summary}</p>}
    {run.question && <p dir="auto">{run.question}</p>}
    {phase === 'check' && <button onClick={() => decide('check', run.checkId)}>{en ? 'Check status' : 'تحقق من الحالة'}</button>}
    {busy && !['confirming','cancelling','checking'].includes(phase) && <button onClick={() => active.current?.abort()}>{en ? 'Stop' : 'إيقاف'}</button>}
    {composing && voice && <>
      <RecordedVoice language={en ? 'en-US' : 'ar-SA'} onBegin={() => window.dispatchEvent(new Event('locken-mic-claim'))} onCommand={start} />
      <button type="button" onClick={() => setVoice(false)}>{en ? 'Back to typing' : 'الرجوع للكتابة'}</button>
    </>}
    {composing && !voice && <form onSubmit={event => { event.preventDefault(); void start(draft); }}>
      <textarea rows="2" dir="auto" aria-label={en ? 'Agent goal' : 'هدف الوكيل'} maxLength={2000}
        placeholder={en ? 'Describe the outcome you want…' : 'وش تبغى لوكين ينجز لك؟'} value={draft} onChange={e => setDraft(e.target.value)} />
      <div className="agent-decision">
        {!draft && <button type="button" className="agent-record" onClick={() => setVoice(true)}>{en ? 'Voice goal' : 'هدف صوتي'}</button>}
        {!draft && <button type="button" onClick={() => setDraft(en ? 'Review my open tasks and save a summary in a task called Weekly review due tomorrow' : 'راجع مهامي المفتوحة واحفظ ملخصها في مهمة بعنوان مراجعة الأسبوع بكرة')}>{en ? 'Try a weekly review' : 'جرّب مراجعة الأسبوع'}</button>}
        {draft && <button type="button" onClick={() => { setRun(blank); setDraft(''); }}>{en ? 'Clear' : 'مسح'}</button>}
        <button className="agent-primary" disabled={!draft.trim() || draft.trim().length > 2000 || (draft.trim() === run.message && completed.length > 0)}>{en ? 'Start plan' : 'ابدأ الخطة'}</button>
      </div>
    </form>}
  </section>;
}

export default function AgentMode({ children, en, draft, setDraft, locked }) {
  const { userId } = useStudio();
  const storageKey = 'locken-review:' + userId;
  const [agent, setAgent] = useState(false);
  let resumeId;
  try { resumeId = sessionStorage.getItem(storageKey); } catch { /* Storage may be unavailable. */ }
  return <>
    <div className="agent-switch" role="group" aria-label={en ? 'Mode' : 'الوضع'} data-skip-i18n="1">
      <button type="button" aria-pressed={!agent} onClick={() => setAgent(false)}>{en ? 'Chat' : 'محادثة'}</button>
      <button type="button" aria-pressed={agent} disabled={locked} onClick={() => setAgent(true)}>{en ? 'Agent' : 'الوكيل'}{resumeId && !agent ? ' •' : ''}</button>
    </div>
    {agent ? <AgentPanel key={userId} en={en} draft={draft} setDraft={setDraft} storageKey={storageKey} resumeId={resumeId} /> : children}
  </>;
}
