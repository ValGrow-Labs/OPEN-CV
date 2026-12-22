import { EDGES, type EdgeFit } from "../../lib/scanner/geometry";
import type { TargetVisual } from "../../lib/scanner/presentation";

const CORNERS = ["tl", "tr", "br", "bl"] as const;

/**
 * The stationary alignment target: corner markers and one line per side. It
 * never moves; the gold plane is fitted into it. Each line lights when the
 * matching gold edge meets it, and the whole frame turns green only when
 * positioning is confirmed. A positioning aid, not a measurement boundary.
 */
export function FitTarget({ state, edges }: { state: TargetVisual; edges: EdgeFit }) {
  return (
    <div className="fit-target" data-state={state} data-testid="fit-target" aria-hidden="true">
      {EDGES.map((edge) => (
        <span key={edge} className="fit-edge" data-edge={edge} data-lit={edges[edge]} />
      ))}
      {CORNERS.map((corner) => (
        <span key={corner} className="fit-corner" data-corner={corner} />
      ))}
    </div>
  );
}
