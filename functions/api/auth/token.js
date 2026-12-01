import { json } from '../../../src/lib.js';
import { customToken } from '../../../src/firebase.js';
import { adminAuth } from '../../../src/session.js';

export async function onRequestGet({ request, env }) {
  if (!await adminAuth(request, env)) return json({ error: 'unauthorized' }, 401);
  return json({ token: await customToken(env) });
}
