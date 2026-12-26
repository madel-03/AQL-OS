import RegionalInput from '../../components/RegionalInput';
import { localDate } from '../../lib/regional';
import { API_URL as API } from '../../lib/api-config';
import { useProductivity } from './productivity-context';
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../lib/lang';
import CalendarSpace from '../calendar/CalendarSpace';
import '../../styles/device.css';
const blank = () => ({ id: crypto.randomUUID(), title: '', notes: '', due_date: '' });
export default function TasksSpace() {
  const productivity = useProductivity();
  const { lang } = useLang(); const en = lang === 'en';
  const [tasks, setTasks] = useState([]); const [form, setForm] = useState(blank); const [editing, setEditing] = useState(false); const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [schedule, setSchedule] = useState(null);
  const call = useCallback(async (path = '', method = 'GET', body) => {
    const { data } = await supabase.auth.getSession(); if (!data.session) throw new Error('سجّل الدخول مجددًا / Please sign in again.');
    const response = await fetch(`${API}/api/tasks${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30000) });
    const value = await response.json(); if (!response.ok) throw new Error(value.error || 'Task request failed'); return value;
  }, []);
  const load = useCallback(async () => { const data = await call(); setTasks(data.tasks); }, [call]);
  useEffect(() => { let active = true; call().then(data => { if (active) setTasks(data.tasks); }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [call]);
  useEffect(() => {
    if (!productivity?.taskTarget || loading) return;
    const id = productivity.taskTarget;
    const timer = setTimeout(() => { setFilter('all'); requestAnimationFrame(() => { const row = document.getElementById(`personal-task-${id}`); row?.scrollIntoView({ block: 'center' }); row?.focus(); productivity.setTaskTarget(null); }); }, 0);
    return () => clearTimeout(timer);
  }, [productivity, loading]);
  const perform = async action => { setBusy(true); setError(''); try { await action(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const save = e => { e.preventDefault(); perform(async () => {
    const value = await call(editing ? `/${form.id}` : '', editing ? 'PATCH' : 'POST', { id: form.id, title: form.title, notes: form.notes, due_date: form.due_date || null });
    window.dispatchEvent(new Event('locken-data-changed')); setTasks(previous => [value.task, ...previous.filter(task => task.id !== value.task.id)]); setForm(blank()); setEditing(false);
  }); };
  const date = new Date(); const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const overdue = task => !task.completed && task.due_date && task.due_date < today;
  const filtered = tasks.filter(task => filter === 'all' || (filter === 'done' ? task.completed : filter === 'late' ? overdue(task) : !task.completed)).sort((a, b) => Number(a.completed) - Number(b.completed) || (a.due_date || '9999').localeCompare(b.due_date || '9999'));
  if (schedule) return <div><button className="studio-text-button" onClick={() => setSchedule(null)}>{en ? '← Back to tasks' : 'العودة للمهام ←'}</button><CalendarSpace key={schedule.id} initialTask={schedule} /></div>;
  return <section className="device-space tasks-space"><div className="section-heading"><div><span className="section-kicker">{en ? 'PERSONAL TASKS' : 'خطوة بخطوة'}</span><h3>{en ? 'What needs doing?' : 'وش عندك تنجزه؟'}</h3></div><span>{tasks.filter(task => !task.completed).length} {en ? 'remaining' : 'باقية'}</span></div><p className="studio-muted">{en ? 'Saved to your account. Due dates trigger an in-app reminder on the day while Locken is open, unless disabled in Reminders.' : 'محفوظة بحسابك. عند تحديد تاريخ، يظهر تذكير يوم الاستحقاق أثناء فتح لوكين ما لم تعطّله من التنبيهات.'}</p>
    {error && <p className="studio-warning" role="alert">{error}<button className="studio-text-button" disabled={busy} onClick={() => perform(load)}>{en ? 'Retry' : 'إعادة المحاولة'}</button></p>}
    <div className="device-grid"><section><div className="studio-actions task-filters">{[['pending', en ? 'Pending' : 'المتبقية'], ['late', en ? 'Overdue' : 'المتأخرة'], ['done', en ? 'Completed' : 'المنجزة'], ['all', en ? 'All' : 'الكل']].map(([key, title]) => <button key={key} className="studio-text-button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{title}</button>)}</div>{loading && <p role="status">{en ? 'Loading…' : 'أحمّل المهام…'}</p>}{!loading && !filtered.length && <p className="studio-muted">{en ? 'No tasks in this view.' : 'ما فيه مهام في هذا العرض.'}</p>}<ul className="calendar-events">{filtered.map(task => <li key={task.id} id={`personal-task-${task.id}`} tabIndex={-1} className={`personal-task ${task.completed ? 'is-complete' : ''}`}><label className="task-check"><input type="checkbox" checked={task.completed} disabled={busy} aria-label={`${en ? 'Complete' : 'إنجاز'} ${task.title}`} onChange={() => perform(async () => { const value = await call(`/${task.id}`, 'PATCH', { completed: !task.completed }); window.dispatchEvent(new Event('locken-data-changed')); setTasks(previous => previous.map(item => item.id === task.id ? value.task : item)); })} /><strong dir="auto">{task.title}</strong></label>{task.due_date && <p className={overdue(task) ? 'task-overdue' : ''}>{overdue(task) ? (en ? 'Overdue · ' : 'متأخرة · ') : ''}{localDate(`${task.due_date}T00:00:00`, en)}</p>}{task.notes && <p dir="auto">{task.notes}</p>}<div className="studio-actions"><button className="studio-text-button" disabled={busy} onClick={() => { setForm({ ...task, due_date: task.due_date || '' }); setEditing(true); }}>{en ? 'Edit' : 'تعديل'}</button>{!task.completed && <button className="studio-text-button" disabled={busy} onClick={() => setSchedule(task)}>{en ? 'Make time in Google Calendar' : 'خصّص لها وقتًا في تقويم Google'}</button>}</div></li>)}</ul>{tasks.length >= 500 && <p className="studio-muted">{en ? 'Showing the latest 500 tasks.' : 'تُعرض آخر ٥٠٠ مهمة.'}</p>}</section>
    <section><h4>{editing ? (en ? 'Edit task' : 'تعديل المهمة') : (en ? 'New task' : 'مهمة جديدة')}</h4><form className="studio-form" onSubmit={save}><label>{en ? 'Title' : 'العنوان'}<input name="task-title" required maxLength={200} value={form.title} onChange={e => setForm({ ...form, ...(editing ? {} : { id: crypto.randomUUID() }), title: e.target.value })} /></label><label>{en ? 'Due date (optional)' : 'تاريخ الاستحقاق (اختياري)'}<RegionalInput en={en} name="task-due" type="date" value={form.due_date} onChange={e => setForm({ ...form, ...(editing ? {} : { id: crypto.randomUUID() }), due_date: e.target.value })} /></label><label>{en ? 'Notes' : 'ملاحظات'}<textarea name="task-notes" maxLength={4000} value={form.notes} onChange={e => setForm({ ...form, ...(editing ? {} : { id: crypto.randomUUID() }), notes: e.target.value })} /></label><div className="studio-actions"><button className="studio-primary" disabled={busy || loading}>{en ? 'Save task' : 'احفظ المهمة'}</button>{editing && <button type="button" className="studio-text-button" disabled={busy} onClick={() => { setForm(blank()); setEditing(false); }}>{en ? 'Cancel' : 'إلغاء'}</button>}</div></form></section></div>
  </section>;
}
