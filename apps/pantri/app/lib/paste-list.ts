import type { RecipeIngredient } from "~/lib/recipe-schema";
import { parseIngredientLine } from "~/lib/refine-extracted-ingredients";

/** List markers people paste along with the text: "- ", "• ", "1. ", "2) ", "Step 3:". */
const LIST_MARKER = /^(?:[-*•·▪◦–—]\s*|\d+[.)]\s+|step\s*\d+\s*[:.)-]?\s*)/i;

function stripMarker(line: string): string {
  return line.replace(LIST_MARKER, "").trim();
}

/** Non-empty lines without their list markers. */
export function pastedLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(stripMarker)
    .filter((line) => line.length > 0);
}

/**
 * A pasted ingredients list as ingredients, read like "200g flour" → 200 g flour.
 * Null for a single line, which pastes as normal text. Headings such as
 * "For the sauce:" are skipped.
 */
export function ingredientsFromPaste(text: string): RecipeIngredient[] | null {
  const lines = pastedLines(text).filter((line) => !line.endsWith(":"));
  if (lines.length < 2) return null;
  return lines.map((line) => parseIngredientLine(line) ?? { name: line, amount: null, unit: null });
}

/**
 * Pasted method text as steps. Blank lines separate steps when there are any (so a
 * step can wrap over several lines); otherwise each line is a step. Null for a
 * single step, which pastes as normal text.
 */
export function stepsFromPaste(text: string): string[] | null {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  const blocks = /\n\s*\n/.test(normalized)
    ? normalized.split(/\n\s*\n/).map((block) =>
        stripMarker(
          block
            .split("\n")
            .map((line) => line.trim())
            .join(" "),
        ),
      )
    : pastedLines(normalized);
  const steps = blocks.filter((step) => step.length > 0);
  return steps.length < 2 ? null : steps;
}
