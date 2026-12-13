// The LLM's job for one answer: say what the person meant for ONE form field, as JSON. Our rules then check and
// decide (src/engine/llmRoute.js); the LLM never fills the form by itself. Pure: no fetch, no env. Used by the
// server (/api/llm builds the prompt there, so the endpoint can't be used as an open proxy) and by tests.

/** What kind of answer a field takes, for the prompt and the reply schema. Null: the LLM is never used. */
export function llmKind(field) {
  if (!field) return null;
  switch (field.type) {
    case 'keypad':
    case 'pan':
    case 'derived':
      return null; // typed on the keypad, never spoken
    case 'choice':
      return field.multiple ? 'multi' : 'choice';
    case 'band':
      return 'income';
    case 'yesno':
      return field.mobile_only ? 'change' : 'yesno';
    case 'address_part':
      return field.slot === 'village' ? 'place' : 'address';
    case 'text':
      return field.place ? 'place' : 'text';
    case 'address':
      return 'address';
    case 'name':
    case 'date':
    case 'mobile':
    case 'pin':
    case 'amount':
    case 'months':
      return field.type;
    default:
      return null;
  }
}

export const KINDS = ['choice', 'multi', 'income', 'yesno', 'change', 'place', 'address', 'text', 'name', 'date', 'mobile', 'pin', 'amount', 'months'];
export const HANDOFF_REASONS = ['taboo', 'unknown_dob', 'defer_to_card'];
export const PERIODS = ['year', 'month', 'day', 'unknown'];

export const SYSTEM_PROMPT = `You read ONE spoken answer from an elderly person at an Indian bank counter (Hindi, Hinglish or a Hindi dialect, as written down by speech recognition) and say what it means for ONE form field. Reply with JSON only, in the given schema.

Rules:
- Use only what the person said. Never invent or complete digits, names or places. If you would have to guess, reply {"status":"ambiguous"}.
- "evidence" is the exact words of the transcript that carry the answer, copied character for character (same script, same spelling).
- Negation: an option said with ना, नहीं, न, नी, कोनी, नाहीं, "ना है", "नहीं है", not or no is NOT chosen ("आधार कार्ड तो ना है" means no Aadhaar). Choose only options said positively ("हाँ वोटर आईडी है" means voter). If every option mentioned is negated, reply ambiguous.
- Self-correction: when the person corrects themself (नहीं नहीं, मतलब, सॉरी, "X नहीं, Y"), keep only the last value. Never add or combine the two.
- choice: value is one allowed option id.
- multi (source of funds): value is the list of every option id said positively ("पेंशन और थोड़ी खेती" gives both).
- yesno: "yes" or "no".
- change ("has your address or mobile number changed?"): "yes" if the address changed or something changed, "mobile" if only the mobile number changed, "no" if nothing changed.
- place: only the place name(s) as said, without lead-ins or fillers (मेरा, हमारा, गांव, शहर, है, जी, रहते हैं). A village said with a town, city or district: the village first, then ", ", then the other ("मेरा गांव बलेवा है और शहर गुरुग्राम है" gives "बलेवा, गुरुग्राम").
- address, text, name: only the words of the value, as said, without fillers. Keep relation words of a landmark ("मंदिर के पास").
- income: amount in rupees as a number (सवा लाख = 125000, डेढ़ लाख = 150000, "एक पॉइंट दो पांच लाख" = 125000). period: "year", "month" (महीने, महीना, monthly, a monthly pension), "day" (रोज़, दिहाड़ी, दिन का) or "unknown" when not said. A range ("1 लाख से 1.25 लाख", "दो-तीन लाख") sets is_range true with min and max. Never give a bracket.
- date: DD/MM/YYYY. mobile, pin, amount: digits only, and only digits the person said.
- handoff: "taboo" if the person starts saying an Aadhaar number, an OTP, a PIN or a password; "unknown_dob" if they don't know their date of birth; "defer_to_card" if they say to copy it from a card or a document.`;

const LIMITS = { question: 300, transcript: 400, options: 16, label: 80 };
const ID = /^[a-z0-9_]{1,32}$/;

/**
 * The request the client sends: { fieldId, kind, question, transcript, options: [{ id, label }] }. Checked and
 * trimmed here, so a caller can't send a prompt of its own. Throws on anything else.
 */
export function cleanRequest(body) {
  if (!body || typeof body !== 'object') throw new Error('bad request');
  const kind = String(body.kind ?? '');
  if (!KINDS.includes(kind)) throw new Error('bad kind');
  const transcript = String(body.transcript ?? '').trim().slice(0, LIMITS.transcript);
  if (!transcript) throw new Error('empty transcript');
  const fieldId = ID.test(String(body.fieldId ?? '')) ? String(body.fieldId) : 'field';
  const question = String(body.question ?? '').slice(0, LIMITS.question);
  const options = (Array.isArray(body.options) ? body.options : [])
    .slice(0, LIMITS.options)
    .filter((o) => o && ID.test(String(o.id ?? '')))
    .map((o) => ({ id: String(o.id), label: String(o.label ?? '').slice(0, LIMITS.label) }));
  if ((kind === 'choice' || kind === 'multi') && !options.length) throw new Error('no options');
  return { fieldId, kind, question, transcript, options };
}

/** The JSON schema of the reply for one kind of field (a subset Gemini and OpenAI-style servers both accept). */
export function replySchema(kind, options = []) {
  const ids = options.map((o) => o.id);
  const properties = {
    status: { type: 'string', enum: ['ok', 'handoff', 'ambiguous'] },
    evidence: { type: 'string' },
    reason: { type: 'string', enum: HANDOFF_REASONS },
  };
  if (kind === 'choice') properties.value = { type: 'string', enum: ids };
  else if (kind === 'multi') properties.value = { type: 'array', items: { type: 'string', enum: ids } };
  else if (kind === 'yesno') properties.value = { type: 'string', enum: ['yes', 'no'] };
  else if (kind === 'change') properties.value = { type: 'string', enum: ['yes', 'no', 'mobile'] };
  else if (kind === 'income') {
    Object.assign(properties, {
      amount: { type: 'number' },
      period: { type: 'string', enum: PERIODS },
      is_range: { type: 'boolean' },
      min: { type: 'number' },
      max: { type: 'number' },
    });
  } else properties.value = { type: 'string' };
  return { type: 'object', properties, required: ['status'] };
}

/** { system, user, schema } for one cleaned request. */
export function buildPrompt(request) {
  const { fieldId, kind, question, transcript, options } = request;
  const lines = [`Field: ${kind} (${fieldId})`];
  if (question) lines.push(`Question asked: ${question}`);
  if (options.length) lines.push(`Options (id = label): ${options.map((o) => `${o.id} = ${o.label}`).join('; ')}`);
  lines.push(`Transcript: «${transcript}»`);
  return { system: SYSTEM_PROMPT, user: lines.join('\n'), schema: replySchema(kind, options) };
}
