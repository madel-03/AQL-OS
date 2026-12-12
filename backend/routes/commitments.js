import { Router } from 'express';
import { normalizeCommitment } from '../services/account-context.js';

export function createCommitmentsRouter({ supabase, requireAuth }) {
  const router = Router();

  router.get('/commitments', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('commitments').select('*').eq('user_id', req.user.id).eq('status', 'active').order('created_at', { ascending: false });
      if (error) throw error;
      res.json({ commitments: (data || []).map(normalizeCommitment) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/commitments', requireAuth, async (req, res) => {
    try {
      const { title, hours_per_week, type, intensity, timeSlot, flexible } = req.body || {};
      if (!title || typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'اسم الالتزام مطلوب' });
      const hours = Number(hours_per_week);
      if (Number.isNaN(hours) || hours <= 0 || hours > 168) return res.status(400).json({ error: 'عدد الساعات يجب أن يكون بين 1 و 168' });
      const { data, error } = await supabase.from('commitments').insert({ user_id: req.user.id, title: title.trim(), hours_per_week: hours, type: type || 'personal', intensity: intensity || 'medium', time_slot: timeSlot || 'morning', flexible: flexible !== false, status: 'active' }).select().single();
      if (error) throw error;
      res.json({ commitment: normalizeCommitment(data) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.patch('/commitments/:id', requireAuth, async (req, res) => {
    try {
      const { title, hours_per_week, type, intensity, timeSlot, flexible, goal_id } = req.body || {};
      const payload = {};
      if (title !== undefined) {
        if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'اسم الالتزام غير صحيح' });
        payload.title = title.trim();
      }
      if (hours_per_week !== undefined) {
        const h = Number(hours_per_week);
        if (Number.isNaN(h) || h <= 0 || h > 168) return res.status(400).json({ error: 'عدد الساعات يجب أن يكون بين 1 و 168' });
        payload.hours_per_week = h;
      }
      if (type !== undefined) {
        if (!['study', 'work', 'health', 'personal', 'sleep'].includes(type)) return res.status(400).json({ error: 'نوع الالتزام غير صحيح' });
        payload.type = type;
      }
      if (intensity !== undefined) {
        if (!['low', 'medium', 'high'].includes(intensity)) return res.status(400).json({ error: 'قيمة الحمل الذهني غير صحيحة' });
        payload.intensity = intensity;
      }
      if (timeSlot !== undefined) {
        if (!['morning', 'afternoon', 'evening', 'late_night', 'mixed'].includes(timeSlot)) return res.status(400).json({ error: 'قيمة الفترة الزمنية غير صحيحة' });
        payload.time_slot = timeSlot;
      }
      if (flexible !== undefined) payload.flexible = Boolean(flexible);
      if (goal_id !== undefined) {
        if (goal_id !== null) {
          const g = await supabase.from('goals').select('id').eq('id', goal_id).eq('user_id', req.user.id).maybeSingle();
          if (!g.data) return res.status(400).json({ error: 'الهدف غير موجود' });
        }
        payload.goal_id = goal_id;
      }
      if (Object.keys(payload).length === 0) return res.status(400).json({ error: 'لا توجد بيانات للتعديل' });
      const { data, error } = await supabase.from('commitments').update(payload).eq('id', req.params.id).eq('user_id', req.user.id).select().single();
      if (error) {
        if (error.code === 'PGRST116') return res.status(404).json({ error: 'الالتزام غير موجود' });
        throw error;
      }
      res.json({ commitment: normalizeCommitment(data) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.delete('/commitments/:id', requireAuth, async (req, res) => {
    try {
      const { error } = await supabase.from('commitments').update({ status: 'archived' }).eq('id', req.params.id).eq('user_id', req.user.id).select().single();
      if (error) {
        if (error.code === 'PGRST116') return res.status(404).json({ error: 'الالتزام غير موجود' });
        throw error;
      }
      res.json({ message: 'Commitment archived' });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
