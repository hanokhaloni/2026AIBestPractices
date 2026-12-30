import { clearToken, currentToken } from './auth.js';

export interface Project {
  id: string;
  name: string;
  role: 'lead' | 'client' | 'viewer';
  pendingCount: number;
}

export interface Decision {
  id: string;
  title: string;
  detail: string;
  impact: string;
  decidedOn: string;
  status: 'pending' | 'confirmed' | 'rejected';
  recordedByName: string;
  recordedAt: string;
  respondedByName: string | null;
  respondedAt: string | null;
  responseReason: string | null;
}

export class SignedOutError extends Error {}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${currentToken() ?? ''}`);
  try {
    response = await fetch(`/api/v1${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.');
  }
  if (response.status === 401) {
    clearToken();
    throw new SignedOutError('Your session ended. Please sign in again.');
  }
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as {
      title: string;
      correlationId: string;
    } | null;
    const reference =
      problem && response.status >= 500 ? ` Reference: ${problem.correlationId}` : '';
    throw new Error((problem?.title ?? 'Something went wrong.') + reference);
  }
  return (await response.json()) as T;
}

const post = <T>(path: string, body: object, headers: Record<string, string> = {}): Promise<T> =>
  call<T>(path, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...headers },
  });

export const listProjects = (): Promise<{ items: Project[] }> => call('/projects');

export const listDecisions = (
  projectId: string,
  status: string,
  cursor: string | null,
): Promise<{ items: Decision[]; nextCursor: string | null }> => {
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (cursor) query.set('cursor', cursor);
  return call(`/projects/${projectId}/decisions?${query}`);
};

export const recordDecision = (
  projectId: string,
  body: object,
  requestId: string,
): Promise<Decision> =>
  post(`/projects/${projectId}/decisions`, body, { 'idempotency-key': requestId });

export const respond = (projectId: string, decisionId: string, body: object): Promise<Decision> =>
  post(`/projects/${projectId}/decisions/${decisionId}/response`, body);
