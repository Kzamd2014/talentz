/**
 * The Talentz look as a PowerPoint theme. Everything on a slide uses these
 * theme colors and fonts, so a practitioner can switch the whole deck to their
 * own organization's in PowerPoint under Design, Variants.
 */
export const THEME_COLORS = {
  dk1: "000000", // ink
  lt1: "FFFFFF",
  dk2: "53565A", // muted text
  lt2: "F3F5F4", // the pale grey page
  accent1: "1F7A14", // green: scores
  accent2: "0076A8", // blue: targets and gaps
  accent3: "9BCF8B",
  accent4: "8CCBE8",
  accent5: "00638F", // blue text
  accent6: "E6F3E1", // soft green
  hlink: "00638F",
  folHlink: "53565A",
};

/** The site's fonts aren't on most computers, so the nearest ones that come with Office. */
export const HEADING_TYPEFACE = "Cambria";
export const BODY_TYPEFACE = "Calibri";
/** "Whatever the theme's heading (or body) font is". */
export const FONT_HEADING = "+mj-lt";
export const FONT_BODY = "+mn-lt";

type Name = "tx1" | "bg1" | "tx2" | "bg2" | `accent${1 | 2 | 3 | 4 | 5 | 6}`;
/** A theme color, or a darker shade of one ("bg2:90" is 90% as light). */
export type Color = Name | `${Name}:${number}`;

export function colorXml(color: Color): string {
  const [name, light] = color.split(":");
  return light ? `<a:schemeClr val="${name}"><a:lumMod val="${Number(light) * 1000}"/></a:schemeClr>` : `<a:schemeClr val="${name}"/>`;
}
