import { useState } from 'react';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { labelStyle, fieldStyle } from '../../lib/form-styles';
import { useLang } from '../../lib/lang';
import { emptyCommitment, barWidth } from '../commitments/commitment';
import { BrainPanels } from './BrainPanels';

export default function InvestigatePage({ commitments, onSaved }) {
  const { lang } = useLang();
  const [newCommitment, setNewCommitment] = useState(emptyCommitment);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const runInvestigation = async () => {
    setError(''); setSuccess('');
    if (!newCommitment.title.trim()) { setError('اكتب اسم الالتزام أولاً.'); return; }
    if (!newCommitment.hours_per_week || newCommitment.hours_per_week <= 0) { setError('عدد الساعات لازم يكون أكبر من صفر.'); return; }
    setLoading(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_URL}/api/simulate`, {
        method: 'POST', headers,
        body: JSON.stringify({ currentCommitments: commitments, newCommitment, lang }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'حدث خطأ أثناء المحاكاة');
      setResult(data.simulation_results);
    } catch (err) { setError(err.message); } finally { setLoading(false); }
  };

  const saveDecision = async () => {
    setError(''); setSuccess(''); setSaving(true);
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${API_URL}/api/commitments`, { method: 'POST', headers, body: JSON.stringify(newCommitment) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر الحفظ');
      await onSaved();
      setSuccess('✅ تم حفظ القرار في قاعدة البيانات بنجاح.');
      setResult(null);
      setNewCommitment(emptyCommitment);
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  };

  const riskColor = result ? (result.burnout_risk === 'Critical' ? 'var(--lk-brass)' : result.burnout_risk === 'Low' ? 'var(--lk-muted)' : 'var(--lk-brass)') : 'var(--lk-muted)';

  return (
    <div>
      {error && <div className="glass-panel" style={{ padding: '1rem 1.2rem', marginBottom: '1.2rem', borderColor: 'color-mix(in srgb, var(--lk-brass) 40%, transparent)', color: 'var(--lk-brass)' }}>⚠️ {error}</div>}
      {success && <div className="glass-panel" style={{ padding: '1rem 1.2rem', marginBottom: '1.2rem', borderColor: 'color-mix(in srgb, var(--lk-brass) 40%, transparent)', color: 'var(--lk-brass)' }}>{success}</div>}

      <div className="glass-panel hud-panel" style={{ padding: '2rem', marginBottom: '1.5rem' }}>
        <h3 style={{ marginTop: 0, color: 'var(--lk-ink)', fontSize: '1.2rem' }}>اختبر قراراً جديداً (إضافة التزام):</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.2rem', marginTop: '1.2rem' }}>
          <div><label style={labelStyle}>اسم الالتزام</label>
            <input type="text" value={newCommitment.title} onChange={(e) => setNewCommitment({ ...newCommitment, title: e.target.value })} placeholder="مثال: عمل حر، دراسة..." style={fieldStyle} /></div>
          <div><label style={labelStyle}>الساعات أسبوعياً</label>
            <input type="number" min="1" max="168" value={newCommitment.hours_per_week} onChange={(e) => setNewCommitment({ ...newCommitment, hours_per_week: Number(e.target.value) })} style={fieldStyle} /></div>
          <div><label style={labelStyle}>نوع الالتزام</label>
            <select value={newCommitment.type} onChange={(e) => setNewCommitment({ ...newCommitment, type: e.target.value })} style={fieldStyle}>
              <option value="study">دراسة</option><option value="work">عمل</option><option value="health">صحة</option><option value="personal">شخصي</option><option value="sleep">نوم</option>
            </select></div>
          <div><label style={labelStyle}>الفترة الزمنية</label>
            <select value={newCommitment.timeSlot} onChange={(e) => setNewCommitment({ ...newCommitment, timeSlot: e.target.value })} style={fieldStyle}>
              <option value="morning">صباحي</option><option value="afternoon">ظهراً</option><option value="evening">مسائي</option><option value="late_night">ليل متأخر</option>
            </select></div>
          <div><label style={labelStyle}>الحمل الذهني</label>
            <select value={newCommitment.intensity} onChange={(e) => setNewCommitment({ ...newCommitment, intensity: e.target.value })} style={fieldStyle}>
              <option value="high">عالٍ جداً</option><option value="medium">متوسط</option><option value="low">خفيف</option>
            </select></div>
          <div><label style={labelStyle}>المرونة</label>
            <select value={newCommitment.flexible ? 'flexible' : 'rigid'} onChange={(e) => setNewCommitment({ ...newCommitment, flexible: e.target.value === 'flexible' })} style={fieldStyle}>
              <option value="flexible">مرن</option><option value="rigid">صارم</option>
            </select></div>
        </div>
        <button className="primary-action" onClick={runInvestigation} disabled={loading} style={{ width: '100%', padding: '14px', background: 'linear-gradient(90deg,var(--lk-surface),var(--lk-brass))', color: 'white', border: 'none', borderRadius: '10px', fontSize: '1.1rem', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer', marginTop: '1.5rem', boxShadow: '0 4px 20px color-mix(in srgb, var(--lk-brass) 40%, transparent)' }}>
          {loading ? 'جاري المعالجة وتحليل الخيوط...' : 'شغّل المحاكاة'}
        </button>
      </div>

      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <BrainPanels result={result} />
          <div className="glass-panel hud-panel" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '0.9rem', color: 'var(--lk-ink)', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span>📊 الميزانية الأسبوعية (168 ساعة)</span>
              <span>المستخدم: <strong>{result.projected_total}س</strong> / المتبقي: <strong>{Math.max(result.remaining_hours, 0)}س</strong></span>
            </div>
            <div style={{ width: '100%', height: '14px', background: 'var(--lk-surface)', borderRadius: '10px', overflow: 'hidden', display: 'flex' }}>
              <div style={{ width: barWidth(result.current_hours), background: 'var(--lk-muted)', height: '100%' }} />
              <div style={{ width: barWidth(result.added_hours), background: 'var(--lk-brass)', height: '100%' }} />
              <div style={{ width: barWidth(Math.max(result.remaining_hours, 0)), background: 'color-mix(in srgb, var(--lk-ink) 5%, transparent)', height: '100%' }} />
            </div>
          </div>

          <div className="glass-panel glass-panel-glow deduction-panel" style={{ padding: '1.8rem', borderColor: riskColor }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '1rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--lk-ink)' }}>استنتاج لوكين:</span>
              <span style={{ padding: '6px 16px', borderRadius: '20px', fontSize: '0.85rem', fontWeight: '800', backgroundColor: riskColor, color: 'var(--lk-surface)' }}>الخطر: {result.burnout_risk}</span>
            </div>
            <p style={{ fontSize: '1.15rem', lineHeight: '1.7', color: 'var(--lk-ink)', fontStyle: 'italic', margin: 0 }}>"{result.main_insight}"</p>
            <button className="primary-action" onClick={saveDecision} disabled={saving} style={{ width: '100%', padding: '13px', background: result.burnout_risk === 'Critical' ? 'linear-gradient(90deg,var(--lk-brass),var(--lk-surface))' : 'linear-gradient(90deg,var(--lk-muted),var(--lk-muted))', color: 'white', border: 'none', borderRadius: '10px', fontSize: '1rem', fontWeight: '700', cursor: saving ? 'not-allowed' : 'pointer', marginTop: '1.2rem' }}>
              {saving ? '⏳ جاري حفظ القرار...' : '💾 حفظ القرار النهائي'}
            </button>
          </div>

          <div className="glass-panel hud-panel" style={{ padding: '1.8rem' }}>
            <h4 style={{ marginTop: 0, color: 'var(--lk-muted)', fontSize: '1.1rem' }}>📌 الأدلة السلوكية المخفية:</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
              {result.deductions.map((item, index) => (
                <div key={index} style={{ background: 'color-mix(in srgb, var(--lk-surface) 80%, transparent)', padding: '1rem 1.2rem', borderRadius: '10px', borderRight: '4px solid var(--lk-muted)', color: 'var(--lk-ink)', lineHeight: 1.6 }}>{item}</div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
