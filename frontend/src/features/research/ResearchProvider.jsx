import { saveFile } from '../../lib/save-file.js';
import { API_URL as API } from '../../lib/api-config';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { ResearchContext, taskFinished } from './research-context';

async function request(route, options = {}) {
  const { data } = await supabase.auth.getSession();
  const response = await fetch(`${API}/api/research${route}`, {
    ...options, signal: options.signal || AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
  });
  if (!response.ok) { const result = await response.json(); throw new Error(result.error || 'Request failed'); }
  return response;
}

export default function ResearchProvider({ userId, children }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncError, setSyncError] = useState('');
  const listRequest = useRef(null);
  const nextPoll = useRef(null);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(null);
  const [selected, setSelected] = useState(null);
  const [opening, setOpening] = useState(false);
  const [celebration, setCelebration] = useState(null);
  const [voice, setVoice] = useState('idle');
  const previous = useRef(null);
  const alive = useRef(true);
  const creatingRef = useRef(false);
  const detailRequest = useRef(0);
  // Use a single polling loop. A refresh after creating a task supersedes any older response.
  const refresh = useCallback(async function loadTasks() {
    if (!alive.current) return;
    clearTimeout(nextPoll.current);
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    let delay = 15000;
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
      const result = await (await request('', { signal })).json();
      if (controller.signal.aborted || !alive.current) return;
      const justCompleted = result.tasks.find(task => task.status === 'completed' &&
        previous.current?.has(task.id) && previous.current.get(task.id) !== 'completed');
      if (justCompleted) setCelebration(justCompleted);
      previous.current = new Map(result.tasks.map(task => [task.id, task.status]));
      delay = result.tasks.some(task => !taskFinished(task.status)) ? 4000 : 60000;
      setTasks(result.tasks);
      setSyncError('');
    } catch (err) {
      if (alive.current && !controller.signal.aborted) setSyncError(err.message);
    } finally {
      if (alive.current && !controller.signal.aborted) {
        setLoading(false);
        listRequest.current = null;
        if (!document.hidden) nextPoll.current = setTimeout(loadTasks, delay);
      }
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    const visible = () => {
      if (document.hidden) clearTimeout(nextPoll.current);
      else void refresh();
    };
    visible();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', visible);
    return () => {
      alive.current = false;
      clearTimeout(nextPoll.current);
      listRequest.current?.abort();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', visible);
    };
  }, [refresh, userId]);
  useEffect(() => {
    if (!celebration) return;
    const timer = setTimeout(() => setCelebration(null), 5000);
    return () => clearTimeout(timer);
  }, [celebration]);
  useEffect(() => {
    const listener = (event) => setVoice(event.detail);
    window.addEventListener('locken-voice-state', listener);
    return () => window.removeEventListener('locken-voice-state', listener);
  }, []);
  const openTask = useCallback(async (id) => {
    const revision = ++detailRequest.current;
    setOpening(true); setError('');
    try {
      const task = await (await request(`/${id}`)).json();
      if (alive.current && revision === detailRequest.current) setSelected(task);
    } catch (err) { if (alive.current && revision === detailRequest.current) setError(err.message); }
    finally { if (alive.current && revision === detailRequest.current) setOpening(false); }
  }, []);
  const closeTask = useCallback(() => { detailRequest.current++; setSelected(null); setOpening(false); }, []);
  // A preview can be ahead of the summary. Updating it must not trigger another detail request.
  const trackingId = selected && !taskFinished(selected.status) ? selected.id : null;
  const needsUpdate = useEffectEvent(summary =>
    summary && (selected?.status !== summary.status || selected?.updated_at !== summary.updated_at));
  useEffect(() => {
    if (!trackingId || !needsUpdate(tasks.find(task => task.id === trackingId))) return;
    const controller = new AbortController();
    const revision = detailRequest.current;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
    request(`/${trackingId}`, { signal }).then(response => response.json()).then(task => {
      if (!controller.signal.aborted && revision === detailRequest.current) setSelected(task);
    }).catch(err => {
      if (!controller.signal.aborted && revision === detailRequest.current) setSyncError(err.message);
    });
    return () => controller.abort();
  }, [tasks, trackingId]);
  const startTask = async (topic, lang) => {
    if (creatingRef.current) return null;
    creatingRef.current = true; setCreating(true); setError('');
    try {
      const result = await (await request('', { method: 'POST', body: JSON.stringify({ topic: topic.trim(), lang }) })).json();
      if (!alive.current) return result.id;
      // The server already accepted the job. A full browser store must not prompt a second POST.
      try { localStorage.setItem(`locken-research-${userId}`, result.id); } catch { /* optional hint */ }
      previous.current ||= new Map(); previous.current.set(result.id, 'queued');
      void refresh();
      await openTask(result.id);
      return result.id;
    } catch (err) { setError(err.message); return null; }
    finally { creatingRef.current = false; setCreating(false); }
  };
  const download = async (id, format) => {
    if (exporting) return;
    setExporting(`${id}:${format}`); setError('');
    try {
      let file;
      if (format === 'md') {
        const task = await (await request(`/${id}`)).json();
        file = new Blob(['\uFEFF', task.report], { type: 'text/markdown;charset=utf-8' });
      } else file = await (await request(`/${id}/export?format=${format}`, { signal: AbortSignal.timeout(90000) })).blob();
      await saveFile(file, `locken-research-${id}.${format}`);
    } catch (err) { if (alive.current) setError(err.message); }
    finally { if (alive.current) setExporting(null); }
  };
  const active = tasks.filter((task) => !taskFinished(task.status));
  const assistantState = voice !== 'idle' ? voice : active.length || creating ? 'thinking' : celebration ? 'celebrating' : tasks[0]?.status === 'failed' ? 'attention' : 'ready';
  return <ResearchContext.Provider value={{ tasks, active, loading, error: error || syncError, creating, exporting, selected, opening, celebration, assistantState, refresh: () => { setError(''); return refresh(); }, startTask, openTask, closeTask, download, dismissCelebration: () => setCelebration(null) }}>{children}</ResearchContext.Provider>;
}
