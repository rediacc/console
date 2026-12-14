/**
 * The phone's row of recents (ProductStage.astro, below 900px): the chip of the chat shown scrolls to the row's
 * middle, sideways only, so the current chat is never off screen (blind panel QC: the second chat's chip sat
 * clipped at the row's edge while it played).
 */

/** How far the row scrolls so the chip sits in its middle (positive: towards the row's end). */
export function chipScrollBy(
  chip: { left: number; width: number },
  row: { left: number; width: number }
): number {
  return chip.left - row.left - row.width / 2 + chip.width / 2;
}
