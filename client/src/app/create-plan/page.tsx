'use client';

import { useState, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createPlan } from '@/api/plans';
import { toast } from '@/components/ui/use-toast';
import { errorCode } from '@/api/client';
import { useEntitlements } from '@/context/EntitlementsContext';
import { MembersOnlyLine } from '@/components/MembersOnly';
import { FOCUS_RING } from '@/lib/chrome';
import { cn } from '@/lib/utils';

// The plan types, as text tabs
const PLAN_TYPES = [
  { value: 'project', label: 'Project' },
  { value: 'learning', label: 'Learning' },
];

// A field is a line to write on, not a box: a hairline that turns coral when
// it has focus, like the home focus prompt that leads here. The example text is
// light and slanted so it never reads as a filled-in answer.
const LINE =
  'block w-full border-0 border-b border-foreground/10 bg-transparent px-0 py-2 text-foreground caret-primary outline-none transition-colors placeholder:font-normal placeholder:italic placeholder:text-foreground/35 hover:border-foreground/20 focus:border-primary disabled:cursor-not-allowed disabled:opacity-60';
const LABEL = 'block text-sm text-muted-foreground';

/** The page around the form, and around the members-only line in its place. */
function Shell({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <main className="min-h-screen md:p-8">
      <div className="mx-auto max-w-2xl">
        {/* History, not a fixed address: it returns to wherever the user came
            from (My Plans, home, a plan). */}
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className={cn(
            'rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground',
            FOCUS_RING,
          )}
        >
          ← Back
        </button>
        <h1 className="mb-6 mt-8 text-xl font-medium italic">Create new plan</h1>
        {children}
      </div>
    </main>
  );
}

function CreatePlanContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  // New plans are a members' feature (FS-Y3QMN R33): without plan_create, or
  // once the server has refused by role, the page shows the members-only
  // state and has no form to submit.
  const [refusedByRole, setRefusedByRole] = useState(false);
  const canCreate = useEntitlements().can('plan_create') && !refusedByRole;

  // Form state — pre-fill from query params if coming from dashboard
  const [formData, setFormData] = useState({
    name: searchParams.get('name') || '',
    focus: searchParams.get('focus') || '',
    description: '',
    planType: searchParams.get('planType') || 'project',
  });

  const prefilled = !!searchParams.get('name');

  // Handle form input changes
  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement
    >
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    setIsSubmitting(true);
    setError(null);

    try {
      // Bare resource, not data.result — this endpoint is serialized (FS-0004).
      // The hardcoded http://localhost:6060 goes with it: the generated client
      // takes its base URL from config.
      const newPlan = await createPlan(formData);
      const newPlanId = newPlan.id;

      setSuccess(true);
      toast({ title: 'Plan created' });

      // Reset form
      setFormData({
        name: '',
        focus: '',
        description: '',
        planType: 'project',
      });

      // Redirect to home page with the new plan_id
      setTimeout(() => {
        router.push(`/plan/${newPlanId}`);
      }, 1500);
    } catch (err) {
      // On the code, never the detail (ADR-0004).
      if (errorCode(err) === 'FEATURE_NOT_IN_ROLE') {
        setRefusedByRole(true);
        return;
      }
      console.error('Error creating plan:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to create plan. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const goBack = () => router.back();
  const locked = isSubmitting || success;

  // The members-only state: the same page, with the line in place of the form.
  if (!canCreate) {
    return (
      <Shell onBack={goBack}>
        <MembersOnlyLine className="text-base" />
      </Shell>
    );
  }

  return (
    <Shell onBack={goBack}>
      <form onSubmit={handleSubmit} className="space-y-8">
        <div>
          <label htmlFor="name" className={LABEL}>
            Plan name
          </label>
          <input
            type="text"
            id="name"
            name="name"
            value={formData.name}
            onChange={handleChange}
            placeholder="Portfolio website"
            required
            className={cn(LINE, 'text-3xl font-semibold')}
            disabled={locked}
          />
        </div>

        <div>
          <label htmlFor="focus" className={LABEL}>
            Focus
          </label>
          <input
            type="text"
            id="focus"
            name="focus"
            value={formData.focus}
            onChange={handleChange}
            placeholder="Launch it with Next.js"
            required
            className={cn(LINE, 'text-xl')}
            disabled={locked}
          />
        </div>

        <div>
          <label htmlFor="description" className={LABEL}>
            Description
          </label>
          <textarea
            id="description"
            name="description"
            value={formData.description}
            onChange={handleChange}
            placeholder={
              prefilled
                ? 'Add a quick description to get started'
                : 'A personal site for my work and writing'
            }
            required
            rows={3}
            className={cn(LINE, 'text-note')}
            disabled={locked}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-baseline gap-5">
            <span id="plan-type-label" className="text-sm text-muted-foreground">
              Plan type
            </span>
            {/* Text tabs, the chosen one underlined in coral, as the plans
                panel's filter is. */}
            <div role="group" aria-labelledby="plan-type-label" className="flex gap-5">
              {PLAN_TYPES.map(({ value, label }) => {
                const isChosen = formData.planType === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={isChosen}
                    onClick={() => setFormData((prev) => ({ ...prev, planType: value }))}
                    disabled={locked}
                    className={cn(
                      'relative h-9 rounded-sm text-base transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                      FOCUS_RING,
                      isChosen
                        ? 'font-medium text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-primary'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={locked}
            className={cn(
              'rounded-control bg-action px-6 py-2 text-base font-medium text-action-foreground transition-colors hover:bg-action/90 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60',
              FOCUS_RING,
            )}
          >
            {isSubmitting ? 'Creating…' : success ? 'Created' : 'Create plan'}
          </button>
        </div>

        {error && (
          <p role="alert" className="text-base text-destructive">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="text-base text-muted-foreground">
            Plan created. Opening it now…
          </p>
        )}
      </form>
    </Shell>
  );
}

// useSearchParams() needs a Suspense boundary for `next build` to prerender
// this route; the boundary renders nothing extra.
export default function CreatePlan() {
  return (
    <Suspense>
      <CreatePlanContent />
    </Suspense>
  );
}
