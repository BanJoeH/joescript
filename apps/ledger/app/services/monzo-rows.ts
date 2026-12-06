import { zonedLocalDateTimeToUtc } from "~/lib/dates";

/**
 * Parses rows from Monzo's Google Sheets export. Columns are found by header
 * name, so a reordered or extended sheet still imports; a missing required
 * column fails loudly instead of importing garbage.
 */

export const MONZO_COLUMNS = {
  id: "Transaction ID",
  date: "Date",
  time: "Time",
  type: "Type",
  name: "Name",
  emoji: "Emoji",
  category: "Category",
  amount: "Amount",
  currency: "Currency",
  localAmount: "Local amount",
  localCurrency: "Local currency",
  notes: "Notes and #tags",
  address: "Address",
  receipt: "Receipt",
  description: "Description",
  categorySplit: "Category split",
  potName: "Pot name",
} as const;

type ColumnKey = keyof typeof MONZO_COLUMNS;

const REQUIRED: ColumnKey[] = [
  "id",
  "date",
  "time",
  "type",
  "name",
  "category",
  "amount",
  "currency",
  "description",
];

export type ColumnMap = Partial<Record<ColumnKey, number>>;

export type CellValue = string | number | boolean | null | undefined;

/** Identifying fields, encrypted before they reach the database. */
export type PrivateFields = {
  name: string;
  emoji: string;
  description: string;
  notes: string;
  address: string;
  receipt: string;
  categorySplit: string;
  potName: string;
};

export type ParsedTransaction = {
  id: string;
  sheetRow: number;
  occurredAt: Date;
  localDate: string;
  month: string;
  type: string;
  category: string;
  amountPence: number;
  currency: string;
  localAmountPence: number | null;
  localCurrency: string | null;
  private: PrivateFields;
  /** Canonical text of every cell, for change detection. */
  fingerprint: string;
};

/** A row that could not be parsed. Holds positions only, never cell values. */
export type RowIssue = { sheetRow: number; column: string };

export class SheetFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SheetFormatError";
  }
}

export function mapColumns(header: CellValue[]): ColumnMap {
  const normalized = header.map((cell) =>
    String(cell ?? "")
      .trim()
      .toLowerCase(),
  );
  const map: ColumnMap = {};
  for (const [key, label] of Object.entries(MONZO_COLUMNS) as [ColumnKey, string][]) {
    const index = normalized.indexOf(label.toLowerCase());
    if (index !== -1) map[key] = index;
  }
  const missing = REQUIRED.filter((key) => map[key] === undefined).map((key) => MONZO_COLUMNS[key]);
  if (missing.length > 0) {
    throw new SheetFormatError(`Missing column(s): ${missing.join(", ")}`);
  }
  return map;
}

function text(value: CellValue) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

/** Accepts numbers or strings like "-12.34", "£1,234.50", "−3.00". Returns pence. */
export function parseAmountPence(value: CellValue): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? Math.round(value * 100) : null;
  }
  const cleaned = text(value)
    .replace(/[£$€,\s]/g, "")
    .replace(/[−–]/g, "-");
  if (!/^[-+]?\d+(\.\d+)?$/.test(cleaned)) return null;
  return Math.round(Number(cleaned) * 100);
}

const SHEETS_EPOCH_UTC = Date.UTC(1899, 11, 30);

/** `dd/mm/yyyy` (Monzo's format), `yyyy-mm-dd`, or a Sheets serial date. */
export function parseDateParts(value: CellValue) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(SHEETS_EPOCH_UTC + Math.floor(value) * 86_400_000);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }
  const raw = text(value);
  let match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) return validDate(Number(match[3]), Number(match[2]), Number(match[1]));
  match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return validDate(Number(match[1]), Number(match[2]), Number(match[3]));
  return null;
}

function validDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** `HH:MM:SS`, `HH:MM`, or a Sheets day fraction. */
export function parseTimeParts(value: CellValue) {
  if (typeof value === "number" && Number.isFinite(value)) {
    const seconds = Math.round((value - Math.floor(value)) * 86_400) % 86_400;
    return {
      hour: Math.floor(seconds / 3600),
      minute: Math.floor((seconds % 3600) / 60),
      second: seconds % 60,
    };
  }
  const match = text(value).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return { hour, minute, second };
}

const pad = (value: number) => String(value).padStart(2, "0");

export function parseMonzoRows(
  rows: CellValue[][],
  columns: ColumnMap,
  firstSheetRow: number,
): { transactions: ParsedTransaction[]; issues: RowIssue[] } {
  const transactions: ParsedTransaction[] = [];
  const issues: RowIssue[] = [];
  const cell = (row: CellValue[], key: ColumnKey) => {
    const index = columns[key];
    return index === undefined ? undefined : row[index];
  };

  rows.forEach((row, offset) => {
    const sheetRow = firstSheetRow + offset;
    const id = text(cell(row, "id"));
    if (!id) {
      // Blank rows are normal at the end of a range; only flag partly-filled ones.
      if (row.some((value) => text(value) !== "")) {
        issues.push({ sheetRow, column: MONZO_COLUMNS.id });
      }
      return;
    }

    const date = parseDateParts(cell(row, "date"));
    if (!date) {
      issues.push({ sheetRow, column: MONZO_COLUMNS.date });
      return;
    }
    const time = parseTimeParts(cell(row, "time")) ?? { hour: 0, minute: 0, second: 0 };
    const amountPence = parseAmountPence(cell(row, "amount"));
    if (amountPence === null) {
      issues.push({ sheetRow, column: MONZO_COLUMNS.amount });
      return;
    }
    const rawLocalAmount = cell(row, "localAmount");
    const localAmountPence = text(rawLocalAmount) === "" ? null : parseAmountPence(rawLocalAmount);

    const localDate = `${date.year}-${pad(date.month)}-${pad(date.day)}`;
    const fingerprint = JSON.stringify(
      (Object.keys(MONZO_COLUMNS) as ColumnKey[]).map((key) => text(cell(row, key))),
    );

    transactions.push({
      id,
      sheetRow,
      occurredAt: zonedLocalDateTimeToUtc(
        date.year,
        date.month,
        date.day,
        time.hour,
        time.minute,
        time.second,
      ),
      localDate,
      month: localDate.slice(0, 7),
      type: text(cell(row, "type")),
      category: text(cell(row, "category")) || "Uncategorised",
      amountPence,
      currency: text(cell(row, "currency")) || "GBP",
      localAmountPence,
      localCurrency: text(cell(row, "localCurrency")) || null,
      private: {
        name: text(cell(row, "name")),
        emoji: text(cell(row, "emoji")),
        description: text(cell(row, "description")),
        notes: text(cell(row, "notes")),
        address: text(cell(row, "address")),
        receipt: text(cell(row, "receipt")),
        categorySplit: text(cell(row, "categorySplit")),
        potName: text(cell(row, "potName")),
      },
      fingerprint,
    });
  });

  return { transactions, issues };
}

/** Display payee: Name, or Description when Monzo leaves Name empty (Flex, overdraft, fees). */
/** Name, else the pot for pot transfers (their Name is blank), else Description. */
export function payeeOf(fields: Pick<PrivateFields, "name" | "description" | "potName">) {
  return fields.name || fields.potName || fields.description || "Unknown";
}
