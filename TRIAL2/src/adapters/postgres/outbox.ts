import type pg from 'pg';
import type { Outbox, OutboxItem } from '../../app/ports.js';

export class PostgresOutbox implements Outbox {
  constructor(private readonly pool: pg.Pool) {}

  async claim(limit: number, leaseMs: number): Promise<OutboxItem[]> {
    // SKIP LOCKED lets several instances share the work without sending twice.
    const { rows } = await this.pool.query<OutboxItem>(
      `UPDATE outbox
          SET attempts = attempts + 1, next_attempt_at = now() + $2 * interval '1 millisecond'
        WHERE id IN (
          SELECT id FROM outbox
           WHERE delivered_at IS NULL AND failed_at IS NULL AND next_attempt_at <= now()
           ORDER BY next_attempt_at LIMIT $1 FOR UPDATE SKIP LOCKED)
        RETURNING event, attempts AS attempt`,
      [limit, leaseMs],
    );
    return rows;
  }

  async markDelivered(eventId: string): Promise<void> {
    await this.pool.query(
      'UPDATE outbox SET delivered_at = now(), last_error = NULL WHERE id = $1',
      [eventId],
    );
  }

  async scheduleRetry(eventId: string, delayMs: number, error: string): Promise<void> {
    await this.pool.query(
      `UPDATE outbox SET next_attempt_at = now() + $2 * interval '1 millisecond', last_error = $3
        WHERE id = $1`,
      [eventId, delayMs, error],
    );
  }

  async markFailed(eventId: string, error: string): Promise<void> {
    await this.pool.query('UPDATE outbox SET failed_at = now(), last_error = $2 WHERE id = $1', [
      eventId,
      error,
    ]);
  }

  async counts(): Promise<{ pending: number; failed: number }> {
    const { rows } = await this.pool.query<{ pending: number; failed: number }>(
      `SELECT (SELECT count(*)::int FROM outbox
                WHERE delivered_at IS NULL AND failed_at IS NULL) AS pending,
              (SELECT count(*)::int FROM outbox WHERE failed_at IS NOT NULL) AS failed`,
    );
    return rows[0] ?? { pending: 0, failed: 0 };
  }

  /** Gives failed events a fresh start, after the receiver has been fixed. */
  async requeueFailed(): Promise<number> {
    const result = await this.pool.query(
      `UPDATE outbox SET failed_at = NULL, attempts = 0, next_attempt_at = now()
        WHERE failed_at IS NOT NULL`,
    );
    return result.rowCount ?? 0;
  }
}
