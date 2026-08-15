import { describe, expect, test } from "bun:test";

import { bundledBlipSkill } from "@src/interfaces/cli/commands/skill.ts";

describe("bundled Blip skill", () => {
  test("contains portable metadata and CLI safety guidance", () => {
    expect(bundledBlipSkill).toStartWith("---\nname: blip\n");
    expect(bundledBlipSkill).toContain("blip help <command>");
    expect(bundledBlipSkill).toContain("Do not invent fallback");
    expect(bundledBlipSkill).toContain("Use `--force` or `--replace` only");
    expect(bundledBlipSkill).toContain("blip help download tikwm");
    expect(bundledBlipSkill).toContain("--music-only");
    expect(bundledBlipSkill).toContain("Do not add a story flag");
    expect(bundledBlipSkill).toContain("unofficial remote service");
    expect(bundledBlipSkill).toContain("blip help script");
    expect(bundledBlipSkill).toContain("Search the registry before generating");
    expect(bundledBlipSkill).toContain("Everything after the registered name");
    expect(bundledBlipSkill).not.toContain("createBlip");
  });
});
