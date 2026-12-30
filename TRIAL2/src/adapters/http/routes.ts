import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { DecisionService } from '../../app/decision-service.js';
import type { IdentityProvider, User } from '../../app/ports.js';
import type { Answer, DecisionStatus, NewDecision } from '../../domain/decision.js';
import { DomainError } from '../../domain/errors.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import * as schemas from './schemas.js';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

type ProjectParams = { projectId: string };
type DecisionParams = ProjectParams & { decisionId: string };

export function registerApi(
  api: FastifyInstance,
  service: DecisionService,
  identity: IdentityProvider,
): void {
  api.decorateRequest('user', null);
  api.addHook('onRequest', async (request) => {
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new DomainError('unauthenticated', 'Please sign in.');
    }
    request.user = await identity.verify(token);
  });

  api.get(
    '/projects',
    {
      schema: {
        operationId: 'listProjects',
        summary: 'Projects the signed-in user belongs to',
        response: { 200: schemas.projectList, ...schemas.errorResponses() },
      },
    },
    async (request) => ({ items: await service.projects(userOf(request)) }),
  );

  api.get<{
    Params: ProjectParams;
    Querystring: { status?: DecisionStatus; cursor?: string; limit: number };
  }>(
    '/projects/:projectId/decisions',
    {
      schema: {
        operationId: 'listDecisions',
        summary: 'Decisions of one project, newest first',
        params: schemas.projectParams,
        querystring: schemas.listQuery,
        response: { 200: schemas.decisionPage, ...schemas.errorResponses(400, 404) },
      },
    },
    async (request) => {
      const { status, cursor, limit } = request.query;
      const page = await service.list(userOf(request), request.params.projectId, {
        status: status ?? null,
        after: cursor === undefined ? null : decodeCursor(cursor),
        limit,
      });
      return { items: page.items, nextCursor: page.next && encodeCursor(page.next) };
    },
  );

  api.post<{
    Params: ProjectParams;
    Body: NewDecision;
    Headers: { 'idempotency-key': string };
  }>(
    '/projects/:projectId/decisions',
    {
      schema: {
        operationId: 'recordDecision',
        summary: 'Record a client decision (project lead only)',
        params: schemas.projectParams,
        headers: schemas.requestIdHeader,
        body: schemas.newDecisionBody,
        response: {
          200: {
            ...schemas.decision,
            description: 'Already recorded by an earlier identical request',
          },
          201: schemas.decision,
          ...schemas.errorResponses(400, 403, 404),
        },
      },
    },
    async (request, reply) => {
      const { decision, created } = await service.record(
        userOf(request),
        request.params.projectId,
        request.body,
        { requestId: request.headers['idempotency-key'], correlationId: request.id },
      );
      return reply.status(created ? 201 : 200).send(decision);
    },
  );

  api.get<{ Params: DecisionParams }>(
    '/projects/:projectId/decisions/:decisionId',
    {
      schema: {
        operationId: 'getDecision',
        summary: 'One decision with its history',
        params: schemas.decisionParams,
        response: { 200: schemas.decisionWithHistory, ...schemas.errorResponses(400, 404) },
      },
    },
    async (request) => {
      const { projectId, decisionId } = request.params;
      const { decision, history } = await service.get(userOf(request), projectId, decisionId);
      return { ...decision, history };
    },
  );

  api.post<{ Params: DecisionParams; Body: { answer: Answer; reason?: string } }>(
    '/projects/:projectId/decisions/:decisionId/response',
    {
      schema: {
        operationId: 'respondToDecision',
        summary: 'Confirm or reject a decision (client contact only)',
        params: schemas.decisionParams,
        body: schemas.responseBody,
        response: { 200: schemas.decision, ...schemas.errorResponses(400, 403, 404, 409) },
      },
    },
    async (request) => {
      const { projectId, decisionId } = request.params;
      const { answer, reason } = request.body;
      return service.respond(
        userOf(request),
        projectId,
        decisionId,
        { answer, reason: reason ?? null },
        request.id,
      );
    },
  );
}

function userOf(request: FastifyRequest): User {
  if (!request.user) throw new DomainError('unauthenticated', 'Please sign in.');
  return request.user;
}
