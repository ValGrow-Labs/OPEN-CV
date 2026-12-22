/** Joins class names, skipping empty ones. (The prototype used clsx + tailwind-merge; the ported components only ever
 *  pass plain strings that never conflict, so a join is enough and adds no dependencies.) */
export function cn(...inputs: Array<string | false | null | undefined>): string {
  return inputs.filter(Boolean).join(" ");
}
