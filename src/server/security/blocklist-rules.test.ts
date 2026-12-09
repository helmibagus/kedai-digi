import { describe, expect, it } from "vitest";
import { blockedReason, EMPTY_BLOCKLIST, invalidEntries, parseEntries } from "./blocklist-rules";

const list = {
  emails: ["penipu@contoh.test"],
  domains: ["spam.test"],
  ips: ["203.0.113.7", "198.51.100.*"],
};

describe("blocklist", () => {
  it("cocokkan email, domain (termasuk subdomain), dan IP", () => {
    expect(blockedReason(list, { email: "Penipu@Contoh.test" })).toBe("email");
    expect(blockedReason(list, { email: "a@spam.test" })).toBe("domain");
    expect(blockedReason(list, { email: "a@mail.spam.test" })).toBe("domain");
    expect(blockedReason(list, { email: "a@notspam.test" })).toBeNull();
    expect(blockedReason(list, { ip: "203.0.113.7" })).toBe("ip");
    expect(blockedReason(list, { ip: "198.51.100.42" })).toBe("ip");
    expect(blockedReason(list, { ip: "198.51.10.42" })).toBeNull();
    expect(blockedReason(list, { ip: "unknown" })).toBeNull();
    expect(blockedReason(EMPTY_BLOCKLIST, { email: "x@y.test", ip: "1.2.3.4" })).toBeNull();
  });

  it("parse textarea & validasi entri", () => {
    expect(parseEntries(" A@b.test\n\na@b.test, c.test ")).toEqual(["a@b.test", "c.test"]);
    expect(invalidEntries({ emails: ["bukan"], domains: ["ok.test", "x"], ips: ["1.2.3.*", "999"] })).toEqual(
      ["bukan", "x", "999"],
    );
  });
});
