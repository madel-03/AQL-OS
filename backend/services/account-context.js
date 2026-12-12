export function normalizeCommitment(row) {
  return {
    id: row.id,
    title: row.title,
    hours_per_week: Math.round(Number(row.hours_per_week || 0) * 10) / 10,
    type: row.type,
    intensity: row.intensity,
    timeSlot: row.time_slot,
    flexible: !!row.flexible,
    goal_id: row.goal_id || null,
    status: row.status,
  };
}

export async function readCommitmentSummary(supabase, userId) {
  const { data: commitments } = await supabase.from('commitments').select('*').eq('user_id', userId).eq('status', 'active');
  const list = (commitments || []).map(normalizeCommitment);
  const totalHours = Math.round(list.reduce((s, c) => s + Number(c.hours_per_week || 0), 0) * 10) / 10;
  return { list, totalHours };
}

export async function fetchLifeData(supabase, userId) {
  try {
    const [fin, stu, home, rel, well] = await Promise.all([
      supabase.from('finance_entries').select('type, amount, category').eq('user_id', userId).limit(100),
      supabase.from('study_sessions').select('subject, duration_minutes').eq('user_id', userId).limit(50),
      supabase.from('home_tasks').select('title, status').eq('user_id', userId).limit(50),
      supabase.from('relationships').select('person_name, relation_type, last_contact, contact_frequency_days').eq('user_id', userId).limit(50),
      supabase.from('wellness_logs').select('mood, energy, sleep_hours').eq('user_id', userId).order('log_date', { ascending: false }).limit(7),
    ]);
    const finList = fin.data || [];
    const income = finList.filter((e) => e.type === 'income').reduce((s, e) => s + Number(e.amount), 0);
    const expense = finList.filter((e) => e.type === 'expense').reduce((s, e) => s + Number(e.amount), 0);
    return {
      finance: { income, expense, balance: income - expense, entries: finList },
      study: { total_minutes: (stu.data || []).reduce((s, e) => s + Number(e.duration_minutes), 0) },
      home: { pending_tasks: (home.data || []).filter((t) => t.status !== 'done').length },
      relationships: { count: (rel.data || []).length },
      wellness: (well.data || [])[0] || null,
    };
  } catch {
    return null;
  }
}
