import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../src/index.js";
import { loadConfig } from "../src/config.js";
import { PITCH } from "../src/pitch.js";

afterEach(() => vi.unstubAllEnvs());

describe("companion skeleton", () => {
  it("GET / returns 200 with the pitch and no login wall", async () => {
    const res = await app.request("/");
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("Peekless");
    expect(body).toContain(PITCH.replace(/'/g, "&#39;"));
    expect(body.toLowerCase()).not.toContain("password");
  });

  it("GET / shows the one-tap sms: START button only when a number is set", async () => {
    vi.stubEnv("LINQ_NUMBER", "+15550001111");
    const res = await app.request("/");
    expect(await res.text()).toContain('href="sms:+15550001111?&amp;body=START"');
  });

  it("GET /api/health returns ok JSON without leaking secrets", async () => {
    vi.stubEnv("LINQ_API_KEY", "test-key-should-not-appear");
    vi.stubEnv("LINQ_WEBHOOK_SECRET", "whsec_dGVzdA==");
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.ok).toBe(true);
    expect(json.app).toBe("Peekless");
    expect(json.linq_configured).toBe(true);
    expect(json.live_replies).toBe(false);
    expect(JSON.stringify(json)).not.toContain("test-key-should-not-appear");
    expect(JSON.stringify(json)).not.toContain("whsec_");
  });
});

describe("config", () => {
  it("rejects a Linq number that is not E.164", () => {
    expect(loadConfig({ LINQ_NUMBER: "555-0001" }).linqNumber).toBeUndefined();
    expect(loadConfig({ LINQ_NUMBER: "+15550001111" }).linqNumber).toBe("+15550001111");
  });

  it("keeps live replies off unless explicitly enabled", () => {
    expect(loadConfig({}).liveReplies).toBe(false);
    expect(loadConfig({ LIVE_REPLIES: "yes" }).liveReplies).toBe(false);
    expect(loadConfig({ LIVE_REPLIES: "true" }).liveReplies).toBe(true);
  });
});
