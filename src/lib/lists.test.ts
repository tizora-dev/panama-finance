import { describe, expect, it } from "vitest";
import { clampPage, listQuery, oneOf, readParam, sliceOfPage } from "./lists";

describe("list pages", () => {
  it("reads one trimmed value from the address", () => {
    expect(readParam({ q: ["  raj  ", "x"] }, "q")).toBe("raj");
    expect(readParam({}, "q")).toBe("");
    expect(readParam({ q: "abcdef" }, "q", 3)).toBe("abc");
  });

  it("only accepts known filter values", () => {
    expect(oneOf("ACTIVE", ["ACTIVE", "INACTIVE"])).toBe("ACTIVE");
    expect(oneOf("DROP", ["ACTIVE"])).toBe("");
  });

  it("keeps the page number inside the list", () => {
    expect(clampPage("", 25)).toBe(1);
    expect(clampPage("3", 25)).toBe(3);
    expect(clampPage("9", 25)).toBe(3);
    expect(clampPage("-2", 25)).toBe(1);
    expect(clampPage("2", 0)).toBe(1);
  });

  it("cuts one page of ten", () => {
    const rows = Array.from({ length: 25 }, (_, index) => index + 1);
    expect(sliceOfPage(rows, 3)).toEqual([21, 22, 23, 24, 25]);
  });

  it("leaves empty filters and page 1 out of the address", () => {
    expect(listQuery({ company: "a", q: "", page: "1" })).toBe("company=a");
    expect(listQuery({ company: "a", q: "r j", page: "2" })).toBe("company=a&q=r+j&page=2");
  });
});
