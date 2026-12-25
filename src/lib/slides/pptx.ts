/**
 * Writes a PowerPoint file: real text, tables and charts that stay editable,
 * on a theme with two layouts (a dark cover and a light content slide).
 *
 * Written by hand, not with a library: the usual one (pptxgenjs) had no release
 * after June 2025 and depends on an image reader with known vulnerabilities
 * (checked Dec 2026). The file holds only what it is given. Its properties say
 * "Talentz" and the title, never who downloaded it or when.
 */
import { type Chart, chartRows, chartXml } from "./chart";
import { BODY_TYPEFACE, type Color, colorXml, HEADING_TYPEFACE, THEME_COLORS } from "./theme";
import { workbook } from "./workbook";
import { XML_HEAD, xml } from "./xml";
import { zip, type ZipEntry } from "./zip";

/** Slide size in inches (16:9). All positions below are in inches. */
export const SLIDE = { w: 13.333, h: 7.5 };

export type Run = { text: string; bold?: boolean; color?: Color; size?: number; heading?: boolean };
export type Paragraph = { runs: Run[]; align?: "l" | "ctr" | "r"; /** Space after, in points. */ after?: number };
type Box = { x: number; y: number; w: number; h: number; /** Shown in PowerPoint's selection pane. */ name: string };

export type Shape =
  | (Box & {
      kind: "text";
      paragraphs: Paragraph[];
      size: number;
      color?: Color;
      anchor?: "t" | "ctr" | "b";
      fill?: Color;
      outline?: Color;
      shape?: "rect" | "roundRect" | "ellipse";
      /** Space inside the edges, in inches. */
      pad?: number;
    })
  /** Part of a ring, clockwise from the top. `share` is 0 to 1. Decorative: pair it with text. */
  | (Box & { kind: "ring"; share: number; color: Color; track: Color; width: number })
  | (Box & { kind: "chart"; chart: Chart; alt: string })
  | (Box & { kind: "table"; columns: number[]; head: string[]; rows: TableCell[][]; size: number; rowHeight: number; alt: string });
export type TableCell = string | { text: string; bold?: boolean; color?: Color; fill?: Color };

export type Slide = {
  layout: "cover" | "content";
  title: string;
  shapes: Shape[];
  /** Speaker notes. */
  notes?: string;
};
export type Deck = { title: string; /** Printed at the foot of every content slide. */ footer: string; slides: Slide[] };

const emu = (inches: number) => Math.round(inches * 914_400);
const NS =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const TYPE = "application/vnd.openxmlformats-officedocument";

const fill = (color?: Color) => (color ? `<a:solidFill>${colorXml(color)}</a:solidFill>` : "<a:noFill/>");
const frame = (b: Omit<Box, "name">, tag = "a:xfrm") =>
  `<${tag}><a:off x="${emu(b.x)}" y="${emu(b.y)}"/><a:ext cx="${emu(b.w)}" cy="${emu(b.h)}"/></${tag}>`;

function run(r: Run, size: number | null, color?: Color) {
  const attrs = `${r.size || size ? ` sz="${Math.round((r.size ?? size!) * 100)}"` : ""}${r.bold ? ' b="1"' : ""}`;
  const paint = r.color ?? color;
  const props = `<a:rPr lang="en-US"${attrs}>${paint ? fill(paint) : ""}${r.heading ? '<a:latin typeface="+mj-lt"/>' : size ? '<a:latin typeface="+mn-lt"/>' : ""}</a:rPr>`;
  // A line break inside the text stays inside the paragraph.
  return r.text
    .split(/\r?\n/)
    .map((line) => `<a:r>${props}<a:t>${xml(line)}</a:t></a:r>`)
    .join(`<a:br>${props}</a:br>`);
}

const paragraph = (p: Paragraph, size: number | null, color?: Color) =>
  `<a:p><a:pPr algn="${p.align ?? "l"}">${p.after ? `<a:spcAft><a:spcPts val="${p.after * 100}"/></a:spcAft>` : ""}</a:pPr>${p.runs.map((r) => run(r, size, color)).join("")}</a:p>`;

const DECORATIVE =
  '<a:extLst><a:ext uri="{C183D7F6-B498-43B3-948B-1728B52AA6E4}"><adec:decorative xmlns:adec="http://schemas.microsoft.com/office/drawing/2017/decorative" val="1"/></a:ext></a:extLst>';

function cell(c: TableCell, column: number, header: boolean, size: number) {
  const { text, bold, color, fill: paint }: Exclude<TableCell, string> = typeof c === "string" ? { text: c } : c;
  const none = (side: string) => `<a:${side} w="0"><a:noFill/></a:${side}>`;
  const under = `<a:lnB w="9525">${fill("bg2:90")}</a:lnB>`;
  return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paragraph({ runs: [{ text, bold: bold || header }], align: column === 0 ? "l" : "r" }, size, color ?? "tx1")}</a:txBody><a:tcPr marL="109728" marR="109728" marT="45720" marB="45720" anchor="ctr">${none("lnL")}${none("lnR")}${none("lnT")}${under}${fill(header ? "accent6" : (paint ?? "bg1"))}</a:tcPr></a:tc>`;
}

/** One shape's XML. `chartRel` is the slide's link to the chart, when it is one. */
function shapeXml(s: Shape, id: number, chartRel: string): string {
  const props = (alt?: string) => `<p:cNvPr id="${id}" name="${xml(s.name)}"${alt ? ` descr="${xml(alt)}"` : ""}/>`;
  const plain = `<p:cNvPr id="${id}" name="${xml(s.name)}">${DECORATIVE}</p:cNvPr>`;
  if (s.kind === "text") {
    const pad = emu(s.pad ?? 0);
    const geometry = s.shape === "roundRect" ? `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${Math.round((0.12 / Math.min(s.w, s.h)) * 100_000)}"/></a:avLst></a:prstGeom>` : `<a:prstGeom prst="${s.shape ?? "rect"}"><a:avLst/></a:prstGeom>`;
    return `<p:sp><p:nvSpPr>${s.paragraphs.length ? props() : plain}<p:cNvSpPr${s.fill ? "" : ' txBox="1"'}/><p:nvPr/></p:nvSpPr><p:spPr>${frame(s)}${geometry}${fill(s.fill)}<a:ln${s.outline ? ' w="9525"' : ""}>${fill(s.outline)}</a:ln></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="${pad}" tIns="${pad}" rIns="${pad}" bIns="${pad}" anchor="${s.anchor ?? "t"}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${s.paragraphs.map((p) => paragraph(p, s.size, s.color ?? "tx1")).join("") || "<a:p/>"}</p:txBody></p:sp>`;
  }
  if (s.kind === "ring") {
    const share = Math.min(1, Math.max(0, s.share));
    const line = (color: Color) => `<a:noFill/><a:ln w="${Math.round(s.width * 12_700)}" cap="rnd">${fill(color)}</a:ln>`;
    const part = (n: number, what: string, geometry: string, color: Color) =>
      `<p:sp><p:nvSpPr><p:cNvPr id="${id * 1000 + n}" name="${xml(`${s.name} ${what}`)}">${DECORATIVE}</p:cNvPr><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${frame(s)}${geometry}${line(color)}</p:spPr></p:sp>`;
    // Angles are in 60,000ths of a degree, clockwise from 3 o'clock; the ring starts at 12.
    const to = Math.round(((270 + share * 360) % 360) * 60_000);
    const track = part(1, "track", '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>', s.track);
    if (share === 0) return track;
    return (
      track +
      part(2, "score", share === 1 ? '<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>' : `<a:prstGeom prst="arc"><a:avLst><a:gd name="adj1" fmla="val 16200000"/><a:gd name="adj2" fmla="val ${to}"/></a:avLst></a:prstGeom>`, s.color)
    );
  }
  const graphic = (uri: string, inner: string) =>
    `<p:graphicFrame><p:nvGraphicFramePr>${props(s.alt)}<p:cNvGraphicFramePr>${uri.endsWith("table") ? '<a:graphicFrameLocks noGrp="1"/>' : ""}</p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${frame(s, "p:xfrm")}<a:graphic><a:graphicData uri="${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
  if (s.kind === "chart") {
    const uri = "http://schemas.openxmlformats.org/drawingml/2006/chart";
    return graphic(uri, `<c:chart xmlns:c="${uri}" r:id="${chartRel}"/>`);
  }
  const row = (cells: TableCell[], header: boolean) => `<a:tr h="${emu(s.rowHeight)}">${cells.map((c, n) => cell(c, n, header, s.size)).join("")}</a:tr>`;
  return graphic(
    "http://schemas.openxmlformats.org/drawingml/2006/table",
    `<a:tbl><a:tblPr firstRow="1" firstCol="1"/><a:tblGrid>${s.columns.map((w) => `<a:gridCol w="${emu(w)}"/>`).join("")}</a:tblGrid>${row(s.head, true)}${s.rows.map((r) => row(r, false)).join("")}</a:tbl>`,
  );
}

const TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const background = (color: Color) => `<p:bg><p:bgPr>${fill(color)}<a:effectLst/></p:bgPr></p:bg>`;

type Holder = { type: "title" | "ftr" | "sldNum" | "body"; idx?: number };
function placeholder(id: number, name: string, holder: Holder, content: string, box?: Omit<Box, "name">, look = "") {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="${holder.type}"${holder.type === "title" ? "" : ' sz="quarter"'}${holder.idx ? ` idx="${holder.idx}"` : ""}/></p:nvPr></p:nvSpPr><p:spPr>${box ? `${frame(box)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` : ""}</p:spPr><p:txBody>${look || "<a:bodyPr/><a:lstStyle/>"}${content}</p:txBody></p:sp>`;
}
const words = (text: string) => paragraph({ runs: [{ text }] }, null).replace(' algn="l"', "");
const NUMBER = '<a:p><a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum"><a:rPr lang="en-US"/><a:t>\u2039#\u203a</a:t></a:fld></a:p>';
const look = (size: number, color: Color, anchor: string, align = "l", heading = false) =>
  `<a:bodyPr lIns="0" tIns="0" rIns="0" bIns="0" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle><a:lvl1pPr algn="${align}"><a:lnSpc><a:spcPct val="95000"/></a:lnSpc><a:defRPr sz="${size * 100}" b="${heading ? 1 : 0}">${fill(color)}<a:latin typeface="${heading ? "+mj-lt" : "+mn-lt"}"/></a:defRPr></a:lvl1pPr></a:lstStyle>`;

const TITLE = { x: 0.6, y: 0.4, w: 12.13, h: 1 };
const COVER_TITLE = { x: 0.8, y: 1.75, w: 7.6, h: 1.95 };
const FOOTER = { x: 0.6, y: 6.98, w: 10.5, h: 0.3 };
const PAGE = { x: 11.73, y: 6.98, w: 1, h: 0.3 };

/** Long titles get smaller type, since PowerPoint only shrinks text once someone edits it. Otherwise the layout decides. */
function titleWords({ layout, title }: Slide): string {
  const steps = layout === "cover" ? [[130, 20], [85, 24], [55, 30]] : [[170, 18], [120, 22]];
  const size = steps.find(([length]) => title.length > length)?.[1];
  return paragraph({ runs: [{ text: title, heading: true, ...(size ? { size } : {}) }] }, null);
}

const foot = (footer: string, boxed: boolean) =>
  placeholder(3, "Footer", { type: "ftr", idx: 11 }, words(footer), boxed ? FOOTER : undefined, boxed ? look(11, "tx2", "ctr") : "") +
  placeholder(4, "Slide number", { type: "sldNum", idx: 12 }, NUMBER, boxed ? PAGE : undefined, boxed ? look(11, "tx2", "ctr", "r") : "");

const layoutXml = (name: string, bg: Color, title: string, rest: string) =>
  `${XML_HEAD}<p:sldLayout ${NS} type="titleOnly" preserve="1"><p:cSld name="${name}">${background(bg)}<p:spTree>${TREE}${title}${rest}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

function themeXml(): string {
  const colors = Object.entries(THEME_COLORS).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`);
  const font = (tag: string, face: string) => `<a:${tag}><a:latin typeface="${face}"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`;
  const plain = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const line = (w: number) => `<a:ln w="${w}">${plain}</a:ln>`;
  const effect = "<a:effectStyle><a:effectLst/></a:effectStyle>";
  return `${XML_HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Talentz"><a:themeElements><a:clrScheme name="Talentz">${colors.join("")}</a:clrScheme><a:fontScheme name="Talentz">${font("majorFont", HEADING_TYPEFACE)}${font("minorFont", BODY_TYPEFACE)}</a:fontScheme><a:fmtScheme name="Talentz"><a:fillStyleLst>${plain.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${line(6350)}${line(12700)}${line(19050)}</a:lnStyleLst><a:effectStyleLst>${effect.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${plain.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}

const CLR_MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';

const rels = (list: { id: string; type: string; target: string }[]) =>
  `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((r) => `<Relationship Id="${r.id}" Type="${r.type.startsWith("http") ? r.type : `${REL}/${r.type}`}" Target="${r.target}"/>`).join("")}</Relationships>`;

export function pptx(deck: Deck): Buffer {
  const parts: ZipEntry[] = [];
  const overrides: string[] = [];
  const add = (name: string, data: string | Buffer, type?: string) => {
    parts.push({ name, data });
    if (type) overrides.push(`<Override PartName="/${name}" ContentType="${type}"/>`);
  };
  const pml = `${TYPE}.presentationml`;

  let charts = 0;
  deck.slides.forEach((slide, n) => {
    const links = [
      { id: "rId1", type: "slideLayout", target: `../slideLayouts/slideLayout${slide.layout === "cover" ? 1 : 2}.xml` },
      ...(slide.notes ? [{ id: "rId2", type: "notesSlide", target: `../notesSlides/notesSlide${n + 1}.xml` }] : []),
    ];
    const shapes = slide.shapes.map((s, k) => {
      if (s.kind !== "chart") return shapeXml(s, k + 5, "");
      const number = ++charts;
      const id = `rId${links.length + 10}`;
      links.push({ id, type: "chart", target: `../charts/chart${number}.xml` });
      add(`ppt/charts/chart${number}.xml`, chartXml(s.chart), `${TYPE}.drawingml.chart+xml`);
      add(`ppt/charts/_rels/chart${number}.xml.rels`, rels([{ id: "rId1", type: "package", target: `../embeddings/Microsoft_Excel_Sheet${number}.xlsx` }]));
      add(`ppt/embeddings/Microsoft_Excel_Sheet${number}.xlsx`, workbook(chartRows(s.chart)));
      return shapeXml(s, k + 5, id);
    });
    const title = placeholder(2, "Title", { type: "title" }, titleWords(slide));
    add(
      `ppt/slides/slide${n + 1}.xml`,
      `${XML_HEAD}<p:sld ${NS}><p:cSld><p:spTree>${TREE}${title}${shapes.join("")}${slide.layout === "content" ? foot(deck.footer, false) : ""}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
      `${pml}.slide+xml`,
    );
    add(`ppt/slides/_rels/slide${n + 1}.xml.rels`, rels(links));
    if (slide.notes) {
      const text = slide.notes.split("\n").map((line) => words(line)).join("");
      add(
        `ppt/notesSlides/notesSlide${n + 1}.xml`,
        `${XML_HEAD}<p:notes ${NS}><p:cSld><p:spTree>${TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>${placeholder(3, "Notes", { type: "body", idx: 1 }, text)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`,
        `${pml}.notesSlide+xml`,
      );
      add(`ppt/notesSlides/_rels/notesSlide${n + 1}.xml.rels`, rels([
        { id: "rId1", type: "notesMaster", target: "../notesMasters/notesMaster1.xml" },
        { id: "rId2", type: "slide", target: `../slides/slide${n + 1}.xml` },
      ]));
    }
  });

  const count = deck.slides.length;
  add(
    "ppt/presentation.xml",
    `${XML_HEAD}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${deck.slides.map((_, n) => `<p:sldId id="${256 + n}" r:id="rId${10 + n}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${emu(SLIDE.w)}" cy="${emu(SLIDE.h)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    `${pml}.presentation.main+xml`,
  );
  add("ppt/_rels/presentation.xml.rels", rels([
    { id: "rId1", type: "slideMaster", target: "slideMasters/slideMaster1.xml" },
    { id: "rId2", type: "notesMaster", target: "notesMasters/notesMaster1.xml" },
    { id: "rId3", type: "theme", target: "theme/theme1.xml" },
    ...Array.from({ length: count }, (_, n) => ({ id: `rId${10 + n}`, type: "slide", target: `slides/slide${n + 1}.xml` })),
  ]));

  const master = `${pml}.slideMaster+xml`;
  const level = (style: string) => `<a:lvl1pPr marL="0" indent="0"><a:buNone/>${style}</a:lvl1pPr>`;
  add(
    "ppt/slideMasters/slideMaster1.xml",
    `${XML_HEAD}<p:sldMaster ${NS}><p:cSld>${background("bg2")}<p:spTree>${TREE}${placeholder(2, "Title", { type: "title" }, words("Title"), TITLE, look(30, "tx1", "b", "l", true))}${foot("", true)}</p:spTree></p:cSld>${CLR_MAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle>${level(`<a:defRPr sz="3000" b="1">${fill("tx1")}<a:latin typeface="+mj-lt"/></a:defRPr>`)}</p:titleStyle><p:bodyStyle>${level(`<a:defRPr sz="1600">${fill("tx1")}<a:latin typeface="+mn-lt"/></a:defRPr>`)}</p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="en-US"/></a:defPPr></p:otherStyle></p:txStyles></p:sldMaster>`,
    master,
  );
  add("ppt/slideMasters/_rels/slideMaster1.xml.rels", rels([
    { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
    { id: "rId2", type: "slideLayout", target: "../slideLayouts/slideLayout2.xml" },
    { id: "rId3", type: "theme", target: "../theme/theme1.xml" },
  ]));
  const layout = `${pml}.slideLayout+xml`;
  add("ppt/slideLayouts/slideLayout1.xml", layoutXml("Cover", "tx1", placeholder(2, "Title", { type: "title" }, words("Title"), COVER_TITLE, look(40, "bg1", "b", "l", true)), ""), layout);
  add("ppt/slideLayouts/slideLayout2.xml", layoutXml("Title and content", "bg2", placeholder(2, "Title", { type: "title" }, words("Title")), foot(deck.footer, true)), layout);
  for (const n of [1, 2])
    add(`ppt/slideLayouts/_rels/slideLayout${n}.xml.rels`, rels([{ id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" }]));

  add(
    "ppt/notesMasters/notesMaster1.xml",
    `${XML_HEAD}<p:notesMaster ${NS}><p:cSld>${background("bg1")}<p:spTree>${TREE}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr>${frame({ x: 0.75, y: 1, w: 6, h: 3.375 })}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:sp>${placeholder(3, "Notes", { type: "body", idx: 1 }, words("Notes"), { x: 0.75, y: 4.75, w: 6, h: 4.5 })}</p:spTree></p:cSld>${CLR_MAP}<p:notesStyle><a:lvl1pPr><a:defRPr sz="1200">${fill("tx1")}<a:latin typeface="+mn-lt"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`,
    `${pml}.notesMaster+xml`,
  );
  add("ppt/notesMasters/_rels/notesMaster1.xml.rels", rels([{ id: "rId1", type: "theme", target: "../theme/theme2.xml" }]));
  // PowerPoint wants the notes to have a theme part of their own.
  for (const n of [1, 2]) add(`ppt/theme/theme${n}.xml`, themeXml(), `${TYPE}.theme+xml`);

  const package_ = "http://schemas.openxmlformats.org/package/2006";
  add(
    "docProps/core.xml",
    `${XML_HEAD}<cp:coreProperties xmlns:cp="${package_}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(deck.title)}</dc:title><dc:creator>Talentz</dc:creator></cp:coreProperties>`,
    "application/vnd.openxmlformats-package.core-properties+xml",
  );
  add("docProps/app.xml", `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Talentz</Application></Properties>`, `${TYPE}.extended-properties+xml`);
  add("_rels/.rels", rels([
    { id: "rId1", type: "officeDocument", target: "ppt/presentation.xml" },
    { id: "rId2", type: `${package_}/relationships/metadata/core-properties`, target: "docProps/core.xml" },
    { id: "rId3", type: "extended-properties", target: "docProps/app.xml" },
  ]));

  const types = `${XML_HEAD}<Types xmlns="${package_}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="xlsx" ContentType="${TYPE}.spreadsheetml.sheet"/>${overrides.join("")}</Types>`;
  return zip([{ name: "[Content_Types].xml", data: types }, ...parts]);
}
