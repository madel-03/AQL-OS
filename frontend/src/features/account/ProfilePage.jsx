export default function ProfilePage({ displayName, email, onLogout }) {
  const card = { padding: '1.2rem', borderRadius: '14px', background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(255,255,255,0.06)' };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
      <div style={card}><div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>الاسم</div><div style={{ color: '#f8fafc', fontSize: '1.3rem', fontWeight: 800 }}>🕵️ {displayName}</div></div>
      <div style={card}><div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>البريد</div><div style={{ color: '#7dd3fc', fontSize: '1rem', fontWeight: 700, wordBreak: 'break-all' }}>{email}</div></div>
      <div style={card}><div style={{ color: '#94a3b8', fontSize: '0.8rem' }}>الميزانية الأسبوعية</div><div style={{ color: '#38bdf8', fontSize: '1.3rem', fontWeight: 800 }}>168 ساعة</div></div>
      <div style={card}><div style={{ color: '#94a3b8', fontSize: '0.8rem', marginBottom: '8px' }}>الجلسة</div>
        <button onClick={onLogout} style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', color: '#fecaca', borderRadius: '999px', padding: '8px 16px', cursor: 'pointer', fontWeight: '700' }}>تسجيل الخروج ⎋</button></div>
    </div>
  );
}
