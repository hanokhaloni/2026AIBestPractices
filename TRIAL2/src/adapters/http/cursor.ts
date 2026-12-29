import type { Cursor } from '../../app/ports.js';
import { DomainError } from '../../domain/errors.js';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(`${cursor.recordedAt.toISOString()}|${cursor.id}`).toString('base64url');
}

export function decodeCursor(value: string): Cursor {
  const [timestamp = '', id = ''] = Buffer.from(value, 'base64url').toString().split('|');
  const recordedAt = new Date(timestamp);
  if (Number.isNaN(recordedAt.getTime()) || !UUID.test(id)) {
    throw new DomainError('invalid', 'cursor is not valid.');
  }
  return { recordedAt, id };
}
