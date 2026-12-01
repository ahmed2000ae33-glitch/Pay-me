import { json } from '../../../src/lib.js';
import { dbGet } from '../../../src/firebase.js';
import { hasSession } from '../../../src/session.js';

export async function onRequestGet({ request, env }) {
  return json({ initialized: !!await dbGet(env, 'admin/auth'), loggedIn: await hasSession(request, env) });
}
