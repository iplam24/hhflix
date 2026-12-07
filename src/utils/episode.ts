/**
 * Extracts episode number for cross-source episode matching.
 * Handles "Tập 21", "21", "tap-01", "Hoàn tất (26/26)".
 */
export function extractEpisodeNumber(text?: string): number {
  if (!text) return 0;
  const matches = text.match(/\d+/g);
  if (!matches || matches.length === 0) return 0;
  const nums = matches.map((m) => Number.parseInt(m, 10)).filter(Number.isFinite);
  return nums.length > 0 ? Math.max(...nums) : 0;
}
