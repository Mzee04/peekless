// SIMULATED rounds, offline. Nothing is sent to Linq and nobody real is involved.
//
//   npx tsx scripts/simulate_round.ts                 one simulated round, full transcript
//   npx tsx scripts/simulate_round.ts --seed 7 --players 8
//   npx tsx scripts/simulate_round.ts --accuracy      how close the dice estimate lands, by group size

import { estimate, simulate } from "../src/game/estimator.js";
import { playDemoRound, SIM_LABEL } from "../src/sim/demo.js";
import { createMemorySql } from "../src/store/pglite.js";
import { Store } from "../src/store/store.js";

const args = process.argv.slice(2);
const opt = (name: string, fallback: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback;
};

async function oneRound() {
  const seed = opt("seed", 20261219);
  const players = opt("players", 5);
  const store = new Store(await createMemorySql());
  const r = await playDemoRound({ store, seed, players, start: new Date("2026-12-19T12:00:00Z"), runId: "demo" });
  console.log(`=== ${SIM_LABEL} ROUND (seed ${seed}): sample host + ${r.players} sample players, simulated clock, no real messages ===\n`);
  for (const l of r.lines) {
    const fx = l.effect ? ` [${l.effect}]` : "";
    const body = l.text.replace(/\n/g, "\n" + " ".repeat(28));
    console.log(`[sim +${String(l.minute).padStart(2)}m] ${l.from.padEnd(8)} → ${l.to.padEnd(8)}${fx} ${body}`);
  }
  const e = r.estimate;
  console.log(`\n--- ${SIM_LABEL}: hidden truth vs. what the dice said ---`);
  console.log(`Players who peeked (known only to the simulator): ${r.truePeekers} of ${r.players}`);
  console.log(`YES answers: ${r.answers.yes} of ${r.answers.n}`);
  console.log(e ? `Dice estimate: about ${e.count} (95% range ${e.lowCount}–${e.highCount})` : "Dice estimate: none (too few answers)");
  const ms = [...r.engineMs].sort((a, b) => a - b);
  const median = ms[Math.floor(ms.length / 2)]!;
  console.log(`Engine time per inbound text (in-process Postgres, no network): median ${median.toFixed(1)} ms, max ${ms.at(-1)!.toFixed(1)} ms over ${ms.length} texts`);
}

function accuracy() {
  const rounds = opt("rounds", 10000);
  const p = opt("p", 0.3);
  const seed = opt("seed", 20261219);
  console.log(`=== ${SIM_LABEL} ACCURACY: ${rounds} simulated rounds per size, true peek rate ${p}, seed ${seed} ===`);
  console.log("players | mean |shown − true| | true count inside shown range | answers say YES (mean)");
  for (const size of [3, 4, 6, 8, 12, 30, 100]) {
    let absErr = 0;
    let inside = 0;
    let yesTotal = 0;
    for (let i = 0; i < rounds; i++) {
      const s = simulate(size, p, seed + size * 1_000_003 + i);
      const e = estimate(s.yes, size)!;
      absErr += Math.abs(e.count - s.peekers);
      if (s.peekers >= e.lowCount && s.peekers <= e.highCount) inside++;
      yesTotal += s.yes;
    }
    console.log(
      `${String(size).padStart(7)} | ${(absErr / rounds).toFixed(2).padStart(20)} | ${((100 * inside) / rounds).toFixed(1).padStart(28)}% | ${(yesTotal / rounds / size).toFixed(3)}`,
    );
  }
}

if (args.includes("--accuracy")) accuracy();
else await oneRound();
