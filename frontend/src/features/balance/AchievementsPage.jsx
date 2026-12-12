import { useState, useEffect } from 'react';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { riskOf } from '../commitments/commitment';

export default function AchievementsPage() {
  const [data, setData] = useState(null);
  useEffect(() => {
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const [cRes, gRes, lRes, chRes] = await Promise.all([
          fetch(`${API_URL}/api/commitments`, { headers }),
          fetch(`${API_URL}/api/goals`, { headers }),
          fetch(`${API_URL}/api/analysis-logs`, { headers }),
          fetch(`${API_URL}/api/chat`, { headers }),
        ]);
        const cJson = await cRes.json();
        const gJson = await gRes.json();
        const lJson = await lRes.json();
        const chJson = await chRes.json();
        const commitments = cRes.ok ? cJson.commitments || [] : [];
        const goals = gRes.ok ? gJson.goals || [] : [];
        const logs = lRes.ok ? lJson.logs || [] : [];
        const chat = chRes.ok ? chJson.messages || [] : [];
        const totalHours = commitments.reduce((s, c) => s + Number(c.hours_per_week || 0), 0);
        const morningHours = commitments.filter((c) => c.timeSlot === 'morning').reduce((s, c) => s + Number(c.hours_per_week), 0);
        const lateHours = commitments.filter((c) => c.timeSlot === 'late_night').reduce((s, c) => s + Number(c.hours_per_week), 0);
        setData({
          commitments, goals,
          logsCount: logs.length,
          chatCount: chat.filter((m) => m.role === 'user').length,
          linkedCount: commitments.filter((c) => c.goal_id).length,
          totalHours, morningHours, lateHours,
          hasFlexible: commitments.some((c) => c.flexible),
          hasRigid: commitments.some((c) => !c.flexible),
          risk: riskOf(totalHours).label,
        });
      } catch {
        setData({ commitments: [], goals: [], logsCount: 0, chatCount: 0, linkedCount: 0, totalHours: 0, morningHours: 0, lateHours: 0, hasFlexible: false, hasRigid: false, risk: 'Low' });
      }
    })();
  }, []);

  if (!data) return <p style={{ color: '#94a3b8' }}>⏳ جاري فتح خزانة الأوسمة...</p>;

  const ACHIEVEMENTS = [
    { id: 'first_step', icon: '🌱', title: 'الخطوة الأولى', desc: 'أضفت أول التزام إلى ملف قضيتك.', check: (d) => d.commitments.length >= 1 },
    { id: 'planner', icon: '📅', title: 'مخطط منظم', desc: 'لديك ثلاثة التزامات نشطة أو أكثر.', check: (d) => d.commitments.length >= 3 },
    { id: 'visionary', icon: '🎯', title: 'صاحب رؤية', desc: 'أنشأت هدفًا يوجّه التزاماتك.', check: (d) => d.goals.length >= 1 },
    { id: 'strategist', icon: '🔗', title: 'عقل استراتيجي', desc: 'ربطت التزامًا واحدًا على الأقل بهدف.', check: (d) => d.linkedCount >= 1 },
    { id: 'detective', icon: '🕵️', title: 'عميل محقق', desc: 'شغّلت أول محاكاة وحصلت على استنتاج.', check: (d) => d.logsCount >= 1 },
    { id: 'baseer_friend', icon: '🧠', title: 'صديق عَقْل', desc: 'بدأت محادثة مباشرة مع عَقْل.', check: (d) => d.chatCount >= 1 },
    { id: 'balanced', icon: '🧘', title: 'روح متوازنة', desc: 'مستوى خطرك الحالي Low مع ميزانية مريحة.', check: (d) => d.risk === 'Low' && d.totalHours >= 20 },
    { id: 'early_bird', icon: '🌅', title: 'طائر الصباح', desc: 'تستثمر 10 ساعات أسبوعيًا أو أكثر في الفترة الصباحية.', check: (d) => d.morningHours >= 10 },
    { id: 'night_owl', icon: '🦉', title: 'بومة الليل', desc: 'لديك أكثر من 10 ساعات ليل متأخر — عَقْل يراقبك.', check: (d) => d.lateHours > 10 },
    { id: 'ambitious', icon: '🔥', title: 'طموح جامح', desc: 'تجاوزت 90 ساعة التزام أسبوعيًا — جرأة تستحق الوسام.', check: (d) => d.totalHours > 90 },
    { id: 'disciplined', icon: '💎', title: 'انضباط مرن', desc: 'تملك مزيجًا من الالتزامات المرنة والصارمة.', check: (d) => d.hasFlexible && d.hasRigid },
    { id: 'persistent', icon: '📈', title: 'محلل دائم', desc: 'أجريت خمسة تحليلات أو أكثر — ذاكرة قضيتك تكبر.', check: (d) => d.logsCount >= 5 },
  ];

  const earnedCount = ACHIEVEMENTS.filter((a) => a.check(data)).length;
  const pct = Math.round((earnedCount / ACHIEVEMENTS.length) * 100);

  return (
    <div>
      <div className="glass-panel hud-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
          <h3 style={{ margin: 0, color: '#f8fafc' }}>🏆 خزانة أوسمة عَقْل</h3>
          <span style={{ color: '#94a3b8', fontSize: '0.9rem' }}>حققت <strong style={{ color: '#fbbf24' }}>{earnedCount}</strong> من <strong>{ACHIEVEMENTS.length}</strong> وسامًا</span>
        </div>
        <div style={{ width: '100%', height: '10px', background: '#0f172a', borderRadius: '8px', overflow: 'hidden', marginTop: '0.9rem' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg,#f59e0b,#fbbf24)', boxShadow: '0 0 12px rgba(251,191,36,0.6)' }} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
        {ACHIEVEMENTS.map((a) => {
          const earned = a.check(data);
          return (
            <div key={a.id} className="glass-panel" style={{ padding: '1.3rem', textAlign: 'center', border: earned ? '1px solid rgba(251,191,36,0.45)' : '1px solid rgba(255,255,255,0.06)', boxShadow: earned ? '0 0 24px rgba(251,191,36,0.12)' : 'none', opacity: earned ? 1 : 0.55 }}>
              <div style={{ fontSize: '2.2rem', filter: earned ? 'drop-shadow(0 0 12px rgba(251,191,36,0.5))' : 'grayscale(1)', marginBottom: '0.6rem' }}>{earned ? a.icon : '🔒'}</div>
              <div style={{ color: earned ? '#fbbf24' : '#94a3b8', fontWeight: 800, fontSize: '1.05rem' }}>{a.title}</div>
              <p style={{ color: '#94a3b8', fontSize: '0.85rem', lineHeight: 1.7, margin: '0.5rem 0 0' }}>{a.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
