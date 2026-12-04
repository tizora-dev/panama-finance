import { describe, expect, it } from "vitest";
import { codeNumber, formatCode, nextCode } from "./codes";

describe("codes", () => {
  it("starts at 01 when there is nothing yet", () => {
    expect(nextCode("C", [])).toBe("C-01");
    expect(nextCode("CL", [])).toBe("CL-01");
  });

  it("counts on from the highest code", () => {
    expect(nextCode("C", ["C-01", "C-02", "C-09"])).toBe("C-10");
  });

  it("keeps growing past 99", () => {
    expect(nextCode("C", ["C-99"])).toBe("C-100");
    expect(formatCode("R", 101)).toBe("R-101");
  });

  it("ignores codes with another prefix", () => {
    expect(codeNumber("C", "CL-05")).toBe(0);
    expect(nextCode("C", ["CL-05", "C-02"])).toBe("C-03");
  });
});
