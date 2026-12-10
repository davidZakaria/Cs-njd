import { digitsToWestern } from "@/lib/format/locale-display";

const ALEF_VARIANTS = /[\u0622\u0623\u0625]/g;
const TA_MARBUTA = /\u0629/g;
const ALEF_MAQSURA = /\u0649/g;
const DIACRITICS = /[\u064B-\u065F\u0670]/g;
const TATWEEL = /\u0640/g;
const COLLAPSE_WHITESPACE = /\s+/g;

/** Word-boundary Arabic normalization for spotlight name search (keeps spaces). */
export function normalizeArabicPreservingWords(text: string): string {
  if (!text) return "";

  return text
    .replace(ALEF_VARIANTS, "\u0627")
    .replace(TA_MARBUTA, "\u0647")
    .replace(ALEF_MAQSURA, "\u064A")
    .replace(DIACRITICS, "")
    .replace(TATWEEL, "")
    .replace(COLLAPSE_WHITESPACE, " ")
    .toLowerCase()
    .trim();
}

/** Strip punctuation and spacing from unit codes for fuzzy matching (no regex from user input). */
const UNIT_CODE_PUNCTUATION = /[()[\]{}\\/\s\-_.,،؛:'"`~!@#$%^&*+=|<>?]+/g;

export function normalizeUnitCodeForSearch(code: string): string {
  if (!code) return "";
  return digitsToWestern(code).toLowerCase().replace(UNIT_CODE_PUNCTUATION, "");
}

export function splitSpotlightNameQueryWords(query: string): string[] {
  return normalizeArabicPreservingWords(query).split(" ").filter(Boolean);
}