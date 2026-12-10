import { useId } from 'react';
import { Card } from '@/components/ui/card';
import { getWidget, type WidgetId } from './registry';

/**
 * Where the layout mounts a widget (FS-7VZMC R2, R3): the card surface with the
 * widget's title in the header and the widget below. It fills the width it is
 * given, from a 300px side column to a full row, and never assumes a height.
 * A widget with no registry entry yet draws nothing.
 */
export default function WidgetFrame({ id, planId }: { id: WidgetId; planId: string }) {
  const headingId = useId();
  const widget = getWidget(id);
  if (!widget) return null;
  const Body = widget.component;

  return (
    <Card
      role="region"
      aria-labelledby={headingId}
      data-widget={id}
      className="min-w-0 border-0 p-6 backdrop-blur-sm"
    >
      <h2 id={headingId} className="mb-3 text-base font-semibold">
        {widget.title}
      </h2>
      <Body planId={planId} />
    </Card>
  );
}
