import { destroySession, cookieHeader } from '../../../src/session.js';

export async function onRequestPost({ request, env }) {
  await destroySession(request, env);
  return new Response('{"ok":true}', { headers: { 'content-type': 'application/json', 'set-cookie': cookieHeader('', 0) } });
}
