import { dbGet, dbUpdate, dbDelete } from './firebase.js';

export async function releaseLock(env, order) {
  const l = await dbGet(env, 'amount_locks/' + order.amount_cents);
  if (l && l.order_id === order.id) await dbDelete(env, 'amount_locks/' + order.amount_cents);
}
export async function expireOrder(env, o) {
  if (await dbUpdate(env, 'orders/' + o.id, { status: 'expired' }, o._t)) await releaseLock(env, o);
}
