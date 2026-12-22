import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";

import type {
  ChatMetrics,
  RequestLookup,
  RequestRecord,
  StatsFact,
  TraceEvent,
} from "../domain/types.js";

import type { RequestStore } from "./request-store.js";
import { assertPersistableTrace, routeOf, toLookup } from "./trace-persist.js";

const DDL = `
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  status INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  metrics_json TEXT
);

CREATE TABLE IF NOT EXISTS trace_events (
  request_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  node TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (request_id, seq),
  FOREIGN KEY (request_id) REFERENCES requests(id)
);
`;

interface RequestRow {
  id: string;
  conversation_id: string | null;
  status: number;
  created_at: number;
  metrics_json: string | null;
}

interface TraceRow {
  payload: string;
}

export class SqliteRequestStore implements RequestStore {
  /** @internal */
  readonly database: DatabaseSync;

  private readonly insertRequest: StatementSync;
  private readonly insertEvent: StatementSync;
  private readonly selectRequest: StatementSync;
  private readonly selectEvents: StatementSync;
  private readonly selectSince: StatementSync;

  constructor(path: string = process.env.OPSPILOT_DB ?? "./data/opspilot.db") {
    if (path !== ":memory:") {
      mkdirSync(dirname(path), { recursive: true });
    }
    this.database = new DatabaseSync(path);
    this.database.exec("PRAGMA foreign_keys = ON");
    this.database.exec(DDL);
    this.insertRequest = this.database.prepare(
      `INSERT INTO requests (id, conversation_id, status, created_at, metrics_json)
       VALUES (?, ?, ?, ?, ?)`,
    );
    this.insertEvent = this.database.prepare(
      `INSERT INTO trace_events (request_id, seq, node, payload)
       VALUES (?, ?, ?, ?)`,
    );
    this.selectRequest = this.database.prepare(
      `SELECT id, conversation_id, status, created_at, metrics_json
       FROM requests
       WHERE id = ?`,
    );
    this.selectEvents = this.database.prepare(
      `SELECT payload
       FROM trace_events
       WHERE request_id = ?
       ORDER BY seq ASC`,
    );
    this.selectSince = this.database.prepare(
      `SELECT id, conversation_id, status, created_at, metrics_json
       FROM requests
       WHERE created_at >= ?`,
    );
  }

  close(): void {
    this.database.close();
  }

  async save(record: RequestRecord, events: TraceEvent[]): Promise<void> {
    assertPersistableTrace(events);
    this.database.exec("BEGIN");
    try {
      this.insertRequest.run(
        record.requestId,
        record.conversationId,
        record.status,
        record.createdAt.getTime(),
        record.metrics === null ? null : JSON.stringify(record.metrics),
      );
      events.forEach((event, seq) => {
        this.insertEvent.run(
          record.requestId,
          seq,
          event.node ?? "",
          JSON.stringify(event),
        );
      });
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  async get(requestId: string): Promise<RequestLookup | null> {
    const row = this.selectRequest.get(requestId) as unknown as
      | RequestRow
      | undefined;
    if (row === undefined) {
      return null;
    }
    const eventRows = this.selectEvents.all(requestId) as unknown as TraceRow[];
    const metrics =
      row.metrics_json === null
        ? null
        : (JSON.parse(row.metrics_json) as ChatMetrics);
    return toLookup(
      {
        requestId: row.id,
        conversationId: row.conversation_id,
        status: Number(row.status),
        createdAt: new Date(Number(row.created_at)),
        metrics,
      },
      eventRows.map((eventRow) => JSON.parse(eventRow.payload) as TraceEvent),
    );
  }

  async listSince(sinceMs: number): Promise<StatsFact[]> {
    const rows = this.selectSince.all(sinceMs) as unknown as RequestRow[];
    return rows.map((row) => {
      const eventRows = this.selectEvents.all(row.id) as unknown as TraceRow[];
      const events = eventRows.map(
        (eventRow) => JSON.parse(eventRow.payload) as TraceEvent,
      );
      const metrics =
        row.metrics_json === null
          ? null
          : (JSON.parse(row.metrics_json) as ChatMetrics);
      return {
        status: Number(row.status),
        createdAt: new Date(Number(row.created_at)),
        metrics,
        route: routeOf(events),
      };
    });
  }
}
