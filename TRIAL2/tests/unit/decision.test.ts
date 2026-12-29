import { describe, expect, it } from 'vitest';
import { recordDecision, respondToDecision, type Decision } from '../../src/domain/decision.js';
import { member, newDecision } from '../support/builders.js';

const NOW = new Date('2026-01-15T10:00:00Z');
const pending = (): Decision => recordDecision('d1', newDecision(), member('lead'), NOW);

describe('recording a decision', () => {
  it('starts as pending and remembers who recorded it and when', () => {
    expect(pending()).toMatchObject({
      status: 'pending',
      recordedBy: 'lead-1',
      recordedByName: 'The lead',
      recordedAt: NOW,
      respondedAt: null,
    });
  });

  it.each(['client', 'viewer'] as const)('is refused for a %s', (role) => {
    expect(() => recordDecision('d1', newDecision(), member(role), NOW)).toThrow(/project lead/);
  });

  it.each(['title', 'detail', 'impact'] as const)('needs a %s that is not only spaces', (field) => {
    const input = newDecision({ [field]: '   ' });
    expect(() => recordDecision('d1', input, member('lead'), NOW)).toThrow(`${field} cannot be`);
  });

  it('removes spaces around the text', () => {
    const decision = recordDecision('d1', newDecision({ title: ' A ' }), member('lead'), NOW);
    expect(decision.title).toBe('A');
  });

  it.each(['2026-02-30', '15/01/2026', 'yesterday', '2026-13-01'])(
    'refuses %s as a date',
    (decidedOn) => {
      expect(() => recordDecision('d1', newDecision({ decidedOn }), member('lead'), NOW)).toThrow(
        /real date/,
      );
    },
  );

  it('accepts a day that has already begun somewhere in the world, but not later', () => {
    const record = (decidedOn: string) => () =>
      recordDecision('d1', newDecision({ decidedOn }), member('lead'), NOW);
    expect(record('2026-01-16')).not.toThrow();
    expect(record('2026-01-17')).toThrow(/future/);
  });
});

describe('answering a decision', () => {
  it('lets the client confirm without a reason', () => {
    const answer = { answer: 'confirmed', reason: null } as const;
    expect(respondToDecision(pending(), answer, member('client'), NOW)).toMatchObject({
      status: 'confirmed',
      respondedBy: 'client-1',
      respondedAt: NOW,
      responseReason: null,
    });
  });

  it.each([null, '', '  '])('refuses a rejection with reason %j', (reason) => {
    expect(() =>
      respondToDecision(pending(), { answer: 'rejected', reason }, member('client'), NOW),
    ).toThrow(/reason is required/);
  });

  it('keeps the reason of a rejection', () => {
    const answer = { answer: 'rejected', reason: ' Not agreed ' } as const;
    expect(respondToDecision(pending(), answer, member('client'), NOW)).toMatchObject({
      status: 'rejected',
      responseReason: 'Not agreed',
    });
  });

  it.each([
    ['the lead who recorded it', member('lead')],
    ['a viewer', member('viewer')],
    ['a client of another project', member('client', { projectId: 'other' })],
  ])('is refused for %s', (_who, by) => {
    expect(() =>
      respondToDecision(pending(), { answer: 'confirmed', reason: null }, by, NOW),
    ).toThrow(/Only the client contact/);
  });

  it('cannot happen twice', () => {
    const answer = { answer: 'confirmed', reason: null } as const;
    const confirmed = respondToDecision(pending(), answer, member('client'), NOW);
    expect(() => respondToDecision(confirmed, answer, member('client'), NOW)).toThrow(
      /already confirmed/,
    );
  });

  it('does not change the original object', () => {
    const original = pending();
    respondToDecision(original, { answer: 'confirmed', reason: null }, member('client'), NOW);
    expect(original.status).toBe('pending');
  });
});
