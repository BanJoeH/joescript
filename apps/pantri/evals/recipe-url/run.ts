/**
 * Recipe URL import eval: runs the text model over saved recipe pages and
 * scores what comes back. See README.md in this folder.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  type CaseScore,
  type ExpectedRecipe,
  expectedFromJsonLd,
  scoreRecipe,
} from "~/lib/recipe-score";
import { fetchRecipePageHtml, htmlToPlainText, pickBestJsonLdRecipe } from "~/lib/recipe-url";
import {
  type ExtractedRecipe,
  normalizeExtracted,
  photoRecipePrompt,
  type RecipeTextPrompt,
  structureRecipeText,
  TEXT_MODEL,
  transcriptRecipePrompt,
  urlRecipePrompt,
  videoRecipePrompt,
} from "~/services/extract.server";

const HERE = dirname(fileURLToPath(import.meta.url));
const URL_CASES = join(HERE, "cases");
const PHOTO_CASES = join(HERE, "../recipe-photo/cases");
const VIDEO_CASES = join(HERE, "../recipe-video/cases");
const RESULTS_DIR = join(HERE, "results");

/**
 * Prompt variants to compare, each with the cases it is meant for. `legacy`
 * is the transcript prompt the URL import used before, and `transcript` is
 * the same prompt on the photo cases, where it was used until `photo`.
 */
const PROMPTS: Record<
  string,
  { cases: string; build: (text: string, ingredientReading?: string) => RecipeTextPrompt }
> = {
  url: { cases: URL_CASES, build: urlRecipePrompt },
  legacy: {
    cases: URL_CASES,
    build: (pageText) =>
      transcriptRecipePrompt(
        pageText,
        "\nThis text was copied from a recipe webpage. Ignore ads, comments, navigation, and related recipes.",
      ),
  },
  photo: {
    cases: PHOTO_CASES,
    build: (transcript, ingredientReading) => photoRecipePrompt(transcript, ingredientReading),
  },
  transcript: { cases: PHOTO_CASES, build: (transcript) => transcriptRecipePrompt(transcript) },
  video: { cases: VIDEO_CASES, build: videoRecipePrompt },
};

/** `ingredientReading` is Moondream's second reading of a photo, from `<id>.ingredients.txt`. */
type EvalCase = {
  id: string;
  pageText: string;
  ingredientReading?: string;
  expected: ExpectedRecipe;
};

type Recording = Record<string, unknown>;

function loadCases(dir: string, filter: string[]): EvalCase[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".txt") && !file.endsWith(".ingredients.txt"))
    .map((file) => file.slice(0, -".txt".length))
    .filter((id) => filter.length === 0 || filter.some((part) => id.includes(part)))
    .sort()
    .map((id) => ({
      id,
      pageText: readFileSync(join(dir, `${id}.txt`), "utf8"),
      ingredientReading: existsSync(join(dir, `${id}.ingredients.txt`))
        ? readFileSync(join(dir, `${id}.ingredients.txt`), "utf8")
        : undefined,
      expected: JSON.parse(readFileSync(join(dir, `${id}.expected.json`), "utf8")),
    }));
}

/** A real page: the text goes to the model, and its own schema.org data is the answer key. */
async function loadUrlCase(url: string): Promise<EvalCase> {
  const { html } = await fetchRecipePageHtml(url);
  const jsonLd = pickBestJsonLdRecipe(html);
  if (!jsonLd) {
    throw new Error(`${url} has no schema.org recipe data to score against`);
  }
  const answer = normalizeExtracted(jsonLd, jsonLd.name);
  return { id: url, pageText: htmlToPlainText(html), expected: expectedFromJsonLd(answer) };
}

/** Workers AI over its REST API, shaped like the Worker's `env.AI` binding. */
function restAi(): Ai {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) {
    throw new Error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers AI read/edit).");
  }
  return {
    async run(model: string, inputs: unknown) {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify(inputs),
        },
      );
      const body = (await response.json()) as { result?: unknown; errors?: unknown };
      if (!response.ok) {
        throw new Error(`${model}: HTTP ${response.status} ${JSON.stringify(body.errors)}`);
      }
      return body.result;
    },
  } as unknown as Ai;
}

/**
 * Wraps an `Ai` so every call is saved under `key#n`, or answered from an
 * earlier recording (`--replay`) without calling the model.
 */
function recordingAi(inner: Ai | null, recording: Recording, replay: Recording | null) {
  let key = "";
  let calls = 0;
  const ai = {
    async run(model: string, inputs: unknown) {
      const callKey = `${key}#${calls++}`;
      if (replay) {
        if (!(callKey in replay)) throw new Error(`no recorded response for ${callKey}`);
        recording[callKey] = replay[callKey];
        return replay[callKey];
      }
      if (!inner) throw new Error("no AI available");
      const result = await inner.run(model as keyof AiModels, inputs as never);
      recording[callKey] = result;
      return result;
    },
  } as unknown as Ai;
  return {
    ai,
    startCase(nextKey: string) {
      key = nextKey;
      calls = 0;
    },
  };
}

function pad(text: string, width: number) {
  return text.length >= width ? text.slice(0, width) : text + " ".repeat(width - text.length);
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`.padStart(4);
}

async function main() {
  const { values } = parseArgs({
    options: {
      model: { type: "string", multiple: true },
      prompt: { type: "string", multiple: true },
      case: { type: "string", multiple: true },
      url: { type: "string", multiple: true },
      replay: { type: "string" },
      verbose: { type: "boolean", short: "v" },
    },
  });

  const models = values.model?.flatMap((m) => m.split(",")) ?? [TEXT_MODEL];
  const promptNames = [...new Set(values.prompt?.flatMap((p) => p.split(",")) ?? ["url"])];
  for (const name of promptNames) {
    if (!PROMPTS[name])
      throw new Error(`unknown prompt "${name}"; try ${Object.keys(PROMPTS).join(", ")}`);
  }

  // Real pages from --url are scored with the web prompts only.
  const urlCases: EvalCase[] = [];
  for (const url of values.url ?? []) urlCases.push(await loadUrlCase(url));
  const casesFor = (promptName: string) => {
    const { cases } = PROMPTS[promptName];
    const saved = loadCases(cases, values.case ?? []);
    return cases === URL_CASES ? [...saved, ...urlCases] : saved;
  };
  if (promptNames.every((name) => casesFor(name).length === 0)) {
    throw new Error("no cases matched");
  }

  const replay = values.replay
    ? (JSON.parse(readFileSync(values.replay, "utf8")) as Recording)
    : null;
  const recording: Recording = {};
  const { ai, startCase } = recordingAi(replay ? null : restAi(), recording, replay);

  // Logs from the extractor are noise here.
  if (!values.verbose) console.info = () => {};

  type Row = {
    model: string;
    prompt: string;
    caseId: string;
    result: CaseScore;
    recipe: ExtractedRecipe | null;
    error?: string;
    ms: number;
  };
  const rows: Row[] = [];

  for (const model of models) {
    for (const promptName of promptNames) {
      for (const evalCase of casesFor(promptName)) {
        startCase(`${model}|${promptName}|${evalCase.id}`);
        const started = Date.now();
        let recipe: ExtractedRecipe | null = null;
        let error: string | undefined;
        try {
          recipe = await structureRecipeText(
            ai,
            PROMPTS[promptName].build(evalCase.pageText, evalCase.ingredientReading),
            {
              model,
            },
          );
        } catch (caught) {
          error = caught instanceof Error ? caught.message : String(caught);
        }
        // A failed call is a failure even where the right answer is "no recipe".
        const result: CaseScore = error
          ? { score: 0, checks: [{ label: "model call", pass: 0, detail: error }] }
          : scoreRecipe(recipe, evalCase.expected);
        const row = {
          model,
          prompt: promptName,
          caseId: evalCase.id,
          result,
          recipe,
          error,
          ms: Date.now() - started,
        };
        rows.push(row);

        process.stdout.write(
          `${percent(result.score)}  ${pad(model, 38)} ${pad(promptName, 10)} ${evalCase.id}\n`,
        );
        for (const check of result.checks.filter((c) => c.pass < 1)) {
          process.stdout.write(
            `        ${percent(check.pass)} ${check.label}${check.detail ? `: ${check.detail}` : ""}\n`,
          );
        }
      }
    }
  }

  process.stdout.write("\nSummary\n");
  for (const model of models) {
    for (const promptName of promptNames) {
      const group = rows.filter((row) => row.model === model && row.prompt === promptName);
      const mean = group.reduce((sum, row) => sum + row.result.score, 0) / group.length;
      const perfect = group.filter((row) => row.result.score === 1).length;
      const seconds = group.reduce((sum, row) => sum + row.ms, 0) / group.length / 1000;
      process.stdout.write(
        `${percent(mean)}  ${pad(model, 38)} ${pad(promptName, 10)} ${perfect}/${group.length} perfect` +
          (replay ? "\n" : `, ${seconds.toFixed(1)}s per page\n`),
      );
    }
  }

  mkdirSync(RESULTS_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const resultsFile = join(RESULTS_DIR, `${stamp}.json`);
  const responsesFile = join(RESULTS_DIR, `${stamp}.responses.json`);
  writeFileSync(resultsFile, `${JSON.stringify(rows, null, 2)}\n`);
  writeFileSync(responsesFile, `${JSON.stringify(recording, null, 2)}\n`);
  process.stdout.write(
    `\nResults: ${resultsFile}\nModel responses (for --replay): ${responsesFile}\n`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
