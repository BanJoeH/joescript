/**
 * A stand-in for Turso, for the app e2e tests: the libsql HTTP protocol (Hrana v2,
 * JSON) over a local SQLite file, using Node's built-in `node:sqlite`. It covers what
 * `@libsql/client/web` sends — execute, batch (with conditions), stored SQL, interactive
 * transactions — and nothing more. Each stream (baton) gets its own connection, so a
 * transaction on one stream doesn't see another's statements.
 */
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { DatabaseSync, type SQLInputValue, type SQLOutputValue } from "node:sqlite";

type HranaValue =
  | { type: "null" }
  | { type: "integer"; value: string }
  | { type: "float"; value: number }
  | { type: "text"; value: string }
  | { type: "blob"; base64: string };

type Stmt = {
  sql?: string;
  sql_id?: number;
  args?: HranaValue[];
  named_args?: { name: string; value: HranaValue }[];
  want_rows?: boolean;
};

type BatchCond =
  | { type: "ok" | "error"; step: number }
  | { type: "not"; cond: BatchCond }
  | { type: "and" | "or"; conds: BatchCond[] }
  | { type: "is_autocommit" };

type StreamRequest =
  | { type: "close" }
  | { type: "execute"; stmt: Stmt }
  | { type: "batch"; batch: { steps: { condition?: BatchCond; stmt: Stmt }[] } }
  | { type: "sequence"; sql?: string; sql_id?: number }
  | { type: "describe"; sql?: string; sql_id?: number }
  | { type: "store_sql"; sql_id: number; sql: string }
  | { type: "close_sql"; sql_id: number }
  | { type: "get_autocommit" };

type Stream = { db: DatabaseSync; sqls: Map<number, string> };

function fromHrana(value: HranaValue): SQLInputValue {
  switch (value.type) {
    case "null":
      return null;
    case "integer":
      return BigInt(value.value);
    case "float":
      return value.value;
    case "text":
      return value.value;
    case "blob":
      return Buffer.from(value.base64, "base64");
  }
}

function toHrana(value: SQLOutputValue): HranaValue {
  if (value === null) return { type: "null" };
  if (typeof value === "bigint") return { type: "integer", value: String(value) };
  if (typeof value === "number") return { type: "float", value };
  if (typeof value === "string") return { type: "text", value };
  return { type: "blob", base64: Buffer.from(value).toString("base64") };
}

function openDb(path: string) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;");
  return db;
}

function sqlOf(stream: Stream, input: { sql?: string; sql_id?: number }) {
  if (input.sql !== undefined) return input.sql;
  const stored = input.sql_id === undefined ? undefined : stream.sqls.get(input.sql_id);
  if (stored === undefined) throw new Error(`Unknown sql_id ${input.sql_id}`);
  return stored;
}

function execute(stream: Stream, stmt: Stmt) {
  const prepared = stream.db.prepare(sqlOf(stream, stmt));
  prepared.setReadBigInts(true);
  prepared.setReturnArrays(true);
  const cols = prepared.columns().map((col) => ({ name: col.name, decltype: col.type }));
  const named = Object.fromEntries(
    (stmt.named_args ?? []).map((arg) => [arg.name.replace(/^[:@$]/, ""), fromHrana(arg.value)]),
  );
  const positional = (stmt.args ?? []).map(fromHrana);
  const params: SQLInputValue[] = positional;
  if (cols.length > 0) {
    const rows = (Object.keys(named).length > 0
      ? prepared.all(named, ...params)
      : prepared.all(...params)) as unknown as SQLOutputValue[][];
    return {
      cols,
      rows: rows.map((row) => row.map(toHrana)),
      affected_row_count: 0,
      last_insert_rowid: null,
    };
  }
  const result =
    Object.keys(named).length > 0 ? prepared.run(named, ...params) : prepared.run(...params);
  return {
    cols,
    rows: [],
    affected_row_count: Number(result.changes),
    last_insert_rowid: String(result.lastInsertRowid),
  };
}

function holds(cond: BatchCond, stream: Stream, results: unknown[], errors: unknown[]): boolean {
  switch (cond.type) {
    case "ok":
      return results[cond.step] != null;
    case "error":
      return errors[cond.step] != null;
    case "not":
      return !holds(cond.cond, stream, results, errors);
    case "and":
      return cond.conds.every((c) => holds(c, stream, results, errors));
    case "or":
      return cond.conds.some((c) => holds(c, stream, results, errors));
    case "is_autocommit":
      return !stream.db.isTransaction;
  }
}

function handle(stream: Stream, request: StreamRequest) {
  switch (request.type) {
    case "close":
      return { type: "close" };
    case "execute":
      return { type: "execute", result: execute(stream, request.stmt) };
    case "batch": {
      const results: unknown[] = [];
      const errors: unknown[] = [];
      for (const step of request.batch.steps) {
        if (step.condition && !holds(step.condition, stream, results, errors)) {
          results.push(null);
          errors.push(null);
          continue;
        }
        try {
          results.push(execute(stream, step.stmt));
          errors.push(null);
        } catch (error) {
          results.push(null);
          errors.push({ message: String((error as Error).message) });
        }
      }
      return { type: "batch", result: { step_results: results, step_errors: errors } };
    }
    case "sequence":
      stream.db.exec(sqlOf(stream, request));
      return { type: "sequence" };
    case "describe":
      throw new Error("describe is not supported by the fake Turso server");
    case "store_sql":
      stream.sqls.set(request.sql_id, request.sql);
      return { type: "store_sql" };
    case "close_sql":
      stream.sqls.delete(request.sql_id);
      return { type: "close_sql" };
    case "get_autocommit":
      return { type: "get_autocommit", is_autocommit: !stream.db.isTransaction };
  }
}

export function startFakeTurso(dbPath: string, port: number): Promise<Server> {
  const streams = new Map<string, Stream>();

  const server = createServer((req, res) => {
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };

    // The client probes for v3 over protobuf only; a 404 there makes it fall back to
    // v2 over JSON, which is what this serves.
    if (req.method !== "POST" || req.url !== "/v2/pipeline") {
      return send(404, { message: "not found" });
    }

    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body: { baton?: string | null; requests: StreamRequest[] };
      try {
        body = JSON.parse(raw);
      } catch {
        return send(400, { message: "bad json" });
      }

      const known = body.baton ? streams.get(body.baton) : undefined;
      if (body.baton && !known) return send(400, { message: "unknown baton" });
      const stream = known ?? { db: openDb(dbPath), sqls: new Map() };
      if (body.baton) streams.delete(body.baton);

      let closed = false;
      const results = body.requests.map((request) => {
        if (request.type === "close") closed = true;
        try {
          return { type: "ok", response: handle(stream, request) };
        } catch (error) {
          return { type: "error", error: { message: String((error as Error).message) } };
        }
      });

      let baton: string | null = null;
      if (closed) {
        if (stream.db.isTransaction) stream.db.exec("ROLLBACK");
        stream.db.close();
      } else {
        baton = randomUUID();
        streams.set(baton, stream);
      }
      send(200, { baton, base_url: null, results });
    });
  });

  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}
