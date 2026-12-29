import { writeFile } from 'node:fs/promises';
import { generateOpenApi } from './openapi.js';

const target = new URL('../docs/api/openapi.json', import.meta.url);
await writeFile(target, await generateOpenApi());
console.log('Wrote docs/api/openapi.json');
