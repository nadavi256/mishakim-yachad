import { describe, expect, it } from "vitest";
import { explainError } from "./live";

describe("live error text", () => {
  it("maps database errors to Hebrew", () => {
    expect(explainError("parent approval required")).toContain("16");
    expect(explainError("activity full")).toBe("הפעילות מלאה");
    expect(explainError("activity already started")).toContain("התחילה");
    expect(explainError("blocked")).toContain("חסום");
  });
});