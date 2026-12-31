import { randomUUID } from 'node:crypto';
import { taskFields } from '../../routes/tasks.js';

/* ========== محركات بحث مجانية (بدون مفاتيح) ========== */
async function wikipediaSearch(query, lang = 'ar') {
  const sub = lang === 'ar' ? 'ar' : 'en';
  const url = `https://${sub}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&utf8=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error('Wikipedia ' + res.status);
  const data = await res.json();
  return (data.query?.search || []).slice(0, 3).map((h) => ({
    source: 'Wikipedia',
    title: h.title,
    snippet: String(h.snippet || '').replace(/<[^>]+>/g, '').slice(0, 300),
    url: `https://${sub}.wikipedia.org/wiki/${encodeURIComponent(String(h.title).replace(/ /g, '_'))}`,
  }));
}

async function duckSearch(query) {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error('DuckDuckGo ' + res.status);
  const data = await res.json();
  const out = [];
  if (data.AbstractText) out.push({ source: 'DuckDuckGo', title: data.Heading || 'نتيجة', snippet: String(data.AbstractText).slice(0, 300), url: data.AbstractURL || '' });
  (data.RelatedTopics || []).slice(0, 3).forEach((t) => {
    if (t && t.Text) out.push({ source: 'DuckDuckGo', title: t.Text.slice(0, 60), snippet: t.Text.slice(0, 300), url: t.FirstURL || '' });
  });
  return out;
}

export async function braveSearch(query, lang) {
  const key = process.env.BRAVE_API_KEY;
  if (!key) return [];
  const params = new URLSearchParams({ q: query, count: '5', search_lang: lang === 'ar' ? 'ar' : 'en', text_decorations: 'false' });
  const response = await fetch(`https://api.search.brave.com/res/v1/web/search?${params}`, {
    headers: { 'X-Subscription-Token': key, Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return [];
  const data = await response.json();
  return (data.web?.results || []).filter(item => item.title && /^https?:\/\//i.test(item.url)).slice(0, 5)
    .map(item => ({ source: 'Brave', title: item.title, snippet: String(item.description || '').slice(0, 300), url: item.url }));
}

async function gatherWebResults(query, lang = 'ar') {
  const primary = await braveSearch(query, lang).catch(() => []);
  if (primary.length) return primary;
  const [wiki, duck] = await Promise.allSettled([wikipediaSearch(query, lang), duckSearch(query)]);
  return [
    ...(wiki.status === 'fulfilled' ? wiki.value : []),
    ...(duck.status === 'fulfilled' ? duck.value : []),
  ].slice(0, 5);
}

/* يبحث فقط إذا كانت الرسالة طلب بحث أو معرفة — يُستخدم في /api/chat */
export async function liveWebSearch(message, lang = 'ar') {
  const low = String(message || '').toLowerCase();
  const wants = /(ابحث|بحث|دور|فتش|search|find|look up|برنامج|برامج|program|software|تطبيق|موقع|أخبار|اخبار|news|wikipedia|ويكيبيديا|من هو|ما هو|who is|what is)/.test(low);
  if (!wants) return '';
  try {
    const results = await gatherWebResults(message, lang);
    return results.length ? JSON.stringify(results) : '';
  } catch (e) {
    return '';
  }
}

/* ========== سجل الأدوات ========== */
export const toolsRegistry = [
  {
    declaration: {
      name: 'list_tasks', description: 'Read up to 50 open personal tasks, earliest due first.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    execute: async (userId, args, { supabase }) => {
      const { data, error } = await supabase.from('personal_tasks').select('title,due_date')
        .eq('user_id', userId).eq('completed', false).order('due_date', { nullsFirst: false }).limit(50);
      if (error) throw error;
      return JSON.stringify(data);
    },
  },
  {
    declaration: {
      name: 'list_calendar', description: 'Read upcoming events in the next 7 days.',
      parameters: { type: 'OBJECT', properties: {} },
    },
    execute: async (userId, args, { readCalendar }) => {
      const now = Date.now();
      const calendar = await readCalendar(userId, new Date(now).toISOString(), new Date(now + 7 * 86400000).toISOString());
      if (!calendar.connected) throw new Error('Calendar disconnected');
      return JSON.stringify(calendar.events.slice(0, 50).map(({ title, start, end }) => ({ title: String(title).slice(0, 200), start, end })));
    },
  },
  {
    declaration: {
      name: 'create_task', description: 'Add a personal task. Omit due_date if no deadline was requested.',
      parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' }, due_date: { type: 'STRING', description: 'YYYY-MM-DD' }, notes: { type: 'STRING' } }, required: ['title'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data, error } = await supabase.from('personal_tasks').insert({ id: randomUUID(), user_id: userId, ...taskFields(args) })
        .select('title').single();
      if (error) throw error;
      return data.title;
    },
  },
  {
    declaration: {
      name: 'web_search',
      description: 'Search the live web for real-time information, news, people, topics. Use when the user asks to search or find something online.',
      parameters: { type: 'OBJECT', properties: { query: { type: 'STRING', description: 'what to search for' } }, required: ['query'] },
    },
    execute: async (userId, args, context) => {
      const q = String(args.query || '');
      const results = await gatherWebResults(q, context?.lang);
      if (!results.length) return `no web results found for "${q}"`;
      return 'LIVE WEB RESULTS: ' + JSON.stringify(results);
    },
  },
  {
    declaration: {
      name: 'find_software',
      description: 'Find and recommend software, programs or apps for a purpose, with real links. Use when the user asks for a program or app.',
      parameters: { type: 'OBJECT', properties: { purpose: { type: 'STRING', description: 'what the program should do' }, platform: { type: 'STRING', description: 'windows|mac|android|ios|web|any' } }, required: ['purpose'] },
    },
    execute: async (userId, args) => {
      const purpose = String(args.purpose || '');
      const platform = String(args.platform || 'any');
      const results = await gatherWebResults(`best free ${purpose} software for ${platform}`, 'en');
      if (!results.length) return `no software results found for "${purpose}"`;
      return 'SOFTWARE RESULTS: ' + JSON.stringify(results);
    },
  },
  {
    declaration: {
      name: 'add_commitment',
      description: 'Add a new weekly time commitment',
      parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' }, hours_per_week: { type: 'NUMBER' }, type: { type: 'STRING', description: 'study|work|health|personal|sleep' }, intensity: { type: 'STRING', description: 'low|medium|high' }, time_slot: { type: 'STRING', description: 'morning|afternoon|evening|late_night|mixed' } }, required: ['title', 'hours_per_week'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data, error } = await supabase.from('commitments').insert({ user_id: userId, title: String(args.title || 'التزام جديد'), hours_per_week: Number(args.hours_per_week || 1), type: ['study', 'work', 'health', 'personal', 'sleep'].includes(args.type) ? args.type : 'personal', intensity: ['low', 'medium', 'high'].includes(args.intensity) ? args.intensity : 'medium', time_slot: ['morning', 'afternoon', 'evening', 'late_night', 'mixed'].includes(args.time_slot) ? args.time_slot : 'mixed', flexible: true, status: 'active' }).select().single();
      if (error) throw error;
      return `added commitment "${data.title}" (${data.hours_per_week}h/week)`;
    },
  },
  {
    declaration: {
      name: 'reduce_hours',
      description: 'Reduce weekly hours of an existing commitment (match by title)',
      parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' }, new_hours: { type: 'NUMBER' } }, required: ['title', 'new_hours'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data: row, error: lookupError } = await supabase.from('commitments').select('*').eq('user_id', userId).eq('status', 'active').eq('title', args.title).maybeSingle();
      if (lookupError) throw lookupError;
      if (!row || Number(row.hours_per_week) <= args.new_hours) return { status: 'failed', result: 'No matching commitment to reduce' };
      const { error } = await supabase.from('commitments').update({ hours_per_week: Number(args.new_hours) }).eq('id', row.id).eq('user_id', userId).eq('title', args.title).eq('status', 'active').eq('hours_per_week', row.hours_per_week).select('id').single();
      if (error) throw error;
      return `reduced "${row.title}" to ${args.new_hours}h/week`;
    },
  },
  {
    declaration: {
      name: 'archive_commitment',
      description: 'Archive/remove an existing commitment (match by title)',
      parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' } }, required: ['title'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data: row, error: lookupError } = await supabase.from('commitments').select('*').eq('user_id', userId).eq('status', 'active').eq('title', args.title).maybeSingle();
      if (lookupError) throw lookupError;
      if (!row) return { status: 'failed', result: `commitment "${args.title}" not found` };
      const { error } = await supabase.from('commitments').update({ status: 'archived' }).eq('id', row.id).eq('user_id', userId).eq('title', args.title).eq('status', 'active').select('id').single();
      if (error) throw error;
      return `archived "${row.title}"`;
    },
  },
  {
    declaration: {
      name: 'create_goal',
      description: 'Create a strategic goal',
      parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' } }, required: ['title'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data, error } = await supabase.from('goals').insert({ user_id: userId, title: String(args.title || 'هدف جديد') }).select().single();
      if (error) throw error;
      return `created goal "${data.title}"`;
    },
  },
  {
    declaration: {
      name: 'add_expense',
      description: 'Record a financial expense or income',
      parameters: { type: 'OBJECT', properties: { amount: { type: 'NUMBER' }, kind: { type: 'STRING', description: 'expense|income' }, category: { type: 'STRING' } }, required: ['amount'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data, error } = await supabase.from('finance_entries').insert({ user_id: userId, type: args.kind === 'income' ? 'income' : 'expense', amount: Number(args.amount || 0), category: String(args.category || 'عام') }).select().single();
      if (error) throw error;
      return `recorded ${args.kind === 'income' ? 'income' : 'expense'} of ${args.amount} (${args.category || 'عام'})`;
    },
  },
  {
    declaration: {
      name: 'add_home_task',
      description: 'Add a home task',
      parameters: { type: 'OBJECT', properties: { title: { type: 'STRING' }, priority: { type: 'STRING', description: 'low|medium|high|urgent' } }, required: ['title'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data, error } = await supabase.from('home_tasks').insert({ user_id: userId, title: String(args.title || 'مهمة'), priority: String(args.priority || 'medium') }).select().single();
      if (error) throw error;
      return `added home task "${args.title}"`;
    },
  },
  {
    declaration: {
      name: 'log_study',
      description: 'Log a study session',
      parameters: { type: 'OBJECT', properties: { subject: { type: 'STRING' }, duration_minutes: { type: 'NUMBER' } }, required: ['subject', 'duration_minutes'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data, error } = await supabase.from('study_sessions').insert({ user_id: userId, subject: String(args.subject || 'دراسة'), duration_minutes: Number(args.duration_minutes || 0) }).select().single();
      if (error) throw error;
      return `logged ${args.duration_minutes}min study of "${args.subject}"`;
    },
  },
  {
    declaration: {
      name: 'mark_contact',
      description: 'Mark that the user contacted a person today',
      parameters: { type: 'OBJECT', properties: { person_name: { type: 'STRING' } }, required: ['person_name'] },
    },
    execute: async (userId, args, { supabase }) => {
      const { data: row, error: lookupError } = await supabase.from('relationships').select('id').eq('user_id', userId).eq('person_name', args.person_name).maybeSingle();
      if (lookupError) throw lookupError;
      if (!row) return { status: 'failed', result: `person "${args.person_name}" not found in relationships` };
      const { error } = await supabase.from('relationships').update({ last_contact: new Date().toISOString().slice(0, 10) }).eq('id', row.id).eq('user_id', userId).eq('person_name', args.person_name).select('id').single();
      if (error) throw error;
      return `marked contact with "${args.person_name}" today`;
    },
  },
];

// Metadata is kept alongside the actual executable tools. A model's schema is
// advisory; every invocation is checked again before executing server code.
const toolPolicies = {
  list_tasks: { risk: 'read', fields: {} },
  list_calendar: { risk: 'read', fields: {} },
  create_task: { risk: 'write', fields: { title: { maxLength: 200 }, due_date: { maxLength: 10 }, notes: { maxLength: 4000 } } },
  web_search: { risk: 'read', fields: { query: { maxLength: 500 } } },
  find_software: { risk: 'read', fields: { purpose: { maxLength: 500 }, platform: { enum: ['windows', 'mac', 'android', 'ios', 'web', 'any'] } } },
  add_commitment: { risk: 'write', fields: { title: { maxLength: 200 }, hours_per_week: { min: 0.01, max: 168 }, type: { enum: ['study', 'work', 'health', 'personal', 'sleep'] }, intensity: { enum: ['low', 'medium', 'high'] }, time_slot: { enum: ['morning', 'afternoon', 'evening', 'late_night', 'mixed'] } } },
  reduce_hours: { risk: 'write', fields: { title: { maxLength: 200, literalMatch: true }, new_hours: { min: 0, max: 168 } } },
  archive_commitment: { risk: 'write', fields: { title: { maxLength: 200, literalMatch: true } } },
  create_goal: { risk: 'write', fields: { title: { maxLength: 200 } } },
  add_expense: { risk: 'write', fields: { amount: { min: 0.01, max: 100000000 }, kind: { enum: ['expense', 'income'] }, category: { maxLength: 200 } } },
  add_home_task: { risk: 'write', fields: { title: { maxLength: 200 }, priority: { enum: ['low', 'medium', 'high', 'urgent'] } } },
  log_study: { risk: 'write', fields: { subject: { maxLength: 200 }, duration_minutes: { min: 1, max: 1440 } } },
  mark_contact: { risk: 'write', fields: { person_name: { maxLength: 200, literalMatch: true } } },
};

export function validateAgentTool(name, args) {
  const tool = toolsRegistry.find(item => item.declaration.name === name);
  const policy = toolPolicies[name];
  if (!tool || !policy) return { error: `unknown tool ${name}` };
  if (!args || typeof args !== 'object' || Array.isArray(args)) return { error: `tool ${name} failed: invalid arguments; no operation was performed` };
  const { properties, required = [] } = tool.declaration.parameters;
  for (const key of required) {
    const value = args[key];
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
      return { error: `tool ${name} failed: missing required argument ${key}; no operation was performed` };
    }
  }
  for (const [key, value] of Object.entries(args)) {
    const schema = properties[key];
    const rule = policy.fields[key];
    if (!Object.hasOwn(properties, key) || !rule) return { error: `tool ${name} failed: invalid argument ${key}; no operation was performed` };
    if (schema.type === 'STRING' && (typeof value !== 'string' || !value.trim() || value.length > (rule.maxLength || 200) || /[\u0000-\u001f\u007f]/.test(value) || (rule.literalMatch && /[%_\\]/.test(value)))) {
      return { error: `tool ${name} failed: invalid argument ${key}; no operation was performed` };
    }
    if (schema.type === 'NUMBER' && (typeof value !== 'number' || !Number.isFinite(value) || value < rule.min || value > rule.max)) {
      return { error: `tool ${name} failed: invalid argument ${key}; no operation was performed` };
    }
    if (rule.enum && !rule.enum.includes(value)) return { error: `tool ${name} failed: invalid argument ${key}; no operation was performed` };
  }
  if (name === 'create_task') {
    try { taskFields(args); } catch { return { error: 'tool create_task failed: invalid task' }; }
  }
  return { tool, risk: policy.risk };
}

export const agentToolCatalog = toolsRegistry.map(tool => ({
  name: tool.declaration.name,
  description: tool.declaration.description,
  parameters: tool.declaration.parameters,
  risk: toolPolicies[tool.declaration.name].risk,
}));

export const AGENT_TOOLS = toolsRegistry.map((t) => t.declaration);

const lowerSchema = (s) => {
  if (!s || typeof s !== 'object') return s;
  const out = { ...s };
  if (out.type) out.type = String(out.type).toLowerCase();
  if (out.properties) {
    const p = {};
    for (const k of Object.keys(out.properties)) p[k] = lowerSchema(out.properties[k]);
    out.properties = p;
  }
  return out;
};
export const getOpenAITools = () => toolsRegistry.map(tool => ({
  type: 'function',
  function: {
    name: tool.declaration.name,
    description: tool.declaration.description,
    parameters: lowerSchema(tool.declaration.parameters),
  },
}));

export const runAgentTool = async (userId, name, args, context) => {
  const { tool, risk, error } = validateAgentTool(name, args);
  if (error) return error;
  if (risk === 'write') {
    try {
      const proposal = await context.confirmations.propose(userId, name, args);
      return { status: 'pending', proposal, result: 'Awaiting user confirmation' };
    } catch {
      return `tool ${name} failed: could not save the proposal; no operation was performed`;
    }
  }
  try {
    return await tool.execute(userId, args, context);
  } catch (e) {
    console.error(`Error executing ${name}:`, e.message);
    return `tool ${name} failed: ${e.message}`;
  }
};
