import { describe, expect, it } from "vitest";
import { playDemoRound, SIM_LABEL } from "../src/sim/demo.js";
import { createMemorySql } from "../src/store/pglite.js";
import { Store } from "../src/store/store.js";

describe("simulated demo round", () => {
  it("plays a full round through the real engine, labeled simulated and kept in the sim realm", async () => {
    const sql = await createMemorySql();
    const r = await playDemoRound({ store: new Store(sql), seed: 20261219, players: 5, start: new Date("2026-12-19T12:00:00Z"), runId: "t" });
    expect(r.label).toBe(SIM_LABEL);
    expect(r.answers.n).toBe(5);
    expect(r.lines.filter((l) => l.effect === "bubble/invisible")).toHaveLength(5);
    expect(r.lines.filter((l) => l.effect === "screen/confetti")).toHaveLength(5);
    expect(r.lines.at(-1)!.text).toMatch(/The dice say anywhere from \d to 5 of 5 peeked[\s\S]*Best guess: about \d\./);
    const { rows } = await sql.query<{ realm: string }>("select distinct realm from rounds union select distinct realm from people");
    expect(rows.map((x) => x.realm)).toEqual(["sim"]);
  });

  it("is reproducible for a given seed", async () => {
    const run = async () =>
      playDemoRound({ store: new Store(await createMemorySql()), seed: 7, players: 6, start: new Date("2026-12-19T12:00:00Z"), runId: "x" });
    const [a, b] = [await run(), await run()];
    expect(a.truePeekers).toBe(b.truePeekers);
    expect(a.answers).toEqual(b.answers);
  });
});
