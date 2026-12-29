import type { Enquiry } from "../domain/enquiry";
import type { Visitor } from "../domain/visitor";

export interface EnquiryRepository {
  /** Returns the new row id. */
  create(enquiry: Enquiry, visitor: Visitor): Promise<number>;
  listRecent(limit: number): Promise<Record<string, unknown>[]>;
}

export class D1EnquiryRepository implements EnquiryRepository {
  constructor(private readonly db: D1Database) {}

  async create(enquiry: Enquiry, visitor: Visitor): Promise<number> {
    const result = await this.db
      .prepare(
        `INSERT INTO enquiries
          (name, company, email, phone, enquiry_type, location, message, source, country, user_agent)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        enquiry.name,
        enquiry.company,
        enquiry.email,
        enquiry.phone,
        enquiry.enquiryType,
        enquiry.location,
        enquiry.message,
        enquiry.source,
        visitor.country,
        visitor.userAgent,
      )
      .run();
    return Number(result.meta.last_row_id ?? 0);
  }

  async listRecent(limit: number): Promise<Record<string, unknown>[]> {
    const rows = await this.db
      .prepare(
        `SELECT id, name, company, email, phone, enquiry_type, location, message, status, source, country, created_at
         FROM enquiries
         ORDER BY created_at DESC, id DESC
         LIMIT ?`,
      )
      .bind(limit)
      .all();
    return rows.results;
  }
}
