/**
 * How a gap to target reads everywhere in Talentz. A gap is target minus
 * score. A shortfall shows with a minus sign ("\u22120.77", 0.77 below target)
 * so it never looks like a gain; a score above target shows with a plus
 * ("+0.15"); exactly on target shows "On target".
 */
export function formatGap(gap: number): string {
  const rounded = Math.round(gap * 100) / 100;
  if (rounded > 0) return `\u2212${rounded.toFixed(2)}`;
  if (rounded < 0) return `+${(-rounded).toFixed(2)}`;
  return "On target";
}
