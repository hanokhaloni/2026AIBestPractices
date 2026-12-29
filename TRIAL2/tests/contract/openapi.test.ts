import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { generateOpenApi } from '../../scripts/openapi.js';

it('the published API contract matches the code (run "npm run openapi" to update it)', async () => {
  const file = new URL('../../docs/api/openapi.json', import.meta.url);
  expect(await readFile(file, 'utf8')).toBe(await generateOpenApi());
});
