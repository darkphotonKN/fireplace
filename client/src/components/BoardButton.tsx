'use client';

import { Shapes } from 'lucide-react';
import TopBarPlace from './TopBarPlace';

/**
 * The top bar's way to the Drawing board, after Home (FS-3YT0H R4, R6). Lucide
 * `Shapes` and its word, marked on `/board`. It shows no preview of the board
 * and reads, requests and stores nothing about it (R4, R27, charter D17c).
 */
export default function BoardButton() {
  return <TopBarPlace href="/board" label="Drawing board" icon={Shapes} />;
}
