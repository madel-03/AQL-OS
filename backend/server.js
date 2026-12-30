import { dailyUsage } from './http/usage.js';
import { researchStore } from './stores/research-store.js';
import { researchFailure } from './routes/research.js';
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { createApp } from './app.js';
import { registerTelegramWebhook } from './routes/telegram.js';
import { telegramStore } from './stores/telegram-store.js';

const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(process.env.SUPABASE_URL, serviceKey);
const telegramStorage = telegramStore(supabase);
const research = researchStore(supabase);
const app = createApp({ supabase, telegramStorage, usage: dailyUsage(supabase), researchStore: research });

async function recoverResearch() {
  try { await research.recover(stage => researchFailure(new Error('Server restarted'), stage)); }
  catch { console.warn('Research recovery unavailable. Retrying in 30 seconds.'); }
  finally { setTimeout(recoverResearch, 30_000).unref(); }
}
void recoverResearch();

void registerTelegramWebhook().then(ready => { if (ready) console.log('Telegram webhook ready'); }).catch(() => console.warn('Telegram setup failed; check bot username and environment settings.'));
const telegramCleanup = setInterval(() => { if (process.env.TELEGRAM_BOT_TOKEN) void telegramStorage.cleanup().catch(() => {}); }, 3600000);
telegramCleanup.unref();

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`Server is running on port ${PORT}`));
