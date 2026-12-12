import { Router } from 'express';
import { fetchLifeData } from '../services/account-context.js';
import { askBaseerBrain } from '../services/analysis.js';

export function createAnalysisRouter({ supabase, requireAuth }) {
  const router = Router();

  router.get('/analysis-logs', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('analysis_logs').select('*').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(30);
      if (error) throw error;
      res.json({ logs: data || [] });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/simulate', requireAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const lang = body.lang === 'en' ? 'en' : 'ar';
      const currentCommitments = Array.isArray(body.currentCommitments) ? body.currentCommitments : [];
      const newCommitment = body.newCommitment || {};
      const currentHours = currentCommitments.reduce((s, c) => s + Number(c.hours_per_week || 0), 0);
      const addedHours = Number(newCommitment.hours_per_week || 0);
      const projectedTotal = Math.round((currentHours + addedHours) * 10) / 10;
      const remainingHours = Math.round((168 - projectedTotal) * 10) / 10;
      const highHours = currentCommitments.filter((c) => c.intensity === 'high').reduce((s, c) => s + Number(c.hours_per_week || 0), 0);
      const rigidHours = currentCommitments.filter((c) => !c.flexible).reduce((s, c) => s + Number(c.hours_per_week || 0), 0);
      const lateHours = currentCommitments.filter((c) => c.timeSlot === 'late_night').reduce((s, c) => s + Number(c.hours_per_week || 0), 0);

      const { data: memory } = await supabase.from('analysis_logs').select('burnout_risk, main_insight').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(3);
      const life = await fetchLifeData(supabase, req.user.id);

      const evidence = {
        current_commitments: currentCommitments,
        new_commitment: newCommitment,
        metrics: { current_hours: Math.round(currentHours * 10) / 10, added_hours: addedHours, projected_total: projectedTotal, remaining_hours: remainingHours, high_intensity_hours: highHours, rigid_hours: rigidHours, late_night_hours: lateHours },
        history: memory || [],
        life: life || null,
      };

      let brain = await askBaseerBrain(evidence, lang);

      const simulationResults = {
        current_hours: Math.round(currentHours * 10) / 10,
        added_hours: addedHours,
        projected_total: projectedTotal,
        remaining_hours: remainingHours,
        burnout_risk: brain.burnout_risk || 'Medium',
        main_insight: brain.main_insight || '',
        detective_question: brain.detective_question || '',
        recommendation: brain.recommendation || '',
        deductions: brain.deductions || [],
        thinking_source: 'ai',
      };

      await supabase.from('analysis_logs').insert({ user_id: req.user.id, burnout_risk: simulationResults.burnout_risk, main_insight: simulationResults.main_insight, projected_total: projectedTotal });
      res.json({ simulation_results: simulationResults });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
