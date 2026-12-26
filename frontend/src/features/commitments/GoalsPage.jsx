import { usePageLoad } from '../../lib/use-page-load';
import { useState, useCallback } from 'react';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { labelStyle, fieldStyle } from '../../lib/form-styles';

export default function GoalsPage() {
  const [goals, setGoals] = useState([]);
  const [commitments, setCommitments] = useState([]);
  const [title, setTitle] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');

  const fetchAll = useCallback(async (signal) => {
    try {
      const headers = await getAuthHeaders();
      const [gRes, cRes] = await Promise.all([fetch(`${API_URL}/api/goals`, { headers, signal }), fetch(`${API_URL}/api/commitments`, { headers, signal })]);
      const gJson = await gRes.json();
      const cJson = await cRes.json();
      if (signal?.aborted) return;
      if (gRes.ok) setGoals(gJson.goals || []);
      if (cRes.ok) setCommitments(cJson.commitments || []);
    } catch (err) { if (!signal?.aborted) setError(err.message); }
  }, []);

  usePageLoad(fetchAll);

  const addGoal = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}/api/goals`, { method: 'POST', headers, body: JSON.stringify({ title, target_date: targetDate || null }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر إضافة الهدف');
      setMessage('✅ تمت إضافة الهدف.');
      setTitle(''); setTargetDate('');
      await fetchAll();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const saveEdit = async (id) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}/api/goals/${id}`, { method: 'PATCH', headers, body: JSON.stringify({ title: editTitle, target_date: editDate || null }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر التعديل');
      setMessage('✅ تم حفظ التعديلات.');
      setEditingId(null);
      await fetchAll();
    } catch (err) { setError(err.message); }
  };

  const removeGoal = async (id) => {
    if (!window.confirm('حذف الهدف؟ الالتزامات المرتبطة به لن تُحذف، فقط يُفصل ربطها.')) return;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}/api/goals/${id}`, { method: 'DELETE', headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر الحذف');
      setMessage('🗑️ تم حذف الهدف.');
      await fetchAll();
    } catch (err) { setError(err.message); }
  };

  const link = async (goalId, commitmentId) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}/api/commitments/${commitmentId}`, { method: 'PATCH', headers, body: JSON.stringify({ goal_id: goalId }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر الربط');
      setMessage('🔗 تم ربط الالتزام بالهدف.');
      await fetchAll();
    } catch (err) { setError(err.message); }
  };

  const unlink = async (commitmentId) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}/api/commitments/${commitmentId}`, { method: 'PATCH', headers, body: JSON.stringify({ goal_id: null }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'تعذر الفصل');
      setMessage('↩️ تم فصل الالتزام.');
      await fetchAll();
    } catch (err) { setError(err.message); }
  };

  return (
    <div>
      {error && <div className="glass-panel" style={{ padding: '1rem 1.2rem', marginBottom: '1.2rem', borderColor: 'color-mix(in srgb, var(--lk-brass) 40%, transparent)', color: 'var(--lk-brass)' }}>⚠️ {error}</div>}
      {message && <div className="glass-panel" style={{ padding: '1rem 1.2rem', marginBottom: '1.2rem', borderColor: 'color-mix(in srgb, var(--lk-brass) 40%, transparent)', color: 'var(--lk-brass)' }}>{message}</div>}
      <form onSubmit={addGoal} className="glass-panel hud-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <h3 style={{ marginTop: 0, color: 'var(--lk-ink)' }}>🎯 أضف هدفًا جديدًا</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
          <div><label style={labelStyle}>اسم الهدف</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: إطلاق مشروعي، حفظ القرآن..." style={fieldStyle} /></div>
          <div><label style={labelStyle}>تاريخ الاستهداف (اختياري)</label>
            <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} style={fieldStyle} /></div>
          <div style={{ display: 'flex', alignItems: 'end' }}>
            <button type="submit" disabled={busy || !title.trim()} style={{ width: '100%', padding: '11px', background: 'linear-gradient(90deg,var(--lk-surface),var(--lk-brass))', color: 'white', border: 'none', borderRadius: '10px', fontWeight: '700', cursor: busy || !title.trim() ? 'not-allowed' : 'pointer' }}>➕ إضافة الهدف</button>
          </div>
        </div>
      </form>

      {goals.length === 0 ? (
        <div className="glass-panel hud-panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--lk-muted)' }}>لا توجد أهداف بعد. أضف هدفك الأول وابدأ بربط التزاماتك به. 🎯</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
          {goals.map((g) => {
            const linked = commitments.filter((c) => c.goal_id === g.id);
            const free = commitments.filter((c) => !c.goal_id);
            const linkedHours = linked.reduce((s, c) => s + Number(c.hours_per_week || 0), 0);
            const daysLeft = g.target_date ? Math.ceil((new Date(g.target_date) - new Date()) / 86400000) : null;
            return (
              <div key={g.id} className="glass-panel hud-panel" style={{ padding: '1.4rem' }}>
                {editingId === g.id ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                    <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} style={fieldStyle} />
                    <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} style={fieldStyle} />
                    <div style={{ display: 'flex', gap: '0.6rem' }}>
                      <button onClick={() => saveEdit(g.id)} style={{ flex: 1, padding: '10px', background: 'linear-gradient(90deg,var(--lk-muted),var(--lk-muted))', color: 'white', border: 'none', borderRadius: '8px', fontWeight: '700', cursor: 'pointer' }}>💾 حفظ</button>
                      <button onClick={() => setEditingId(null)} style={{ padding: '10px 14px', background: 'color-mix(in srgb, var(--lk-muted) 10%, transparent)', color: 'var(--lk-ink)', border: '1px solid color-mix(in srgb, var(--lk-muted) 30%, transparent)', borderRadius: '8px', cursor: 'pointer' }}>إلغاء</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <div style={{ color: 'var(--lk-ink)', fontWeight: 800, fontSize: '1.1rem' }}>🎯 {g.title}</div>
                      {daysLeft !== null && (
                        <span style={{ fontSize: '0.75rem', fontWeight: 800, padding: '4px 10px', borderRadius: '999px', background: daysLeft <= 7 ? 'color-mix(in srgb, var(--lk-brass) 15%, transparent)' : daysLeft <= 30 ? 'color-mix(in srgb, var(--lk-brass) 15%, transparent)' : 'color-mix(in srgb, var(--lk-brass) 15%, transparent)', color: daysLeft <= 7 ? 'var(--lk-brass)' : daysLeft <= 30 ? 'var(--lk-brass)' : 'var(--lk-ink)' }}>
                          {daysLeft < 0 ? 'انتهى الموعد' : `باقي ${daysLeft} يوم`}
                        </span>
                      )}
                    </div>
                    <div style={{ color: 'var(--lk-muted)', fontSize: '0.85rem', marginTop: '0.6rem' }}>تستثمر فيه: <strong style={{ color: 'var(--lk-muted)' }}>{linkedHours}س/أسبوع</strong> عبر <strong>{linked.length}</strong> التزام</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '0.8rem' }}>
                      {linked.map((c) => (
                        <span key={c.id} style={{ fontSize: '0.75rem', padding: '4px 10px', borderRadius: '999px', border: '1px solid color-mix(in srgb, var(--lk-brass) 30%, transparent)', color: 'var(--lk-muted)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {c.title}
                          <button onClick={() => unlink(c.id)} style={{ background: 'none', border: 'none', color: 'var(--lk-brass)', cursor: 'pointer', padding: 0, fontSize: '0.8rem' }}>✕</button>
                        </span>
                      ))}
                      {linked.length === 0 && <span style={{ color: 'var(--lk-muted)', fontSize: '0.8rem' }}>لا التزامات مرتبطة بعد.</span>}
                    </div>
                    {free.length > 0 && (
                      <select defaultValue="" onChange={(e) => { if (e.target.value) link(g.id, e.target.value); }} style={{ ...fieldStyle, marginTop: '0.9rem' }}>
                        <option value="">🔗 اربط التزامًا بهذا الهدف...</option>
                        {free.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                      </select>
                    )}
                    <div style={{ display: 'flex', gap: '6px', marginTop: '1rem' }}>
                      <button onClick={() => { setEditingId(g.id); setEditTitle(g.title); setEditDate(g.target_date || ''); }} style={{ fontSize: '0.8rem', padding: '5px 12px', borderRadius: '999px', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', background: 'color-mix(in srgb, var(--lk-brass) 10%, transparent)', color: 'var(--lk-muted)', cursor: 'pointer', fontWeight: '700' }}>تعديل ✏️</button>
                      <button onClick={() => removeGoal(g.id)} style={{ fontSize: '0.8rem', padding: '5px 12px', borderRadius: '999px', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', background: 'color-mix(in srgb, var(--lk-brass) 10%, transparent)', color: 'var(--lk-brass)', cursor: 'pointer', fontWeight: '700' }}>حذف 🗑️</button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
