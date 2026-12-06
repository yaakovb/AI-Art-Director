// Pure decision rules. No files, no AI calls.
// The agent proposes a score. This file decides whether the run continues.
// Keeping the rules here means the same inputs always produce the same verdict.

import type { CritiqueResult, Decision, IterationRecord, RunHistory, RunStatus } from "./schemas.ts";

// Approve only when ALL three are true:
// 1. the critic said approved
// 2. the score is at least the threshold (default 80)
// 3. no issue is marked critical
export function decide(critique: CritiqueResult, threshold: number): Decision {
  // .some() is true if any issue has severity "critical".
  const hasCritical = critique.issues.some((i) => i.severity === "critical");
  return critique.approved && critique.qualityScore >= threshold && !hasCritical
    ? "APPROVED"
    : "REJECTED";
}

// After an attempt is saved, what is the run's status?
export function nextStatus(history: RunHistory): RunStatus {
  // .at(-1) is the last item in the array (the attempt we just recorded).
  const last = history.iterations.at(-1);
  if (last?.decision === "APPROVED") return "approved";
  if (history.iterations.length >= history.maxAttempts) return "max_attempts_reached";
  return "in_progress";
}

// Which attempt should we show the user?
// An approved attempt wins. Otherwise the highest score wins.
// On a tie we keep the earlier attempt, because the loop walks forward
// and we only replace `best` when the new score is strictly higher.
export function pickBestAttempt(iterations: IterationRecord[]): number | null {
  const approved = iterations.find((i) => i.decision === "APPROVED");
  if (approved) return approved.attempt;
  let best: IterationRecord | undefined;
  for (const it of iterations) {
    if (!best || it.critique.qualityScore > best.critique.qualityScore) best = it;
  }
  return best?.attempt ?? null;
}
