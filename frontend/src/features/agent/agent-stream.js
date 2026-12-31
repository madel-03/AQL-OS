export async function readRun(response, receive) {
  if (!response.ok) throw new Error(response.status === 429 ? 'limit' : 'unavailable');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      if (done && buffer) lines.push(buffer);
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        receive(event);
        if (['done', 'question', 'error', 'review'].includes(event.type)) return;
      }
      if (done) throw new Error('interrupted');
    }
  } finally {
    reader.releaseLock();
  }
}

export function updateRun(run, event) {
  const state = { ...run, phase: event.type, active: event.index };
  switch (event.type) {
    case 'plan': return { ...state, steps: event.steps };
    case 'question': return { ...state, question: event.text };
    case 'summary': return { ...state, summary: event.text };
    case 'read': return { ...state, completed: [...run.completed, { ...run.steps[event.index], count: event.count, links: event.links }] };
    case 'review': return { ...state, next: event.next, steps: [...run.completed, ...event.next.steps] };
    case 'error': return { ...state, reason: event.reason };
    default: return state;
  }
}
