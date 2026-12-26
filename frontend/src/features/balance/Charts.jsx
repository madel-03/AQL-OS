export function Gauge({ value, max, label, color, suffix = '', display }) {
  const pct = Math.max(0, Math.min(value / max, 1));
  const R = 52;
  const C = 2 * Math.PI * R;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
      <div style={{ position: 'relative', width: 130, height: 130 }}>
        <svg width="130" height="130" viewBox="0 0 130 130">
          <circle cx="65" cy="65" r={R} fill="none" stroke="color-mix(in srgb, var(--lk-brass) 10%, transparent)" strokeWidth="7" />
          <circle cx="65" cy="65" r={R + 8} fill="none" stroke="var(--lk-line)" strokeWidth="1" strokeDasharray="2 6" />
          {/* 👈 أضفنا كلاس gauge-circle هنا */}
          <circle cx="65" cy="65" r={R} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 65 65)"
            className="gauge-circle"
            style={{ filter: `drop-shadow(0 0 8px ${color})` }} />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontSize: display ? '1rem' : '1.5rem', fontWeight: 900, color, fontFamily: 'inherit', textShadow: 'none' }}>{display ?? value}{suffix}</div>
        </div>
      </div>
      <div style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>{label}</div>
    </div>
  );
}

export function Donut({ data, hs }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  const R = 45;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const slices = [];
  for (const segment of data.filter(item => item.value > 0)) {
    const length = segment.value / total * C;
    slices.push({ ...segment, length, offset });
    offset += length;
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem', flexWrap: 'wrap', justifyContent: 'center' }}>
      <svg width="150" height="150" viewBox="0 0 150 150" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="75" cy="75" r={R} fill="none" stroke="color-mix(in srgb, var(--lk-brass) 8%, transparent)" strokeWidth="16" />
        {slices.map((d) => (
          <circle key={d.label} cx="75" cy="75" r={R} fill="none" stroke={d.color} strokeWidth="16"
            strokeDasharray={`${d.length} ${C}`} strokeDashoffset={-d.offset}
            style={{ filter: `drop-shadow(0 0 6px ${d.color})`, transition: 'all 1s cubic-bezier(.4,0,.2,1)' }} />
        ))}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {data.map((d) => (
          <div key={d.label} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.85rem' }}>
            <span style={{ width: 10, height: 10, background: d.color, boxShadow: `0 0 8px ${d.color}`, transform: 'rotate(45deg)' }} />
            <span>{d.label}</span>
            <strong style={{ color: d.color, fontFamily: 'inherit', fontSize: '0.8rem' }}>{d.value}{hs}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function VBars({ data, hs }) {
  const M = Math.max(...data.map((d) => d.value), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: '16px', height: 160, paddingTop: '10px' }}>
      {data.map((d) => (
        <div key={d.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', height: '100%', justifyContent: 'flex-end' }}>
          <span style={{ fontSize: '0.72rem', color: d.color, fontFamily: 'inherit' }}>{d.value}{hs}</span>
          <div style={{
            width: 26,
            height: `${Math.max((d.value / M) * 82, 3)}%`,
            background: `linear-gradient(180deg, ${d.color}, transparent)`,
            borderTop: `2px solid ${d.color}`,
            boxShadow: `0 0 14px var(--lk-line)`,
            transition: 'height 1.2s cubic-bezier(.4,0,.2,1)',
          }} />
          <span style={{ fontSize: '0.68rem', color: 'var(--muted)' }}>{d.label}</span>
        </div>
      ))}
    </div>
  );
}

export function GlobeSVG() {
  const dots = Array.from({ length: 40 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    const r = 34 + ((i * 37) % 12);
    return { x: 50 + Math.cos(a) * r, y: 50 + Math.sin(a) * r * 0.9 };
  });
  return (
    // 👈 أضفنا كلاس globe-container هنا
    <svg viewBox="0 0 100 100" className="globe-container" style={{ width: '100%', height: '100%' }}>
      <circle cx="50" cy="50" r="46" fill="none" stroke="color-mix(in srgb, var(--lk-brass) 30%, transparent)" />
      <ellipse cx="50" cy="50" rx="46" ry="16" fill="none" stroke="var(--lk-line)" />
      <ellipse cx="50" cy="50" rx="46" ry="30" fill="none" stroke="color-mix(in srgb, var(--lk-brass) 12%, transparent)" />
      <ellipse cx="50" cy="50" rx="18" ry="46" fill="none" stroke="color-mix(in srgb, var(--lk-brass) 15%, transparent)" />
      <ellipse cx="50" cy="50" rx="32" ry="46" fill="none" stroke="color-mix(in srgb, var(--lk-brass) 10%, transparent)" />
      {/* 👈 أضفنا كلاس globe-dot للنقاط */}
      {dots.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r="1.2" fill="var(--cyan)" className="globe-dot" opacity={0.4 + ((i * 29) % 50) / 100} />)}
    </svg>
  );
}

export function VitalRadar({ riskPct, riskColor, loads }) {
  const rMain = 14 + (riskPct / 100) * 62;
  const aMain = -Math.PI / 4;
  const mx = 90 + Math.cos(aMain) * rMain;
  const my = 90 + Math.sin(aMain) * rMain;
  return (
    <div style={{ position: 'relative', width: 210, height: 210, margin: '0 auto' }}>
      <div className="radar-sweep" />
      <svg viewBox="0 0 180 180" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <circle cx="90" cy="90" r="78" fill="none" stroke="var(--lk-line)" strokeWidth="1" />
        <circle cx="90" cy="90" r="52" fill="none" stroke="color-mix(in srgb, var(--lk-brass) 15%, transparent)" strokeWidth="1" strokeDasharray="3 6" />
        <circle cx="90" cy="90" r="26" fill="none" stroke="color-mix(in srgb, var(--lk-brass) 12%, transparent)" strokeWidth="1" strokeDasharray="2 5" />
        <line x1="90" y1="12" x2="90" y2="168" stroke="color-mix(in srgb, var(--lk-brass) 10%, transparent)" />
        <line x1="12" y1="90" x2="168" y2="90" stroke="color-mix(in srgb, var(--lk-brass) 10%, transparent)" />
        <line x1="90" y1="90" x2={mx} y2={my} stroke={riskColor} strokeWidth="1" opacity="0.6" />
        {/* 👈 أضفنا radar-dot هنا */}
        <circle cx={mx} cy={my} r="4" fill={riskColor} className="blip radar-dot" />
        {loads.map((d, i) => {
          const a = (i / Math.max(loads.length, 1)) * Math.PI * 2 - Math.PI / 2;
          const r = 14 + d.value * 60;
          {/* 👈 أضفنا radar-dot هنا أيضاً للـ blips المتعددة */}
          return <circle key={i} cx={90 + Math.cos(a) * r} cy={90 + Math.sin(a) * r} r="2.5" fill={d.color} className="blip radar-dot" style={{ animationDelay: `${i * 0.3}s` }} />;
        })}
      </svg>
    </div>
  );
}
