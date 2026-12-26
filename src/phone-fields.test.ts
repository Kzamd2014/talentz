// @vitest-environment node
import { globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// An iPhone zooms the whole page in when someone taps a menu or box whose text
// is under 16px, and leaves it there. Use "text-base md:text-sm" on fields.
it("keeps text in menus and boxes at 16px or more on phones", () => {
  const files = globSync("src/**/*.tsx").filter((f) => !f.endsWith(".test.tsx"));
  expect(files.length).toBeGreaterThan(50);
  const small = files.flatMap((file) => {
    const text = readFileSync(file, "utf8");
    const classes = [...text.matchAll(/(["'`])([^"'`\n]*\bborder-input\b[^"'`\n]*)\1/g)].map((m) => m[2]).filter((c) => /\bh-\d+\b/.test(c) && /\bshadow-xs\b/.test(c));
    const onFields = [...text.matchAll(/<(?:Textarea|Input|textarea|select)\b[^>]*?className="([^"]*)"/g)].map((m) => m[1]);
    return [...classes, ...onFields].filter((c) => /(?<![\w:-])text-(xs|sm)\b/.test(c)).map((c) => `${file}: ${c}`);
  });
  expect(small).toEqual([]);
});
