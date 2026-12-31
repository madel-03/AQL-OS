import { executeToolCalls } from './agent-execution.js';
import { AGENT_TOOLS, getOpenAITools } from './agent-tools.js';
import { chatProviders, geminiGenerate } from '../models.js';

const MAX_STEPS = 6;

export async function runAgent({ message, system, lang, handleTool, providers = chatProviders, gemini = geminiGenerate }) {
  const openAiTools = getOpenAITools();
  const actions = [];
  const awaitingConfirmation = () => actions.some(action => action.status === 'pending');
  // External results may inform a reply, never authorize another tool call.
  const receivedExternalData = () => actions.some(({tool}) => ['web_search', 'find_software', 'list_tasks', 'list_calendar'].includes(tool));
  let reply = '';
  const summarize = () => {
    if (awaitingConfirmation()) return lang === 'en' ? 'Review each proposed change and confirm the ones you want.' : 'راجع تفاصيل كل تغيير مقترح وأكّد اللي تبي تنفّذه.';
    if (reply) return reply;
    if (!actions.length) return lang === 'en' ? 'Done, sir.' : 'تم التنفيذ يا سيدي.';
    if (actions.length > 1 || actions.some(action => action.status !== 'completed')) {
      return actions.map(action => `[${action.status}] ${action.tool}: ${action.result}`).join('\n');
    }
    const m = String(actions[actions.length - 1].result || '').match(/RESULTS: (\[[\s\S]*\])$/);
    if (m) {
      try {
        const titles = JSON.parse(m[1]).slice(0, 3).map((r) => r.title).join('، ');
        return lang === 'en'
          ? `I found these for you, sir: ${titles}.`
          : `عثرت لك يا سيدي على: ${titles}. التفاصيل معروضة أمامك.`;
      } catch (e) { /* نتجاهل */ }
    }
    return String(actions[actions.length - 1].result);
  };

  // A tool attempt may have changed data. Never replay it with a different provider.
  for (const [engine, chat] of providers) {
    try {
      const messages = [{ role: 'user', content: message }];
      for (let step = 0; step < MAX_STEPS; step++) {
        const data = await chat(system, messages, receivedExternalData() ? undefined : openAiTools, true);
        const msg = data.choices?.[0]?.message;
        if (msg?.tool_calls?.length) {
          if (receivedExternalData()) break;
          messages.push({ role: 'assistant', content: null, tool_calls: msg.tool_calls });
          const results = await executeToolCalls(msg.tool_calls, handleTool, actions);
          if (awaitingConfirmation()) break;
          for (const { call, result } of results) messages.push({ role: 'tool', tool_call_id: call.id, content: result });
          continue;
        }
        reply = msg?.content || '';
        break;
      }
      if (reply || actions.length) {
        return { reply: summarize(), actions, engine };
      }
    } catch (error) {
      if (actions.length) return { reply: summarize(), actions, engine, partial: true };
      console.warn(engine, 'agent failed:', error.message);
    }
  }

  try {
    const contents = [{ role: 'user', parts: [{ text: message }] }];
    for (let step = 0; step < MAX_STEPS; step++) {
      const data = await gemini({
        system_instruction: { parts: [{ text: system }] },
        contents,
        ...(!receivedExternalData() && { tools: [{ function_declarations: AGENT_TOOLS }] }),
      });
      const parts = data.candidates?.[0]?.content?.parts || [];
      const calls = parts.filter(part => part.functionCall).map(part => part.functionCall);
      if (calls.length) {
        if (receivedExternalData()) break;
        const results = await executeToolCalls(calls, handleTool, actions);
        if (awaitingConfirmation()) break;
        contents.push({ role: 'model', parts });
        contents.push({ role: 'user', parts: results.map(({ call, result }) => ({ functionResponse: { name: call.name, response: { result } } })) });
        continue;
      }
      reply = parts.map(part => part.text || '').join('');
      break;
    }
    if (reply || actions.length) {
      return { reply: summarize(), actions, engine: 'gemini' };
    }
  } catch (gemErr) {
    if (actions.length) return { reply: summarize(), actions, engine: 'gemini', partial: true };
    console.log('❌ Gemini agent failed:', gemErr.message);
  }

  try {
    const data = await gemini({
      system_instruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: message }] }],
      generationConfig: { temperature: 0.8 },
    });
    reply = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (reply) return { reply, actions, engine: 'gemini-text' };
  } catch (error) {
    console.warn('Gemini text fallback failed:', error.message);
  }

  const emergencyReply = lang === 'en'
    ? 'Pardon me, sir — all cognitive engines are momentarily unreachable. Standing by for reconnection.'
    : 'عذرًا سيدي — محركات التفكير السحابية تشهد انقطاعاً لحظياً. في انتظار إعادة الاتصال.';
  return { reply: emergencyReply, actions: [], engine: 'emergency' };
}
