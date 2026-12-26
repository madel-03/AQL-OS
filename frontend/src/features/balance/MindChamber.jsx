import { ProcessingBadge } from '../../components/Privacy';
import { readLifeData } from '../life/life-data';
import { useState, useEffect } from 'react';
import AgentConfirmation from '../../components/AgentConfirmation';
import { getAuthHeaders } from '../../lib/api';
import { API_URL } from '../../lib/api-config';
import { fieldStyle } from '../../lib/form-styles';
import { useLang } from '../../lib/lang';
import { claimMicrophone } from '../voice/microphone-owner';
import { riskOf } from '../commitments/commitment';
import { voiceState, lockenStop, lockenSpeak } from '../voice/playback';
import { Gauge, GlobeSVG, VitalRadar } from './Charts';

let lastGreetAt = 0;

export default function MindChamber({ commitments }) {
  const { lang, hs } = useLang();
  const [life, setLife] = useState(null);
  const [logs, setLogs] = useState([]);
  const [customThought, setFullThought] = useState('');
  const [now] = useState(Date.now);
  const [command, setCommand] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [actions, setActions] = useState([]);
  const [activeDomain, setActiveDomain] = useState(null);
  const [lastEngine, setLastEngine] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function loadInsights() {
      try {
        const headers = await getAuthHeaders();
        const data = await readLifeData({ headers, signal, withAnalysis: true });
        if (signal.aborted) return;
        setLife({
          finance: data.finance,
          wellness: data.wellness?.logs[0] || null,
          relationships: data.relationships?.people || [],
          home: data.home?.tasks || [],
          studyMinutes: data.study?.total_minutes || 0,
        });
        setLogs(data['analysis-logs']?.logs || []);
      } catch {
        if (!signal.aborted) setLife({});
      }
    }
    void loadInsights();
    return () => controller.abort();
  }, [commitments]);

  const totalHours = Math.round(commitments.reduce((s, c) => s + Number(c.hours_per_week || 0), 0) * 10) / 10;
  const remaining = Math.max(168 - totalHours, 0);
  const risk = riskOf(totalHours);
  const riskPct = risk.label === 'Critical' ? 95 : risk.label === 'High' ? 70 : risk.label === 'Medium' ? 45 : 15;
  /* تحية لوكين عند الدخول */
  useEffect(() => {
    const h = new Date().getHours();
    const part = h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
    const pools = {
      Low: [
        `Good ${part}, sir. All systems stable; your schedule is under complete control.`,
        `Good ${part}, sir. A beautifully balanced week. Do carry on.`,
        `Good ${part}, sir. Everything within safe parameters. Shall we push a little further?`,
      ],
      Medium: [
        `Good ${part}, sir. A slight strain on the horizon. I advise a lighter evening.`,
        `Good ${part}, sir. We are approaching the comfort limit. A touch of caution, perhaps.`,
      ],
      High: [
        `Good ${part}, sir. Your weekly load is running hot. I recommend trimming a commitment or two.`,
        `Good ${part}, sir. The schedule is strained. Rest is not optional, sir.`,
      ],
      Critical: [
        `Good ${part}, sir. I must be frank: the system is in the red. We act today.`,
        `Good ${part}, sir. More hours than the week contains... inventive, but unsustainable. Shall we fix it?`,
        `Good ${part}, sir. Critical load detected. I strongly advise an immediate review, sir.`,
      ],
    };
    const pool = pools[risk.label] || pools.Low;
    const line = pool[Math.floor(Math.random() * pool.length)];
    let done = false;
    const speakNow = () => {
      if (done) return;
      if (Date.now() - lastGreetAt < 30000) return;
      lastGreetAt = Date.now();
      done = true;
      lockenSpeak(line, 'en', undefined, localStorage.getItem('locken-voice') || 'en-GB-RyanNeural');
    };
    const timer = setTimeout(speakNow, 1200);
    window.addEventListener('pointerdown', speakNow, { once: true });
    window.addEventListener('keydown', speakNow, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', speakNow);
      window.removeEventListener('keydown', speakNow);
    };
  }, [risk.label]);
  const neglectedCount = (people) => (people || []).filter((p) => !p.last_contact || (now - new Date(p.last_contact).getTime()) / 86400000 > (p.contact_frequency_days || 7)).length;
  const RISK_ORDER = ['Low', 'Medium', 'High', 'Critical'];

  /* اتجاهات عبر الزمن (بادرة + ذاكرة) */
  const spendTrend = (() => {
    const entries = life?.finance?.entries || [];
    const last7 = entries.filter((e) => e.type === 'expense' && now - new Date(e.entry_date).getTime() < 7 * 86400000).reduce((s, e) => s + Number(e.amount), 0);
    const prev7 = entries.filter((e) => e.type === 'expense' && now - new Date(e.entry_date).getTime() >= 7 * 86400000 && now - new Date(e.entry_date).getTime() < 14 * 86400000).reduce((s, e) => s + Number(e.amount), 0);
    if (prev7 <= 0) return null;
    return Math.round(((last7 - prev7) / prev7) * 100);
  })();
  const riskTrend = logs.length >= 2 ? RISK_ORDER.indexOf(logs[0].burnout_risk) - RISK_ORDER.indexOf(logs[1].burnout_risk) : 0;

  /* البادرة: تيار الوعي يفتح بملاحظات استباقية */
  const insight = (() => {
    if (!life) return lang === 'ar' ? 'أُوقظ وعيي... أقرأ ملفاتك يا سيدي.' : 'Waking my consciousness... reading your files, sir.';
    const bal = life.finance ? Math.round(life.finance.summary.balance) : '—';
    const negl = neglectedCount(life.relationships);
    const pending = (life.home || []).filter((x) => x.status !== 'done').length;
    const notes = [lang === 'ar'
      ? `سيدي، وعيي مكتمل. أسبوعك يحمل ${totalHours} ساعة (خطر: ${risk.label})، رصيدك ${bal}.`
      : `Sir, consciousness complete. Week carries ${totalHours}h (risk: ${risk.label}), balance ${bal}.`];
    if (spendTrend !== null && spendTrend >= 20) notes.push(lang === 'ar' ? `لاحظت أن مصروفك زاد ${spendTrend}% مقارنة بالأسبوع الماضي.` : `I noticed your spending rose ${spendTrend}% versus last week.`);
    if (riskTrend > 0) notes.push(lang === 'ar' ? 'مستوى خطرك ارتفع منذ آخر تحليل — أوصي بالمراجعة.' : 'Your risk climbed since the last analysis — a review is advisable.');
    else if (riskTrend < 0) notes.push(lang === 'ar' ? 'تحسّن ملحوظ منذ آخر تحليل — أحسنت يا سيدي.' : 'Marked improvement since the last analysis — well done, sir.');
    if (negl) notes.push(lang === 'ar' ? `${negl} من علاقاتك تنتظر اتصالك.` : `${negl} relationships await your call.`);
    if (pending) notes.push(lang === 'ar' ? `${pending} مهام منزلية معلّقة.` : `${pending} home tasks pending.`);
    return notes.join(' ');
  })();
  const fullThought = customThought || insight;

  const CALM = 'color-mix(in srgb, var(--lk-brass) 50%, transparent)'; const WARN = 'var(--lk-brass)'; const DANGER = 'var(--lk-brass)';
  const domainStatus = (id) => {
    if (!life) return { color: CALM, w: 1, hot: false };
    if (id === 'time') { if (risk.label === 'Critical' || risk.label === 'High' || totalHours > 168) return { color: totalHours > 168 ? WARN : DANGER, w: 2, hot: true }; if (risk.label === 'Medium') return { color: WARN, w: 1.5, hot: true }; return { color: CALM, w: 1, hot: false }; }
    if (id === 'finance') return (life.finance?.summary?.balance || 0) < 0 ? { color: DANGER, w: 2, hot: true } : { color: CALM, w: 1, hot: false };
    if (id === 'home') return (life.home || []).filter((x) => x.status !== 'done').length > 5 ? { color: WARN, w: 1.5, hot: true } : { color: CALM, w: 1, hot: false };
    if (id === 'relations') return neglectedCount(life.relationships) > 0 ? { color: WARN, w: 1.5, hot: true } : { color: CALM, w: 1, hot: false };
    if (id === 'health') { const w = life.wellness; return w && ((w.sleep_hours || 0) < 7 || (w.mood || 10) < 5) ? { color: WARN, w: 1.5, hot: true } : { color: CALM, w: 1, hot: false }; }
    return { color: CALM, w: 1, hot: false };
  };
  const domains = [
    { id: 'time', icon: '⏳', label: lang === 'ar' ? 'الوقت' : 'Time', angle: -90 },
    { id: 'finance', icon: '💰', label: lang === 'ar' ? 'المال' : 'Finance', angle: -30 },
    { id: 'study', icon: '📚', label: lang === 'ar' ? 'الدراسة' : 'Study', angle: 30 },
    { id: 'home', icon: '🏠', label: lang === 'ar' ? 'البيت' : 'Home', angle: 90 },
    { id: 'relations', icon: '🤝', label: lang === 'ar' ? 'العلاقات' : 'Relations', angle: 150 },
    { id: 'health', icon: '🧘', label: lang === 'ar' ? 'الصحة' : 'Health', angle: 210 },
  ];
  const domainLoads = life ? domains.map((d) => {
    const st = domainStatus(d.id);
    let v = 0.2;
    if (d.id === 'time') v = Math.min(totalHours / 168, 1);
    if (d.id === 'finance') { const s = life.finance?.summary; v = s ? (s.balance < 0 ? 0.9 : s.income > 0 ? Math.min(s.expense / s.income, 1) : 0.5) : 0.3; }
    if (d.id === 'home') v = Math.min((life.home || []).filter((x) => x.status !== 'done').length / 10, 1);
    if (d.id === 'relations') { const c = (life.relationships || []).length || 1; v = Math.min(neglectedCount(life.relationships) / c, 1); }
    if (d.id === 'health') v = life.wellness ? Math.min(1 - (life.wellness.mood || 5) / 10, 1) : 0.3;
    if (d.id === 'study') v = Math.min((life.studyMinutes || 0) / 600, 1);
    return { value: v, color: st.color };
  }) : [];

  const domainThought = (id) => {
    if (!life) return '';
    if (id === 'finance' && !life.finance) return lang === 'ar' ? 'بيانات الرصيد غير متاحة حالياً.' : 'Balance data is currently unavailable.';
    const bal = life.finance ? Math.round(life.finance.summary.balance) : '—';
    const negl = neglectedCount(life.relationships);
    const pending = (life.home || []).filter((x) => x.status !== 'done').length;
    const w = life.wellness;
    if (lang === 'ar') {
      switch (id) {
        case 'time': return `أفكّر في وقتك يا سيدي: ${totalHours} ساعة ملتزم بها، و${remaining} ساعة حرة. ${risk.label === 'Low' ? 'توازن جميل.' : 'أرصد ضغطًا — دعني أخفّف عنك.'}`;
        case 'finance': return bal < 0 ? `رصيدك سالب (${bal}) يا سيدي. أوصي بفرملة فورية.` : `رصيدك ${bal} يا سيدي. انضباطك المالي ${bal > 0 ? 'مقبول' : 'على الحافة'}.`;
        case 'study': return `سجلت ${Math.round((life.studyMinutes || 0) / 60)} ساعة دراسة يا سيدي. ${(life.studyMinutes || 0) > 600 ? 'وتيرة ممتازة.' : 'يمكنني رفع استثمارك المعرفي إن أمرت.'}`;
        case 'home': return pending > 0 ? `لديك ${pending} مهام منزلية معلّقة يا سيدي. الفوضى تتراكم بصمت.` : 'المنزل تحت السيطرة يا سيدي.';
        case 'relations': return negl > 0 ? `${negl} من علاقاتك تنتظر اتصالك يا سيدي. العلاقات رأس مال صامت.` : 'جميع علاقاتك نشطة يا سيدي. أحسنت.';
        default: return w ? `مزاجك ${w.mood}/10 وطاقتك ${w.energy}/10 ونومك ${w.sleep_hours} ساعة يا سيدي. ${(w.sleep_hours || 0) < 7 ? 'أوصي ببروتوكول نوم صارم الليلة.' : 'الجسد متماسك.'}` : 'لا بيانات صحية بعد يا سيدي.';
      }
    }
    switch (id) {
      case 'time': return `Reflecting on your time, sir: ${totalHours}h committed, ${remaining}h free. ${risk.label === 'Low' ? 'A fine balance.' : 'I sense strain — allow me to lighten it.'}`;
      case 'finance': return bal < 0 ? `Your balance is negative (${bal}), sir. I advise an immediate brake.` : `Balance ${bal}, sir. ${bal > 0 ? 'Acceptable discipline.' : 'On the edge.'}`;
      case 'study': return `You logged ${Math.round((life.studyMinutes || 0) / 60)}h of study, sir. ${(life.studyMinutes || 0) > 600 ? 'Excellent pace.' : 'I can raise your cognitive investment, if you command.'}`;
      case 'home': return pending > 0 ? `${pending} home tasks pending, sir. Chaos accumulates silently.` : 'The household is under control, sir.';
      case 'relations': return negl > 0 ? `${negl} relationships await your call, sir. Bonds are silent capital.` : 'All relationships active, sir. Well done.';
      default: return w ? `Mood ${w.mood}/10, energy ${w.energy}/10, sleep ${w.sleep_hours}h, sir. ${(w.sleep_hours || 0) < 7 ? 'I recommend a strict sleep protocol tonight.' : 'The body holds firm.'}` : 'No wellness data yet, sir.';
    }
  };
  const focusDomain = (d) => { setActiveDomain(d.id); const line = domainThought(d.id); setFullThought(line); lockenSpeak(line, lang); };
  const sendCommand = async (text) => {
    const cmd = (text || '').trim();
    if (!cmd || busy) return;
    setBusy(true); setActions([]);
    setFullThought(lang === 'ar' ? 'أعالج أمرك يا سيدي...' : 'Processing your command, sir...');
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_URL}/api/agent`, { method: 'POST', headers, body: JSON.stringify({ message: cmd, lang }) });
      const json = await res.json();
      const reply = json.reply || (lang === 'ar' ? 'تعذّر الوصول لمحركاتي يا سيدي.' : 'My engines are unreachable, sir.');
      setActions(json.actions || []);
      setLastEngine(json.engine || 'rules');
      setFullThought(reply);
      lockenSpeak(reply, lang);
    } catch { setFullThought(lang === 'ar' ? 'حدث خلل لحظي يا سيدي.' : 'A momentary glitch, sir.'); }
    setBusy(false);
  };
  const startListening = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    lockenStop();
    window.dispatchEvent(new Event('locken-mic-claim'));
    const rec = new SR();
    const releaseMic = claimMicrophone(() => { rec.onend = null; try { rec.abort(); } catch { /* already ended */ } setListening(false); voiceState('idle'); });
    rec.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
    rec.interimResults = false;
    rec.onresult = (e) => { const t2 = e.results[0][0].transcript; setCommand(t2); sendCommand(t2); };
    rec.onstart = () => voiceState('listening');
    rec.onend = () => { releaseMic(); voiceState('idle'); setListening(false); };
    rec.onerror = () => setListening(false);
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  };
  const cloud = ['gemini', 'cerebras', 'groq'].includes(lastEngine);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
      <div className="hud-grid4">
        <div className="glass-panel hud-panel hud-box">
          <div className="holo-label">{lang === 'ar' ? 'مجالات حياتك' : 'Life areas'}</div>
          <div className={busy ? 'core-thinking' : ''} style={{ position: 'relative', width: '100%', maxWidth: 320, aspectRatio: '1 / 1', margin: '0 auto' }}>
            <svg className="neural-links" viewBox="0 0 100 100" preserveAspectRatio="none">
              {domains.map((d) => {
                const rad = (d.angle * Math.PI) / 180;
                const x = 50 + 46 * Math.cos(rad); const y = 50 + 46 * Math.sin(rad);
                const st = domainStatus(d.id);
                return <line key={d.id} x1="50" y1="50" x2={x} y2={y} stroke={st.color} strokeWidth={st.w} vectorEffect="non-scaling-stroke" className={st.hot ? 'nl-hot' : 'nl-calm'} style={{ color: st.color }} />;
              })}
            </svg>
            <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: '60%', height: '60%' }}>
              <GlobeSVG />
            </div>
            {domains.map((d) => {
              const rad = (d.angle * Math.PI) / 180;
              const x = 50 + 46 * Math.cos(rad); const y = 50 + 46 * Math.sin(rad);
              const st = domainStatus(d.id);
              return (
                <button key={d.id} className="mind-node" onClick={() => focusDomain(d)}
                  style={{ left: `${x}%`, top: `${y}%`, borderColor: st.hot ? st.color : undefined, color: st.hot ? st.color : undefined, boxShadow: activeDomain === d.id ? `0 0 22px ${st.color}` : undefined, padding: '6px 10px', fontSize: '0.68rem' }}>
                  <span>{d.icon}</span>
                  <span>{d.label}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="glass-panel hud-panel hud-box">
          <div className="holo-label">{lang === 'ar' ? 'توازن يومك' : 'Daily balance'}</div>
          <VitalRadar riskPct={riskPct} riskColor={risk.color} loads={domainLoads} />
          <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', color: 'var(--muted)' }}>
            <span>AZ 217.4°</span>
            <span>RNG {totalHours}{hs}</span>
            <span style={{ color: risk.color }}>SIG {risk.label.toUpperCase()}</span>
          </div>
        </div>
        {/* ENERGY */}
        <div className="glass-panel hud-panel hud-box">
          <div className="holo-label">{lang === 'ar' ? 'الطاقة' : 'Energy'}</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1.4rem', paddingTop: '0.6rem' }}>
            {[
              { l: 'TIME', v: Math.min(totalHours / 168, 1) },
              { l: 'FIN', v: life?.finance?.summary ? Math.max(0, Math.min(1, (life.finance.summary.balance + 2000) / 4000)) : 0 },
              { l: 'REST', v: Math.max(0, Math.min(1, remaining / 80)) },
              { l: 'MOOD', v: (life?.wellness?.mood || 5) / 10 },
            ].map((b) => (
              <div key={b.l} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                <div className="energy-bar" style={{ display: 'flex', flexDirection: 'column-reverse', gap: 3, height: 110 }}>
                  {Array.from({ length: 12 }, (_, i) => (
                    <span key={i} style={{ width: 12, height: 6, background: (i / 12) <= b.v ? 'linear-gradient(90deg,var(--lk-brass),var(--lk-muted))' : 'color-mix(in srgb, var(--lk-brass) 8%, transparent)', boxShadow: (i / 12) <= b.v ? '0 0 8px color-mix(in srgb, var(--lk-brass) 50%, transparent)' : 'none' }} />
                  ))}
                </div>
                <span className="mono" style={{ fontSize: '0.6rem', color: 'var(--muted)' }}>{b.l}</span>
                <span className="mono" style={{ fontSize: '0.62rem', color: 'var(--cyan)' }}>{Math.round(b.v * 100)}%</span>
              </div>
            ))}
          </div>
        </div>
        {/* CORE */}
        <div className="glass-panel hud-panel hud-box">
          <div className="holo-label">{lang === 'ar' ? 'النواة' : 'Overview'}</div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '1.2rem', flexWrap: 'wrap' }}>
            <Gauge value={Math.round(totalHours)} max={168} label={lang === 'ar' ? 'ساعات' : 'Hours'} color="var(--lk-muted)" suffix={hs} />
            <Gauge value={riskPct} max={100} label={lang === 'ar' ? 'الخطر' : 'Risk'} color={risk.color} suffix="%" />
          </div>
          <div className="sys-line brain-core" style={{ color: risk.color }}>
            {lang === 'ar' ? `حالة النظام: ${risk.label === 'Low' ? 'مستقر' : risk.label === 'Medium' ? 'متوتر' : 'حرج'}` : `SYSTEM: ${risk.label === 'Low' ? 'STABLE' : risk.label === 'Medium' ? 'STRAINED' : 'CRITICAL'}`}
            <span className="mono"> // {totalHours}{hs} / 168{hs}</span>
          </div>
        </div>
      </div>
      {/* ذاكرة لوكين المرئية */}
      {logs.length > 0 && (
        <div className="hud-corners" style={{ padding: '0.8rem 1.1rem', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <span className="stream-head mono">{lang === 'ar' ? 'ذاكرة لوكين' : 'Locken MEMORY'}</span>
          {logs.slice(0, 3).map((log, i) => {
            const prev = logs[i + 1];
            const li = RISK_ORDER.indexOf(log.burnout_risk);
            const pi = prev ? RISK_ORDER.indexOf(prev.burnout_risk) : li;
            const arrow = li > pi ? '▲' : li < pi ? '▼' : '•';
            const col = log.burnout_risk === 'Critical' || log.burnout_risk === 'High' ? 'var(--lk-brass)' : log.burnout_risk === 'Medium' ? 'var(--lk-brass)' : 'var(--lk-brass)';
            return (
              <span key={log.id} className="mono" style={{ fontSize: '0.62rem', padding: '4px 10px', border: `1px solid var(--lk-line)`, color: col, borderRadius: 999 }}>
                {new Date(log.created_at).toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en')} · {log.burnout_risk} {arrow}
              </span>
            );
          })}
        </div>
      )}
      {/* تيار الوعي + مؤشر مستوى الوعي */}
      <div className="hud-corners" style={{ padding: '1.1rem 1.3rem', minHeight: 96 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="stream-head mono">{lang === 'ar' ? 'تيار الوعي' : 'CONSCIOUSNESS STREAM'}</div>
          {cloud && <ProcessingBadge en={lang === 'en'} />}
        </div>
        <p className="consciousness-text" style={{ margin: '0.45rem 0 0', color: 'var(--text)', lineHeight: 1.9, fontSize: '1.02rem' }}><TypedThought key={fullThought} text={fullThought} /></p>
        {busy && <div className="think-wave">{Array.from({ length: 24 }).map((_, i) => <span key={i} style={{ animationDelay: `${i * 0.05}s` }} />)}</div>}
        {actions.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {actions.map((a, i) => (
              a.status === 'pending' && a.proposal
                ? <AgentConfirmation key={a.proposal.id} proposal={a.proposal} en={lang === 'en'} confirm={async id => {
                  const response = await fetch(`${API_URL}/api/agent/confirm`, { method: 'POST', headers: await getAuthHeaders(), body: JSON.stringify({ id }) });
                  if (!response.ok && response.status !== 410) throw new Error('Confirmation unavailable');
                  return response.json();
                }} />
                : <span key={i} className="mono" style={{ fontSize: '0.72rem', padding: '4px 10px', borderRadius: 999, border: '1px solid color-mix(in srgb, var(--lk-brass) 35%, transparent)', background: 'color-mix(in srgb, var(--lk-brass) 7%, transparent)', color: 'var(--lk-ink)' }}>⚙️ {a.result}</span>
            ))}
          </div>
        )}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); sendCommand(command); setCommand(''); }} style={{ display: 'flex', gap: 8 }}>
        <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder={lang === 'ar' ? 'خاطب لوكينك... «وازن أسبوعي»، «سجل مصروف 50»' : 'Address your mind... "balance my week"'} style={{ ...fieldStyle, flex: 1, fontSize: '1.05rem' }} />
        <button type="button" onClick={startListening} disabled={busy || listening} style={{ padding: '12px 16px', background: listening ? 'color-mix(in srgb, var(--lk-brass) 15%, transparent)' : 'color-mix(in srgb, var(--lk-brass) 8%, transparent)', border: `1px solid ${listening ? 'color-mix(in srgb, var(--lk-brass) 50%, transparent)' : 'color-mix(in srgb, var(--lk-brass) 35%, transparent)'}`, color: listening ? 'var(--lk-brass)' : 'var(--lk-muted)', borderRadius: 10, cursor: 'pointer', fontSize: '1.1rem' }}>
          {listening ? '🎙️' : '🎤'}
        </button>
        <button type="submit" disabled={busy || !command.trim()} style={{ padding: '12px 26px', background: 'linear-gradient(90deg,var(--lk-brass),var(--lk-muted))', color: 'var(--lk-surface)', border: 'none', borderRadius: 10, fontWeight: 800, cursor: 'pointer' }}></button>
      </form>
    </div>
  );
}

function TypedThought({ text }) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    let i = 0;
    const timer = setInterval(() => {
      i += 2;
      setTyped(text.slice(0, i));
      if (i >= text.length) clearInterval(timer);
    }, 28);
    return () => clearInterval(timer);
  }, [text]);
  return typed;
}
