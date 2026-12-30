import { randomUUID } from 'node:crypto';
import {
  recordDecision,
  respondToDecision,
  type Decision,
  type DecisionStatus,
  type Member,
  type NewDecision,
  type Response,
} from '../domain/decision.js';
import { DomainError } from '../domain/errors.js';
import type { AuditEvent, Change, Cursor, DecisionStore, Project, User } from './ports.js';

export interface Page {
  items: Decision[];
  next: Cursor | null;
}

interface Options {
  notificationsEnabled: boolean;
  now?: () => Date;
}

export class DecisionService {
  readonly #store: DecisionStore;
  readonly #notificationsEnabled: boolean;
  readonly #now: () => Date;

  constructor(store: DecisionStore, options: Options) {
    this.#store = store;
    this.#notificationsEnabled = options.notificationsEnabled;
    this.#now = options.now ?? (() => new Date());
  }

  projects(user: User): Promise<Project[]> {
    return this.#store.listProjects(user.id);
  }

  async list(
    user: User,
    projectId: string,
    filter: { status: DecisionStatus | null; after: Cursor | null; limit: number },
  ): Promise<Page> {
    await this.#member(user, projectId);
    // One extra row tells us whether there is another page.
    const rows = await this.#store.list({ projectId, ...filter, limit: filter.limit + 1 });
    const items = rows.slice(0, filter.limit);
    const last = items.at(-1);
    const hasMore = rows.length > filter.limit;
    return { items, next: hasMore && last ? { recordedAt: last.recordedAt, id: last.id } : null };
  }

  async get(
    user: User,
    projectId: string,
    decisionId: string,
  ): Promise<{ decision: Decision; history: AuditEvent[] }> {
    await this.#member(user, projectId);
    const decision = await this.#decision(projectId, decisionId);
    return { decision, history: await this.#store.history(decision.id) };
  }

  async record(
    user: User,
    projectId: string,
    input: NewDecision,
    request: { requestId: string; correlationId: string },
  ): Promise<{ decision: Decision; created: boolean }> {
    const member = await this.#member(user, projectId);
    const decision = recordDecision(randomUUID(), input, member, this.#now());
    const change = this.#change(decision, 'recorded', member, request.correlationId);
    return this.#store.insert(change, request.requestId);
  }

  async respond(
    user: User,
    projectId: string,
    decisionId: string,
    response: Response,
    correlationId: string,
  ): Promise<Decision> {
    const member = await this.#member(user, projectId);
    const current = await this.#decision(projectId, decisionId);
    const answered = respondToDecision(current, response, member, this.#now());
    const change = this.#change(answered, response.answer, member, correlationId);
    if (!(await this.#store.saveResponse(change))) {
      throw new DomainError('conflict', 'Someone else answered this decision first.');
    }
    return answered;
  }

  /** Non-members get the same answer as for a missing project, so ids reveal nothing. */
  async #member(user: User, projectId: string): Promise<Member> {
    const member = await this.#store.findMember(projectId, user.id);
    if (!member) throw new DomainError('not_found', 'Project not found.');
    return member;
  }

  async #decision(projectId: string, decisionId: string): Promise<Decision> {
    const decision = await this.#store.find(projectId, decisionId);
    if (!decision) throw new DomainError('not_found', 'Decision not found.');
    return decision;
  }

  #change(
    decision: Decision,
    action: AuditEvent['action'],
    by: Member,
    correlationId: string,
  ): Change {
    const at = this.#now();
    return {
      decision,
      audit: { action, actorId: by.userId, actorName: by.displayName, at },
      notification: this.#notificationsEnabled
        ? {
            id: randomUUID(),
            type: `decision.${action}`,
            projectId: decision.projectId,
            decisionId: decision.id,
            occurredAt: at.toISOString(),
            correlationId,
          }
        : null,
    };
  }
}
