/**
 * Apply OCR-extracted national ID without overwriting a value the agent already entered.
 */
export function mergeOcrNationalId(
  currentValue: string,
  extractedValue: string
): string {
  const current = currentValue.trim();
  const extracted = extractedValue.trim();
  if (!extracted) return currentValue;
  if (current) return currentValue;
  return extracted;
}
