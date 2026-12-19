import { describe, expect, it } from "vitest";
import { generateCode, maskCode, normalizeCode } from "../src/game/codes.js";
import { cleanName, isOptOut, parseCommand, parseDuration } from "../src/game/commands.js";
import { inboundLogText, redact } from "../src/privacy/redact.js";

describe("command parser", () => {
  it("parses the core commands, case-insensitively", () => {
    expect(parseCommand("start")).toEqual({ type: "start" });
    expect(parseCommand("Help")).toEqual({ type: "help" });
    expect(parseCommand("STATUS")).toEqual({ type: "status" });
    expect(parseCommand("send")).toEqual({ type: "send" });
    expect(parseCommand("reveal now")).toEqual({ type: "reveal_now" });
    expect(parseCommand("Result")).toEqual({ type: "result", force: false });
    expect(parseCommand("result anyway")).toEqual({ type: "result", force: true });
  });

  it("NEW defaults to 24 hours and accepts demo durations", () => {
    expect(parseCommand("NEW")).toEqual({ type: "new", minutes: 1440 });
    expect(parseCommand("new 10m")).toEqual({ type: "new", minutes: 10 });
    expect(parseCommand("NEW 10 min")).toEqual({ type: "new", minutes: 10 });
    expect(parseCommand("NEW 2h")).toEqual({ type: "new", minutes: 120 });
    expect(parseCommand("NEW 1d")).toEqual({ type: "new", minutes: 1440 });
    expect(parseCommand("NEW 1m")).toMatchObject({ type: "invalid", problem: "duration" });
    expect(parseCommand("NEW 3d")).toMatchObject({ type: "invalid", problem: "duration" });
    expect(parseCommand("NEW soon")).toMatchObject({ type: "invalid", problem: "duration" });
  });

  it("JOIN takes the code in any common form, plus an optional name", () => {
    expect(parseCommand("JOIN PEEK-7K2Q")).toEqual({ type: "join", code: "PEEK-7K2Q", name: undefined });
    expect(parseCommand("join peek 7k2q Ada")).toEqual({ type: "join", code: "PEEK-7K2Q", name: "Ada" });
    expect(parseCommand("JOIN 7K2Q, Aunt May")).toEqual({ type: "join", code: "PEEK-7K2Q", name: "Aunt May" });
    expect(parseCommand("PEEK-7K2Q Ben")).toEqual({ type: "join", code: "PEEK-7K2Q", name: "Ben" });
    expect(parseCommand("JOIN PEEK-7K2Q I'm Chidi 🎄")).toEqual({ type: "join", code: "PEEK-7K2Q", name: "Chidi" });
    expect(parseCommand("JOIN banana")).toMatchObject({ type: "invalid", problem: "code" });
    expect(parseCommand("JOIN PEEK-0O1I")).toMatchObject({ type: "invalid", problem: "code" }); // look-alikes never issued
  });

  it("YES and NO are only answers when they are the whole message", () => {
    expect(parseCommand("yes")).toEqual({ type: "answer", answer: "YES" });
    expect(parseCommand("Y")).toEqual({ type: "answer", answer: "YES" });
    expect(parseCommand("No.")).toEqual({ type: "answer", answer: "NO" });
    expect(parseCommand("nope")).toEqual({ type: "answer", answer: "NO" });
    expect(parseCommand("yes I peeked lol")).toEqual({ type: "unknown" });
  });

  it("GIFT keeps the raw target and text for the engine to resolve", () => {
    expect(parseCommand("GIFT Ada: look in the blue tin")).toEqual({ type: "gift", raw: "Ada: look in the blue tin" });
    expect(parseCommand("gift")).toMatchObject({ type: "invalid", command: "GIFT" });
  });

  it("NAME and CALL ME set a display name", () => {
    expect(parseCommand("NAME Ada")).toEqual({ type: "name", name: "Ada" });
    expect(parseCommand("call me Uncle Bayo")).toEqual({ type: "name", name: "Uncle Bayo" });
    expect(parseCommand("NAME !!!")).toMatchObject({ type: "invalid", command: "NAME" });
  });

  it("treats Linq's opt-out words as STOP, never as commands", () => {
    for (const w of ["STOP", "stop", "Unsubscribe", "OPTOUT", "opt out", "opt-out", "CANCEL", "End", "quit", "Stop messaging me"]) {
      expect(isOptOut(w)).toBe(true);
      expect(parseCommand(w)).toEqual({ type: "stop" });
    }
    expect(isOptOut("stop peeking")).toBe(false);
  });

  it("everything else is unknown", () => {
    expect(parseCommand("lol I peeked")).toEqual({ type: "unknown" });
    expect(parseCommand("   ")).toEqual({ type: "unknown" });
  });
});

describe("names, durations and codes", () => {
  it("cleans names and caps their length", () => {
    expect(cleanName("  Ada  ")).toBe("Ada");
    expect(cleanName("I'm Ngozi")).toBe("Ngozi");
    expect(cleanName("Zoë-Anne O'Neil")).toBe("Zoë-Anne O'Neil");
    expect(cleanName("x".repeat(40))!.length).toBe(24);
    expect(cleanName("🎄🎄")).toBeUndefined();
  });

  it("parses durations", () => {
    expect(parseDuration("90")).toBe(90);
    expect(parseDuration("12 hours")).toBe(720);
    expect(parseDuration("later")).toBeUndefined();
  });

  it("generates codes only from the unambiguous alphabet", () => {
    for (let i = 0; i < 200; i++) {
      const c = generateCode();
      expect(c).toMatch(/^PEEK-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/);
      expect(normalizeCode(c)).toBe(c);
    }
    expect(maskCode("PEEK-7K2Q")).toBe("PEEK-••••");
  });
});

describe("redaction", () => {
  it("removes phones, emails, codes, names and gift text", () => {
    const text = "Ada joined PEEK-7K2Q. Her gift: look in the blue tin. Call +1 (555) 123-4567 or ada@example.com";
    const out = redact(text, { names: ["Ada"], gifts: ["look in the blue tin"] });
    expect(out).toBe("[name] joined PEEK-••••. Her gift: [gift]. Call [phone] or [email]");
  });

  it("only replaces whole names", () => {
    expect(redact("Al is in, all good", { names: ["Al"] })).toBe("[name] is in, all good");
  });

  it("logs inbound commands without names, gifts, codes or answers", () => {
    expect(inboundLogText(parseCommand("GIFT Ada: blue tin"), "GIFT Ada: blue tin")).toBe("GIFT [name]: [gift]");
    expect(inboundLogText(parseCommand("JOIN PEEK-7K2Q Ada"), "JOIN PEEK-7K2Q Ada")).toBe("JOIN PEEK-•••• [name]");
    expect(inboundLogText(parseCommand("YES"), "YES")).toBe("[confession answer]");
    expect(inboundLogText(parseCommand("NO"), "NO")).toBe("[confession answer]");
    expect(inboundLogText(parseCommand("hi it's Tolu, +15551234567"), "hi it's Tolu, +15551234567")).toBe("[other text]");
    expect(inboundLogText(parseCommand("JOIN banana"), "JOIN banana")).toBe("JOIN [not understood]");
    expect(inboundLogText(parseCommand("DEMO"), "DEMO")).toBe("DEMO");
  });
});
