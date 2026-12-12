import { Router } from 'express';

export function createLifeRouter({ supabase, requireAuth }) {
  const router = Router();

  router.get('/finance', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('finance_entries').select('*').eq('user_id', req.user.id).order('entry_date', { ascending: false }).limit(50);
      if (error) throw error;
      const list = data || [];
      const income = list.filter((e) => e.type === 'income').reduce((s, e) => s + Number(e.amount), 0);
      const expense = list.filter((e) => e.type === 'expense').reduce((s, e) => s + Number(e.amount), 0);
      res.json({ entries: list, summary: { income, expense, balance: income - expense } });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/finance', requireAuth, async (req, res) => {
    try {
      const { type, amount, category, note } = req.body || {};
      if (!['income', 'expense'].includes(type)) return res.status(400).json({ error: 'نوع غير صحيح' });
      const amt = Number(amount);
      if (!amt || amt <= 0) return res.status(400).json({ error: 'مبلغ غير صحيح' });
      const { data, error } = await supabase.from('finance_entries').insert({ user_id: req.user.id, type, amount: amt, category: category || 'other', note: note || null }).select().single();
      if (error) throw error;
      res.json({ entry: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/study', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('study_sessions').select('*').eq('user_id', req.user.id).order('session_date', { ascending: false }).limit(50);
      if (error) throw error;
      const total = (data || []).reduce((s, e) => s + Number(e.duration_minutes), 0);
      res.json({ sessions: data || [], total_minutes: total });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/study', requireAuth, async (req, res) => {
    try {
      const { subject, duration_minutes, quality, notes } = req.body || {};
      if (!subject || !subject.trim()) return res.status(400).json({ error: 'المادة مطلوبة' });
      const dur = Number(duration_minutes);
      if (!dur || dur <= 0) return res.status(400).json({ error: 'مدة غير صحيحة' });
      const { data, error } = await supabase.from('study_sessions').insert({ user_id: req.user.id, subject: subject.trim(), duration_minutes: dur, quality: quality || 'medium', notes: notes || null }).select().single();
      if (error) throw error;
      res.json({ session: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/home', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('home_tasks').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false });
      if (error) throw error;
      res.json({ tasks: data || [] });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/home', requireAuth, async (req, res) => {
    try {
      const { title, room, priority } = req.body || {};
      if (!title || !title.trim()) return res.status(400).json({ error: 'العنوان مطلوب' });
      const { data, error } = await supabase.from('home_tasks').insert({ user_id: req.user.id, title: title.trim(), room: room || null, priority: priority || 'medium' }).select().single();
      if (error) throw error;
      res.json({ task: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/home/:id', requireAuth, async (req, res) => {
    try {
      const { status } = req.body || {};
      if (!['pending', 'in_progress', 'done'].includes(status)) return res.status(400).json({ error: 'حالة غير صحيحة' });
      const { data, error } = await supabase.from('home_tasks').update({ status }).eq('id', req.params.id).eq('user_id', req.user.id).select().single();
      if (error) throw error;
      res.json({ task: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/relationships', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('relationships').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false });
      if (error) throw error;
      res.json({ people: data || [] });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/relationships', requireAuth, async (req, res) => {
    try {
      const { person_name, relation_type, contact_frequency_days, notes } = req.body || {};
      if (!person_name || !person_name.trim()) return res.status(400).json({ error: 'الاسم مطلوب' });
      const { data, error } = await supabase.from('relationships').insert({ user_id: req.user.id, person_name: person_name.trim(), relation_type: relation_type || 'friend', contact_frequency_days: Number(contact_frequency_days) || 7, notes: notes || null }).select().single();
      if (error) throw error;
      res.json({ person: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.get('/wellness', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('wellness_logs').select('*').eq('user_id', req.user.id).order('log_date', { ascending: false }).limit(30);
      if (error) throw error;
      res.json({ logs: data || [] });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/wellness', requireAuth, async (req, res) => {
    try {
      const { mood, energy, sleep_hours, exercise_minutes, note } = req.body || {};
      const { data, error } = await supabase.from('wellness_logs').insert({ user_id: req.user.id, mood: Number(mood) || 5, energy: Number(energy) || 5, sleep_hours: Number(sleep_hours) || null, exercise_minutes: Number(exercise_minutes) || 0, note: note || null }).select().single();
      if (error) throw error;
      res.json({ log: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
