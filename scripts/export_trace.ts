// Writes a redacted trace of real turns on the live number to traces/.
//   npx tsx --env-file=.env.local scripts/export_trace.ts <since ISO> <until ISO> <file name> "<title>"
// Text comes from /api/trace, already redacted on the server (no numbers,
// emails, names, gift text, join codes or YES/NO answers).
import { writeFileSync } from "node:fs";

const [since, until, file, title = "Peekless run trace"] = process.argv.slice(2);
if (!since || !until || !file) throw new Error("usage: export_trace.ts <since> <until> <file> [title]");
const base = process.env.PUBLIC_BASE_URL ?? "https://peekless.vercel.app";
const res = await fetch(`${base}/api/trace?since=${encodeURIComponent(since)}&until=${encodeURIComponent(until)}`, {
  headers: { authorization: `Bearer ${process.env.TICK_SECRET}` },
});
if (!res.ok) throw new Error(`trace request failed: ${res.status}`);
const { turns } = (await res.json()) as { turns: { at: string; direction: string; role: string; text: string; latency_ms: number | null }[] };

const t0 = turns[0] ? new Date(turns[0].at).getTime() : 0;
const rows = turns.map((t) => {
  const rel = ((new Date(t.at).getTime() - t0) / 1000).toFixed(1);
  const who = t.direction === "in" ? `${t.role} → Peekless` : `Peekless → ${t.role}`;
  const text = t.text.replace(/\|/g, "\\|").replace(/\n/g, "<br>");
  return `| ${t.at.slice(11, 19)} | +${rel}s | ${who} | ${text} | ${t.latency_ms ?? ""} |`;
});
const lat = turns.filter((t) => t.direction === "out" && t.latency_ms !== null).map((t) => t.latency_ms!).sort((a, b) => a - b);
const median = lat.length ? lat[Math.floor(lat.length / 2)] : undefined;
const md = `# ${title}

Exported from the live database with \`scripts/export_trace.ts\` (window ${since} to ${until}, UTC).
Text is redacted on the server: no phone numbers, emails, names, gift text, join codes or YES/NO answers.
"ms after inbound" is the time from Peekless receiving the text to Linq accepting the reply.

| Time (UTC) | Since start | Direction | Text (redacted) | ms after inbound |
|---|---|---|---|---|
${rows.join("\n")}

Turns: ${turns.length} (${turns.filter((t) => t.direction === "in").length} in, ${turns.filter((t) => t.direction === "out").length} out).
${lat.length ? `Reply time: min ${lat[0]} ms, median ${median} ms, max ${lat.at(-1)} ms (${lat.length} messages).` : ""}
`;
writeFileSync(`traces/${file}`, md);
console.log(`wrote traces/${file}: ${turns.length} turns`);
