// Local development database, no Docker needed. Data stays in backend/.data between runs.
// For a live site use MongoDB Atlas or a managed server, and point MONGO_URL at it.
import { mkdirSync } from 'node:fs';
import { MongoMemoryServer } from 'mongodb-memory-server';

const dbPath = new URL('../.data', import.meta.url).pathname;
mkdirSync(dbPath, { recursive: true });
const server = await MongoMemoryServer.create({ instance: { port: 27018, dbPath, storageEngine: 'wiredTiger' } });
console.log(`Database ready on ${server.getUri()}`);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.stop({ doCleanup: false }).then(() => process.exit()));
