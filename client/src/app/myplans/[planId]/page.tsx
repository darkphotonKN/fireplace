"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ApiError, errorCode } from "@/api/client";
import { getPlan, updatePlan, type Plan, type UpdatePlanRequest } from "@/api/plans";
import { FireIntelligence } from "@/components/FireIntelligence";

type LoadState = "loading" | "ready" | "notHere" | "failed";
type SaveState = "idle" | "saving" | "saved" | "failed" | "refused";

const FIELD =
  "w-full rounded-md border border-input bg-background px-4 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

/**
 * A plan's details, reached from its card on My Plans: the name, the focus
 * and the description, which the plan page's title card no longer carries in full
 * (the description not at all). Editing is the owner's alone, as the gateway
 * answers a member's PATCH with 403; a member sees the same fields, read-only.
 *
 * Only changed fields are sent, so a save never rewrites one the user didn't
 * touch. Neither the name nor the focus can be emptied: a plan needs a name
 * to be found by, and the focus is what FireIntelligence plans around.
 */
export default function PlanDetailsPage() {
  const { planId } = useParams<{ planId: string }>();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [load, setLoad] = useState<LoadState>("loading");
  const [name, setName] = useState("");
  const [focus, setFocus] = useState("");
  const [description, setDescription] = useState("");
  const [save, setSave] = useState<SaveState>("idle");

  useEffect(() => {
    let cancelled = false;
    setLoad("loading");
    getPlan(planId)
      .then((loaded) => {
        if (cancelled) return;
        setPlan(loaded);
        setName(loaded.name);
        setFocus(loaded.focus ?? "");
        setDescription(loaded.description ?? "");
        setLoad("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        // 404 is the same answer for a stranger, a removed member and a
        // deleted plan (FS-12ZMF R32).
        setLoad(err instanceof ApiError && err.status === 404 ? "notHere" : "failed");
      });
    return () => {
      cancelled = true;
    };
  }, [planId]);

  if (load === "loading") {
    return <Shell><p className="text-muted-foreground">Loading…</p></Shell>;
  }
  if (load === "notHere" || load === "failed" || !plan) {
    return (
      <Shell>
        <h1 className="text-3xl font-bold">
          {load === "notHere" ? "This plan isn't here" : "This plan couldn't load"}
        </h1>
        <p className="text-base text-muted-foreground">
          {load === "notHere"
            ? "It may have been deleted, or it's no longer shared with you."
            : "Something went wrong on our side. Try again in a moment."}
        </p>
      </Shell>
    );
  }

  const isOwner = plan.relation === "owner";
  const changes: UpdatePlanRequest = {};
  if (name.trim() !== plan.name) changes.name = name.trim();
  if (focus.trim() !== (plan.focus ?? "")) changes.focus = focus.trim();
  if (description.trim() !== (plan.description ?? "")) changes.description = description.trim();
  const dirty = Object.keys(changes).length > 0;
  const nameEmpty = name.trim() === "";
  const focusEmpty = focus.trim() === "";
  const blocked = !dirty || nameEmpty || focusEmpty || save === "saving";

  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    if (save !== "saving") setSave("idle");
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (blocked) return;
    setSave("saving");
    try {
      const updated = await updatePlan(planId, changes);
      setPlan(updated);
      setName(updated.name);
      setFocus(updated.focus ?? "");
      setDescription(updated.description ?? "");
      setSave("saved");
    } catch (err) {
      console.error("Error saving plan details:", err);
      setSave(errorCode(err) === "FORBIDDEN" ? "refused" : "failed");
    }
  };

  return (
    <Shell>
      {/* The page's one touch of coral is the eyebrow, as on the plan page's
          FOCUS label; the name itself stays in the foreground colour. */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-primary">
          Plan details
        </p>
        <h1 className="mt-1 text-3xl font-bold text-foreground break-words">{plan.name}</h1>
      </div>

      <form onSubmit={onSubmit} className="space-y-6">
        <div className="space-y-2">
          <label htmlFor="plan-name" className="block text-base font-medium">
            Name
          </label>
          <input
            id="plan-name"
            type="text"
            value={name}
            onChange={(e) => edit(setName)(e.target.value)}
            disabled={!isOwner}
            required
            aria-describedby={isOwner && nameEmpty ? "plan-name-help" : undefined}
            aria-invalid={isOwner && nameEmpty}
            className={FIELD}
          />
          {isOwner && nameEmpty && (
            <p id="plan-name-help" className="text-sm text-muted-foreground">
              A plan needs a name.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <label htmlFor="plan-focus" className="block text-base font-medium">
            Focus
          </label>
          <input
            id="plan-focus"
            type="text"
            value={focus}
            onChange={(e) => edit(setFocus)(e.target.value)}
            disabled={!isOwner}
            required
            aria-describedby="plan-focus-help"
            aria-invalid={isOwner && focusEmpty}
            className={FIELD}
          />
          <p id="plan-focus-help" className="text-sm text-muted-foreground">
            {isOwner && focusEmpty ? (
              "A plan needs a focus."
            ) : (
              <>
                What you&apos;re working toward. <FireIntelligence /> reads it to decide
                what comes first.
              </>
            )}
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="plan-description" className="block text-base font-medium">
            Description
          </label>
          <textarea
            id="plan-description"
            value={description}
            onChange={(e) => edit(setDescription)(e.target.value)}
            disabled={!isOwner}
            rows={5}
            aria-describedby="plan-description-help"
            className={FIELD}
          />
          <p id="plan-description-help" className="text-sm text-muted-foreground">
            Background on the plan, for you and anyone you share it with. It shows on your
            plans list; <FireIntelligence /> doesn&apos;t read it.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {isOwner ? (
            <button
              type="submit"
              disabled={blocked}
              className="rounded-full bg-action px-5 py-2 text-base font-medium text-action-foreground transition-colors hover:bg-action/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40"
            >
              {save === "saving" ? "Saving…" : "Save"}
            </button>
          ) : (
            <p className="text-sm text-muted-foreground">
              Only the plan&apos;s owner can change these.
            </p>
          )}
          <p role="status" className="text-sm text-muted-foreground">
            {save === "saved" && "Saved."}
            {save === "failed" && "Couldn't save. Your changes are still here; try again."}
            {save === "refused" && "Only the plan's owner can change these."}
          </p>
          <Link
            href={`/plan/${plan.id}`}
            className="ml-auto text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open plan
          </Link>
        </div>
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen md:p-8">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link
          href="/myplans"
          className="inline-block text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          ← My plans
        </Link>
        <div className="space-y-6 rounded-tile bg-card p-6 shadow-tile">
          {children}
        </div>
      </div>
    </main>
  );
}
