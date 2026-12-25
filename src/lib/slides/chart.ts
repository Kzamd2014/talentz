/** Native PowerPoint charts: bars compared side by side, and a line over time. */
import { type Cell, column, excelDay } from "./workbook";
import { type Color, colorXml, FONT_BODY } from "./theme";
import { XML_HEAD, xml } from "./xml";

export type Series = { name: string; values: (number | null)[]; color: Color; /** An edge for pale bars, so they stand out from the slide. */ outline?: Color; dashed?: boolean };
export type Chart =
  | { kind: "bar"; categories: string[]; series: Series[]; max: number }
  | { kind: "line"; dates: string[]; series: Series[]; /** Written after each value, such as "%". */ suffix?: string };

const TEXT = (size: number, color: Color = "tx1") =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${size * 100}" b="0">${fill(color)}<a:latin typeface="${FONT_BODY}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
const fill = (color: Color) => `<a:solidFill>${colorXml(color)}</a:solidFill>`;
const NO_LINE = "<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>";
const GRID = `<c:majorGridlines><c:spPr><a:ln w="6350">${fill("bg2:90")}</a:ln></c:spPr></c:majorGridlines>`;

/** The chart's figures as a sheet: labels down the side, one column per series. */
export function chartRows(chart: Chart): Cell[][] {
  const labels: Cell[] = chart.kind === "bar" ? chart.categories : chart.dates.map((date) => ({ date }));
  return [["", ...chart.series.map((s) => s.name)], ...labels.map((label, n) => [label, ...chart.series.map((s) => s.values[n] ?? null)])];
}

const points = (values: (string | number | null)[]) =>
  `<c:ptCount val="${values.length}"/>${values.map((v, n) => (v === null ? "" : `<c:pt idx="${n}"><c:v>${typeof v === "string" ? xml(v) : v}</c:v></c:pt>`)).join("")}`;

export function chartXml(chart: Chart): string {
  const count = chart.kind === "bar" ? chart.categories.length : chart.dates.length;
  const last = count + 1;
  const general = chart.kind === "line" && chart.suffix ? xml(`General"${chart.suffix.replace(/["\\]/g, "")}"`) : "General";
  const cat =
    chart.kind === "bar"
      ? `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${last}</c:f><c:strCache>${points(chart.categories)}</c:strCache></c:strRef></c:cat>`
      : `<c:cat><c:numRef><c:f>Sheet1!$A$2:$A$${last}</c:f><c:numCache><c:formatCode>m/d/yyyy</c:formatCode>${points(chart.dates.map(excelDay))}</c:numCache></c:numRef></c:cat>`;
  const series = chart.series.map((s, n) => {
    const col = column(n + 1);
    const line = chart.kind === "line";
    const look = line
      ? `<c:spPr><a:ln w="${s.dashed ? 22225 : 34925}" cap="rnd">${fill(s.color)}${s.dashed ? '<a:prstDash val="dash"/>' : ""}<a:round/></a:ln></c:spPr><c:marker>${s.dashed ? '<c:symbol val="none"/>' : `<c:symbol val="circle"/><c:size val="8"/><c:spPr>${fill(s.color)}<a:ln w="9525">${fill("bg1")}</a:ln></c:spPr>`}</c:marker>`
      : `<c:spPr>${fill(s.color)}${s.outline ? `<a:ln w="9525">${fill(s.outline)}</a:ln>` : ""}</c:spPr><c:invertIfNegative val="0"/>`;
    const labels =
      line && s.dashed
        ? ""
        : `<c:dLbls><c:numFmt formatCode="${line ? general : "0.00"}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${TEXT(12)}<c:dLblPos val="${line ? "t" : "outEnd"}"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
    return `<c:ser><c:idx val="${n}"/><c:order val="${n}"/><c:tx><c:strRef><c:f>Sheet1!$${col}$1</c:f><c:strCache>${points([s.name])}</c:strCache></c:strRef></c:tx>${look}${labels}${cat}<c:val><c:numRef><c:f>Sheet1!$${col}$2:$${col}$${last}</c:f><c:numCache><c:formatCode>General</c:formatCode>${points(s.values)}</c:numCache></c:numRef></c:val>${line ? '<c:smooth val="0"/>' : ""}</c:ser>`;
  });

  let plot: string;
  if (chart.kind === "bar") {
    // Categories read top to bottom in the order given.
    plot = `<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>${series.join("")}<c:gapWidth val="45"/><c:overlap val="-6"/><c:axId val="111"/><c:axId val="222"/></c:barChart>
<c:catAx><c:axId val="111"/><c:scaling><c:orientation val="maxMin"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/>${NO_LINE}${TEXT(13)}<c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="1"/></c:catAx>
<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/><c:max val="${chart.max}"/><c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="b"/>${GRID}<c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${NO_LINE}${TEXT(11, "tx2")}<c:crossAx val="111"/><c:crosses val="max"/><c:crossBetween val="between"/><c:majorUnit val="1"/></c:valAx>`;
  } else {
    const days = chart.dates.map(excelDay);
    const step = Math.max(1, Math.ceil((Math.max(...days) - Math.min(...days)) / 6));
    plot = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series.join("")}<c:marker val="1"/><c:axId val="111"/><c:axId val="222"/></c:lineChart>
<c:dateAx><c:axId val="111"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="mmm\\ d" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="9525">${fill("bg2:75")}</a:ln></c:spPr>${TEXT(12, "tx2")}<c:crossAx val="222"/><c:crosses val="autoZero"/><c:auto val="0"/><c:lblOffset val="100"/><c:baseTimeUnit val="days"/><c:majorUnit val="${step}"/><c:majorTimeUnit val="days"/></c:dateAx>
<c:valAx><c:axId val="222"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${GRID}<c:numFmt formatCode="${general}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${NO_LINE}${TEXT(11, "tx2")}<c:crossAx val="111"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  }
  const legend = chart.series.length > 1 ? `<c:legend><c:legendPos val="t"/><c:overlay val="0"/>${TEXT(13)}</c:legend>` : "";
  return `${XML_HEAD}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>${plot}</c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}
