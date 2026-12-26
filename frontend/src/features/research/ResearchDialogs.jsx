import { useEffect, useRef } from 'react';
import { useLang } from '../../lib/lang';
import { arabicResearchErrors, stageLabels, useResearch } from './research-context';
import AssistantCompanion from '../../components/AssistantCompanion';
import { ReportContent } from './ReportContent';

export function TaskPreview({ onContinue }) {
  const { lang } = useLang(); const en = lang === 'en';
  const { selected, closeTask, download, exporting, startTask, active, creating, error } = useResearch();
  const dialog = useRef(null); const selectedId = selected?.id;
  useEffect(() => {
    if (selectedId && !dialog.current.open) dialog.current.showModal();
    if (!selectedId && dialog.current.open) dialog.current.close();
  }, [selectedId]);
  const labels = stageLabels(en);
  return <dialog ref={dialog} className="task-preview" onCancel={closeTask} onClose={closeTask} aria-labelledby="preview-title" data-skip-i18n="1">
    {selected && <>
      <header className="preview-heading"><div><span className={`status-pill ${selected.status === 'completed' ? 'status-ready' : ''}`}>{labels[selected.status]}</span><h2 id="preview-title">{selected.topic}</h2></div><button className="icon-button" onClick={closeTask} aria-label={en ? 'Close preview' : 'إغلاق المعاينة'}>×</button></header>
      {error && <p className="workspace-error" role="alert">{error}</p>}
      {selected.status === 'completed' ? <>
        <div className="preview-actions">{['pdf', 'docx', 'md'].map((format) => <button key={format} className={format === 'pdf' ? 'primary-action' : 'secondary-action'} disabled={!!exporting} onClick={() => download(selected.id, format)}>{exporting === `${selected.id}:${format}` ? (en ? 'Preparing…' : 'أجهّز الملف…') : `${format === 'docx' ? 'Word' : format === 'md' ? 'Markdown' : 'PDF'} ↓`}</button>)}<button className="continue-action" onClick={() => { const draft = `${en ? 'Continue working on this report. Help me turn its findings into practical next steps.' : 'أكمل العمل على هذا التقرير وساعدني أحوّل نتائجه إلى خطوات عملية.'}\n\n${selected.report.slice(0, 8000)}`; closeTask(); onContinue(draft); }}>{en ? 'Continue with Locken ↗' : 'كمّل مع لوكين ↗'}</button></div>
        <div dir={selected.lang === 'en' ? 'ltr' : 'rtl'}><ReportContent report={selected.report} sources={selected.sources} /></div>
      </> : <div className="preview-progress">
        <AssistantCompanion />
        <h3>{labels[selected.status]}</h3>
        {selected.status === 'failed' ? <><p>{en ? selected.error : arabicResearchErrors[selected.error_code] || 'لم تكتمل هذه المهمة. راجع الموضوع وحاول من جديد.'}</p><button className="primary-action" disabled={creating || !!active.length} onClick={() => startTask(selected.topic, selected.lang)}>{en ? 'Try this topic again' : 'أعد المحاولة بنفس الموضوع'} ↻</button></> : <p>{en ? 'You can leave this page. Locken will keep working while the server is running.' : 'تقدر تكمل شغلك هنا. لوكين يتابع المهمة ما دام الخادم يعمل.'}</p>}
        {!!selected.sources?.length && <ul className="source-list">{selected.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noopener noreferrer">{source.title} ↗</a></li>)}</ul>}
        {!!selected.queries?.length && <details><summary>{en ? 'Search queries' : 'عبارات البحث'}</summary><ul>{selected.queries.map((query, i) => <li key={i}>{query}</li>)}</ul></details>}
      </div>}
    </>}
  </dialog>;
}

export function CompletionNotice() {
  const { lang } = useLang(); const en = lang === 'en';
  const { celebration, dismissCelebration, openTask } = useResearch();
  if (!celebration) return null;
  return <div className="completion-notice" role="status" data-skip-i18n="1"><span className="completion-check">✓</span><div><strong>{en ? 'Your next step is ready.' : 'جاهزة، وباقي خطوتك.'}</strong><button onClick={() => { openTask(celebration.id); dismissCelebration(); }}>{celebration.topic} ↗</button></div><button className="icon-button" onClick={dismissCelebration} aria-label={en ? 'Dismiss notification' : 'إغلاق الإشعار'}>×</button></div>;
}
