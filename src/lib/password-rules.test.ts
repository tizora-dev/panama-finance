import { describe, expect, it } from "vitest";
import { checkNewPassword, checkUsername, normaliseUsername } from "@/lib/password-rules";

describe("checkNewPassword", () => {
  it("accepts a good new password", () => {
    expect(checkNewPassword("old-pass-1", "new-pass-22", "new-pass-22")).toBeNull();
  });

  it("needs the current password", () => {
    expect(checkNewPassword("", "new-pass-22", "new-pass-22")).toMatch(/current password/);
  });

  it("needs at least 8 characters", () => {
    expect(checkNewPassword("old-pass-1", "short", "short")).toMatch(/at least 8/);
  });

  it("must differ from the current one", () => {
    expect(checkNewPassword("same-pass-1", "same-pass-1", "same-pass-1")).toMatch(/different/);
  });

  it("the two new passwords must match", () => {
    expect(checkNewPassword("old-pass-1", "new-pass-22", "new-pass-23")).toMatch(/do not match/);
  });

  it("is not too long", () => {
    const long = "x".repeat(101);
    expect(checkNewPassword("old-pass-1", long, long)).toMatch(/too long/);
  });
});

describe("checkUsername", () => {
  it("accepts a normal username and ignores case and spaces around it", () => {
    expect(checkUsername("owner123")).toBeNull();
    expect(checkUsername("  Vivek.Hirapara  ")).toBeNull();
    expect(normaliseUsername("  Vivek.Hirapara  ")).toBe("vivek.hirapara");
  });

  it("refuses short, odd or too long names", () => {
    expect(checkUsername("ab")).toMatch(/3 to 30/);
    expect(checkUsername("has space")).toMatch(/3 to 30/);
    expect(checkUsername("-starts-with-dash")).toMatch(/3 to 30/);
    expect(checkUsername("x".repeat(31))).toMatch(/3 to 30/);
    expect(checkUsername("")).toMatch(/3 to 30/);
  });
});
