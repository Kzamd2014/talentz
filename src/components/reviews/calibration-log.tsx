import { ScrollTable } from "@/components/scroll-table";
import { placementText } from "@/components/reviews/levels";
import type { listMoves } from "@/lib/data/calibration";

/** The latest moves shown. */
const SHOW = 100;

type Move = Awaited<ReturnType<typeof listMoves>>[number];

/** The log of moves in a review. Practitioners and owners only. */
export function CalibrationLog({ moves }: { moves: Move[] }) {
  if (!moves.length) return <p className="text-sm">No moves yet.</p>;
  return (
    <>
    {moves.length > SHOW ? (
      <p className="text-sm text-muted-foreground">
        The latest {SHOW} of {moves.length.toLocaleString("en")} moves.
      </p>
    ) : null}
    <ScrollTable label="Calibration moves">
      <table className="w-full text-sm" data-testid="calibration-log">
        <caption className="sr-only">Calibration moves, newest first</caption>
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 pr-3 font-medium">When</th>
            <th scope="col" className="py-2 pr-3 font-medium">Person</th>
            <th scope="col" className="py-2 pr-3 font-medium">From</th>
            <th scope="col" className="py-2 pr-3 font-medium">To</th>
            <th scope="col" className="py-2 pr-3 font-medium">Reason</th>
            <th scope="col" className="py-2 font-medium">Moved by</th>
          </tr>
        </thead>
        <tbody>
          {moves.slice(0, SHOW).map((m) => (
            <tr key={m.id} className="border-b align-top last:border-0">
              <td className="py-2 pr-3 whitespace-nowrap">{m.at.toLocaleString("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC</td>
              <th scope="row" className="py-2 pr-3 text-left font-normal">{m.person}</th>
              <td className="py-2 pr-3">{placementText({ performance: m.fromPerformance, potential: m.fromPotential })}</td>
              <td className="py-2 pr-3">{placementText({ performance: m.toPerformance, potential: m.toPotential })}</td>
              <td className="py-2 pr-3">{m.reason}</td>
              <td className="py-2">{m.by}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollTable>
    </>
  );
}
