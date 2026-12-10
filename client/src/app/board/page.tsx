'use client';

import dynamic from 'next/dynamic';

/**
 * The Drawing board (FS-KP5R3 R19). The board and its editor touch the canvas
 * and load on mount, so they load in the browser only.
 */
const BoardPage = dynamic(() => import('@/drawing/BoardPage').then((m) => m.BoardPage), {
  ssr: false,
});

export default function Board() {
  return <BoardPage />;
}
