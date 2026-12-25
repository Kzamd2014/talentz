/**
 * The Talentz look as a PowerPoint theme. Everything on a slide uses these
 * theme colors and fonts, so a practitioner can switch the whole deck to their
 * own organization's in PowerPoint under Design, Variants.
 */
export const THEME_COLORS = {
  dk1: "1E1633", // ink
  lt1: "FFFFFF",
  dk2: "5F566B", // muted text
  lt2: "FFF4EF", // the peach page
  accent1: "6F35D6", // purple: scores
  accent2: "D9681A", // orange: targets and gaps
  accent3: "B79AF0",
  accent4: "F2B27A",
  accent5: "A3460C", // orange text
  accent6: "F1E6FF", // soft lilac
  hlink: "6F35D6",
  folHlink: "A3460C",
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
