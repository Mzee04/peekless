import { html } from "hono/html";
import { APP_NAME, CHALLENGE, PITCH, VERSION } from "../pitch.js";

// M0 placeholder companion page. The full page (START button above the fold,
// QR code, how it works, dice rules, real-round aggregates, video) comes in M3.
export function renderHome(opts: { linqNumber: string | undefined }) {
  const startHref = opts.linqNumber ? `sms:${opts.linqNumber}?&body=START` : undefined;
  return html`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${APP_NAME}</title>
    <meta name="description" content="${PITCH}" />
    <style>
      body { font: 17px/1.5 system-ui, -apple-system, sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1.25rem; color: #1b1b1f; }
      .tag { display: inline-block; font-size: 0.8rem; padding: 0.15rem 0.5rem; border-radius: 99px; background: #f1ece2; }
      .start { display: inline-block; margin-top: 1rem; padding: 0.8rem 1.4rem; border-radius: 12px; background: #0a7cff; color: #fff; text-decoration: none; font-weight: 600; }
      .muted { color: #6b6b73; font-size: 0.9rem; }
    </style>
  </head>
  <body>
    <span class="tag">${CHALLENGE}</span>
    <h1>${APP_NAME}</h1>
    <p>${PITCH}</p>
    ${startHref
      ? html`<p><a class="start" href="${startHref}">Text START</a></p><p class="muted">Number: ${opts.linqNumber}</p>`
      : html`<p class="muted">Not live yet: no Linq number is connected to this build.</p>`}
    <p class="muted">Build ${VERSION}. Work in progress for Merry Shipmas 2026.</p>
  </body>
</html>`;
}
