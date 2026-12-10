'use client';

import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';

/**
 * A plan drawing, full screen (FS-KP5R3 R51). The page and its editor touch
 * the canvas and load on mount, so they load in the browser only.
 */
const PlanDrawingPage = dynamic(
  () => import('@/drawing/PlanDrawingPage').then((m) => m.PlanDrawingPage),
  { ssr: false },
);

export default function PlanDrawing() {
  const { planId, itemId } = useParams<{ planId: string; itemId: string }>();
  return <PlanDrawingPage planId={planId} itemId={itemId} />;
}
