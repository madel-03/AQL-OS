import { useEffect, useRef, useState } from 'react';

const tools = {
  add_commitment: ['إضافة التزام أسبوعي', 'Add weekly commitment'],
  reduce_hours: ['تغيير ساعات التزام', 'Change commitment hours'],
  archive_commitment: ['أرشفة التزام', 'Archive commitment'],
  create_goal: ['إضافة هدف', 'Create goal'],
  add_expense: ['تسجيل حركة مالية', 'Record financial entry'],
  add_home_task: ['إضافة مهمة منزلية', 'Add home task'],
  log_study: ['تسجيل جلسة دراسة', 'Log study session'],
  mark_contact: ['تسجيل تواصل اليوم', 'Record contact today'],
};
const fields = {
  title: 'العنوان', hours_per_week: 'الساعات أسبوعيًا', type: 'النوع', intensity: 'الشدة',
  time_slot: 'الفترة', new_hours: 'الساعات الجديدة', amount: 'المبلغ', kind: 'نوع الحركة',
  category: 'التصنيف', priority: 'الأولوية', subject: 'المادة', duration_minutes: 'المدة بالدقائق',
  person_name: 'اسم الشخص',
};
const messages = {
  submitting: ['جارٍ التأكيد…', 'Confirming…'],
  completed: ['تم التنفيذ', 'Completed'],
  failed: ['تعذّر تنفيذ التغيير', 'Change could not be applied'],
  unavailable: ['انتهت صلاحية الطلب أو لم يعد متاحًا', 'Request expired or unavailable'],
  executing: ['استلم الخادم التأكيد. تقدر تحدّث الحالة.', 'Confirmation received. Check the status again.'],
  uncertain: ['تعذّر التحقق من النتيجة. راجع السجل قبل طلب التغيير مرة ثانية.', 'Outcome unknown. Check your records before proposing this change again.'],
  retry: ['تعذّر استلام النتيجة. تقدر تعيد المحاولة بنفس الطلب.', 'No response received. Retry the same request.'],
};

export default function AgentConfirmation({ proposal, en, confirm }) {
  const [status, setStatus] = useState('pending');
  const [result, setResult] = useState('');
  const inFlight = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => setStatus(current => current === 'pending' ? 'unavailable' : current),
      Math.max(0, Date.parse(proposal.expires_at) - Date.now()));
    return () => clearTimeout(timer);
  }, [proposal.expires_at]);

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus('submitting');
    try {
      const outcome = await confirm(proposal.id);
      setStatus(Object.hasOwn(messages, outcome.status) ? outcome.status : 'retry');
      setResult(outcome.result || '');
    } catch {
      setStatus('retry');
    } finally {
      inFlight.current = false;
    }
  }
  const locale = en ? 1 : 0;
  const canConfirm = ['pending', 'executing', 'retry'].includes(status);
  return <section className="glass-panel" style={{ padding: '1rem', overflowWrap: 'anywhere' }}>
    <strong>{tools[proposal.tool]?.[locale] || proposal.tool}</strong>
    <dl>{Object.entries(proposal.args).map(([key, value]) => <div key={key}>
      <dt>{en ? key.replaceAll('_', ' ') : fields[key] || key}</dt>
      <dd><bdi>{String(value)}</bdi></dd>
    </div>)}</dl>
    {status === 'pending' && <p>{en ? 'Confirm by ' : 'أكّد قبل '}{new Date(proposal.expires_at).toLocaleTimeString(en ? 'en' : 'ar')}</p>}
    <p role="status">{messages[status]?.[locale]} {result}</p>
    {canConfirm && <button type="button" className="secondary-action" onClick={submit}>
      {status === 'executing' ? (en ? 'Check status' : 'تحديث الحالة') : (en ? 'Confirm change' : 'تأكيد التغيير')}
    </button>}
  </section>;
}
