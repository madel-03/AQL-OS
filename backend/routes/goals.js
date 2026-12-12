import { Router } from 'express';

export function createGoalsRouter({ supabase, requireAuth }) {
  const router = Router();

  router.get('/goals', requireAuth, async (req, res) => {
    try {
      const { data: goals, error } = await supabase.from('goals').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false });
      if (error) throw error;
      const { data: commitments } = await supabase.from('commitments').select('goal_id, hours_per_week').eq('user_id', req.user.id).eq('status', 'active');
      const stats = {};
      (commitments || []).forEach((c) => {
        if (!c.goal_id) return;
        if (!stats[c.goal_id]) stats[c.goal_id] = { count: 0, hours: 0 };
        stats[c.goal_id].count += 1;
        stats[c.goal_id].hours += Number(c.hours_per_week || 0);
      });
      res.json({ goals: (goals || []).map((g) => ({ ...g, linked_count: stats[g.id]?.count || 0, linked_hours: stats[g.id]?.hours || 0 })) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/goals', requireAuth, async (req, res) => {
    try {
      const { title, target_date } = req.body || {};
      if (!title || typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'اسم الهدف مطلوب' });
      const payload = { user_id: req.user.id, title: title.trim() };
      if (target_date) payload.target_date = target_date;
      const { data, error } = await supabase.from('goals').insert(payload).select().single();
      if (error) throw error;
      res.json({ goal: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/goals/:id', requireAuth, async (req, res) => {
    try {
      const { title, target_date } = req.body || {};
      const payload = {};
      if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'اسم الهدف غير صحيح' });
        payload.title = title.trim();
      }
      if (target_date !== undefined) payload.target_date = target_date || null;
      if (Object.keys(payload).length === 0) return res.status(400).json({ error: 'لا توجد بيانات للتعديل' });
      const { data, error } = await supabase.from('goals').update(payload).eq('id', req.params.id).eq('user_id', req.user.id).select().single();
      if (error) {
        if (error.code === 'PGRST116') return res.status(404).json({ error: 'الهدف غير موجود' });
        throw error;
      }
      res.json({ goal: data });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/goals/:id', requireAuth, async (req, res) => {
    try {
      const { error } = await supabase.from('goals').delete().eq('id', req.params.id).eq('user_id', req.user.id).select().single();
      if (error) {
        if (error.code === 'PGRST116') return res.status(404).json({ error: 'الهدف غير موجود' });
        throw error;
      }
      res.json({ message: 'Goal deleted' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
