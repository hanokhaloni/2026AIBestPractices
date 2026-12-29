import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { DomainError, type ErrorCode } from '../../domain/errors.js';

const STATUS: Record<ErrorCode, number> = {
  invalid: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  unavailable: 503,
};

interface Problem {
  status: number;
  code: string;
  title: string;
}

function toProblem(error: Error, isUnavailable: (error: unknown) => boolean): Problem {
  if (error instanceof DomainError) {
    return { status: STATUS[error.code], code: error.code, title: error.message };
  }
  if (isUnavailable(error)) {
    return {
      status: 503,
      code: 'unavailable',
      title: 'The service is temporarily unavailable. Try again shortly.',
    };
  }
  const { statusCode, validation } = error as FastifyError;
  if (validation) return { status: 400, code: 'invalid', title: error.message };
  if (statusCode === 429) {
    return { status: 429, code: 'too_many_requests', title: 'Too many requests. Wait a minute.' };
  }
  if (statusCode && statusCode >= 400 && statusCode < 500) {
    return { status: statusCode, code: 'invalid', title: 'The request could not be read.' };
  }
  return { status: 500, code: 'internal', title: 'Something went wrong on our side.' };
}

function send(request: FastifyRequest, reply: FastifyReply, problem: Problem): FastifyReply {
  return reply
    .status(problem.status)
    .type('application/problem+json')
    .send({ ...problem, correlationId: request.id });
}

/** Full details go to the log; the user gets a safe message and an id to quote. */
export function registerErrorHandling(
  app: FastifyInstance,
  isUnavailable: (error: unknown) => boolean,
): void {
  app.setErrorHandler<Error>((error, request, reply) => {
    const problem = toProblem(error, isUnavailable);
    if (problem.status >= 500) request.log.error({ err: error }, 'request failed');
    else request.log.info({ code: problem.code, reason: error.message }, 'request refused');
    if (problem.status === 503) reply.header('retry-after', '5');
    return send(request, reply, problem);
  });
  app.setNotFoundHandler((request, reply) =>
    send(request, reply, { status: 404, code: 'not_found', title: 'Not found.' }),
  );
}
