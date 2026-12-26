export default function ProfilePage({ displayName, email, onLogout }) {
  const card = { padding: '1.2rem', borderRadius: '14px', background: 'color-mix(in srgb, var(--lk-background) 70%, transparent)', border: '1px solid color-mix(in srgb, var(--lk-ink) 6%, transparent)' };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
      <div style={card}><div style={{ color: 'var(--lk-muted)', fontSize: '0.8rem' }}>الاسم</div><div style={{ color: 'var(--lk-ink)', fontSize: '1.3rem', fontWeight: 800 }}>{displayName}</div></div>
      <div style={card}><div style={{ color: 'var(--lk-muted)', fontSize: '0.8rem' }}>البريد</div><div style={{ color: 'var(--lk-brass)', fontSize: '1rem', fontWeight: 700, wordBreak: 'break-all' }}>{email}</div></div>
      <div style={card}><div style={{ color: 'var(--lk-muted)', fontSize: '0.8rem' }}>الميزانية الأسبوعية</div><div style={{ color: 'var(--lk-brass)', fontSize: '1.3rem', fontWeight: 800 }}>168 ساعة</div></div>
      <div style={card}><div style={{ color: 'var(--lk-muted)', fontSize: '0.8rem', marginBottom: '8px' }}>الجلسة</div>
        <button onClick={onLogout} style={{ background: 'color-mix(in srgb, var(--lk-brass) 10%, transparent)', border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', color: 'var(--lk-brass)', borderRadius: '999px', padding: '8px 16px', cursor: 'pointer', fontWeight: '700' }}>تسجيل الخروج ⎋</button></div>
    </div>
  );
}
