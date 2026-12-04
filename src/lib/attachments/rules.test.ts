import { describe, expect, it } from "vitest";
import { cleanFileName, detectFileType, formatSize } from "@/lib/attachments/rules";

const bytes = (...values: number[]) =>
  new Uint8Array([...values, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe("detectFileType", () => {
  it("knows a PDF, JPEG, PNG and WEBP from the first bytes", () => {
    expect(detectFileType(bytes(0x25, 0x50, 0x44, 0x46, 0x2d))?.extension).toBe("pdf");
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0))?.extension).toBe("jpg");
    expect(detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.extension).toBe(
      "png",
    );
    expect(
      detectFileType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))
        ?.extension,
    ).toBe("webp");
  });

  it("refuses anything else, whatever it is called", () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(detectFileType(html)).toBeNull();
    expect(detectFileType(new TextEncoder().encode("MZ executable"))).toBeNull();
    expect(detectFileType(new Uint8Array([]))).toBeNull();
  });
});

describe("cleanFileName", () => {
  it("drops folders and odd characters", () => {
    expect(cleanFileName("C:\\Users\\me\\scan 1.pdf")).toBe("scan 1.pdf");
    expect(cleanFileName("../../etc/passwd")).toBe("passwd");
    expect(cleanFileName("a<b>c?.png")).toBe("a_b_c_.png");
  });

  it("never returns an empty name or a very long one", () => {
    expect(cleanFileName("")).toBe("file");
    expect(cleanFileName("x".repeat(500)).length).toBe(120);
  });
});

describe("formatSize", () => {
  it("is readable", () => {
    expect(formatSize(500)).toBe("1 KB");
    expect(formatSize(820 * 1024)).toBe("820 KB");
    expect(formatSize(1.4 * 1024 * 1024)).toBe("1.4 MB");
  });
});
