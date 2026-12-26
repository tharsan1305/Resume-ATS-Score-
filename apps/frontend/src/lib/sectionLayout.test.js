import { describe, expect, it } from "vitest";
import { DEFAULT_ORDER, fullSectionOrder, visibleSectionOrder } from "./sectionLayout.js";

const blank = (extra = {}) => ({ section_order: [], hidden_sections: [], custom_sections: [], ...extra });

describe("section layout", () => {
  it("follows the template order when the student has not reordered", () => {
    expect(fullSectionOrder(blank(), "fresher")[0]).toBe("summary");
    expect(fullSectionOrder(blank(), "fresher")[1]).toBe("education");
  });

  it("hides built-in sections without losing their place", () => {
    const content = blank({ hidden_sections: ["projects"] });
    expect(visibleSectionOrder(content, "classic")).not.toContain("projects");
    expect(fullSectionOrder(content, "classic")).toContain("projects");
  });

  it("keeps custom sections at the end until the student moves them", () => {
    const content = blank({ custom_sections: [{ id: "c1", title: "Achievements", body: "" }] });
    const order = fullSectionOrder(content, "classic");
    expect(order[order.length - 1]).toBe("c1");
  });

  it("drops unknown keys and duplicates from a saved order", () => {
    const content = blank({ section_order: ["skills", "ghost", "skills", "summary"] });
    const order = fullSectionOrder(content, "classic");
    expect(order.slice(0, 2)).toEqual(["skills", "summary"]);
    expect(order).not.toContain("ghost");
    expect(order.filter((k) => k === "skills")).toHaveLength(1);
    expect(order).toHaveLength(DEFAULT_ORDER.length);
  });

  it("drops custom sections that no longer exist from a saved order", () => {
    const content = blank({ section_order: ["c-missing", "summary"], custom_sections: [] });
    expect(fullSectionOrder(content, "classic")).not.toContain("c-missing");
  });
});
