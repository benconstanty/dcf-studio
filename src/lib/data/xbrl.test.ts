import { describe, expect, it } from "vitest";
import { latestQuarterEnd, ttmFlow, type FactPoint } from "./xbrl";

// A December year-end company: FY2024 revenue 1000; Q3 2025 YTD 800 vs 700 a year earlier.
const pts: FactPoint[] = [
  { start: "2024-01-01", end: "2024-12-31", val: 1000, form: "10-K", filed: "2025-02-01" },
  { start: "2024-01-01", end: "2024-09-30", val: 700, form: "10-Q", filed: "2024-11-01" },
  { start: "2025-01-01", end: "2025-09-30", val: 800, form: "10-Q", filed: "2025-11-01" },
  { start: "2024-01-01", end: "2024-09-30", val: 700, form: "10-Q", filed: "2025-11-01" },
  { start: "2025-07-01", end: "2025-09-30", val: 290, form: "10-Q", filed: "2025-11-01" },
];

describe("TTM from 10-Qs", () => {
  it("finds the latest quarter after the annual report", () => {
    expect(latestQuarterEnd([pts], "2024-12-31")).toBe("2025-09-30");
  });
  it("adds this year's YTD and removes last year's", () => {
    expect(ttmFlow(pts, "2024-12-31", 1000, "2025-09-30")).toBe(1100);
  });
  it("gives up without a comparable prior period", () => {
    expect(ttmFlow(pts.filter((p) => p.end !== "2024-09-30"), "2024-12-31", 1000, "2025-09-30")).toBeNull();
  });
});
