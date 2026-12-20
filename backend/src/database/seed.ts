import appDataSource from './data-source.js';
import { seedReferenceData } from './seed-data.js';

async function seed(): Promise<void> {
  await appDataSource.initialize();
  try {
    await appDataSource.transaction((manager) => seedReferenceData(manager));
    console.log('Seed completed');
  } finally {
    await appDataSource.destroy();
  }
}

await seed();
