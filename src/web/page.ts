import { html, raw } from "hono/html";
import QRCode from "qrcode";
import { DICE_RULE_LINE, resultText, rollAdvice } from "../game/copy.js";
import { estimate } from "../game/estimator.js";
import { APP_NAME, BUILDER, CHALLENGE, PITCH, VERSION } from "../pitch.js";

export interface PageStats {
  rounds_finished: number;
  rounds_in_play: number;
  rounds_in_lobby: number;
  players_with_a_gift: number;
  confession_answers: number;
  demo_rounds: number;
}

const REPO = "https://github.com/Mzee04/peekless";
// The page's example result is the engine's real output for 3 YES out of 6.
const EXAMPLE = resultText(estimate(3, 6), 6, 6).split("\n");
const ROLL_ADVICE = [1, 2, 3, 4, 5, 6].map(rollAdvice);
const qrCache = new Map<string, string>();

export async function qrSvg(text: string): Promise<string> {
  const hit = qrCache.get(text);
  if (hit) return hit;
  const svg = await QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#1d1b16", light: "#ffffff" } });
  qrCache.set(text, svg);
  return svg;
}

function pretty(e164: string): string {
  const m = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return m ? `+1 (${m[1]}) ${m[2]}-${m[3]}` : e164;
}

const CSS = `
:root{--paper:#fbf6ee;--ink:#1d1b16;--muted:#625d52;--line:#e7dfd1;--red:#b3122b;--green:#0f5132;--blue:#0a7cff;--card:#fff}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--green)}
.wrap{max-width:68rem;margin:0 auto;padding:0 1.25rem}
header.hero{padding:2.2rem 0 2.5rem;display:grid;gap:2rem;grid-template-columns:1.2fr .8fr;align-items:center}
@media (max-width:820px){header.hero{grid-template-columns:1fr;padding-top:1.2rem}.qr{display:none}}
.tag{display:inline-block;font-size:.8rem;letter-spacing:.02em;padding:.2rem .6rem;border-radius:99px;background:#efe6d6;color:var(--muted)}
h1{font-family:ui-serif,Georgia,serif;font-size:clamp(2.6rem,7vw,4.2rem);line-height:1;margin:.6rem 0 .8rem;letter-spacing:-.02em}
h1 span{color:var(--red)}
.pitch{font-size:1.2rem;max-width:36rem;margin:0 0 1.2rem}
.cta{display:flex;flex-wrap:wrap;gap:.7rem;align-items:center}
.btn{display:inline-block;padding:.85rem 1.4rem;border-radius:14px;font-weight:650;text-decoration:none;border:0;cursor:pointer;font-size:1.05rem}
.btn.start{background:var(--blue);color:#fff;box-shadow:0 6px 18px #0a7cff40}
.btn.demo{background:#fff;color:var(--ink);border:1.5px solid var(--line)}
.num{color:var(--muted);font-size:.95rem;margin-top:.7rem}
.num b{color:var(--ink);font-variant-numeric:tabular-nums}
.phone{background:var(--card);border:1px solid var(--line);border-radius:28px;padding:1.2rem;box-shadow:0 20px 50px #1d1b1612;max-width:22rem;justify-self:center;width:100%}
.phone .who{font-size:.75rem;color:var(--muted);text-align:center;margin-bottom:.8rem}
.b{max-width:85%;padding:.55rem .85rem;border-radius:18px;margin:.35rem 0;font-size:.95rem;width:fit-content;overflow-wrap:anywhere;white-space:pre-line}
.b.them{background:#e9e9eb;color:#111;border-bottom-left-radius:6px}
.b.me{background:var(--blue);color:#fff;margin-left:auto;border-bottom-right-radius:6px}
.ink{position:relative;cursor:pointer;user-select:none}
.ink .t{filter:blur(7px);transition:filter .5s}
.ink.open .t{filter:none}
.ink::after{content:"";position:absolute;inset:0;border-radius:inherit;background-image:radial-gradient(#fff 0.8px,transparent 1.2px);background-size:5px 5px;opacity:.9;animation:dust 1.6s linear infinite;transition:opacity .5s}
.ink.open::after{opacity:0}
@keyframes dust{to{background-position:5px 10px}}
.hint{font-size:.75rem;color:var(--muted);text-align:center;margin-top:.4rem}
.qr{display:flex;gap:.9rem;align-items:center;margin-top:1.1rem;color:var(--muted);font-size:.9rem}
.qr svg{width:96px;height:96px;border-radius:10px;border:1px solid var(--line);background:#fff}
section{padding:2.4rem 0;border-top:1px solid var(--line)}
h2{font-family:ui-serif,Georgia,serif;font-size:1.8rem;margin:0 0 1rem}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem;counter-reset:s}
@media (max-width:820px){.steps{grid-template-columns:1fr}}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:1.1rem 1.2rem}
.steps .card::before{counter-increment:s;content:counter(s);display:inline-grid;place-items:center;width:1.8rem;height:1.8rem;border-radius:50%;background:var(--red);color:#fff;font-weight:700;margin:0 .55rem .5rem 0}
code,.cmd{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em;background:#efe6d6;padding:.05rem .35rem;border-radius:6px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
@media (max-width:820px){.two{grid-template-columns:1fr}}
.dice li{margin:.3rem 0}
.result{font-size:1.15rem;font-weight:600}
.muted{color:var(--muted);font-size:.92rem}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:.8rem}
@media (max-width:820px){.stats{grid-template-columns:repeat(2,1fr)}}
.stat b{display:block;font-size:1.9rem;font-variant-numeric:tabular-nums}
.chat{height:24rem;overflow-y:auto;background:#fff;border:1px solid var(--line);border-radius:16px;padding:.8rem}
.chips{display:flex;flex-wrap:wrap;gap:.4rem;margin:.7rem 0}
.chip{border:1px solid var(--line);background:#fff;border-radius:99px;padding:.35rem .8rem;cursor:pointer;font:inherit;font-size:.9rem}
.chip:hover{border-color:var(--green)}
.chip.pick{border-color:var(--green);background:#e3f1e8;font-weight:700}
.roller{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin:-.2rem 0 .7rem}
.chip.roll{background:var(--green);border-color:var(--green);color:#fff;font-weight:650}
#rolled{font-size:.92rem}
#rolled .face{font-size:1.6rem;vertical-align:-.2rem;margin-right:.3rem}
form.say{display:flex;gap:.5rem}
form.say input{flex:1;padding:.7rem .9rem;border-radius:12px;border:1px solid var(--line);font:inherit}
form.say button{background:var(--green);color:#fff}
.turns{list-style:none;padding:0;margin:0;font-size:.92rem}
.turns li{padding:.45rem 0;border-bottom:1px dashed var(--line);display:grid;grid-template-columns:7.5rem 1fr;gap:.6rem}
.turns time{color:var(--muted);font-variant-numeric:tabular-nums}
.burst{position:fixed;inset:0;pointer-events:none;overflow:hidden}
.burst span{position:absolute;top:-2rem;font-size:1.6rem;animation:fall 2.2s ease-in forwards}
@keyframes fall{to{transform:translateY(110vh) rotate(540deg)}}
footer{padding:2rem 0 3rem;color:var(--muted);font-size:.9rem;border-top:1px solid var(--line)}
`;

const SCRIPT = `
(() => {
  document.querySelectorAll('.ink').forEach(el => el.addEventListener('click', () => el.classList.add('open')));
  const chat = document.getElementById('chat');
  if (!chat) return;
  let sid = localStorage.getItem('peekless_sid');
  if (!sid) { sid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); localStorage.setItem('peekless_sid', sid); }
  const bubble = (text, who, ink) => {
    const b = document.createElement('div');
    b.className = 'b ' + who + (ink ? ' ink' : '');
    if (ink) {
      const t = document.createElement('span'); t.className = 't'; t.textContent = text; b.appendChild(t);
      b.title = 'Invisible ink: tap to peek';
      b.addEventListener('click', () => b.classList.add('open'));
      const h = document.createElement('div'); h.className = 'hint'; h.textContent = '[wrapped] Invisible ink only shows on iPhone. Tap the bubble to peek.';
      chat.appendChild(b); chat.appendChild(h);
    } else { b.textContent = text; chat.appendChild(b); }
    chat.scrollTop = chat.scrollHeight;
  };
  const confetti = () => {
    const box = document.createElement('div'); box.className = 'burst';
    for (let i = 0; i < 28; i++) { const s = document.createElement('span'); s.textContent = ['🎉','🎁','✨','🎄'][i % 4]; s.style.left = Math.random()*100 + 'vw'; s.style.animationDelay = Math.random()*0.6 + 's'; box.appendChild(s); }
    document.body.appendChild(box); setTimeout(() => box.remove(), 3200);
  };
  let busy = false;
  const send = async (text) => {
    if (busy || !text.trim()) return; busy = true;
    bubble(text, 'me');
    try {
      const r = await fetch('/api/brain', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session_id: sid, text }) });
      const j = await r.json();
      if (!j.ok) bubble('Error: ' + (j.error || r.status), 'them');
      for (const m of (j.replies || [])) { bubble(m.text, 'them', m.ink); if (m.effect === 'screen/confetti') confetti(); }
    } catch (e) { bubble('Network error. Try again.', 'them'); }
    busy = false;
  };
  document.querySelectorAll('[data-say]').forEach(el => el.addEventListener('click', () => send(el.getAttribute('data-say'))));

  // Virtual die (v2, @duc-34 and @helenn_szn). The roll stays in this browser:
  // it is never sent, stored or logged. Fair 1-6 by rejection sampling.
  const ADVICE = ${JSON.stringify(ROLL_ADVICE)};
  const rollBtn = document.getElementById('roll');
  const rolled = document.getElementById('rolled');
  rollBtn.addEventListener('click', () => {
    const a = new Uint8Array(1);
    do { crypto.getRandomValues(a); } while (a[0] >= 252);
    const die = 1 + (a[0] % 6);
    rolled.textContent = '';
    const face = document.createElement('span'); face.className = 'face'; face.textContent = '⚀⚁⚂⚃⚄⚅'[die - 1];
    rolled.appendChild(face); rolled.appendChild(document.createTextNode(ADVICE[die - 1]));
    document.querySelectorAll('[data-say="YES"],[data-say="NO"]').forEach(el =>
      el.classList.toggle('pick', die >= 5 || (die <= 2) === (el.getAttribute('data-say') === 'YES')));
  });
  const f = document.getElementById('sayform');
  f.addEventListener('submit', (e) => { e.preventDefault(); const i = f.querySelector('input'); send(i.value); i.value = ''; });
  bubble('This tester runs the same game code as the iMessage number, in a separate sandbox. Tap DEMO to play a 1-minute round with 3 simulated players.', 'them');

  const turns = document.getElementById('turns');
  const loadTurns = async () => {
    try {
      const j = await (await fetch('/api/turns')).json();
      turns.innerHTML = '';
      if (!j.turns || !j.turns.length) { turns.innerHTML = '<li><span></span><span class="muted">No turns yet.</span></li>'; return; }
      for (const t of j.turns) {
        const li = document.createElement('li');
        const tm = document.createElement('time'); tm.textContent = new Date(t.at).toISOString().slice(5,16).replace('T',' ') + 'Z';
        const sp = document.createElement('span'); sp.textContent = t.direction + ' · ' + t.role + ': ' + t.text + (t.latency_ms != null ? '  (' + t.latency_ms + ' ms)' : '');
        li.appendChild(tm); li.appendChild(sp); turns.appendChild(li);
      }
    } catch (e) { turns.innerHTML = '<li><span></span><span class="muted">Couldn\\'t load turns.</span></li>'; }
  };
  loadTurns(); setInterval(loadTurns, 15000);
})();
`;

export function renderHome(opts: { linqNumber: string | undefined; stats?: PageStats; qr?: string }) {
  const n = opts.linqNumber;
  const startHref = n ? `sms:${n}?&body=START` : undefined;
  const demoHref = n ? `sms:${n}?&body=DEMO` : undefined;
  const s = opts.stats;
  return html`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${APP_NAME}: peek if you dare, confess with dice</title>
    <meta name="description" content="${PITCH}" />
    <meta property="og:title" content="${APP_NAME}" />
    <meta property="og:description" content="${PITCH}" />
    <link rel="icon" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🎁</text></svg>" />
    <style>${raw(CSS)}</style>
  </head>
  <body>
    <div class="wrap">
      <header class="hero">
        <div>
          <span class="tag">Merry Shipmas 2026 · ${CHALLENGE}</span>
          <h1>Peek<span>less</span></h1>
          <p class="pitch">${PITCH}</p>
          ${startHref
            ? html`<div class="cta">
                  <a class="btn start" href="${startHref}">Text START</a>
                  <a class="btn demo" href="${demoHref}">Play solo: text DEMO</a>
                </div>
                <p class="num">Peekless lives at <b>${n}</b> (${pretty(n!)}) over iMessage. On Android or SMS? It still works; gifts stay sealed instead of inked.</p>
                ${opts.qr
                  ? html`<div class="qr">${raw(opts.qr)}<span>On a computer? Scan with your iPhone camera to text START.</span></div>`
                  : ""}`
            : html`<p class="muted">Not live yet: no Linq number is connected to this build.</p>`}
        </div>
        <div class="phone" aria-label="Example Peekless chat">
          <div class="who">Peekless · iMessage</div>
          <div class="b them">A gift for you 🎁 Don't peek before reveal day... or do.</div>
          <div class="b them ink" title="Invisible ink: tap to peek"><span class="t">🎁 Look in the blue tin on top of the fridge</span></div>
          <div class="hint">Invisible ink. Tap to peek (we'll never know).</div>
          <div class="b them">${EXAMPLE.join("\n")}</div>
        </div>
      </header>

      <section id="how">
        <h2>How it works</h2>
        <div class="steps">
          <div class="card"><b>Host texts NEW.</b><br />Peekless replies with a join code like <span class="cmd">PEEK-7K2Q</span> and an invite to forward.</div>
          <div class="card"><b>Friends text JOIN.</b><br />The host texts each gift, then <span class="cmd">SEND</span>. Every gift lands in that person's own chat under iMessage invisible ink. Swipe early if you dare.</div>
          <div class="card"><b>Reveal day: dice confession.</b><br />Everyone rolls a die in private and replies YES or NO. The group gets a range and a best guess of how many peeked. Nobody learns who.</div>
        </div>
        <p class="muted">Rounds last 24 hours by default (<span class="cmd">NEW 30m</span> for a quick one). Alone? Text <span class="cmd">DEMO</span> for a 1-minute round with 3 simulated players.</p>
      </section>

      <section id="dice">
        <h2>The dice confession</h2>
        <div class="two">
          <div class="card">
            <b>Roll a die in private. Don't tell anyone the result.</b>
            <ul class="dice">
              <li>Rolled 1 or 2: reply <b>YES</b>.</li>
              <li>Rolled 3 or 4: reply <b>NO</b>.</li>
              <li>Rolled 5 or 6: reply <b>YES</b> if you peeked, <b>NO</b> if you didn't.</li>
            </ul>
            <p class="result">"${EXAMPLE[0]}"</p>
            <p class="muted">${EXAMPLE[1]}</p>
          </div>
          <div class="card">
            <b>Why the dice protect you</b>
            <p>A YES can come from a forced roll of 1 or 2, so a YES never proves you peeked. A NO can be forced too. Across the group the forced answers even out, so Peekless can estimate the total: <i>peekers ≈ 3 × (share of YES) − 1</i>.</p>
            <p class="muted">Peekless stores only each round's YES/NO totals, never who said what, and shows nothing under 3 answers. Small groups get a range, because the noise that protects you also blurs the count. <a href="${REPO}/blob/main/docs/MATH.md">The math</a>.</p>
          </div>
        </div>
      </section>

      <section id="try">
        <h2>Try it here (no iPhone needed)</h2>
        <div class="two">
          <div>
            <div class="chat" id="chat" aria-live="polite"></div>
            <div class="chips">
              <button class="chip" data-say="DEMO">DEMO</button>
              <button class="chip" data-say="REVEAL">REVEAL</button>
              <button class="chip" data-say="YES">YES</button>
              <button class="chip" data-say="NO">NO</button>
              <button class="chip" data-say="STATUS">STATUS</button>
              <button class="chip" data-say="HELP">HELP</button>
            </div>
            <div class="roller">
              <button class="chip roll" type="button" id="roll">🎲 Roll a die</button>
              <span id="rolled" aria-live="polite">No die? Roll one here. The roll stays in your browser: Peekless never sees it.</span>
            </div>
            <p class="muted">${DICE_RULE_LINE}</p>
            <form class="say" id="sayform"><input name="t" placeholder="Type like a text, e.g. DEMO" autocomplete="off" maxlength="600" /><button class="btn" type="submit">Send</button></form>
          </div>
          <div class="card">
            <b>What you're seeing</b>
            <p>The browser talks to <span class="cmd">POST /api/brain</span>, which runs the same game engine as the Peekless number, in a separate sandbox that never touches real rounds.</p>
            <p>In DEMO, you play with 3 <b>simulated</b> players (Sim Ada, Sim Ben, Sim Chidi). They aren't real people; they answer by themselves with the same dice rule.</p>
            <p class="muted">Invisible ink only shows on iPhone. Here the gift is shown as [wrapped]: tap it to peek. On a real iPhone, the bubble is blurred until you swipe it.</p>
          </div>
        </div>
      </section>

      <section id="live">
        <h2>Live on the number</h2>
        ${s
          ? html`<div class="stats">
              <div class="card stat"><b>${s.rounds_finished}</b>real rounds finished</div>
              <div class="card stat"><b>${s.rounds_in_play}</b>real rounds in play now</div>
              <div class="card stat"><b>${s.players_with_a_gift}</b>people who got a gift under ink</div>
              <div class="card stat"><b>${s.demo_rounds}</b>solo DEMO rounds</div>
            </div>
            <p class="muted">Counts from the live database, including the builder's own tests. DEMO rounds are counted separately because their other players are simulated.</p>`
          : html`<p class="muted">Live counts are unavailable right now.</p>`}
        <h3>Last 5 turns (redacted)</h3>
        <ul class="turns" id="turns"><li><span></span><span class="muted">Loading…</span></li></ul>
        <p class="muted">From <a href="/api/turns">/api/turns</a>. Names, numbers, emails, gift text, join codes and YES/NO answers are removed.</p>
      </section>

      <section id="different">
        <h2>Why this is different</h2>
        <div class="two">
          <div class="card">Peekless isn't a Secret Santa draw or a gift wrapper. It's a <b>peeking game with an anonymous group confession</b>. Invisible ink is the temptation; the dice confession is the game: a privacy-preserving estimate of how many people peeked.</div>
          <div class="card"><b>Honest limits.</b> iMessage sends no "revealed" event, so Peekless can never see who swiped; the confession is self-reported by design. Ink is iMessage-only (others get a sealed gift). Small groups give noisy counts, so every result shows its range.</div>
        </div>
      </section>
    </div>
    <footer>
      <div class="wrap">
        Built by ${BUILDER} for Merry Shipmas 2026 · ${CHALLENGE} ·
        <a href="${REPO}">Source on GitHub</a> · <a href="/api/health">/api/health</a> · <a href="/api/turns">/api/turns</a> · v${VERSION}
      </div>
    </footer>
    <script>${raw(SCRIPT)}</script>
  </body>
</html>`;
}
