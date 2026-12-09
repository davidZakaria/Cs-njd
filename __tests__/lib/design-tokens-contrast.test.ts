import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * WCAG AA guard for the design tokens in app/globals.css (light + dark).
 * Text pairs need 4.5:1; focus ring and input borders need 3:1 (non-text).
 */

type Rgba = { r: number; g: number; b: number; a: number };

const css = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`missing ${selector}`);
  const end = css.indexOf("\n}", start);
  const body = css.slice(start, end);
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(hsl\([^)]*\))/g)) out[m[1]] = m[2];
  return out;
}

function hsl(value: string): Rgba {
  const m = value.match(/hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%(?:\s*\/\s*([\d.]+))?\s*\)/);
  if (!m) throw new Error(`bad hsl ${value}`);
  const h = Number(m[1]);
  const s = Number(m[2]) / 100;
  const l = Number(m[3]) / 100;
  const a = m[4] === undefined ? 1 : Number(m[4]);
  const k = (n: number) => (n + h / 30) % 12;
  const f = (n: number) =>
    l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255, a };
}

function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a + bottom.a * (1 - top.a);
  const mix = (t: number, b: number) => (t * top.a + b * bottom.a * (1 - top.a)) / a;
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a };
}

function luminance({ r, g, b }: Rgba) {
  const c = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

function ratio(fg: Rgba, bg: Rgba) {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const themes = { light: block(":root"), dark: block(".dark") } as const;

const textPairs: Array<[string, string]> = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["muted-foreground", "muted"],
  ["muted-foreground", "accent"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
  ["accent-foreground", "accent"],
  ["gold-foreground", "gold"],
  ["gold-strong", "card"],
  ["gold-strong", "background"],
  ["destructive", "card"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ["sidebar-primary", "sidebar"],
];

const statusTones = ["success", "warning", "info", "legal", "danger", "neutral"];

describe.each(Object.entries(themes))("%s theme contrast (WCAG AA)", (_name, tokens) => {
  it.each(textPairs)("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(ratio(hsl(tokens[fg]), hsl(tokens[bg]))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(statusTones)("status %s pill text is at least 4.5:1 on its fill over a card", (tone) => {
    const card = hsl(tokens.card);
    const fill = over(hsl(tokens[`status-${tone}-bg`]), card);
    const fg = over(hsl(tokens[`status-${tone}-fg`]), fill);
    expect(ratio(fg, fill)).toBeGreaterThanOrEqual(4.5);
  });

  it("gold-strong stays readable on the soft gold fill", () => {
    const fill = over(hsl(tokens["gold-soft"]), hsl(tokens.card));
    expect(ratio(hsl(tokens["gold-strong"]), fill)).toBeGreaterThanOrEqual(4.5);
  });

  it("focus ring is at least 3:1 against cards", () => {
    expect(ratio(hsl(tokens.ring), hsl(tokens.card))).toBeGreaterThanOrEqual(3);
  });

  it("input borders are at least 3:1 against the surface they sit on", () => {
    expect(ratio(hsl(tokens.input), hsl(tokens.card))).toBeGreaterThanOrEqual(3);
  });
});
