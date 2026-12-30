import type pg from 'pg';
import type { AuditEvent, Change, DecisionStore, ListQuery, Project } from '../../app/ports.js';
import type { Decision, Member } from '../../domain/decision.js';
import { inTransaction } from './transaction.js';

const DECISION_COLUMNS = `
  id, project_id AS "projectId", title, detail, impact, decided_on AS "decidedOn", status,
  recorded_by AS "recordedBy", recorded_by_name AS "recordedByName", recorded_at AS "recordedAt",
  responded_by AS "respondedBy", responded_by_name AS "respondedByName",
  responded_at AS "respondedAt", response_reason AS "responseReason"`;

export class PostgresDecisionStore implements DecisionStore {
  constructor(private readonly pool: pg.Pool) {}

  async findMember(projectId: string, userId: string): Promise<Member | null> {
    const { rows } = await this.pool.query<Member>(
      `SELECT project_id AS "projectId", user_id AS "userId", display_name AS "displayName", role
         FROM project_members WHERE project_id = $1 AND user_id = $2`,
      [projectId, userId],
    );
    return rows[0] ?? null;
  }

  async listProjects(userId: string): Promise<Project[]> {
    const { rows } = await this.pool.query<Project>(
      `SELECT p.id, p.name, m.role,
              (SELECT count(*)::int FROM decisions d
                WHERE d.project_id = p.id AND d.status = 'pending') AS "pendingCount"
         FROM project_members m JOIN projects p ON p.id = m.project_id
        WHERE m.user_id = $1
        ORDER BY p.name, p.id
        LIMIT 200`,
      [userId],
    );
    return rows;
  }

  async list(query: ListQuery): Promise<Decision[]> {
    const values: unknown[] = [query.projectId, query.limit];
    let where = 'project_id = $1';
    if (query.status) {
      values.push(query.status);
      where += ` AND status = $${values.length}`;
    }
    if (query.after) {
      values.push(query.after.recordedAt, query.after.id);
      where += ` AND (recorded_at, id) < ($${values.length - 1}, $${values.length})`;
    }
    const { rows } = await this.pool.query<Decision>(
      `SELECT ${DECISION_COLUMNS} FROM decisions
        WHERE ${where} ORDER BY recorded_at DESC, id DESC LIMIT $2`,
      values,
    );
    return rows;
  }

  async find(projectId: string, decisionId: string): Promise<Decision | null> {
    const { rows } = await this.pool.query<Decision>(
      `SELECT ${DECISION_COLUMNS} FROM decisions WHERE project_id = $1 AND id = $2`,
      [projectId, decisionId],
    );
    return rows[0] ?? null;
  }

  async history(decisionId: string): Promise<AuditEvent[]> {
    // At most two rows: recorded, then confirmed or rejected.
    const { rows } = await this.pool.query<AuditEvent>(
      `SELECT action, actor_id AS "actorId", actor_name AS "actorName", at
         FROM audit_events WHERE decision_id = $1 ORDER BY id`,
      [decisionId],
    );
    return rows;
  }

  insert(change: Change, requestId: string): Promise<{ decision: Decision; created: boolean }> {
    const d = change.decision;
    return inTransaction(this.pool, async (client) => {
      const inserted = await client.query(
        `INSERT INTO decisions (id, project_id, title, detail, impact, decided_on, status,
                                recorded_by, recorded_by_name, recorded_at, request_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         ON CONFLICT (project_id, recorded_by, request_id) DO NOTHING`,
        [
          d.id,
          d.projectId,
          d.title,
          d.detail,
          d.impact,
          d.decidedOn,
          d.status,
          d.recordedBy,
          d.recordedByName,
          d.recordedAt,
          requestId,
        ],
      );
      if (inserted.rowCount === 1) {
        await this.#appendEvents(client, change);
        return { decision: d, created: true };
      }
      const { rows } = await client.query<Decision>(
        `SELECT ${DECISION_COLUMNS} FROM decisions
          WHERE project_id = $1 AND recorded_by = $2 AND request_id = $3`,
        [d.projectId, d.recordedBy, requestId],
      );
      const existing = rows[0];
      if (!existing) throw new Error('Insert conflicted but the first decision was not found');
      return { decision: existing, created: false };
    });
  }

  saveResponse(change: Change): Promise<boolean> {
    const d = change.decision;
    return inTransaction(this.pool, async (client) => {
      // "status = 'pending'" makes two simultaneous answers safe: only one can match.
      const updated = await client.query(
        `UPDATE decisions
            SET status = $2, responded_by = $3, responded_by_name = $4, responded_at = $5,
                response_reason = $6
          WHERE id = $1 AND status = 'pending'`,
        [d.id, d.status, d.respondedBy, d.respondedByName, d.respondedAt, d.responseReason],
      );
      if (updated.rowCount !== 1) return false;
      await this.#appendEvents(client, change);
      return true;
    });
  }

  async #appendEvents(client: pg.PoolClient, change: Change): Promise<void> {
    const { audit, notification } = change;
    await client.query(
      `INSERT INTO audit_events (decision_id, action, actor_id, actor_name, at)
       VALUES ($1, $2, $3, $4, $5)`,
      [change.decision.id, audit.action, audit.actorId, audit.actorName, audit.at],
    );
    if (notification) {
      await client.query('INSERT INTO outbox (id, event) VALUES ($1, $2)', [
        notification.id,
        notification,
      ]);
    }
  }
}
