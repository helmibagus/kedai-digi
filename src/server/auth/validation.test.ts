import { describe, expect, it } from "vitest";
import { emailSchema, isDisposableEmail, safeCallbackPath } from "./validation";

describe("safeCallbackPath (open redirect protection)", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/dashboard/orders?id=1", "/dashboard/orders?id=1"],
  ])("allows internal path %s", (input, expected) => {
    expect(safeCallbackPath(input)).toBe(expected);
  });

  it.each(["//evil.com", "https://evil.com", "evil.com", "/\\evil.com", "/login", null, 42])(
    "rejects %s",
    (input) => {
      expect(safeCallbackPath(input)).toBeNull();
    },
  );
});

describe("email validation", () => {
  it("normalizes case and whitespace", () => {
    expect(emailSchema.parse("Budi@Mail.COM")).toBe("budi@mail.com");
  });

  it("blocks disposable domains", () => {
    expect(isDisposableEmail("x@mailinator.com")).toBe(true);
    expect(isDisposableEmail("x@gmail.com")).toBe(false);
  });
});
