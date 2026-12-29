import { saveFile } from '../../lib/save-file.js';
import { ProcessingBadge } from '../../components/Privacy';
import { API_URL as API } from '../../lib/api-config';
import { useStudio } from '../studio/studio-context';
import { lectureCache } from './lecture-cache';
import StudyDiscussion from './StudyDiscussion';
import { downloadLecturePdf } from './lecture-pdf';
import { studyMap } from './lecture-study';
import LectureReading from './LectureReading';
import { printLecture } from './lecture-print';
import LectureNotebook from './LectureNotebook';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../lib/lang';
const ACCEPT = '.pdf,.pptx,.mp3,.m4a,.wav,.ogg,.mp4,.webm';
export default function LectureStudio() {
  const { userId } = useStudio();
  return <AccountLectures key={userId} owner={userId} />;
}
function AccountLectures({ owner }) {
  const [saved, setSaved] = useState([]);
  const [active, setActive] = useState(null);
  const [cacheError, setCacheError] = useState('');
  const [saveStatus, setSaveStatus] = useState('idle');
  const cacheRevision = useRef(0);
  const saveResult = async row => {
    const revision = ++cacheRevision.current;
    setSaveStatus('saving');
    try {
      const rows = await lectureCache(owner, 'save', row);
      if (revision !== cacheRevision.current) return;
      setSaved(rows);
      setCacheError('');
      setSaveStatus('saved');
    } catch {
      if (revision === cacheRevision.current) setSaveStatus('failed');
    }
  };
  const canReplace = () => saveStatus !== 'failed' || window.confirm(en
    ? 'These notes have not been saved. Discard them?'
    : 'المذكرة ما انحفظت. تتخلى عنها؟');
  const upload = useRef(null);
  useEffect(() => {
    if (saveStatus !== 'failed' && saveStatus !== 'saving') return;
    const warn = event => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveStatus]);
  const showLibrary = async () => {
    dialog.current.showModal();
    if (saveStatus === 'saving' || deleting) return;
    const revision = ++cacheRevision.current;
    try {
      const rows = await lectureCache(owner, 'list');
      if (revision !== cacheRevision.current) return;
      setSaved(rows);
      setCacheError('');
      window.dispatchEvent(new Event('locken-library-change'));
      if (active && saveStatus === 'saved' && !rows.some(row => row.id === active.id)) restore(null);
    } catch { if (revision === cacheRevision.current) setCacheError('read'); }
  };
  const restore = row => {
    if (!canReplace()) return;
    setSaveStatus(row ? 'saved' : 'idle');
    cancel();
    upload.current.value = '';
    setRetry(null); setFile(null); setActive(row); setResult(row?.result || null);
    setConsent(false); setExtracted(row?.result?.sources || []); setError(''); setTab('summary');
  };
  const remove = async row => {
    if (!window.confirm(en ? 'Remove these saved notes?' : 'حذف هذه المحاضرة المحفوظة؟')) return;
    const revision = ++cacheRevision.current;
    setDeleting(true);
    try {
      const rows = await lectureCache(owner, 'remove', row.id);
      if (revision !== cacheRevision.current) return;
      setSaved(rows);
      setCacheError('');
      if (active?.id === row.id) restore(null);
    } catch { setCacheError('remove'); }
    finally { setDeleting(false); }
  };
  const { lang } = useLang(); const en = lang === 'en'; const dialog = useRef(null); const controller = useRef(null);
  const [file, setFile] = useState(null); const [phase, setPhase] = useState(''); const [error, setError] = useState(''); const [result, setResult] = useState(null); const [consent, setConsent] = useState(false); const [tab, setTab] = useState('summary');
  const [extracted, setExtracted] = useState([]);
  const [retry, setRetry] = useState(null);
  const [format, setFormat] = useState('pdf'); const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const busy = !!phase || exporting || deleting || saveStatus === 'saving'; const cancel = () => { controller.current?.abort(); controller.current = null; setPhase(''); setExporting(false); };
  useEffect(() => () => controller.current?.abort(), []);
  const analyze = async () => {
    if (!file || !consent || busy) return;
    if (file.size > 12 * 1024 * 1024 || !/\.(pdf|pptx|mp3|m4a|wav|ogg|mp4|webm)$/i.test(file.name)) { setError(en ? 'Choose a supported file up to 12MB.' : 'اختر ملفًا مدعومًا بحجم حتى 12MB.'); return; }
    const run = new AbortController(); controller.current = run; setActive(null); setSaveStatus('idle'); setPhase('uploading'); setTab('summary'); setRetry(null); setError(''); setResult(null); setExtracted([]);
    try {
      const { data } = await supabase.auth.getSession(); if (run.signal.aborted) return;
      if (!data.session || data.session.user.id !== owner) throw new Error(en ? 'Sign in again.' : 'سجّل الدخول مجددًا.');
      const response = await fetch(`${API}/api/lectures/analyze?language=${en ? 'en' : 'ar'}`, { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/octet-stream', 'X-Lecture-Name': encodeURIComponent(file.name) }, body: file, signal: run.signal });
      if (!response.ok) { const value = await response.json().catch(() => ({})); throw new Error(value.error || (en ? 'Upload failed.' : 'تعذّر رفع الملف.')); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let pending = '', completed = false;
      const receive = line => {
        if (run.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        if (!line.trim()) return;
        const value = JSON.parse(line);
        if (value.error) throw new Error(value.error);
        if (value.phase) { setPhase(value.phase); setRetry(null); }
        if (value.retry) setRetry(value.retry);
        if (Array.isArray(value.sources)) setExtracted(value.sources);
        if (value.draft && !completed) setResult({ ...value.draft, isDraft: true });
        if (value.result && !completed) {
          setRetry(null);
          completed = true;
          const row = { id: crypto.randomUUID(), name: file.name, time: Date.now(), result: value.result };
          setActive(row);
          setResult(row.result);
          // The analysis is complete. A storage retry must never upload this file again.
          setFile(null);
          setConsent(false);
          if (upload.current) upload.current.value = '';
          void saveResult(row);
        }
      };
      while (true) { const { value, done } = await reader.read(); pending += decoder.decode(value, { stream: !done }); const lines = pending.split('\n'); pending = lines.pop(); for (const line of lines) receive(line); if (done) break; }
      if (pending.trim()) receive(pending); if (!completed) throw new Error(en ? 'Analysis ended without a result. Try a shorter file.' : 'انتهى الاتصال دون نتيجة. جرّب جزءًا أصغر.');
    } catch (failure) { if (!run.signal.aborted) setError(failure.message); }
    finally { if (controller.current === run) { controller.current = null; setPhase(''); } }
  };
  const saveFromBrowser = () => {
    if (!result) return;
    const opened = printLecture(result, (file?.name || active?.name) || (en ? 'Lecture notes' : 'مذكرة المحاضرة'), en);
    setError(opened ? '' : (en ? 'Allow pop-ups for this site and try again.' : 'اسمح بفتح النوافذ لهذا الموقع ثم جرّب مجددًا.'));
  };
  const download = async () => {
    if (!result || busy) return;
    const run = new AbortController(); controller.current = run; setExporting(true); setError('');
    try {
      if (format === 'pdf') {
        await downloadLecturePdf(result, ((file?.name || active?.name) || 'locken-lecture').replace(/\.[^.]+$/, ''), en);
        return;
      }
      const { data } = await supabase.auth.getSession(); if (run.signal.aborted) return;
      if (!data.session) throw new Error(en ? 'Sign in again.' : 'سجّل الدخول مجددًا.');
      const response = await fetch(`${API}/api/lectures/export`, { method: 'POST', headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ result, title: ((file?.name || active?.name) || 'Lecture').slice(0, 200), lang: en ? 'en' : 'ar', format }), signal: run.signal });
      if (!response.ok) { const value = await response.json().catch(() => ({})); throw new Error(value.error || (en ? 'Download failed.' : 'تعذّر التنزيل.')); }
      const blob = await response.blob(); if (run.signal.aborted) return;
      await saveFile(blob, `locken-lecture.${format}`);
    } catch (failure) { if (!run.signal.aborted) setError(format === 'pdf' ? (en ? 'PDF download failed. Use Save PDF from browser below.' : 'تعذّر تنزيل PDF. استخدم زر «احفظ PDF من المتصفح» أدناه.') : failure.message); }
    finally { if (controller.current === run) { controller.current = null; setExporting(false); } }
  };
  const phases = en ? { uploading: 'Uploading…', extracting: 'Reading source…', explaining: 'Explaining and summarizing…', reviewing: 'Reviewing against extracted source…' } : { uploading: 'أرفع المحاضرة…', extracting: 'قراءة المحتوى…', explaining: 'الشرح والتلخيص والأسئلة…', reviewing: 'مراجعة مقابل النص المستخرج…' };
  const tabs = en ? { summary: 'Summary', explanation: 'Explanation', questions: 'Practice & answers', reviewNotes: 'Review notes', sources: 'Extracted source' } : { summary: 'الملخص', explanation: 'الشرح', questions: 'أسئلة وإجابات', reviewNotes: 'ملاحظات المراجع', sources: 'النص المستخرج' };
  const concepts = result ? studyMap(result, en) : [];
  return <><button className="services-trigger lecture-trigger" data-skip-i18n="1" onClick={showLibrary} aria-label={en ? 'Lecture studio' : 'مساحة المحاضرات'}>▤ <span>{en ? 'Lectures' : 'المحاضرات'}</span></button><dialog ref={dialog} className="services-dialog lecture-dialog" data-skip-i18n="1" aria-labelledby="lecture-title" onClose={cancel}><header><h2 id="lecture-title">{en ? 'Understand your lecture' : 'افهم محاضرتك'}</h2><button className="studio-text-button" aria-label={en ? 'Close' : 'إغلاق'} onClick={() => dialog.current.close()}>×</button></header><div className="saved-lectures">
    <strong>{en ? 'Lecture library · This browser only' : 'مكتبة المحاضرات · هذا المتصفح فقط'}</strong>
    {cacheError === 'read' && <p role="alert">{en ? 'Could not load the library. Reopen it to try again.' : 'تعذّر فتح المكتبة. افتحها مجددًا للمحاولة.'}</p>}
    {cacheError === 'remove' && <p role="alert">{en ? 'Could not remove the notes.' : 'تعذّر حذف المذكرة.'}</p>}
    {saveStatus === 'saving' && <p role="status">{en ? 'Saving on this device…' : 'جارٍ الحفظ على جهازك…'}</p>}
    {saveStatus === 'failed' && active && <div className="lecture-save-warning" role="alert">
      <p>{en ? 'Notes are ready but not saved. Retry or download a copy before leaving.' : 'المذكرة جاهزة لكن ما انحفظت. أعد الحفظ أو نزّل نسخة قبل المغادرة.'}</p>
      <button type="button" className="studio-text-button" disabled={busy} onClick={() => saveResult(active)}>
        {en ? 'Retry local save' : 'أعد الحفظ على الجهاز'}
      </button>
    </div>}
    {saved.map(row => <div className="studio-actions" key={row.id}>
      <button type="button" className="studio-text-button" disabled={busy} onClick={() => restore(row)} aria-pressed={row.id===active?.id}>{row.name} · {new Date(row.time).toLocaleString(en ? 'en-GB' : 'ar-SA-u-ca-gregory')}</button>
      <button className="studio-text-button" disabled={busy} onClick={() => remove(row)}>{en ? 'Remove' : 'حذف'}</button>
    </div>)}
    {saveStatus === 'saved' && active && saved.some(row => row.id===active.id) && <small role="status">{en ? 'Saved locally' : 'تم الحفظ محلياً'}</small>}
  </div><p>{en ? 'One lecture, two AI models: source reading, explanation, then review.' : 'محاضرة واحدة، ونموذجان: قراءة المحتوى، ثم الشرح والتلخيص، ثم المراجعة.'}</p><label>{en ? 'Lecture file' : 'ملف المحاضرة'}<input className="music-search-input" ref={upload} type="file" accept={ACCEPT} disabled={busy} onChange={event => { if (!event.target.files?.length) return; if (!canReplace()) { event.target.value = ''; return; } setActive(null); setSaveStatus('idle'); setFile(event.target.files[0]); setRetry(null); setResult(null); setExtracted([]); setError(''); setConsent(false); }} /></label><small>{en ? 'PDF, PPTX, MP3, M4A, WAV, OGG, MP4, WebM · up to 12MB. Split larger recordings. PPTX reads slide text only; export to PDF for diagrams. References may be approximate.' : 'PDF، PPTX، MP3، M4A، WAV، OGG، MP4، WebM · حتى 12MB. قسّم التسجيلات الأكبر. PPTX للنص فقط؛ صدّره PDF للرسومات. بعض المراجع قد تكون تقريبية.'}</small><label className="lecture-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />{en ? 'Allow cloud analysis of this lecture and its extracted text.' : 'أوافق على التحليل السحابي للمحاضرة ونصها المستخرج.'}</label><ProcessingBadge en={en} /><details className="privacy-details"><summary>{en ? 'Privacy details' : 'تفاصيل الخصوصية'}</summary>{en ? 'Gemini reads the file (slide text only for PPTX). Groq processes the extracted content. Completed notes, including source excerpts, are saved on this browser.' : 'يقرأ Gemini الملف (نص الشرائح فقط في PPTX)، ويعالج Groq المحتوى المستخرج. تحفظ النتائج ومقتطفات المصدر في هذا المتصفح.'}{Array.isArray(result?.models) && <ul>{result.models.map(model => <li key={model} dir="auto">{model}</li>)}</ul>}</details><button className="services-primary" disabled={!file || !consent || busy} onClick={analyze}>{en ? 'Explain & summarize' : 'اشرح ولخّص المحاضرة'}</button>{!!phase && <div role="status"><p>{phases[phase] || phase}</p>{retry && <p>{en ? `Service is busy. Attempt ${retry.attempt}` : `الخدمة مشغولة، أحاول مجددًا · المحاولة ${retry.attempt}`}</p>}<button className="studio-text-button" onClick={cancel}>{en ? 'Cancel' : 'إلغاء'}</button><small>{en ? 'Analysis can take several minutes.' : 'قد يستغرق التحليل عدة دقائق.'}</small></div>}{error && <p role="alert" className="studio-warning">{error}</p>}<LectureNotebook key={active?.id || file?.name} en={en} result={result || { sources: extracted }} title={(file?.name || active?.name)} />{!result && extracted.length > 0 && <section><details><summary>{en ? 'Read extracted notes' : 'اقرأ النص المستخرج'}</summary><div className="lecture-output">{extracted.map((unit, i) => <article key={i}><strong>{unit.ref}</strong><LectureReading text={unit.text} /></article>)}</div></details></section>}{result && !busy && <StudyDiscussion key={active?.id || file?.name} source={[result.summary, result.explanation, ...(result.sources || []).map(unit => unit.ref + " " + unit.text)].join("\n")} en={en} />}{result && <section>{(result.warnings || []).map((x, i) => <p className="studio-warning" key={i}>{x}</p>)}<div className="lecture-download"><label>{en ? 'Download format' : 'صيغة التنزيل'}<select aria-label={en ? 'Download format' : 'صيغة التنزيل'} value={format} disabled={busy} onChange={event => setFormat(event.target.value)}><option value="pdf">PDF</option><option value="docx">Word (.docx)</option><option value="md">Markdown (.md)</option></select></label><button className="services-primary" disabled={busy} onClick={download}>{exporting ? (en ? 'Preparing file…' : 'أجهّز الملف…') : (en ? `Download ${format === 'docx' ? 'Word' : format.toUpperCase()}` : `نزّل ${format === 'docx' ? 'Word' : format.toUpperCase()}`)}</button><button type="button" className="studio-text-button" onClick={saveFromBrowser}>{en ? 'Save PDF from browser' : 'احفظ PDF من المتصفح'}</button>{exporting && <span role="status">{en ? 'Exporting your study notes…' : 'أصدّر مذكرة المحاضرة…'}</span>}</div><div className="lecture-tabs" role="tablist" aria-label={en ? 'Lecture results' : 'نتائج المحاضرة'}>{Object.entries(tabs).map(([id, title]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{title}</button>)}</div><div className="lecture-output" role="tabpanel" dir="auto">{tab === 'summary' && concepts.length > 1 && <div className="lecture-map"><h3>{en ? 'Concept map' : 'خريطة المفاهيم'}</h3><ol>{concepts.map((label, index) => <li key={index}>{label}</li>)}</ol></div>}{tab === 'sources' ? (result.sources || []).map((unit, i) => <article key={i}><strong>{unit.ref}</strong><LectureReading text={unit.text} /></article>) : <LectureReading text={result[tab]} />}</div><small>{en ? 'AI can make mistakes. Verify formulas and references against your original lecture. Download a copy to use your notes on other devices.' : 'قد تخطئ النماذج. راجع المعادلات والمراجع مع المحاضرة الأصلية. نزّل نسخة لقراءة المذكرة على أجهزتك الأخرى.'}</small></section>}</dialog></>;
}
