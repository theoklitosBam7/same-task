/** The alphabet without I, because its stencil form is only a bar. */
const LETTERS = "ABCDEFGHJKLMNOPQRSTUVWXYZ";

/** Letters A to Z, then AA, AB and so on. */
export function letterFor(index: number): string {
  const last = LETTERS[index % LETTERS.length];
  return index < LETTERS.length
    ? last
    : letterFor(Math.floor(index / LETTERS.length) - 1) + last;
}
