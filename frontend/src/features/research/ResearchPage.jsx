import { useState } from 'react';
import LectureStudio from '../lectures/LectureStudio';
import { useLang } from '../../lib/lang';
import { stageLabels, taskFinished, taskStages, useResearch } from './research-context';

function TaskCard({ task, en }) {
  const { openTask, opening } = useResearch();
  const labels = stageLabels(en);
  const status = task.status === 'completed' ? 'done' : task.status === 'failed' ? 'attention' : 'working';
  const index = taskStages.indexOf(task.status);
  return <article className={`work-card tone-${status}`} data-skip-i18n="1">
    <div className="work-card-top"><span className="file-glyph" aria-hidden="true">{status === 'done' ? '▤' : status === 'attention' ? '↻' : '✧'}</span><span className="status-pill"><i />{labels[task.status]}</span></div>
    <h3 dir="auto">{task.topic}</h3>
    <p>{task.status === 'completed' ? (en ? 'Research report · PDF / Word' : 'تقرير بحث · PDF / Word') : task.status === 'failed' ? (en ? 'Review the details and try again.' : 'راجع التفاصيل ونكمّل من جديد.') : (en ? `${task.sources?.length || 0} sources read so far` : `${task.sources?.length || 0} مصادر مقروءة حتى الآن`)}</p>
    {!taskFinished(task.status) && <ol className="task-step-track" aria-label={en ? 'Execution stages' : 'مراحل التنفيذ'}>{taskStages.slice(1, -1).map((stage, position) => <li key={stage} className={position + 1 <= index ? 'step-reached' : ''} aria-current={stage === task.status ? 'step' : undefined} title={labels[stage]}><span className="sr-only">{labels[stage]}</span></li>)}</ol>}
    <div className="work-card-footer"><time dateTime={task.created_at}>{new Intl.DateTimeFormat(en ? 'en' : 'ar', { month: 'short', day: 'numeric' }).format(new Date(task.created_at))}</time><button type="button" disabled={opening} onClick={() => openTask(task.id)}>{en ? (status === 'done' ? 'Open report' : 'View task') : (status === 'done' ? 'افتح التقرير' : 'شوف المهمة')} <span aria-hidden="true">↗</span></button></div>
  </article>;
}

export default function ResearchPage({ onCompose }) {
  const { lang } = useLang(); const en = lang === 'en';
  const { tasks, active, loading, error, creating, startTask, refresh } = useResearch();
  const [draft, setDraft] = useState(''); const [mode, setMode] = useState('research');
  const [filter, setFilter] = useState('all'); const [search, setSearch] = useState('');
  const completed = tasks.filter((task) => task.status === 'completed');
  const attention = tasks.filter((task) => task.status === 'failed');
  const library = tasks.filter((task) => taskFinished(task.status) && (filter === 'all' || (filter === 'ready' ? task.status === 'completed' : task.status === 'failed')) && task.topic.toLowerCase().includes(search.toLowerCase()));
  const submit = async (event) => {
    event.preventDefault(); if (draft.trim().length < 3) return;
    if (mode === 'plan') { onCompose(`${en ? 'Help me build an actionable plan for this goal. Ask about missing constraints before making assumptions:' : 'ساعدني أبني خطة عملية لهذا الهدف، واسألني عن القيود الناقصة قبل الافتراض:'}\n${draft.trim()}`); return; }
    const id = await startTask(draft, lang); if (id) setDraft(current => current === draft ? '' : current);
  };
  const quickModes = en ? [['research', '⌕', 'Research'], ['plan', '↗', 'Plan a goal'], ['file', '▤', 'Create a report']] : [['research', '⌕', 'ابحث'], ['plan', '↗', 'خطّط'], ['file', '▤', 'أنشئ تقريرًا']];
  return <main className="work-hub hub-compact" data-skip-i18n="1">
    <section className="research-launchpad">
      <div className="hero-copy">
        <div className="home-tools-heading"><h1>{en ? 'Start a research brief' : 'ابدأ بحثًا جديدًا'}</h1><LectureStudio /></div>
        <form className="task-launcher" onSubmit={submit}><label htmlFor="chat-task-prompt" className="sr-only">{en ? 'What would you like to accomplish?' : 'ماذا تريد إنجازه؟'}</label><textarea id="chat-task-prompt" maxLength={500} minLength={3} required value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={mode === 'plan' ? (en ? 'A goal you want to turn into a real plan…' : 'هدف تبغى تحوّله لخطة واضحة…') : mode === 'file' ? (en ? 'What should your PDF or Word report cover?' : 'وش موضوع تقرير PDF أو Word اللي تحتاجه؟') : (en ? 'A question to research, a comparison to explore…' : 'سؤال نبحثه، أو خيارات محتار بينها…')} /><div className="launcher-bottom"><span>{mode === 'plan' ? (en ? 'We’ll plan together in chat' : 'نرتّب الخطة سوا في المحادثة') : (en ? 'Web research → cited PDF & Word' : 'بحث ومصادر ← تقرير PDF وWord')}</span><button className="launch-button" disabled={creating || (mode !== 'plan' && !!active.length) || draft.trim().length < 3}>{creating ? (en ? 'Starting…' : 'أبدأ…') : (en ? 'Let’s do it' : 'يلا نبدأ')} <span aria-hidden="true">↗</span></button></div></form>
        <div className="quick-modes" role="group" aria-label={en ? 'Task type' : 'نوع المهمة'}>{quickModes.map(([id, icon, label]) => <button key={id} aria-pressed={mode === id} className={mode === id ? 'mode-active' : ''} onClick={() => setMode(id)}><span aria-hidden="true">{icon}</span>{label}</button>)}</div>
        {!!active.length && <p className="launcher-hint">{en ? 'Locken is already researching. You can view progress below or plan something in chat.' : 'لوكين يبحث الآن. تابع التقدم تحت، أو خطّط لشيء ثاني في المحادثة.'}</p>}
      </div>
    </section>
    {error && <div className="workspace-error" role="alert"><span>{error}</span><button onClick={refresh}>{en ? 'Retry' : 'حاول مجددًا'} ↻</button></div>}
    <section className="workspace-section" aria-labelledby="chat-progress-title"><div className="section-heading"><div><span className="section-kicker">{en ? 'IN MOTION' : 'في الطريق'}</span><h2 id="chat-progress-title">{en ? 'Locken is on it' : 'لوكين ماسكها'} <span className="count-badge">{active.length}</span></h2></div><span className="quiet-text">{en ? 'Real progress, as it happens' : 'خطوة بخطوة، قدّامك'}</span></div>
      {loading ? <div className="workspace-empty" role="status">{en ? 'Loading your workspace…' : 'أجهّز مساحة إنجازك…'}</div> : active.length ? <div className="work-grid">{active.map((task) => <TaskCard key={task.id} task={task} en={en} />)}</div> : <div className="workspace-empty"><span aria-hidden="true">✧</span><div><strong>{en ? 'Room for your next idea.' : 'المساحة جاهزة لفكرتك.'}</strong><p>{en ? 'Start a research task above. Its progress will appear here.' : 'ابدأ بحثك من فوق، ومراحل تنفيذه بتظهر هنا.'}</p></div></div>}
    </section>
    <section className="workspace-section" aria-labelledby="chat-library-title"><div className="section-heading"><div><span className="section-kicker">{en ? 'MADE WITH Locken' : 'طلعنا فيها سوا'}</span><h2 id="chat-library-title">{en ? 'Your library' : 'مكتبة إنجازاتك'}</h2></div><span className="library-total">{completed.length} {en ? 'ready' : 'جاهزة'} <span>·</span> {attention.length} {en ? 'to revisit' : 'تحتاج متابعة'}</span></div>
      <div className="library-controls"><div className="library-filters" role="group" aria-label={en ? 'Filter library' : 'تصفية المكتبة'}>{(en ? [['all', 'All'], ['ready', 'Ready'], ['attention', 'To revisit']] : [['all', 'الكل'], ['ready', 'جاهزة'], ['attention', 'نرجع لها']]).map(([id, text]) => <button key={id} aria-pressed={filter === id} className={filter === id ? 'filter-active' : ''} onClick={() => setFilter(id)}>{text}</button>)}</div><input className="library-search" type="search" aria-label={en ? 'Search your library' : 'ابحث في المكتبة'} placeholder={en ? 'Find something you made…' : 'دور على شيء أنجزته…'} value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {!!library.length && <div className="work-grid">{library.map((task) => <TaskCard key={task.id} task={task} en={en} />)}</div>}
      {!loading && !library.length && <div className="workspace-empty"><span aria-hidden="true">▤</span><div><strong>{tasks.some((task) => taskFinished(task.status)) ? (en ? 'Nothing matches this view.' : 'ما فيه نتائج تطابق بحثك.') : (en ? 'Good things will live here.' : 'هنا مكان الأشياء اللي بننجزها.')}</strong><p>{en ? 'Your finished reports stay here, ready to read, download or continue.' : 'تقاريرك تبقى هنا: تقرأها، تنزّلها أو تكمّل عليها مع لوكين.'}</p></div></div>}
    </section>

  </main>;
}
