import { cn } from "../../lib/utils";

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("wordmark", className)} role="img" aria-label="MilliMesh">
      <span aria-hidden="true">
        MILLIMESH<sup>™</sup>
      </span>
    </span>
  );
}
