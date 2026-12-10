'use client';

import { House } from 'lucide-react';
import TopBarPlace from './TopBarPlace';

/**
 * The way back to the dashboard from anywhere in the app, and the only one: the
 * logo and title are brand, not links (FS-3YT0H R2, R3). From `sm` it is the
 * word alone; below, lucide `House` (R28).
 */
export default function HomeButton() {
  return <TopBarPlace href="/" label="Home" icon={House} wordAloneFromSm />;
}
