import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DecisionService } from '../../src/app/decision-service.js';
import type { Change, DecisionStore } from '../../src/app/ports.js';
import { recordDecision, type Role } from '../../src/domain/decision.js';
import { member, newDecision, PROJECT_ID } from '../support/builders.js';

const NOW = new Date('2026-01-15T10:00:00Z');
const REQUEST = { requestId: 'r1', correlationId: 'correlation-1' };

function fakeStore(role: Role | null) {
  const decision = recordDecision('d1', newDecision(), member('lead'), NOW);
  return {
    findMember: vi.fn(async () => role && member(role)),
    listProjects: vi.fn(async () => []),
    list: vi.fn(async () => [decision, { ...decision, id: 'd2' }, { ...decision, id: 'd3' }]),
    find: vi.fn(async () => decision),
    history: vi.fn(async () => []),
    insert: vi.fn(async (change: Change) => ({ decision: change.decision, created: true })),
    saveResponse: vi.fn(async () => true),
  } satisfies DecisionStore;
}

const serviceWith = (store: DecisionStore, notificationsEnabled = true): DecisionService =>
  new DecisionService(store, { notificationsEnabled, now: () => NOW });

describe('DecisionService', () => {
  let store: ReturnType<typeof fakeStore>;
  beforeEach(() => {
    store = fakeStore('lead');
  });

  it('saves the audit event and the notification together with the decision', async () => {
    await serviceWith(store).record({ id: 'lead-1' }, PROJECT_ID, newDecision(), REQUEST);
    const change = store.insert.mock.calls[0]?.[0];
    expect(change?.audit).toMatchObject({ action: 'recorded', actorId: 'lead-1', at: NOW });
    expect(change?.notification).toMatchObject({
      type: 'decision.recorded',
      decisionId: change?.decision.id,
      correlationId: 'correlation-1',
    });
  });

  it('never puts decision text in a notification', async () => {
    await serviceWith(store).record({ id: 'lead-1' }, PROJECT_ID, newDecision(), REQUEST);
    const sent = JSON.stringify(store.insert.mock.calls[0]?.[0].notification);
    expect(sent).not.toContain(newDecision().title);
    expect(sent).not.toContain(newDecision().detail);
  });

  it('saves no notification while the flag is off', async () => {
    await serviceWith(store, false).record({ id: 'lead-1' }, PROJECT_ID, newDecision(), REQUEST);
    expect(store.insert.mock.calls[0]?.[0].notification).toBeNull();
  });

  it('hides a project from people who are not members, for every operation', async () => {
    const service = serviceWith(fakeStore(null));
    const user = { id: 'stranger' };
    const confirm = { answer: 'confirmed', reason: null } as const;
    const attempts = [
      service.list(user, PROJECT_ID, { status: null, after: null, limit: 10 }),
      service.get(user, PROJECT_ID, 'd1'),
      service.record(user, PROJECT_ID, newDecision(), REQUEST),
      service.respond(user, PROJECT_ID, 'd1', confirm, 'c'),
    ];
    for (const attempt of attempts) {
      await expect(attempt).rejects.toMatchObject({ code: 'not_found' });
    }
  });

  it('points to the next page only when there is one', async () => {
    const service = serviceWith(store);
    const query = { status: null, after: null };
    const first = await service.list({ id: 'lead-1' }, PROJECT_ID, { ...query, limit: 2 });
    expect(first.items.map(({ id }) => id)).toEqual(['d1', 'd2']);
    expect(first.next).toEqual({ recordedAt: NOW, id: 'd2' });
    const all = await service.list({ id: 'lead-1' }, PROJECT_ID, { ...query, limit: 3 });
    expect(all.next).toBeNull();
  });

  it('reports a conflict when someone else answered first', async () => {
    const clientStore = fakeStore('client');
    clientStore.saveResponse.mockResolvedValue(false);
    const answer = { answer: 'confirmed', reason: null } as const;
    await expect(
      serviceWith(clientStore).respond({ id: 'client-1' }, PROJECT_ID, 'd1', answer, 'c'),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});
