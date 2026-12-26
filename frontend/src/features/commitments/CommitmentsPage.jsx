import { useState } from 'react';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { labelStyle, fieldStyle } from '../../lib/form-styles';
import { typeLabels } from './commitment';

export default function CommitmentsPage({ commitments, refresh }) {
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const startEdit = (item) => {
    setEditingId(item.id);
    setEditForm({ title: item.title, hours_per_week: item.hours_per_week, type: item.type, intensity: item.intensity, timeSlot: item.timeSlot, flexible: item.flexible });
    setMessage(''); setError('');
  };

  const saveEdit = async () => {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_URL}/api/commitments/${editingId}`, { method: 'PATCH', headers, body: JSON.stringify(editForm) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر التعديل');
      await refresh();
      setEditingId(null); setEditForm(null);
      setMessage('✅ تم حفظ التعديلات.');
    } catch (err) { setError(err.message); }
  };

  const remove = async (id) => {
    if (!window.confirm('هل تريد حذف هذا الالتزام من ملف القضية؟')) return;
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_URL}/api/commitments/${id}`, { method: 'DELETE', headers });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر الحذف');
      await refresh();
      setMessage('🗑️ تم حذف الالتزام.');
    } catch (err) { setError(err.message); }
  };

  return (
    <div>
      {error && <div className="glass-panel" style={{ padding: '1rem 1.2rem', marginBottom: '1.2rem', borderColor: 'color-mix(in srgb, var(--lk-brass) 40%, transparent)', color: 'var(--lk-brass)' }}>⚠️ {error}</div>}
      {message && <div className="glass-panel" style={{ padding: '1rem 1.2rem', marginBottom: '1.2rem', borderColor: 'color-mix(in srgb, var(--lk-brass) 40%, transparent)', color: 'var(--lk-brass)' }}>{message}</div>}
      {commitments.length === 0 ? (
        <div className="glass-panel hud-panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--lk-muted)' }}>لا توجد التزامات محفوظة. اذهب لغرفة التحليل وأضف أول قرار. </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {commitments.map((item) => (
            <div key={item.id} className="glass-panel" style={{ padding: '1rem 1.2rem' }}>
              {editingId === item.id ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.8rem' }}>
                  <div><label style={labelStyle}>الاسم</label><input value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} style={fieldStyle} /></div>
                  <div><label style={labelStyle}>الساعات</label><input type="number" min="1" max="168" value={editForm.hours_per_week} onChange={(e) => setEditForm({ ...editForm, hours_per_week: Number(e.target.value) })} style={fieldStyle} /></div>
                  <div><label style={labelStyle}>النوع</label>
                    <select value={editForm.type} onChange={(e) => setEditForm({ ...editForm, type: e.target.value })} style={fieldStyle}>
                      <option value="study">دراسة</option><option value="work">عمل</option><option value="health">صحة</option><option value="personal">شخصي</option><option value="sleep">نوم</option>
                    </select></div>
                  <div><label style={labelStyle}>الفترة</label>
                    <select value={editForm.timeSlot} onChange={(e) => setEditForm({ ...editForm, timeSlot: e.target.value })} style={fieldStyle}>
                      <option value="morning">صباحي</option><option value="afternoon">ظهراً</option><option value="evening">مسائي</option><option value="late_night">ليل متأخر</option>
                    </select></div>
                  <div><label style={labelStyle}>الحمل</label>
                    <select value={editForm.intensity} onChange={(e) => setEditForm({ ...editForm, intensity: e.target.value })} style={fieldStyle}>
                      <option value="high">عالٍ</option><option value="medium">متوسط</option><option value="low">خفيف</option>
                    </select></div>
                  <div><label style={labelStyle}>المرونة</label>
                    <select value={editForm.flexible ? 'flexible' : 'rigid'} onChange={(e) => setEditForm({ ...editForm, flexible: e.target.value === 'flexible' })} style={fieldStyle}>
                      <option value="flexible">مرن</option><option value="rigid">صارم</option>
                    </select></div>
                  <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'end' }}>
                    <button onClick={saveEdit} style={{ flex: 1, padding: '10px', background: 'linear-gradient(90deg,var(--lk-muted),var(--lk-muted))', color: 'white', border: 'none', borderRadius: '8px', fontWeight: '700', cursor: 'pointer' }}>💾 حفظ</button>
                    <button onClick={() => { setEditingId(null); setEditForm(null); }} style={{ padding: '10px 14px', background: 'color-mix(in srgb, var(--lk-muted) 10%, transparent)', color: 'var(--lk-ink)', border: '1px solid color-mix(in srgb, var(--lk-muted) 30%, transparent)', borderRadius: '8px', cursor: 'pointer' }}>إلغاء</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ color: 'var(--lk-ink)', fontWeight: '700' }}>{item.title}</div>
                    <div style={{ color: 'var(--lk-muted)', fontSize: '0.85rem', marginTop: '4px' }}>
                      {item.hours_per_week} ساعة | {typeLabels[item.type] || item.type} | حمل: {item.intensity} | فترة: {item.timeSlot}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.8rem', padding: '5px 12px', borderRadius: '999px', border: '1px solid var(--lk-line)', color: 'var(--lk-muted)' }}>{item.flexible ? 'مرن' : 'صارم'}</span>
                    <button onClick={() => startEdit(item)} style={{ fontSize: '0.8rem', padding: '5px 12px', borderRadius: '999px', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', background: 'color-mix(in srgb, var(--lk-brass) 10%, transparent)', color: 'var(--lk-muted)', cursor: 'pointer', fontWeight: '700' }}>تعديل ✏️</button>
                    <button onClick={() => remove(item.id)} style={{ fontSize: '0.8rem', padding: '5px 12px', borderRadius: '999px', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', background: 'color-mix(in srgb, var(--lk-brass) 10%, transparent)', color: 'var(--lk-brass)', cursor: 'pointer', fontWeight: '700' }}>حذف 🗑️</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
