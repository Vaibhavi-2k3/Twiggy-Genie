import { initDb, seedIfEmpty } from '../src/server/db.js';

const db = initDb();
const counts = seedIfEmpty(db);
console.log(`Seed complete: ${counts.restaurants} restaurants, ${counts.dishes} dishes.`);
