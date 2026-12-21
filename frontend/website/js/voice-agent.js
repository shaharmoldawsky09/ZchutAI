// Pure logic of the voice agent: which tools exist, whether a call is valid, and the Realtime event shapes.
// No DOM and no network, so it is unit-tested in tests.html. The tool list mirrors backend/server/voice-config.js;
// the model only ever sees the backend copy, and this file re-checks every call before the page acts on it.

export const PAGES = {
  home: 'index.html', check: 'check.html', benefits: 'benefits.html',
  apply: 'apply.html', students: 'students.html', accessibility: 'accessibility.html',
};

// The only form fields the agent may fill. No identifiers, names, addresses or phone numbers.
export const CHECK_FIELDS = {
  days2026: { type: 'number', min: 0, max: 365 },
  days2025: { type: 'number', min: 0, max: 365 },
  priorOrder8Days: { type: 'number', min: 0, max: 820 },
  tier: { type: 'choice', options: ['A+', 'A', 'B', 'C', 'D', 'E'] },
  combat: { type: 'bool' },
  commandRole: { type: 'choice', options: ['none', 'mm', 'mp', 'magad'] },
  employee: { type: 'bool' },
  student: { type: 'bool' },
  youngestChildAge: { type: 'choice', options: ['99', '5', '14', '15', '17'] },
  specialNeedsChild: { type: 'bool' },
  birth2026: { type: 'bool' },
  movedDuringService: { type: 'bool' },
};

// Names of the Realtime events the page uses. Kept in one place so a rename at OpenAI is a one-line fix.
export const EVENTS = {
  toolCall: 'response.function_call_arguments.done',
  userTranscript: 'conversation.item.input_audio_transcription.completed',
  agentTranscript: 'response.output_audio_transcript.done',
  error: 'error',
};

const MAX_ARGS = 2000;
const NO_ARGS = new Set(['run_check', 'read_results']);

const fail = (error) => ({ ok: false, error });

// Turns one function call from the model into a checked action, or says why it is refused.
export function validateToolCall(name, rawArguments) {
  if (typeof rawArguments !== 'string' || rawArguments.length > MAX_ARGS) return fail('bad_arguments');
  let args;
  try { args = rawArguments.trim() === '' ? {} : JSON.parse(rawArguments); } catch { return fail('bad_arguments'); }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return fail('bad_arguments');
  const keys = Object.keys(args);

  if (NO_ARGS.has(name)) return keys.length ? fail('unexpected_arguments') : { ok: true, name, args: {} };

  if (name === 'go_to_page') {
    if (keys.length !== 1 || typeof args.page !== 'string' || !Object.hasOwn(PAGES, args.page)) return fail('unknown_page');
    return { ok: true, name, args: { page: args.page } };
  }

  if (name === 'set_check_field') {
    if (keys.length !== 2 || typeof args.field !== 'string' || typeof args.value !== 'string') return fail('bad_arguments');
    if (!Object.hasOwn(CHECK_FIELDS, args.field)) return fail('unknown_field');
    const value = coerceValue(CHECK_FIELDS[args.field], args.value.trim());
    return value === null ? fail('invalid_value') : { ok: true, name, args: { field: args.field, value } };
  }

  return fail('unknown_tool');
}

// Returns the value as the form control expects it, or null when it is out of range.
export function coerceValue(spec, text) {
  if (spec.type === 'number') {
    if (!/^\d{1,4}$/.test(text)) return null;
    const n = Number(text);
    return n >= spec.min && n <= spec.max ? String(n) : null;
  }
  if (spec.type === 'bool') return text === 'yes' || text === 'no' ? text : null;
  return spec.options.includes(text) ? text : null;
}

// Reads a data-channel message. Returns { callId, name, arguments } for a finished tool call, else null.
export function parseToolEvent(raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return null; }
  if (msg?.type !== EVENTS.toolCall) return null;
  if (typeof msg.call_id !== 'string' || typeof msg.name !== 'string') return null;
  return { callId: msg.call_id, name: msg.name, arguments: msg.arguments };
}

// The two events that hand a tool result back and ask the model to continue.
export function toolResultEvents(callId, result) {
  return [
    { type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output: JSON.stringify(result) } },
    { type: 'response.create' },
  ];
}

// The text to show in the transcript for an event, or null. Always shown as plain text.
export function transcriptOf(raw) {
  let msg;
  try { msg = JSON.parse(raw); } catch { return null; }
  if (msg?.type === EVENTS.userTranscript && typeof msg.transcript === 'string') return { who: 'user', text: msg.transcript.trim() };
  if (msg?.type === EVENTS.agentTranscript && typeof msg.transcript === 'string') return { who: 'agent', text: msg.transcript.trim() };
  return null;
}
