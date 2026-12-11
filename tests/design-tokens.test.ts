import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const block = (selector: string) => css.slice(css.indexOf(`${selector} {`), css.indexOf("}", css.indexOf(`${selector} {`)));
const root = block(":root");
const dark = block(".dark");

function resolve(scope: string, name: string, depth = 0): string {
  const m = scope.match(new RegExp(`--${name}:\\s*([^;]+);`)) ?? root.match(new RegExp(`--${name}:\\s*([^;]+);`));
  assert.ok(m, `token --${name} não encontrado`);
  const value = m[1].trim();
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  return ref && depth < 5 ? resolve(scope, ref[1], depth + 1) : value;
}

function luminance(hex: string) {
  const n = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

test("cores oficiais da Lion Engenharia", () => {
  assert.equal(resolve(root, "lion-primary").toUpperCase(), "#070486");
  assert.equal(resolve(root, "lion-accent").toUpperCase(), "#FFD400");
  assert.equal(resolve(root, "lion-background").toUpperCase(), "#FCF8EC");
});

test("nenhum laranja como cor principal", () => {
  for (const scope of [root, dark]) {
    for (const t of ["primary", "accent"]) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(resolve(scope, t).slice(i, i + 2), 16));
      const isOrange = r > 200 && g > 80 && g < 180 && b < 80;
      assert.equal(isOrange, false, `--${t} parece laranja`);
    }
  }
});

const PAIRS: [string, string][] = [
  ["foreground", "background"],
  ["surface-foreground", "surface"],
  ["muted-foreground", "background"],
  ["muted-foreground", "surface"],
  ["primary-foreground", "primary"],
  ["accent-foreground", "accent"],
  ["highlight-foreground", "highlight"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-active-foreground", "sidebar-active"],
  ["danger-foreground", "danger"],
  ["success-foreground", "success"],
];

for (const [themeName, scope] of [["claro", root], ["escuro", dark]] as const) {
  test(`contraste WCAG AA (4,5:1) no tema ${themeName}`, () => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrast(resolve(scope, fg), resolve(scope, bg));
      assert.ok(ratio >= 4.5, `${fg} sobre ${bg}: ${ratio.toFixed(2)}:1`);
    }
  });
}

test("amarelo nunca é usado como texto sobre o marfim", () => {
  // Regra da marca: amarelo direto sobre marfim quase some.
  assert.ok(contrast("#FFD400", "#FCF8EC") < 2, "premissa da regra");
  assert.notEqual(resolve(root, "foreground").toUpperCase(), "#FFD400");
  assert.notEqual(resolve(root, "muted-foreground").toUpperCase(), "#FFD400");
});

test("visual base: sombras e gradiente da marca existem nos dois temas", () => {
  for (const scope of [root, dark]) {
    for (const t of ["shadow-card", "shadow-elevated", "gradient-brand"]) {
      assert.match(scope, new RegExp(`--${t}:`), `--${t} ausente`);
    }
  }
});
