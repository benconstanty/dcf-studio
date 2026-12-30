import { describe, expect, it } from "vitest";
import { TOUR } from "./learn";
import { tourVideoUrl } from "./tourVideos";

describe("tour videos", () => {
  it("gives every step its own video, numbered in tour order", () => {
    TOUR.forEach((s, i) => expect(s.video).toMatch(new RegExp(`^${String(i + 1).padStart(2, "0")}-[a-z0-9-]+\\.mp4$`)));
    expect(new Set(TOUR.map((s) => s.video)).size).toBe(TOUR.length);
  });

  it("builds the address, and none while the videos aren't hosted", () => {
    expect(tourVideoUrl("01-a.mp4", "https://x.r2.dev/")).toBe("https://x.r2.dev/01-a.mp4");
    expect(tourVideoUrl("01-a.mp4", "")).toBeNull();
    expect(tourVideoUrl(undefined, "https://x.r2.dev")).toBeNull();
  });
});
