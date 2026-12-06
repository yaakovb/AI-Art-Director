// Command-line front door. The Cursor agent does not import these functions.
// It runs `npm run art -- <command>` and reads the printed JSON or NEXT: line.
//
// Commands:
//   init      create a run folder from a reference image and a description
//   validate  check an instructions or critique file before using it
//   record    save one attempt and print whether to continue
//   status    print a short summary the director uses to write the next prompt
//   finalize  write summary.md when the loop is done

import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { ValidationError, parseWith } from "./json.ts";
import {
  RunStateError,
  createRun,
  directorSummary,
  finalizeRun,
  loadHistory,
  nextAction,
  recordIteration,
} from "./runStore.ts";
import { AspectRatio, CritiqueResult, GenerationInstructions, ReviewMode } from "./schemas.ts";

const USAGE = `Usage: npm run art -- <command> [options]

Commands:
  init      --ref <image> --desc "<text>" [--aspect 1:1] [--threshold 80] [--runs-dir runs]
  validate  (--critique <file> | --instructions <file>)
  record    --run <runDir> --image <file> --instructions <file> --critique <file>
            --review-mode <isolated-subagent|self-review>
  status    --run <runDir>
  finalize  --run <runDir> [--force]`;

// Read a required string flag. Throw a usage error if it is missing or empty.
function required(values: Record<string, unknown>, name: string): string {
  const v = values[name];
  if (typeof v !== "string" || v.length === 0) throw new UsageError(`Missing --${name}`);
  return v;
}

// Wrong command or missing flag. Exit code 2, and we print the usage text.
class UsageError extends Error {}

// Pretty-print an object as JSON so the agent can read it.
function print(obj: unknown) {
  console.log(JSON.stringify(obj, null, 2));
}

async function main(argv: string[]) {
  // argv[0] is the command (init, record, ...). The rest are flags.
  const [command, ...rest] = argv;
  // Node's built-in flag parser. strict: true rejects unknown flags.
  const { values } = parseArgs({
    args: rest,
    options: {
      ref: { type: "string" },
      desc: { type: "string" },
      aspect: { type: "string", default: "1:1" },
      threshold: { type: "string" },
      "runs-dir": { type: "string", default: "runs" },
      run: { type: "string" },
      image: { type: "string" },
      instructions: { type: "string" },
      critique: { type: "string" },
      "review-mode": { type: "string" },
      force: { type: "boolean", default: false },
    },
    strict: true,
  });

  switch (command) {
    case "init": {
      // safeParse checks the aspect string against the enum without throwing.
      const aspect = AspectRatio.safeParse(values.aspect);
      if (!aspect.success) throw new UsageError(`--aspect must be one of ${AspectRatio.options.join(", ")}`);
      // Missing threshold means "use the default inside createRun".
      const threshold = values.threshold === undefined ? undefined : Number(values.threshold);
      if (threshold !== undefined && !(Number.isInteger(threshold) && threshold >= 0 && threshold <= 100)) {
        throw new UsageError("--threshold must be an integer from 0 to 100");
      }
      const { runId, runDir, referenceImage } = await createRun({
        runsDir: values["runs-dir"]!,
        referenceImage: required(values, "ref"),
        description: required(values, "desc"),
        aspectRatio: aspect.data,
        approvalThreshold: threshold,
      });
      print({ runId, runDir, referenceImage, nextAttempt: 1 });
      return;
    }
    case "validate": {
      // Read the file and run it through the schema. "VALID" means it passed.
      if (values.critique) {
        parseWith(CritiqueResult, await readFile(values.critique, "utf8"), "critique");
      } else if (values.instructions) {
        parseWith(GenerationInstructions, await readFile(values.instructions, "utf8"), "instructions");
      } else {
        throw new UsageError("validate needs --critique or --instructions");
      }
      console.log("VALID");
      return;
    }
    case "record": {
      const mode = ReviewMode.safeParse(values["review-mode"]);
      if (!mode.success) throw new UsageError(`--review-mode must be one of ${ReviewMode.options.join(", ")}`);
      const runDir = required(values, "run");
      const { history, record } = await recordIteration({
        runDir,
        imagePath: required(values, "image"),
        instructionsText: await readFile(required(values, "instructions"), "utf8"),
        critiqueText: await readFile(required(values, "critique"), "utf8"),
        reviewMode: mode.data,
      });
      const action = nextAction(history);
      // The agent treats this line as the decision. It must not override it.
      console.log(
        `NEXT: ${action} attempt=${record.attempt} score=${record.critique.qualityScore} decision=${record.decision} best=${history.bestAttempt}`,
      );
      return;
    }
    case "status": {
      print(directorSummary(await loadHistory(required(values, "run"))));
      return;
    }
    case "finalize": {
      const { history, best, summaryPath } = await finalizeRun(required(values, "run"), { force: values.force });
      print({
        status: history.status,
        attempts: history.iterations.length,
        bestAttempt: best?.attempt ?? null,
        bestScore: best?.critique.qualityScore ?? null,
        bestImage: best?.imagePath ?? null,
        summaryPath,
      });
      return;
    }
    default:
      throw new UsageError(command ? `Unknown command: ${command}` : "No command given");
  }
}

// process.argv is [node, script, ...user args]. slice(2) drops node and the script path.
main(process.argv.slice(2)).catch((err: unknown) => {
  if (err instanceof UsageError) {
    console.error(`ERROR: ${err.message}\n\n${USAGE}`);
    process.exit(2);
  }
  if (err instanceof ValidationError || err instanceof RunStateError) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
  console.error(err);
  process.exit(1);
});
