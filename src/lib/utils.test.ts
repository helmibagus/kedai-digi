import { describe, expect, it } from "vitest";
import { cn } from "./utils";

describe("cn", () => {
  it("keeps brand font-size and text color together", () => {
    expect(cn("text-label text-accent-foreground", "text-body")).toBe("text-accent-foreground text-body");
  });

  it("still dedupes conflicting colors and sizes", () => {
    expect(cn("text-primary", "text-tinta")).toBe("text-tinta");
    expect(cn("text-label", "text-body")).toBe("text-body");
  });
});
