/** Invented people for local work and tests. */
export const DEV_USERS = {
  'dana-lead': 'Dana (project lead)',
  'omer-client': 'Omer (client contact)',
  'noa-viewer': 'Noa (viewer)',
  'eli-outsider': 'Eli (not a member)',
} as const;

export type DevUserId = keyof typeof DEV_USERS;
