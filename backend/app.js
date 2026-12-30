import { randomUUID } from 'node:crypto';
import express from 'express';
import { createDocumentExportRouter } from './routes/document-export.js';
import { createLecturesRouter } from './routes/lectures.js';
import { createAttachmentsRouter } from './routes/attachments.js';
import { createDesktopAnalysisRouter } from './routes/desktop-analysis.js';
import { createResearchRouter } from './routes/research.js';
import { createDevicePlanRouter } from './routes/device-plan.js';
import { createScreenRequestRouter } from './routes/screen-requests.js';
import { companionRouter } from './routes/companion.js';
import { createCalendarRouter } from './routes/calendar.js';
import { calendarStore } from './stores/calendar-store.js';
import { createTasksRouter } from './routes/tasks.js';
import { createTelegramRouter } from './routes/telegram.js';
import { telegramStore } from './stores/telegram-store.js';
import { calendarReader } from './services/calendar-reader.js';
import { createTelegramReminderRouter } from './routes/telegram-reminders.js';
import { telegramReminderStore } from './stores/telegram-reminder-store.js';
import { createSpeechRouter } from './routes/speech.js';
import { configureHttp, createAuthMiddleware } from './http/middleware.js';
import { generateStructured, generateActionStructured } from './services/models.js';
import { classifyScreenRequest, generateAttachment, textAnswer, visionAnswer } from './services/device-models.js';
import { createProductsRouter } from './routes/products.js';
import { createCommitmentsRouter } from './routes/commitments.js';
import { createGoalsRouter } from './routes/goals.js';
import { createAnalysisRouter } from './routes/analysis.js';
import { createChatRouter } from './routes/chat.js';
import { createDirectiveRouter } from './routes/directive.js';
import { createSpeechOutputRouter } from './routes/speech-output.js';
import { createAgentRouter } from './routes/agent.js';
import { createLifeRouter } from './routes/life.js';

export function createApp({ supabase, usage, researchStore, telegramStorage = telegramStore(supabase) }) {
  const app = express();
  configureHttp(app);
  const requireAuth = createAuthMiddleware(supabase, usage);
  const calendar = calendarStore(supabase);
  const readCalendar = calendarReader({ store: calendar });

  // Opaque per-process marker for checking rolling deployments and restarts.
  const instance = researchStore?.instance ?? randomUUID();
  app.get('/api/health', (req, res) => res.set('X-Locken-Instance', instance).json({ status: 'ok', service: 'Locken backend' }));
  app.use('/api/documents', createDocumentExportRouter({ requireAuth }));
  app.use('/api/lectures', createLecturesRouter({ requireAuth }));
  app.use('/api/attachments', createAttachmentsRouter({ requireAuth, generate: generateAttachment }));
  app.use('/api/desktop/answer', createDesktopAnalysisRouter({ requireAuth, textAnswer, visionAnswer }));
  app.use('/api/research', createResearchRouter({ requireAuth, store: researchStore, generate: generateStructured }));
  app.use('/api/device/companion', companionRouter({ requireAuth, generate: generateActionStructured, supabase }));
  app.use('/api/device/screens', createScreenRequestRouter({ requireAuth, supabase, classify: classifyScreenRequest }));
  app.use('/api/device', createDevicePlanRouter({ requireAuth, generate: generateActionStructured }));
  app.use('/api/calendar', createCalendarRouter({ requireAuth, store: calendar, generate: generateActionStructured }));
  app.use('/api/tasks', createTasksRouter({ requireAuth, supabase, generate: generateActionStructured }));
  app.use('/api/speech', createSpeechRouter({ requireAuth }));
  app.use('/api/telegram/reminders', createTelegramReminderRouter({ requireAuth, store: telegramReminderStore(supabase), readCalendar }));
  app.use('/api/telegram', createTelegramRouter({ requireAuth, store: telegramStorage, readCalendar }));

  const context = { requireAuth, supabase };
  app.use('/api', createProductsRouter(context));
  app.use('/api', createCommitmentsRouter(context));
  app.use('/api', createGoalsRouter(context));
  app.use('/api', createAnalysisRouter(context));
  app.use('/api', createChatRouter(context));
  app.use('/api', createDirectiveRouter(context));
  app.use('/api', createSpeechOutputRouter(context));
  app.use('/api', createAgentRouter(context));
  app.use('/api', createLifeRouter(context));
  return app;
}
