export const emptyCommitment = { title: '', hours_per_week: 10, type: 'personal', intensity: 'medium', timeSlot: 'morning', flexible: true };

export const typeLabels = { study: 'دراسة', work: 'عمل', health: 'صحة', personal: 'شخصي', sleep: 'نوم' };

export const typeColors = { study: 'var(--lk-brass)', work: 'var(--lk-brass)', health: 'var(--lk-muted)', personal: 'var(--lk-brass)', sleep: 'var(--lk-muted)' };

export const slotLabels = { morning: 'صباحي', afternoon: 'ظهراً', evening: 'مسائي', late_night: 'ليل متأخر', mixed: 'مختلط' };

export const barWidth = (hours) => `${Math.max(0, Math.min((hours / 168) * 100, 100))}%`;

export function riskOf(totalHours) {
  if (totalHours > 110) return { label: 'Critical', color: 'var(--lk-brass)' };
  if (totalHours > 90) return { label: 'High', color: 'var(--lk-brass)' };
  if (totalHours > 75) return { label: 'Medium', color: 'var(--lk-brass)' };
  return { label: 'Low', color: 'var(--lk-muted)' };
}
