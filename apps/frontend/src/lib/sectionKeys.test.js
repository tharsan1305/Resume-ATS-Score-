import { describe, expect, it } from "vitest";
import { isBuiltIn } from "./sectionLayout.js";

describe("isBuiltIn", () => {
  it("recognises only the six resume sections", () => {
    expect(isBuiltIn("summary")).toBe(true);
    expect(isBuiltIn("certifications")).toBe(true);
    expect(isBuiltIn("custom-abc")).toBe(false);
    expect(isBuiltIn("constructor")).toBe(false);
  });
});
