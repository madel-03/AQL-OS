import { useLang } from '../../lib/lang';
import { ProcessingBadge } from '../../components/Privacy';
export function BrainPanels({ result }) {
  const { lang } = useLang();
  if (!result) return null;
  const cloud = ['gemini', 'groq', 'cerebras'].includes(result.thinking_source);
  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        {cloud ? <ProcessingBadge en={lang === 'en'} /> : <small>{lang === 'en' ? 'Rule-based analysis' : 'تحليل بالقواعد'}</small>}
      </div>
      {result.detective_question && (
        <div className="glass-panel deduction-panel" style={{ padding: '1.8rem' }}>
          <h4 style={{ marginTop: 0, color: 'var(--lk-brass)', fontSize: '1.15rem' }}>سؤال لوكين:</h4>
          <p style={{ margin: 0, fontSize: '1.1rem', lineHeight: 1.8, color: 'var(--lk-ink)', fontStyle: 'italic' }}>"{result.detective_question}"</p>
        </div>
      )}
      {result.recommendation && (
        <div className="glass-panel hud-panel" style={{ padding: '1.8rem' }}>
          <h4 style={{ marginTop: 0, color: 'var(--lk-muted)', fontSize: '1.15rem' }}>🧭 توصية لوكين التنفيذية:</h4>
          <p style={{ margin: 0, fontSize: '1.05rem', lineHeight: 1.8, color: 'var(--lk-ink)' }}>{result.recommendation}</p>
        </div>
      )}
    </>
  );
}
