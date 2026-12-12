export const emptyCommitment = { title: '', hours_per_week: 10, type: 'personal', intensity: 'medium', timeSlot: 'morning', flexible: true };

export const typeLabels = { study: 'دراسة', work: 'عمل', health: 'صحة', personal: 'شخصي', sleep: 'نوم' };

export const typeColors = { study: '#38bdf8', work: '#f59e0b', health: '#10b981', personal: '#c084fc', sleep: '#64748b' };

export const slotLabels = { morning: 'صباحي', afternoon: 'ظهراً', evening: 'مسائي', late_night: 'ليل متأخر', mixed: 'مختلط' };

export const barWidth = (hours) => `${Math.max(0, Math.min((hours / 168) * 100, 100))}%`;

export function riskOf(totalHours) {
  if (totalHours > 110) return { label: 'Critical', color: '#ef4444' };
  if (totalHours > 90) return { label: 'High', color: '#f59e0b' };
  if (totalHours > 75) return { label: 'Medium', color: '#f59e0b' };
  return { label: 'Low', color: '#10b981' };
}
