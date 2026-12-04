import { describe, expect, it } from "vitest";
import { onlyPhoneCharacters } from "@/lib/phone";

describe("onlyPhoneCharacters", () => {
  it("drops letters and symbols", () => {
    expect(onlyPhoneCharacters("97abc146-45349")).toBe("97146-45349");
    expect(onlyPhoneCharacters("(97146) 45349!")).toBe("97146 45349");
  });

  it("keeps a leading plus and removes any other", () => {
    expect(onlyPhoneCharacters("+91 97146 45349")).toBe("+91 97146 45349");
    expect(onlyPhoneCharacters("91+97146")).toBe("9197146");
    expect(onlyPhoneCharacters("++91")).toBe("+91");
  });

  it("an all-letters entry becomes empty", () => {
    expect(onlyPhoneCharacters("hello")).toBe("");
  });
});
