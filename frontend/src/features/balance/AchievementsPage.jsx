import AppIcon from '../../components/AppIcon';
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

  if (!data) return <p style={{ color: 'var(--lk-muted)' }}>⏳ جاري فتح خزانة الأوسمة...</p>;

  const ACHIEVEMENTS = [
    { id: 'first_step', icon: 'tasks', title: 'الخطوة الأولى', desc: 'أضفت أول التزام إلى ملف قضيتك.', check: (d) => d.commitments.length >= 1 },
    { id: 'planner', icon: 'calendar', title: 'مخطط منظم', desc: 'لديك ثلاثة التزامات نشطة أو أكثر.', check: (d) => d.commitments.length >= 3 },
    { id: 'visionary', icon: 'goals', title: 'صاحب رؤية', desc: 'أنشأت هدفًا يوجّه التزاماتك.', check: (d) => d.goals.length >= 1 },
    { id: 'strategist', icon: 'services', title: 'تفكير استراتيجي', desc: 'ربطت التزامًا واحدًا على الأقل بهدف.', check: (d) => d.linkedCount >= 1 },
    { id: 'detective', icon: 'investigate', title: 'عميل محقق', desc: 'شغّلت أول محاكاة وحصلت على استنتاج.', check: (d) => d.logsCount >= 1 },
    { id: 'baseer_friend', icon: 'chat', title: 'صديق لوكين', desc: 'بدأت محادثة مباشرة مع لوكين.', check: (d) => d.chatCount >= 1 },
    { id: 'balanced', icon: 'lifeos', title: 'روح متوازنة', desc: 'مستوى خطرك الحالي Low مع ميزانية مريحة.', check: (d) => d.risk === 'Low' && d.totalHours >= 20 },
    { id: 'early_bird', icon: 'bell', title: 'طائر الصباح', desc: 'تستثمر 10 ساعات أسبوعيًا أو أكثر في الفترة الصباحية.', check: (d) => d.morningHours >= 10 },
    { id: 'night_owl', icon: 'focus', title: 'بومة الليل', desc: 'لديك أكثر من 10 ساعات ليل متأخر — وقت مناسب لمراجعة جدولك.', check: (d) => d.lateHours > 10 },
    { id: 'ambitious', icon: 'achievements', title: 'طموح جامح', desc: 'تجاوزت 90 ساعة التزام أسبوعيًا — جرأة تستحق الوسام.', check: (d) => d.totalHours > 90 },
    { id: 'disciplined', icon: 'projects', title: 'انضباط مرن', desc: 'تملك مزيجًا من الالتزامات المرنة والصارمة.', check: (d) => d.hasFlexible && d.hasRigid },
    { id: 'persistent', icon: 'reports', title: 'محلل دائم', desc: 'أجريت خمسة تحليلات أو أكثر — ذاكرة قضيتك تكبر.', check: (d) => d.logsCount >= 5 },
  ];

  const earnedCount = ACHIEVEMENTS.filter((a) => a.check(data)).length;
  const pct = Math.round((earnedCount / ACHIEVEMENTS.length) * 100);

  return (
    <div>
      <div className="glass-panel hud-panel" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
          <h3 style={{ margin: 0, color: 'var(--lk-ink)' }}>خزانة أوسمة لوكين</h3>
          <span style={{ color: 'var(--lk-muted)', fontSize: '0.9rem' }}>حققت <strong style={{ color: 'var(--lk-brass)' }}>{earnedCount}</strong> من <strong>{ACHIEVEMENTS.length}</strong> وسامًا</span>
        </div>
        <div style={{ width: '100%', height: '10px', background: 'var(--lk-surface)', borderRadius: '8px', overflow: 'hidden', marginTop: '0.9rem' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg,var(--lk-brass),var(--lk-brass))', boxShadow: '0 0 12px color-mix(in srgb, var(--lk-brass) 60%, transparent)' }} />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
        {ACHIEVEMENTS.map((a) => {
          const earned = a.check(data);
          return (
            <div key={a.id} className="glass-panel" style={{ padding: '1.3rem', textAlign: 'center', border: earned ? '1px solid color-mix(in srgb, var(--lk-brass) 45%, transparent)' : '1px solid color-mix(in srgb, var(--lk-ink) 6%, transparent)', boxShadow: earned ? '0 6px 18px color-mix(in srgb, var(--lk-brass) 12%, transparent)' : 'none', opacity: earned ? 1 : 0.75 }}>
              <div className="achievement-icon"><AppIcon name={a.icon} width={32} height={32} /></div>
              <div style={{ color: earned ? 'var(--lk-brass)' : 'var(--lk-muted)', fontWeight: 800, fontSize: '1.05rem' }}>{a.title}</div>
              <p style={{ color: 'var(--lk-muted)', fontSize: '0.85rem', lineHeight: 1.7, margin: '0.5rem 0 0' }}>{a.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
