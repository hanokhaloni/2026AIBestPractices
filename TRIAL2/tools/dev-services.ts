import { startDevIdentityProvider } from './dev-identity-provider.js';
import { startNotificationSimulator, type SimulatorMode } from './notification-simulator.js';

// Example: SIMULATOR_MODE=error npm run dev:services
const mode = (process.env['SIMULATOR_MODE'] ?? 'ok') as SimulatorMode;
const identity = await startDevIdentityProvider({ port: 4000 });
const simulator = await startNotificationSimulator({ port: 4001, mode });
console.log(`Identity provider: ${identity.issuer}`);
console.log(`Notification simulator (${mode}): ${simulator.url}`);
