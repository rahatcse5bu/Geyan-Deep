import { getApp } from './app.js';
import { env } from './env.js';

const app = await getApp();
await app.listen(env.port);
console.log(`Backend ready on http://localhost:${env.port}/api`);
