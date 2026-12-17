import { describe, expect, it } from "vitest";
import { buildBrief } from "./brief";
import { DEMO_COMPANY } from "./demo";
import { deriveAssumptions } from "./dcf/defaults";
import { defaultScenarios } from "./dcf/analysis";

describe("brief", () => {
  it("carries the new framework sections", () => {
    const a = deriveAssumptions(DEMO_COMPANY);
    const b = buildBrief(DEMO_COMPANY, a, defaultScenarios(), DEMO_COMPANY.price, "", { moat: ["switchingCosts"], moatWidth: "narrow", forces: {}, thesis: "Test thesis" }, []);
    for (const s of ["Implied return", "## Quality and credit", "Piotroski", "## Relative valuation", "## Street consensus", "Base rate", "## My story", "Test thesis"])
      expect(b).toContain(s);
  });
});

describe("macro and timing in the brief", () => {
  it("adds the section with rate sensitivity and the trade", () => {
    const a = deriveAssumptions(DEMO_COMPANY);
    const b = buildBrief(DEMO_COMPANY, a, defaultScenarios(), DEMO_COMPANY.price, "", { moat: [], forces: {}, conviction: 4, stopPrice: 70 }, [], { macro: null, stock: null });
    expect(b).toMatch(/## Macro and timing/);
    expect(b).toMatch(/Rate sensitivity:/);
    expect(b).toMatch(/My conviction: 4 of 5/);
    expect(b).toMatch(/My exit line:/);
  });
});
