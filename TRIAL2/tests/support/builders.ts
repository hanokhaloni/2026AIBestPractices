import type { Member, NewDecision, Role } from '../../src/domain/decision.js';

export const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

export const member = (role: Role, overrides: Partial<Member> = {}): Member => ({
  projectId: PROJECT_ID,
  userId: `${role}-1`,
  displayName: `The ${role}`,
  role,
  ...overrides,
});

export const newDecision = (overrides: Partial<NewDecision> = {}): NewDecision => ({
  title: 'Launch without PDF export',
  detail: 'Reports are shown on screen only.',
  impact: 'Saves four days in phase one.',
  decidedOn: '2026-01-15',
  ...overrides,
});
