import type { CampaignStatus, ProductStage } from "@/generated/prisma/enums";

/**
 * Pipeline stepper (pure). Derived from stage, creative progress per lane and
 * ordering — never stored.
 *   Research & review → Image creative → Video creative → Meta ads → Ordering
 * (Research and Product review are one step since Nov 2026: both open the same tab. While early, the step's
 * `note` says "Researching" or "Waiting for review".)
 * Image and video work run side by side; the stepper shows Image creative until
 * every image task of the current batch is approved, then Video creative.
 */

export const STEPPER_STEPS = ["Research & review", "Image creative", "Video creative", "Meta ads", "Ordering"] as const;

/** "open" = the product is already past this step, but its creative isn't all approved (e.g. a new batch on a live product). */
export type StepState = "done" | "current" | "open" | "upcoming" | "killed";

type Progress = { approved: number; total: number };

export type StepperInput = {
  stage: ProductStage;
  stageBeforeKill: ProductStage | null;
  campaignStatus: CampaignStatus | null;
  /** Non-cancelled tasks per lane: the newest batch while in Creative, every batch once launched. */
  lanes: { images: Progress; videos: Progress };
  /** The product was moved to ordering. */
  ordering: boolean;
};

export type Stepper = {
  /** `progress` ("0/3 approved") is set on the creative steps still being worked on. */
  steps: { label: string; state: StepState; progress: Progress | null }[];
  /** Index of the current step; STEPPER_STEPS.length when completed. */
  index: number;
  killed: boolean;
  completed: boolean;
  /** Short note under the current step while early ("Researching" / "Waiting for review"). */
  note: string | null;
};

const done = (p: Progress) => p.total > 0 && p.approved >= p.total;

function indexFor(stage: ProductStage, input: StepperInput): number {
  switch (stage) {
    case "RESEARCH":
    case "REVIEW":
      return 0;
    case "CREATIVE":
      return done(input.lanes.images) || input.lanes.images.total === 0 ? 2 : 1;
    case "READY_TO_LAUNCH":
      return 3;
    case "LIVE":
      return input.ordering ? 4 : 3;
    case "COMPLETED":
      return STEPPER_STEPS.length;
    case "KILLED":
      return input.stageBeforeKill ? indexFor(input.stageBeforeKill, input) : 0;
  }
}

export function deriveStepper(input: StepperInput): Stepper {
  const killed = input.stage === "KILLED";
  const completed = input.stage === "COMPLETED";
  const index = indexFor(input.stage, input);
  const steps = STEPPER_STEPS.map((label, i) => {
    const lane = i === 1 ? input.lanes.images : i === 2 ? input.lanes.videos : null;
    const unfinished = lane !== null && lane.total > 0 && !done(lane);
    let state: StepState;
    if (i < index) state = unfinished && !killed && !completed ? "open" : "done";
    else if (i === index) state = killed ? "killed" : "current";
    else state = "upcoming";
    const progress = lane && lane.total > 0 && (state === "current" || state === "open") ? lane : null;
    return { label, state, progress };
  });
  const note = killed ? null : input.stage === "RESEARCH" ? "Researching" : input.stage === "REVIEW" ? "Waiting for review" : null;
  return { steps, index, killed, completed, note };
}
