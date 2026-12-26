import { describe, expect, it } from "vitest";
import { keywordNames } from "./keywords.js";

describe("keywordNames", () => {
  it("accepts plain strings and keyword objects, dropping blanks", () => {
    expect(keywordNames(["Docker", { keyword: " Kubernetes " }, "", null, 5])).toEqual(["Docker", "Kubernetes"]);
  });

  it("returns an empty list for anything that is not an array", () => {
    expect(keywordNames(null)).toEqual([]);
    expect(keywordNames({ keyword: "Docker" })).toEqual([]);
  });
});
