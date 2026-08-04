import { describe, expect, it } from "vitest";

import { sanitizeFilename } from "@/lib/imports/persistence";

describe("sanitizeFilename", () => {
  it("converts Thai source names into valid ASCII storage keys", () => {
    const result = sanitizeFilename("ค่าใช้จ่ายระดับส่วน-อป.1-202606.xlsx");

    expect(result).toBe("1-202606.xlsx");
    expect(result).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  it("removes path traversal and unsafe punctuation", () => {
    const result = sanitizeFilename("../รายได้/..\\source?.xlsx");

    expect(result).toBe("source_.xlsx");
    expect(result).not.toContain("..");
    expect(result).not.toContain("/");
    expect(result).not.toContain("\\");
  });
});
