// Move a piece in a journey. chessground draws the board as one element with no
// accessible squares, so this clicks by position.

import { expect } from '@playwright/test';

/**
 * Click-to-move from one square to another, on a board seen from `orientation`.
 * The board takes moves a moment after the other side's reply shows (its
 * movable state is set in an effect), so the first click repeats until the
 * piece is selected.
 */
export async function movePiece(page, from, to, orientation = 'white') {
  const board = page.locator('cg-board');
  await board.scrollIntoViewIfNeeded();
  const box = await board.boundingBox();
  const size = box.width / 8;
  const click = (square) => {
    const [file, rank] = [square.charCodeAt(0) - 97, Number(square[1]) - 1];
    const [column, row] = orientation === 'white' ? [file, 7 - rank] : [7 - file, rank];
    return page.mouse.click(box.x + (column + 0.5) * size, box.y + (row + 0.5) * size);
  };
  await expect(async () => {
    if ((await board.locator('square.selected').count()) === 0) await click(from);
    await expect(board.locator('square.selected')).toHaveCount(1, { timeout: 250 });
  }).toPass({ timeout: 5000 });
  await click(to);
}
