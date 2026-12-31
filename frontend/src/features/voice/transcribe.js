import { API_URL as API } from '../../lib/api-config';
import { supabase } from '../../lib/supabase';

export async function transcribeWake(blob, signal, language) {
  const { data } = await supabase.auth.getSession();
  if (!data.session || signal.aborted) throw new Error('No active session');
  const result = await fetch(`${API}/api/speech/transcribe?language=${language}`, {
    method: 'POST', body: blob,
    headers: { Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': blob.type },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)])
  });
  if (result.status === 422) return '';
  if (!result.ok) throw new Error('Transcription unavailable');
  return (await result.json()).text?.trim();
}
