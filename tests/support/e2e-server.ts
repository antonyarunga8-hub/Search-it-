import './env.ts';
import { setup } from './database.ts';
import { start } from './app.ts';
await setup();
const h = await start(4000);
// Gives the browser tests a signed-up administrator. Exists only in this test process.
await h.core.db.user.deleteMany();
console.log('Test API ready on 4000');
