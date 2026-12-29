import type { SiteEvent } from "../domain/event";
import type { Visitor } from "../domain/visitor";

export interface EventRepository {
  create(event: SiteEvent, visitor: Visitor): Promise<void>;
  listRecent(limit: number): Promise<Record<string, unknown>[]>;
}

export class D1EventRepository implements EventRepository {
  constructor(private readonly db: D1Database) {}

  async create(event: SiteEvent, visitor: Visitor): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO events
          (event_type, path, label, machine_id, referrer, country, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        event.eventType,
        event.path,
        event.label,
        event.machineId,
        event.referrer,
        visitor.country,
        visitor.userAgent,
      )
      .run();
  }

  async listRecent(limit: number): Promise<Record<string, unknown>[]> {
    const rows = await this.db
      .prepare(
        `SELECT id, event_type, path, label, machine_id, referrer, country, created_at
         FROM events
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
      )
      .bind(limit)
      .all();
    return rows.results;
  }
}
