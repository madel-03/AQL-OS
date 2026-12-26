import { currencyFor } from '../../lib/regional';
import { readLifeData } from './life-data';
import { usePageLoad } from '../../lib/use-page-load';
import { useState, useCallback } from 'react';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { labelStyle, fieldStyle } from '../../lib/form-styles';
import { useLang } from '../../lib/lang';
import { Gauge } from '../balance/Charts';

export default function LifeOSPage() {
  const { lang, hs } = useLang();
  const money = new Intl.NumberFormat(lang === 'ar' ? 'ar-SA' : 'en-GB', { style:'currency', currency:currencyFor(Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.language), maximumFractionDigits: 3, minimumFractionDigits: 0 }).format;
  const [tab, setTab] = useState('overview');
  const [snapshot, setSnapshot] = useState(null);
  const [msg, setMsg] = useState('');
  const [finForm, setFinForm] = useState({ type: 'expense', amount: '', category: lang === 'ar' ? 'طعام' : 'Food', note: '' });
  const [studyForm, setStudyForm] = useState({ subject: '', duration_minutes: 30, quality: 'medium' });
  const [homeForm, setHomeForm] = useState({ title: '', room: '', priority: 'medium' });
  const [relForm, setRelForm] = useState({ person_name: '', relation_type: 'family' });
  const [wellForm, setWellForm] = useState({ mood: 7, energy: 7, sleep_hours: 7 });

  const loadAll = useCallback(async (signal) => {
    try {
      const headers = await getAuthHeaders();
      const next = await readLifeData({ headers, signal });
      if (!signal?.aborted) setSnapshot(next);
    } catch {
      if (!signal?.aborted) setSnapshot({});
    }
  }, []);
  usePageLoad(loadAll);

  const post = async (url, body) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}${url}`, { method: 'POST', headers, body: JSON.stringify(body) });
      if (!res.ok) { const j = await res.json(); throw new Error(j.error || 'error'); }
      setMsg(lang === 'ar' ? '✅ تم الحفظ' : '✅ Saved');
      setTimeout(() => setMsg(''), 2000);
      if (url === '/api/relationships') setRelForm(prev => ({...prev,person_name:''}));
      await loadAll();
    } catch (e) { setMsg('⚠️ ' + e.message); }
  };
  const toggleHome = async (id, status) => {
    try {
      const headers = await getAuthHeaders();
      await fetch(`${API_URL}/api/home/${id}`, { method: 'PATCH', headers, body: JSON.stringify({ status }) });
      await loadAll();
    } catch { /* نتجاهل */ }
  };

  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const tabs = [
    { id: 'overview', label: L('◈ نظرة شاملة', '◈ Overview') },
    { id: 'finance', label: L('💰 المال', '💰 Finance') },
    { id: 'study', label: L('📚 الدراسة', '📚 Study') },
    { id: 'home', label: L('🏠 البيت', '🏠 Home') },
    { id: 'relations', label: L('🤝 العلاقات', '🤝 Relations') },
    { id: 'wellness', label: L('🧘 الصحة', '🧘 Wellness') },
  ];
  const panel = { padding: '1.3rem' };
  const btn = { padding: '10px 16px', background: 'linear-gradient(90deg,var(--lk-brass),var(--lk-muted))', color: 'var(--lk-surface)', border: 'none', borderRadius: '3px', fontWeight: 800, cursor: 'pointer' };

  if (!snapshot) return <p style={{ color: 'var(--muted)' }}>⏳ {L('جاري تحميل حياتك...', 'Loading your life...')}</p>;
  const { finance, study, home, relationships: people, wellness } = snapshot;
  const incomplete = [finance, study, home, people, wellness].some(section => !section);
  const current = tab === 'relations' ? people : snapshot[tab];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {tabs.map((tb) => (
          <button key={tb.id} onClick={() => setTab(tb.id)} style={{
            padding: '9px 16px', borderRadius: '3px', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer',
            border: tab === tb.id ? '1px solid var(--cyan)' : '1px solid color-mix(in srgb, var(--lk-brass) 15%, transparent)',
            background: tab === tb.id ? 'color-mix(in srgb, var(--lk-brass) 12%, transparent)' : 'transparent',
            color: tab === tb.id ? 'var(--cyan)' : 'var(--muted)',
          }}>{tb.label}</button>
        ))}
      </div>
      {incomplete && (tab === 'overview' || !current) && (
        <div role="status" className="workspace-error">
          <span>{L('تعذّر تحميل بعض البيانات. تقدر تتابع في الأقسام المتاحة.', 'Some data is unavailable. You can still use the other sections.')}</span>
          <button type="button" onClick={() => loadAll()}>{L('إعادة المحاولة', 'Try again')}</button>
        </div>
      )}
      {msg && <div style={{ padding: '0.7rem 1rem', borderRadius: '4px', background: 'color-mix(in srgb, var(--lk-brass) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--lk-brass) 30%, transparent)', color: 'var(--lk-brass)', fontSize: '0.9rem' }}>{msg}</div>}

      {tab === 'overview' && (finance || study || home || people || wellness) && (
        <div className="glass-panel hud-panel" style={{ ...panel, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', justifyItems: 'center' }}>
          {finance && <Gauge value={finance.summary.balance} max={Math.max(finance.summary.income, 1)} label={L('الرصيد', 'Balance')} color={finance.summary.balance >= 0 ? 'var(--lk-brass)' : 'var(--lk-brass)'} display={money(finance.summary.balance)} />}
          {study && <Gauge value={Math.round(study.total_minutes / 60)} max={40} label={L('ساعات الدراسة', 'Study Hours')} color="var(--lk-muted)" suffix={hs} />}
          {home && <Gauge value={home.tasks.filter((t) => t.status !== 'done').length} max={20} label={L('مهام البيت', 'Home Tasks')} color="var(--lk-brass)" />}
          {people && <Gauge value={people.people.length} max={20} label={L('العلاقات', 'People')} color="var(--lk-brass)" />}
          {wellness && <Gauge value={wellness.logs[0]?.mood || 0} max={10} label={L('المزاج', 'Mood')} color="var(--lk-brass)" suffix="/10" />}
        </div>
      )}

      {tab === 'finance' && current && (
        <div className="glass-panel hud-panel" style={panel}>
          <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', marginBottom: '1rem', fontSize: '0.9rem', color: 'var(--muted)' }}>
            <span>{L('الدخل:', 'Income:')} <strong style={{ color: 'var(--lk-brass)' }}>{money(finance.summary.income)}</strong></span>
            <span>{L('المصاريف:', 'Expenses:')} <strong style={{ color: 'var(--lk-brass)' }}>{money(finance.summary.expense)}</strong></span>
            <span>{L('الرصيد:', 'Balance:')} <strong style={{ color: finance.summary.balance >= 0 ? 'var(--lk-brass)' : 'var(--lk-brass)' }}>{money(finance.summary.balance)}</strong></span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.8rem', marginBottom: '1rem' }}>
            <select value={finForm.type} onChange={(e) => setFinForm({ ...finForm, type: e.target.value })} style={fieldStyle}>
              <option value="expense">{L('مصروف', 'Expense')}</option>
              <option value="income">{L('دخل', 'Income')}</option>
            </select>
            <input type="number" placeholder={L('المبلغ', 'Amount')} value={finForm.amount} onChange={(e) => setFinForm({ ...finForm, amount: e.target.value })} style={fieldStyle} />
            <input placeholder={L('الفئة', 'Category')} value={finForm.category} onChange={(e) => setFinForm({ ...finForm, category: e.target.value })} style={fieldStyle} />
            <button style={btn} onClick={() => { if (Number(finForm.amount) > 0) post('/api/finance', finForm); }}>➕</button>
          </div>
          {finance.entries.slice(0, 8).map((e) => (
            <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid color-mix(in srgb, var(--lk-brass) 8%, transparent)', fontSize: '0.85rem' }}>
              <span style={{ color: 'var(--text)' }}>{e.category}{e.note ? ` — ${e.note}` : ''}</span>
              <span style={{ color: e.type === 'income' ? 'var(--lk-brass)' : 'var(--lk-brass)', fontFamily: 'inherit' }}>{e.type === 'income' ? '+' : '-'}{money(e.amount)}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'study' && current && (
        <div className="glass-panel hud-panel" style={panel}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.8rem', marginBottom: '1rem' }}>
            <input placeholder={L('المادة', 'Subject')} value={studyForm.subject} onChange={(e) => setStudyForm({ ...studyForm, subject: e.target.value })} style={fieldStyle} />
            <input type="number" placeholder={L('الدقائق', 'Minutes')} value={studyForm.duration_minutes} onChange={(e) => setStudyForm({ ...studyForm, duration_minutes: e.target.value })} style={fieldStyle} />
            <button style={btn} onClick={() => { if (studyForm.subject.trim()) post('/api/study', studyForm); }}>➕ {L('تسجيل جلسة', 'Log Session')}</button>
          </div>
          {study.sessions.slice(0, 8).map((s) => (
            <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: '1px solid color-mix(in srgb, var(--lk-brass) 8%, transparent)', fontSize: '0.85rem' }}>
              <span style={{ color: 'var(--text)' }}>{s.subject}</span>
              <span style={{ color: 'var(--lk-muted)', fontFamily: 'inherit' }}>{s.duration_minutes}m</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'home' && current && (
        <div className="glass-panel hud-panel" style={panel}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.8rem', marginBottom: '1rem' }}>
            <input placeholder={L('المهمة', 'Task')} value={homeForm.title} onChange={(e) => setHomeForm({ ...homeForm, title: e.target.value })} style={fieldStyle} />
            <input placeholder={L('الغرفة', 'Room')} value={homeForm.room} onChange={(e) => setHomeForm({ ...homeForm, room: e.target.value })} style={fieldStyle} />
            <button style={btn} onClick={() => { if (homeForm.title.trim()) post('/api/home', homeForm); }}>➕</button>
          </div>
          {home.tasks.map((tk) => (
            <div key={tk.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.6rem 0', borderBottom: '1px solid color-mix(in srgb, var(--lk-brass) 8%, transparent)' }}>
              <span style={{ color: tk.status === 'done' ? 'var(--muted)' : 'var(--text)', textDecoration: tk.status === 'done' ? 'line-through' : 'none', fontSize: '0.9rem' }}>
                {tk.priority === 'urgent' ? '🔴' : tk.priority === 'high' ? '🟠' : '🔵'} {tk.title}
              </span>
              <button onClick={() => toggleHome(tk.id, tk.status === 'done' ? 'pending' : 'done')}
                style={{ background: 'none', border: `1px solid ${tk.status === 'done' ? 'var(--lk-brass)' : 'color-mix(in srgb, var(--lk-brass) 30%, transparent)'}`, color: tk.status === 'done' ? 'var(--lk-brass)' : 'var(--muted)', borderRadius: '3px', padding: '3px 10px', cursor: 'pointer', fontSize: '0.75rem' }}>
                {tk.status === 'done' ? '↩️' : '✓'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'relations' && current && (
        <div className="glass-panel hud-panel" style={panel}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.8rem', marginBottom: '1rem' }}>
            <input placeholder={L('الاسم', 'Name')} value={relForm.person_name} onChange={(e) => setRelForm({ ...relForm, person_name: e.target.value })} style={fieldStyle} />
            <select value={relForm.relation_type} onChange={(e) => setRelForm({ ...relForm, relation_type: e.target.value })} style={fieldStyle}>
              <option value="family">{L('عائلة', 'Family')}</option>
              <option value="friend">{L('صديق', 'Friend')}</option>
              <option value="colleague">{L('زميل', 'Colleague')}</option>
            </select>
            <button style={btn} disabled={!relForm.person_name.trim()} onClick={() => post('/api/relationships', {...relForm, person_name:relForm.person_name.trim()})}>{L('إضافة شخص', 'Add person')}</button>
          </div>
          {!people.people.length && <p>{L("أضف شخصًا لتتابع التواصل معه", "Add someone to stay in touch.")}</p>}
          {people.people.map((p) => (
            <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.6rem 0', borderBottom: '1px solid color-mix(in srgb, var(--lk-brass) 8%, transparent)', fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text)' }}>{p.relation_type === 'family' ? '👨👩‍👦' : p.relation_type === 'friend' ? '🤝' : '💼'} {p.person_name || p.name || L("بدون اسم","Unnamed")}</span>
              <span style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>{p.contact_frequency_days ? [L('كل','every'),p.contact_frequency_days,L('يوم','days')].join(' ') : ''}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'wellness' && current && (
        <div className="glass-panel hud-panel" style={panel}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.8rem', marginBottom: '1rem' }}>
            <div><label style={labelStyle}>{L('المزاج', 'Mood')}: {wellForm.mood}/10</label>
              <input type="range" min="1" max="10" value={wellForm.mood} onChange={(e) => setWellForm({ ...wellForm, mood: e.target.value })} style={{ width: '100%' }} /></div>
            <div><label style={labelStyle}>{L('الطاقة', 'Energy')}: {wellForm.energy}/10</label>
              <input type="range" min="1" max="10" value={wellForm.energy} onChange={(e) => setWellForm({ ...wellForm, energy: e.target.value })} style={{ width: '100%' }} /></div>
            <div><label style={labelStyle}>{L('النوم (ساعات)', 'Sleep (hrs)')}</label>
              <input type="number" min="0" max="14" step="0.5" value={wellForm.sleep_hours} onChange={(e) => setWellForm({ ...wellForm, sleep_hours: e.target.value })} style={fieldStyle} /></div>
            <button style={btn} onClick={() => post('/api/wellness', wellForm)}>📝 {L('سجّل', 'Log')}</button>
          </div>
          {wellness.logs.slice(0, 7).map((w) => (
            <div key={w.id} style={{ display: 'flex', gap: '1rem', padding: '0.5rem 0', borderBottom: '1px solid color-mix(in srgb, var(--lk-brass) 8%, transparent)', fontSize: '0.8rem', color: 'var(--muted)' }}>
              <span>😊 {w.mood}/10</span><span>⚡ {w.energy}/10</span><span>😴 {w.sleep_hours}{hs}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
