import { DomainError } from './errors.js';

export type Role = 'lead' | 'client' | 'viewer';
export type DecisionStatus = 'pending' | 'confirmed' | 'rejected';
export type Answer = Exclude<DecisionStatus, 'pending'>;

export interface Member {
  projectId: string;
  userId: string;
  displayName: string;
  role: Role;
}

export interface NewDecision {
  title: string;
  detail: string;
  impact: string;
  /** Calendar day the client decided, YYYY-MM-DD. */
  decidedOn: string;
}

export interface Decision extends NewDecision {
  id: string;
  projectId: string;
  status: DecisionStatus;
  recordedBy: string;
  recordedByName: string;
  recordedAt: Date;
  respondedBy: string | null;
  respondedByName: string | null;
  respondedAt: Date | null;
  responseReason: string | null;
}

export interface Response {
  answer: Answer;
  reason: string | null;
}

// Clients can be ahead of UTC, so "today" for them may already be tomorrow here.
const LATEST_TIMEZONE_OFFSET_MS = 14 * 60 * 60 * 1000;

export function recordDecision(id: string, input: NewDecision, by: Member, now: Date): Decision {
  if (by.role !== 'lead') {
    throw new DomainError('forbidden', 'Only a project lead can record a decision.');
  }
  const title = required(input.title, 'title');
  const detail = required(input.detail, 'detail');
  const impact = required(input.impact, 'impact');
  if (!isCalendarDate(input.decidedOn)) {
    throw new DomainError('invalid', 'decidedOn must be a real date in the form YYYY-MM-DD.');
  }
  const latestToday = new Date(now.getTime() + LATEST_TIMEZONE_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
  if (input.decidedOn > latestToday) {
    throw new DomainError('invalid', 'decidedOn cannot be in the future.');
  }
  return {
    id,
    projectId: by.projectId,
    title,
    detail,
    impact,
    decidedOn: input.decidedOn,
    status: 'pending',
    recordedBy: by.userId,
    recordedByName: by.displayName,
    recordedAt: now,
    respondedBy: null,
    respondedByName: null,
    respondedAt: null,
    responseReason: null,
  };
}

export function respondToDecision(
  decision: Decision,
  response: Response,
  by: Member,
  now: Date,
): Decision {
  if (by.role !== 'client' || by.projectId !== decision.projectId) {
    throw new DomainError('forbidden', 'Only the client contact can confirm or reject a decision.');
  }
  if (decision.status !== 'pending') {
    throw new DomainError('conflict', `This decision is already ${decision.status}.`);
  }
  const reason = response.reason?.trim() || null;
  if (response.answer === 'rejected' && !reason) {
    throw new DomainError('invalid', 'A reason is required when rejecting a decision.');
  }
  return {
    ...decision,
    status: response.answer,
    respondedBy: by.userId,
    respondedByName: by.displayName,
    respondedAt: now,
    responseReason: reason,
  };
}

function required(value: string, field: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new DomainError('invalid', `${field} cannot be empty.`);
  return trimmed;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
