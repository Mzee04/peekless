import { randomUUID } from "node:crypto";
import { handleInbound, tick, type Outgoing } from "../game/engine.js";
import { diceAnswer, estimate, seededRandom, type Estimate } from "../game/estimator.js";
import type { Store } from "../store/store.js";

// A SIMULATED round: a sample host and sample players text the real engine,
// in the "sim" realm, on a simulated clock. Nothing is sent to Linq. Every
// line it produces is labeled simulated; none of it is a real user.

export const SIM_LABEL = "SIMULATED";
const SAMPLE_NAMES = ["Ada", "Ben", "Chidi", "Dami", "Efe", "Funmi", "Gbenga", "Halima", "Ife", "Jide", "Kemi"];
const SAMPLE_GIFTS = [
  "a candle that smells like jollof",
  "two cinema tickets",
  "a tiny cactus",
  "fuzzy socks",
  "a puzzle with 1,000 pieces",
  "a mug that says 'I didn't peek'",
  "a phone stand",
  "chocolate, obviously",
  "a mini speaker",
  "a book of riddles",
  "a scarf",
];

export interface SimLine {
  minute: number; // simulated minutes since the round opened
  from: string;
  to: string;
  text: string;
  effect?: string;
}

export interface SimResult {
  label: typeof SIM_LABEL;
  seed: number;
  lines: SimLine[];
  players: number;
  truePeekers: number; // the simulator's hidden truth, never known to the engine
  answers: { n: number; yes: number };
  estimate: Estimate | null;
  engineMs: number[]; // wall time of each handleInbound call (engine + database, no network)
}

export async function playDemoRound(opts: { store: Store; seed: number; players?: number; peekRate?: number; start?: Date; runId?: string }): Promise<SimResult> {
  const players = Math.min(11, Math.max(3, opts.players ?? 5));
  const rand = seededRandom(opts.seed);
  const run = opts.runId ?? randomUUID().slice(0, 8);
  const t0 = opts.start ?? new Date();
  let now = t0;
  const id = (who: string) => `sim_${run}_${who}`;
  const label = new Map<string, string>([[id("host"), "Host"]]);
  const names = SAMPLE_NAMES.slice(0, players);
  names.forEach((n) => label.set(id(n), n));
  const lines: SimLine[] = [];
  const engineMs: number[] = [];
  const minute = () => Math.round((now.getTime() - t0.getTime()) / 60_000);
  const deps = () => ({ store: opts.store, realm: "sim" as const, now, botNumber: "the Peekless number" });

  const show = (outs: Outgoing[]) => {
    for (const o of outs) {
      lines.push({
        minute: minute(),
        from: "Peekless",
        to: label.get(o.personId) ?? "?",
        text: o.text,
        ...(o.effect ? { effect: `${o.effect.type}/${o.effect.name}` } : {}),
      });
    }
  };
  const say = async (who: string, text: string) => {
    lines.push({ minute: minute(), from: label.get(id(who)) ?? who, to: "Peekless", text });
    const t = performance.now();
    const h = await handleInbound(deps(), { personId: id(who), chatId: `simchat_${run}_${who}`, service: "iMessage", text });
    engineMs.push(performance.now() - t);
    show(h.replies);
    show(h.fanout);
    return h;
  };

  const opened = await say("host", "NEW 10m");
  const code = opened.replies[0]?.text.match(/PEEK-[A-Z0-9]{4}/)?.[0];
  if (!code) throw new Error("simulated round did not open");
  for (const n of names) await say(n, `JOIN ${code} ${n}`);
  for (let i = 0; i < names.length; i++) await say("host", `GIFT ${names[i]}: ${SAMPLE_GIFTS[i]}`);
  await say("host", "SEND");

  // Hidden truth: who swiped the ink early. Only the simulator knows this.
  const peekRate = opts.peekRate ?? 0.4;
  const peeked = new Map(names.map((n) => [n, rand() < peekRate]));

  now = new Date(t0.getTime() + 5 * 60_000);
  await say(names[0]!, "STATUS");
  now = new Date(t0.getTime() + 10 * 60_000);
  show(await tick(deps()));

  let yes = 0;
  for (const n of names) {
    now = new Date(now.getTime() + 30_000);
    const die = 1 + Math.floor(rand() * 6);
    const answer = diceAnswer(die, peeked.get(n)!);
    if (answer === "YES") yes++;
    await say(n, answer);
  }

  return {
    label: SIM_LABEL,
    seed: opts.seed,
    lines,
    players,
    truePeekers: [...peeked.values()].filter(Boolean).length,
    answers: { n: names.length, yes },
    estimate: estimate(yes, names.length),
    engineMs,
  };
}
