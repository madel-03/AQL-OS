import { useState, useEffect } from 'react';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { useLang } from '../../lib/lang';
import { typeLabels, typeColors, slotLabels, riskOf } from '../commitments/commitment';
import { Gauge, Donut, VBars } from './Charts';

function HoloDecor() {
  const bars = [35, 60, 45, 80, 55, 70, 40, 90, 65, 50, 75, 60, 85, 45];
  return (
    <div className="holo-strip" aria-hidden="true">
      <div className="holo-cell">
        <div className="holo-label">POWER</div>
        <div className="holo-bars">{bars.map((h, i) => <span key={i} style={{ height: `${h}%`, animationDelay: `${i * 0.12}s` }} />)}</div>
      </div>
      <div className="holo-cell">
        <div className="holo-label">SIGNAL</div>
        <div className="holo-dots">{Array.from({ length: 40 }).map((_, i) => <span key={i} className={[7, 12, 21, 28, 33].includes(i) ? 'on' : ''} />)}</div>
      </div>
      <div className="holo-cell">
        <div className="holo-label">UPLINK</div>
        <div className="holo-code">01.1.25.9.55.88.144<br />AQL.220.14.07.118<br />NODE.01R.ACTIVE</div>
      </div>
    </div>
  );
}

function buildSmoothPath(points) {
  if (!points.length) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

function balanceScore(commitments) {
  const total = commitments.reduce((s, c) => s + Number(c.hours_per_week || 0), 0);
  const high = commitments.filter((c) => c.intensity === 'high').reduce((s, c) => s + Number(c.hours_per_week), 0);
  const rigid = commitments.filter((c) => !c.flexible).reduce((s, c) => s + Number(c.hours_per_week), 0);
  const late = commitments.filter((c) => c.timeSlot === 'late_night').reduce((s, c) => s + Number(c.hours_per_week), 0);
  let score = 90;
  if (total > 90) score -= 25; else if (total > 75) score -= 15; else if (total > 60) score -= 8;
  if (high > 35) score -= 15;
  if (rigid > 65) score -= 15;
  if (late > 10) score -= 10;
  return Math.max(10, Math.min(95, score));
}

function ProjectionChart({ commitments }) {
  const W = 720, H = 280, PAD = 40, steps = 14;
  const score = balanceScore(commitments);
  const currentPoints = [], simPoints = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = PAD + t * (W - PAD * 2);
    const decline = (70 - Math.min(score, 70)) * 0.4 + 12;
    const curScore = Math.max(8, score - decline * t * t);
    const target = Math.min(score + 22, 93);
    const simScore = score + (target - score) * (1 - Math.pow(1 - t, 2));
    currentPoints.push({ x, y: H - PAD - (curScore / 100) * (H - PAD * 2) });
    simPoints.push({ x, y: H - PAD - (simScore / 100) * (H - PAD * 2) });
  }
  const dCur = buildSmoothPath(currentPoints);
  const dSim = buildSmoothPath(simPoints);
  const lastSim = simPoints[simPoints.length - 1];
  const baseY = H - PAD - (score / 100) * (H - PAD * 2);

  return (
    <div className="glass-panel hud-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem', marginBottom: '0.8rem' }}>
        <h3 style={{ margin: 0, color: '#f8fafc' }}>🔮 إسقاط المسار المستقبلي (محاكاة سنة)</h3>
        <div style={{ display: 'flex', gap: '14px', fontSize: '0.8rem', color: '#94a3b8', flexWrap: 'wrap' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '16px', height: '3px', background: '#f97316', borderRadius: '2px' }}></span> المسار الحالي</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><span style={{ width: '16px', height: '3px', background: '#22c55e', borderRadius: '2px' }}></span> المسار بعد توصيات عَقْل</span>
        </div>
      </div>
      <div style={{ direction: 'ltr' }}>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          {[0.25, 0.5, 0.75].map((g) => (<line key={g} x1={PAD} x2={W - PAD} y1={PAD + g * (H - PAD * 2)} y2={PAD + g * (H - PAD * 2)} stroke="rgba(148,163,184,0.08)" strokeWidth="1" />))}
          {[0, 0.5, 1].map((t) => (<line key={t} x1={PAD + t * (W - PAD * 2)} x2={PAD + t * (W - PAD * 2)} y1={PAD} y2={H - PAD} stroke="rgba(148,163,184,0.12)" strokeWidth="1" strokeDasharray="4 6" />))}
          <line x1={PAD} x2={W - PAD} y1={baseY} y2={baseY} stroke="rgba(248,250,252,0.25)" strokeWidth="1" strokeDasharray="6 6" />
          <path d={dCur} fill="none" stroke="#f97316" strokeWidth="3" className="path-animate" style={{ filter: 'drop-shadow(0 0 6px rgba(249,115,22,0.6))' }} />
          <path d={dSim} fill="none" stroke="#22c55e" strokeWidth="3" className="path-animate" style={{ filter: 'drop-shadow(0 0 8px rgba(34,197,94,0.7))' }} />
          <circle cx={currentPoints[0].x} cy={currentPoints[0].y} r="5" fill="#f8fafc" />
          <circle cx={lastSim.x} cy={lastSim.y} r="8" fill="none" stroke="#22c55e" strokeWidth="2" opacity="0.5" />
          <circle cx={lastSim.x} cy={lastSim.y} r="4" fill="#22c55e" style={{ filter: 'drop-shadow(0 0 10px #22c55e)' }} />
          <text x={currentPoints[0].x + 10} y={currentPoints[0].y + 18} fill="#fdba74" fontSize="13" fontWeight="700">المسار الحالي</text>
          <text x={lastSim.x - 170} y={lastSim.y - 14} fill="#4ade80" fontSize="13" fontWeight="800">الهدف متحقق 🎯</text>
          <text x={PAD} y={H - 12} fill="#64748b" fontSize="11">اليوم</text>
          <text x={W / 2 - 18} y={H - 12} fill="#64748b" fontSize="11">٦ أشهر</text>
          <text x={W - PAD - 28} y={H - 12} fill="#64748b" fontSize="11">سنة</text>
        </svg>
      </div>
      <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginTop: '0.8rem', lineHeight: 1.7 }}>
        🟠 الخط البرتقالي: استمرار نمطك الحالي كما هو دون تغيير. 🟢 الخط الأخضر: مسارك المتوقع إذا طبّقت توصيات عَقْل هذا الأسبوع.
      </p>
    </div>
  );
}

export default function ReportsPage() {
  const [commitments, setCommitments] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const { t, hs } = useLang();

  useEffect(() => {
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const [cRes, lRes] = await Promise.all([fetch(`${API_URL}/api/commitments`, { headers }), fetch(`${API_URL}/api/analysis-logs`, { headers })]);
        const cJson = await cRes.json();
        const lJson = await lRes.json();
        if (cRes.ok) setCommitments(cJson.commitments || []);
        if (lRes.ok) setLogs(lJson.logs || []);
      } catch { /* نتجاهل */ }
      setLoaded(true);
    })();
  }, []);

  if (!loaded) return <p style={{ color: '#94a3b8' }}>⏳ جاري تجهيز التقارير...</p>;

  const totalHours = commitments.reduce((s, c) => s + Number(c.hours_per_week || 0), 0);
  const highHours = commitments.filter((c) => c.intensity === 'high').reduce((s, c) => s + Number(c.hours_per_week), 0);
  const rigidHours = commitments.filter((c) => !c.flexible).reduce((s, c) => s + Number(c.hours_per_week), 0);
  const risk = riskOf(totalHours);
  const riskPct = risk.label === 'Critical' ? 95 : risk.label === 'High' ? 70 : risk.label === 'Medium' ? 45 : 15;
  const trend = logs.slice(0, 10).reverse();

  const typeData = Object.keys(typeLabels).map((k) => ({
    label: t(typeLabels[k]),
    value: commitments.filter((c) => c.type === k).reduce((s, c) => s + Number(c.hours_per_week), 0),
    color: typeColors[k],
  }));
  const slotColors = { morning: '#00e5ff', afternoon: '#2979ff', evening: '#4dd8ff', late_night: '#ff4d4d', mixed: '#7d9bb8' };
  const slotData = Object.keys(slotLabels).map((k) => ({
    label: t(slotLabels[k]),
    value: commitments.filter((c) => c.timeSlot === k).reduce((s, c) => s + Number(c.hours_per_week), 0),
    color: slotColors[k],
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <ProjectionChart commitments={commitments} />
      <HoloDecor />
      <div className="glass-panel hud-panel" style={{ padding: '1.5rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '1rem', justifyItems: 'center' }}>
        <Gauge value={totalHours} max={168} label={t('إجمالي الالتزامات:')} color="#2979ff" suffix={hs} />
        <Gauge value={highHours} max={Math.max(totalHours, 1)} label={t('حمل ذهني عالٍ:')} color="#ff9100" suffix={hs} />
        <Gauge value={rigidHours} max={Math.max(totalHours, 1)} label={t('ساعات صارمة:')} color="#ff2d78" suffix={hs} />
        <Gauge value={riskPct} max={100} label={t('مستوى الخطر:')} color={risk.color} suffix="%" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
        <div className="glass-panel hud-panel" style={{ padding: '1.2rem' }}>
          <h3 style={{ marginTop: 0, color: 'var(--text)', fontSize: '1rem' }}>◤ {t('توزيع الأنواع')}</h3>
          {totalHours === 0 ? <p style={{ color: 'var(--muted)', textAlign: 'center' }}>لا بيانات بعد.</p> : <Donut data={typeData} hs={hs} />}
        </div>
        <div className="glass-panel hud-panel" style={{ padding: '1.2rem' }}>
          <h3 style={{ marginTop: 0, color: 'var(--text)', fontSize: '1rem', textAlign: 'center' }}>▲ {t('نبض الفترات')}</h3>
          <VBars data={slotData} hs={hs} />
        </div>
      </div>

      <div className="glass-panel hud-panel" style={{ padding: '1.5rem' }}>
        <h3 style={{ marginTop: 0, color: 'var(--text)' }}>◉ {t('مسار الخطر عبر التحقيقات')}</h3>
        {trend.length === 0 ? (
          <p style={{ color: 'var(--muted)' }}>شغّل محاكاة أولاً ليبدأ سجل المخاطر بالتكوّن.</p>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', marginTop: '1rem' }}>
            {trend.map((log) => (
              <div key={log.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                <div style={{
                  width: 34, height: 34, borderRadius: '50%',
                  border: `2px solid ${log.burnout_risk === 'Critical' ? '#ef4444' : log.burnout_risk === 'Low' ? '#00e676' : '#ff9100'}`,
                  boxShadow: `0 0 12px ${log.burnout_risk === 'Critical' ? '#ef4444' : log.burnout_risk === 'Low' ? '#00e676' : '#ff9100'}66`,
                  display: 'grid', placeItems: 'center',
                  fontSize: '0.55rem', fontFamily: 'Orbitron', color: 'var(--text)',
                }}>
                  {log.burnout_risk.slice(0, 4)}
                </div>
                <span style={{ color: 'var(--muted)', fontSize: '0.6rem' }}>{new Date(log.created_at).toLocaleDateString('ar-SA')}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
