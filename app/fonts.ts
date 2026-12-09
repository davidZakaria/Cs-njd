import { Fraunces } from "next/font/google";
import localFont from "next/font/local";

/** Arabic body — tables, forms, paragraphs (bundled; no build-time Google fetch). */
export const tajawal = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/tajawal/files/tajawal-arabic-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/tajawal/files/tajawal-arabic-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/tajawal/files/tajawal-arabic-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-tajawal",
  display: "swap",
});

/** Arabic display — KPIs, page titles, card headers */
export const cairo = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/cairo/files/cairo-arabic-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/cairo/files/cairo-arabic-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/cairo/files/cairo-arabic-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/cairo/files/cairo-arabic-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-cairo",
  display: "swap",
});

/** English body + display */
export const plusJakartaSans = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-jakarta",
  display: "swap",
});

export const geistMono = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/geist-mono/files/geist-mono-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
  ],
  variable: "--font-geist-mono",
  display: "swap",
});

/**
 * English page titles only (h1 in the dashboard shell). One weight, Latin
 * subset: next/font self-hosts it, so there is no runtime request to Google.
 * Arabic headings never use it (see globals.css).
 */
export const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["600"],
  variable: "--font-serif-display",
  display: "swap",
});

/** All font CSS variables — load every face once; locale picks active families in layout. */
export const fontVariables = [
  tajawal.variable,
  cairo.variable,
  plusJakartaSans.variable,
  geistMono.variable,
  fraunces.variable,
].join(" ");
