import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe("code rules", () => {
  it("store selectors never build a new list or object (that re-renders forever: 'Maximum update depth exceeded')", () => {
    const bad: string[] = [];
    for (const f of files(join(__dirname, "..", "src"))) {
      const src = readFileSync(f, "utf8");
      // useStore((s) => s.sales.filter(...)), .map(...), [..], {..} etc.
      const re = /use(?:Store|UI)\(\(s\) =>\s*(?:s\.\w+\.(?:filter|map|slice|sort|concat|flatMap|reduce)\(|\[|\(\{|\{)/g;
      for (const m of src.matchAll(re)) bad.push(`${f.split("src")[1]}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
});
