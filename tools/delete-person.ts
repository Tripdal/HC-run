// npm run delete-person -- <name> [nickname]
import { deletePerson } from '../server/person.ts';
const [name, nick] = process.argv.slice(2); if (!name) { console.log('Usage: npm run delete-person -- <name of the photo without .jpg> [nickname used in the game]'); process.exit(1); }
const r = deletePerson(name, { input: 'input', data: process.env.DATA_DIR ?? 'data', pub: 'public/avatars', nick }); for (const f of r.removed) console.log('deleted', f); console.log(`deleted ${r.runs} recorded run(s)`); if (!r.removed.length && !r.runs) console.log('Nothing found for', name);
