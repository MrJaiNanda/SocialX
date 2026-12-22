import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
function tokens(block) {
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(\d+)\s+(\d+)\s+(\d+);/g)]
    .map(([, name, r, g, b]) => [name, [r, g, b].map(Number)]));
}
function luminance(rgb) {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test("theme text and filled actions meet 4.5:1 contrast on standard surfaces", () => {
  const light = tokens(css.match(/:root\s*\{([^}]+)\}/)[1]);
  const dark = { ...light, ...tokens(css.match(/:root\[data-theme="dark"\]\s*\{([^}]+)\}/)[1]) };
  for (const [theme, palette] of Object.entries({ light, dark })) {
    for (const foreground of ["ink", "subtext", "brand", "accent"]) {
      for (const background of ["surface", "muted", "brand-light"]) {
        const ratio = contrast(palette[foreground], palette[background]);
        assert.ok(ratio >= 4.5, `${theme} ${foreground} on ${background}: ${ratio.toFixed(2)}`);
      }
    }
    for (const fill of ["brand-fill", "brand-dark", "accent-fill"]) {
      const ratio = contrast([255, 255, 255], palette[fill]);
      assert.ok(ratio >= 4.5, `${theme} white on ${fill}: ${ratio.toFixed(2)}`);
    }
  }
});
