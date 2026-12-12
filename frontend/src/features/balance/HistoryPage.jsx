import { useState, useEffect } from 'react';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';

export default function HistoryPage() {
  const [logs, setLogs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const response = await fetch(`${API_URL}/api/analysis-logs`, { headers });
        const json = await response.json();
        if (response.ok) setLogs(json.logs || []);
      } catch { /* تجاهل */ }
      setLoaded(true);
    })();
  }, []);
  if (!loaded) return <p style={{ color: '#94a3b8' }}>⏳ جاري فتح الأرشيف...</p>;
  if (logs.length === 0) return <div className="glass-panel hud-panel" style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>الأرشيف فارغ. شغّل أول محاكاة من غرفة التحليل. 🔍</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      {logs.map((log) => (
        <div key={log.id} className="glass-panel" style={{ padding: '1rem 1.2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', marginBottom: '6px' }}>
            <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>{new Date(log.created_at).toLocaleString('ar-SA')}</span>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, padding: '3px 10px', borderRadius: '999px', background: log.burnout_risk === 'Critical' ? 'rgba(239,68,68,0.15)' : log.burnout_risk === 'Low' ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)', color: log.burnout_risk === 'Critical' ? '#fca5a5' : log.burnout_risk === 'Low' ? '#6ee7b7' : '#fcd34d' }}>الخطر: {log.burnout_risk}</span>
          </div>
          <p style={{ margin: 0, color: '#e2e8f0', fontSize: '1.05rem', lineHeight: 1.7 }}>{log.main_insight}</p>
        </div>
      ))}
    </div>
  );
}
