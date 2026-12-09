/**
 * Local development database. Starts an in-memory MongoDB on 127.0.0.1:27017 so
 * the default MONGODB_URI in packages/server/.env works with no install.
 * Data lives only while this process runs.
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

const PORT = 27017;

const instance = await MongoMemoryServer.create({
  instance: { port: PORT, dbName: 'care_crm' },
});

console.log(`In-memory MongoDB ready at ${instance.getUri('care_crm')}`);
console.log('Data is lost when this process stops. Press Ctrl+C to stop.');

const stop = async (): Promise<void> => {
  await instance.stop();
  process.exit(0);
};

process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
