import type { Decision, DecisionStatus, Member, Role } from '../domain/decision.js';

export interface Project {
  id: string;
  name: string;
  role: Role;
  pendingCount: number;
}

export interface AuditEvent {
  action: 'recorded' | 'confirmed' | 'rejected';
  actorId: string;
  actorName: string;
  at: Date;
}

/** Sent to the notification service. Carries ids only, never decision text. */
export interface NotificationEvent {
  id: string;
  type: 'decision.recorded' | 'decision.confirmed' | 'decision.rejected';
  projectId: string;
  decisionId: string;
  occurredAt: string;
  correlationId: string;
}

export interface Change {
  decision: Decision;
  audit: AuditEvent;
  /** Null when notifications are switched off. */
  notification: NotificationEvent | null;
}

export interface Cursor {
  recordedAt: Date;
  id: string;
}

export interface ListQuery {
  projectId: string;
  status: DecisionStatus | null;
  after: Cursor | null;
  limit: number;
}

export interface DecisionStore {
  findMember(projectId: string, userId: string): Promise<Member | null>;
  listProjects(userId: string): Promise<Project[]>;
  list(query: ListQuery): Promise<Decision[]>;
  find(projectId: string, decisionId: string): Promise<Decision | null>;
  history(decisionId: string): Promise<AuditEvent[]>;
  /**
   * Saves the decision, its audit event and its notification together or not at all.
   * If the same person already sent this requestId, returns the first decision instead.
   */
  insert(change: Change, requestId: string): Promise<{ decision: Decision; created: boolean }>;
  /** Returns false if someone else answered first. */
  saveResponse(change: Change): Promise<boolean>;
}

export interface OutboxItem {
  event: NotificationEvent;
  attempt: number;
}

export interface Outbox {
  /** Takes events that are due. They come back after the lease if we crash. */
  claim(limit: number, leaseMs: number): Promise<OutboxItem[]>;
  markDelivered(eventId: string): Promise<void>;
  scheduleRetry(eventId: string, delayMs: number, error: string): Promise<void>;
  markFailed(eventId: string, error: string): Promise<void>;
  counts(): Promise<{ pending: number; failed: number }>;
}

export type DeliveryResult = { ok: true } | { ok: false; retryable: boolean; error: string };

export interface Notifier {
  send(event: NotificationEvent): Promise<DeliveryResult>;
}

export interface User {
  id: string;
}

export interface IdentityProvider {
  /** Throws `unauthenticated` for a bad token and `unavailable` if it cannot check. */
  verify(token: string): Promise<User>;
}

export interface Logger {
  info(data: object, message: string): void;
  warn(data: object, message: string): void;
  error(data: object, message: string): void;
}
