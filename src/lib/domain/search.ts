/**
 * Search box ranking (pure). Every word typed must appear in the item; whole words beat the start of a word,
 * which beats the middle of one. Scattered letters never match ("bottle" doesn't find "Website images · Table fan").
 */
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

export function searchScore(text: string, query: string): number {
  const typed = words(query);
  if (typed.length === 0) return 1;
  const hay = text.toLowerCase();
  const parts = words(text);
  let sum = 0;
  for (const w of typed) {
    if (parts.includes(w)) sum += 1;
    else if (parts.some((p) => p.startsWith(w))) sum += 0.7;
    else if (hay.includes(w)) sum += 0.3;
    else return 0;
  }
  return sum / typed.length;
}
