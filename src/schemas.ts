// This file describes the SHAPE of every piece of data in the project.
// Nothing here runs a loop or writes a file. It only says "a valid critique
// looks like this" so bad AI output is rejected before it is saved.
//
// We use Zod: you write a schema, and Zod checks a plain object against it.
// `z.infer<typeof SomeSchema>` turns that schema into a TypeScript type,
// so the checker and the runtime agree.

import { z } from "zod";

// A run may try at most five images. The skill and the CLI both stop here.
export const MAX_ATTEMPTS = 5;

// A score of 80 or higher can be approved, unless a critical issue exists.
// The user can pass a different number with --threshold.
export const DEFAULT_APPROVAL_THRESHOLD = 80;

// The image generator only accepts these frame shapes.
export const AspectRatio = z.enum(["1:1", "4:3", "3:4", "16:9", "9:16"]);
export type AspectRatio = z.infer<typeof AspectRatio>;

// How the picture was judged.
// isolated-subagent: a second agent sees only the two images (local Cursor).
// self-review: the same agent judges its own image (Cloud Agent has no subagent).
export const ReviewMode = z.enum(["isolated-subagent", "self-review"]);
export type ReviewMode = z.infer<typeof ReviewMode>;

// A string that is not empty after trimming spaces.
const nonEmpty = z.string().trim().min(1);

// What the Art Director writes BEFORE an image is generated.
// .strict() means extra fields are an error, so the agent cannot sneak in junk.
export const GenerationInstructions = z
  .object({
    // The full sentence sent to the image tool. Six words minimum so it is a real prompt.
    prompt: z
      .string()
      .trim()
      .refine((s) => s.split(/\s+/).length >= 6, "prompt must be at least 6 words"),
    // Style to copy from the reference (outline, shading, palette).
    styleNotes: nonEmpty,
    // Requirements the critic will check. Must stay the same for the whole run.
    mustInclude: z.array(nonEmpty).min(1),
    // Things the picture must not contain.
    mustAvoid: z.array(nonEmpty),
    aspectRatio: AspectRatio,
    // On attempt 1 this is empty. Later attempts list what changed from the last prompt.
    changesFromPrevious: z.array(nonEmpty).default([]),
  })
  .strict();
export type GenerationInstructions = z.infer<typeof GenerationInstructions>;

// The critic must tag each problem with one of these buckets.
export const IssueCategory = z.enum([
  "style",
  "anatomy",
  "composition",
  "color",
  "requirement",
  "artifact",
]);

// critical: blocks approval even if the score is high.
// major: important but not an automatic fail.
// minor: polish.
export const Severity = z.enum(["minor", "major", "critical"]);

export const CritiqueIssue = z
  .object({
    category: IssueCategory,
    description: nonEmpty,
    severity: Severity,
  })
  .strict();
export type CritiqueIssue = z.infer<typeof CritiqueIssue>;

// What the Art Critic returns AFTER looking at the reference and the new image.
export const CritiqueResult = z
  .object({
    // The critic's own yes/no. The code can still reject it (see rules.ts).
    approved: z.boolean(),
    qualityScore: z.number().int().min(0).max(100),
    strengths: z.array(nonEmpty),
    // At least one issue is required so the critic cannot rubber-stamp with an empty list.
    issues: z.array(CritiqueIssue).min(1, "critic must list at least one issue"),
    // Concrete prompt fixes the director uses on the next attempt.
    suggestedCorrections: z.array(nonEmpty),
  })
  .strict();
export type CritiqueResult = z.infer<typeof CritiqueResult>;

// The code's verdict, which can differ from critique.approved.
export const Decision = z.enum(["APPROVED", "REJECTED"]);
export type Decision = z.infer<typeof Decision>;

// One saved attempt: instructions + image name + critique + the code's decision.
export const IterationRecord = z
  .object({
    attempt: z.number().int().min(1).max(MAX_ATTEMPTS),
    instructions: GenerationInstructions,
    imagePath: nonEmpty,
    sourceImagePath: nonEmpty,
    reviewMode: ReviewMode,
    critique: CritiqueResult,
    decision: Decision,
    recordedAt: z.string().datetime(),
  })
  .strict();
export type IterationRecord = z.infer<typeof IterationRecord>;

export const RunStatus = z.enum(["in_progress", "approved", "max_attempts_reached"]);
export type RunStatus = z.infer<typeof RunStatus>;

// The user's original request. It does not change between attempts.
export const Brief = z
  .object({
    description: nonEmpty,
    referenceImage: nonEmpty,
    aspectRatio: AspectRatio,
  })
  .strict();
export type Brief = z.infer<typeof Brief>;

// The whole run, stored as runs/<runId>/history.json.
export const RunHistory = z
  .object({
    runId: nonEmpty,
    createdAt: z.string().datetime(),
    brief: Brief,
    maxAttempts: z.number().int().min(1).max(MAX_ATTEMPTS),
    approvalThreshold: z.number().int().min(0).max(100),
    status: RunStatus,
    iterations: z.array(IterationRecord),
    bestAttempt: z.number().int().min(1).nullable(),
  })
  .strict();
export type RunHistory = z.infer<typeof RunHistory>;
