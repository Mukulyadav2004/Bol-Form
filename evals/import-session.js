// Turn a research session export into eval cases.
//
//   node evals/import-session.js <S1_2026-12-08_1405.json> [cards.json] [--card A]
//
// cards.json defaults to evals/cards/re-kyc-cards.json: { cards: { A: { field: value, … } }, speakers: { S1: 'A' } }.
// Writes evals/cases/real-user-<speaker>-<date>.jsonl (source "real-user"). Cases where what was kept differs
// from the card are marked needs_label: true with the reason; fix their "expected" by hand (what the speaker
// actually said), delete needs_label, then run `npm run eval:cases` to give them a split.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { readdirSync } from 'node:fs';
import { cardFor, sessionToCases } from './lib/sessionCases.js';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : null;
};
const cardId = flag('card');
const force = args.includes('--force') && args.splice(args.indexOf('--force'), 1);
const [sessionPath, cardsPath = new URL('./cards/re-kyc-cards.json', import.meta.url).pathname] = args;
if (!sessionPath) {
  console.error('usage: node evals/import-session.js <session.json> [cards.json] [--card <id>] [--force]');
  process.exit(1);
}

const session = JSON.parse(readFileSync(sessionPath, 'utf8'));
if (session.format !== 'bol-form-session/1') throw new Error(`${sessionPath} is not a Bol-Form session export`);
const cards = JSON.parse(readFileSync(cardsPath, 'utf8'));
const formsDir = new URL('../src/forms/', import.meta.url);
const forms = readdirSync(formsDir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(new URL(f, formsDir), 'utf8')));

const { id, card } = cardFor(cards, session.speaker, cardId);
const { cases, flagged } = sessionToCases(session, card, { forms, cardId: id });

const date = String(session.startedAt).slice(0, 10);
const out = new URL(`./cases/real-user-${session.speaker}-${date}.jsonl`, import.meta.url);
if (existsSync(out) && !force) {
  console.error(`${out.pathname} exists (maybe labelled by hand). Re-run with --force to overwrite it.`);
  process.exit(1);
}
writeFileSync(out, cases.map((c) => JSON.stringify(c)).join('\n') + (cases.length ? '\n' : ''));
console.log(`${session.speaker} (card ${id}): ${session.turns.length} turns -> ${cases.length} cases, ${flagged} to label by hand -> evals/cases/real-user-${session.speaker}-${date}.jsonl`);
if (flagged) console.log('Label them: set "expected" to what was actually said, delete "needs_label", then npm run eval:cases.');
