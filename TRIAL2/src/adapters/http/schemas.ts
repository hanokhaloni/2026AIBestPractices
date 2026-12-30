const uuid = { type: 'string', format: 'uuid' } as const;
const dateTime = { type: 'string', format: 'date-time' } as const;
const nullable = <T extends object>(schema: T) => ({ ...schema, nullable: true });

const text = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength }) as const;

export const projectParams = {
  type: 'object',
  required: ['projectId'],
  properties: { projectId: uuid },
} as const;

export const decisionParams = {
  type: 'object',
  required: ['projectId', 'decisionId'],
  properties: { projectId: uuid, decisionId: uuid },
} as const;

export const listQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['pending', 'confirmed', 'rejected'] },
    cursor: { type: 'string', maxLength: 200, description: 'nextCursor of the previous page' },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
  },
} as const;

export const requestIdHeader = {
  type: 'object',
  required: ['idempotency-key'],
  properties: {
    'idempotency-key': {
      ...uuid,
      description: 'New UUID per form submit. Repeating it returns the first result.',
    },
  },
} as const;

export const newDecisionBody = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'detail', 'impact', 'decidedOn'],
  properties: {
    title: text(200),
    detail: text(4000),
    impact: { ...text(1000), description: 'Effect on scope, schedule or cost' },
    decidedOn: { type: 'string', format: 'date', description: 'Day the client decided' },
  },
} as const;

export const responseBody = {
  type: 'object',
  additionalProperties: false,
  required: ['answer'],
  properties: {
    answer: { type: 'string', enum: ['confirmed', 'rejected'] },
    reason: { type: 'string', maxLength: 1000, description: 'Required when rejecting' },
  },
} as const;

const decisionProperties = {
  id: uuid,
  projectId: uuid,
  title: { type: 'string' },
  detail: { type: 'string' },
  impact: { type: 'string' },
  decidedOn: { type: 'string', format: 'date' },
  status: { type: 'string', enum: ['pending', 'confirmed', 'rejected'] },
  recordedByName: { type: 'string' },
  recordedAt: dateTime,
  respondedByName: nullable({ type: 'string' }),
  respondedAt: nullable(dateTime),
  responseReason: nullable({ type: 'string' }),
} as const;

// User ids are left out on purpose: people are shown by name only.
export const decision = {
  type: 'object',
  required: Object.keys(decisionProperties),
  properties: decisionProperties,
} as const;

export const decisionPage = {
  type: 'object',
  required: ['items', 'nextCursor'],
  properties: {
    items: { type: 'array', items: decision },
    nextCursor: nullable({ type: 'string' }),
  },
} as const;

export const decisionWithHistory = {
  type: 'object',
  required: [...decision.required, 'history'],
  properties: {
    ...decisionProperties,
    history: {
      type: 'array',
      items: {
        type: 'object',
        required: ['action', 'actorName', 'at'],
        properties: {
          action: { type: 'string', enum: ['recorded', 'confirmed', 'rejected'] },
          actorName: { type: 'string' },
          at: dateTime,
        },
      },
    },
  },
} as const;

export const projectList = {
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'name', 'role', 'pendingCount'],
        properties: {
          id: uuid,
          name: { type: 'string' },
          role: { type: 'string', enum: ['lead', 'client', 'viewer'] },
          pendingCount: { type: 'integer' },
        },
      },
    },
  },
} as const;

export const problem = {
  type: 'object',
  description: 'Error, in the RFC 9457 problem format',
  required: ['status', 'code', 'title', 'correlationId'],
  properties: {
    status: { type: 'integer' },
    code: { type: 'string' },
    title: { type: 'string' },
    correlationId: { type: 'string', description: 'Quote this when asking for support' },
  },
} as const;

export function errorResponses(...codes: number[]): Record<number, unknown> {
  return Object.fromEntries([401, 429, 500, 503, ...codes].map((code) => [code, problem]));
}
