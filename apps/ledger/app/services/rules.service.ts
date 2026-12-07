import { and, asc, eq, max, ne } from "drizzle-orm";

import { rules } from "~/db/schema";
import type { Database } from "~/lib/db.server";
import type { RuleInput } from "~/services/rule-form";
import type { RuleDefinition, RuleKind } from "~/services/rules";

export type MoveDirection = "up" | "down";

/** Reads and edits the rules table. Validation happens in `parseRuleForm`. */
export function createRulesService(db: Database) {
  async function ofKind(kind: RuleKind) {
    return db
      .select()
      .from(rules)
      .where(eq(rules.kind, kind))
      .orderBy(asc(rules.sortOrder), asc(rules.name));
  }

  async function nextSortOrder(kind: RuleKind) {
    const [row] = await db
      .select({ top: max(rules.sortOrder) })
      .from(rules)
      .where(eq(rules.kind, kind));
    return row?.top == null ? 0 : row.top + 1;
  }

  return {
    async list(): Promise<RuleDefinition[]> {
      return db
        .select()
        .from(rules)
        .orderBy(asc(rules.kind), asc(rules.sortOrder), asc(rules.name));
    },

    async get(id: string): Promise<RuleDefinition | null> {
      const [row] = await db.select().from(rules).where(eq(rules.id, id)).limit(1);
      return row ?? null;
    },

    nextSortOrder,

    async create(input: RuleInput) {
      const [row] = await db
        .insert(rules)
        .values({ ...input, sortOrder: await nextSortOrder(input.kind) })
        .returning({ id: rules.id });
      if (!row) throw new Error("Could not create the rule.");
      return row.id;
    },

    /** Saves an edit. Changing kind moves the rule to the end of its new list. */
    async update(id: string, input: RuleInput) {
      const [existing] = await db
        .select({ kind: rules.kind })
        .from(rules)
        .where(eq(rules.id, id))
        .limit(1);
      if (!existing) return false;
      const sortOrder = existing.kind === input.kind ? undefined : await nextSortOrder(input.kind);
      await db
        .update(rules)
        .set({ ...input, ...(sortOrder === undefined ? {} : { sortOrder }), updatedAt: new Date() })
        .where(eq(rules.id, id));
      return true;
    },

    async setEnabled(id: string, enabled: boolean) {
      const updated = await db
        .update(rules)
        .set({ enabled, updatedAt: new Date() })
        .where(eq(rules.id, id))
        .returning({ id: rules.id });
      return updated.length > 0;
    },

    /** Sets or clears a monthly target. Commitments take none. */
    async setTarget(id: string, pence: number | null) {
      const updated = await db
        .update(rules)
        .set({ monthlyTargetPence: pence, updatedAt: new Date() })
        .where(and(eq(rules.id, id), ne(rules.kind, "commitment")))
        .returning({ id: rules.id });
      return updated.length > 0;
    },

    async remove(id: string) {
      const deleted = await db.delete(rules).where(eq(rules.id, id)).returning({ id: rules.id });
      return deleted.length > 0;
    },

    /**
     * Swaps a rule with its neighbour in the same list. Renumbers the list
     * 0..n-1 in the same batch, so ties and gaps from older edits go away.
     */
    async move(id: string, direction: MoveDirection) {
      const rule = await this.get(id);
      if (!rule) return false;
      const list = await ofKind(rule.kind);
      const index = list.findIndex((entry) => entry.id === id);
      const target = direction === "up" ? index - 1 : index + 1;
      if (index < 0 || target < 0 || target >= list.length) return false;

      const ordered = list.map((entry) => entry.id);
      [ordered[index], ordered[target]] = [ordered[target] as string, id];
      const updates = ordered.map((ruleId, position) =>
        db
          .update(rules)
          .set({ sortOrder: position })
          .where(and(eq(rules.id, ruleId), eq(rules.kind, rule.kind))),
      );
      const [first, ...rest] = updates;
      if (first) await db.batch([first, ...rest]);
      return true;
    },
  };
}

export type RulesService = ReturnType<typeof createRulesService>;
