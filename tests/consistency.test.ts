import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_NAME, CHALLENGE, PITCH } from "../src/pitch.js";

// If judging is automated or AI-assisted, the name, challenge and pitch must
// match exactly across the submission form, the README and config.
describe("name, challenge and pitch stay identical everywhere", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

  it("README carries the exact pitch, name and challenge", () => {
    expect(readme).toContain(PITCH);
    expect(readme).toContain(`# ${APP_NAME}`);
    expect(readme).toContain(CHALLENGE);
  });

  it("JUDGES.md carries the exact pitch, name, challenge and builder", () => {
    const judges = readFileSync(new URL("../JUDGES.md", import.meta.url), "utf8");
    expect(judges).toContain(PITCH);
    expect(judges).toContain(APP_NAME);
    expect(judges).toContain(CHALLENGE);
    expect(judges).toContain("Toyyib Olamilekan");
  });

  it("package.json description is the exact pitch", () => {
    expect(pkg.description).toBe(PITCH);
  });
});
