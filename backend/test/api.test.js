import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const BASE = process.env.BASE_URL || "http://localhost:8000";
const ADDRESS = "Flat 4B, Bandra West, Mumbai";

const api = (path, options = {}) => fetch(`${BASE}${path}`, options);
const json = (body, headers = {}) => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});

async function firstInStockItem() {
  const menu = await (await api("/menu")).json();
  const item = menu.find((m) => m.stock >= 1);
  assert.ok(item, "seed the database first: npm run seed");
  return item;
}

test("GET /menu returns items with stock", async () => {
  const res = await api("/menu");
  assert.equal(res.status, 200);
  const menu = await res.json();
  assert.ok(Array.isArray(menu) && menu.length > 0);
  assert.equal(typeof menu[0].stock, "number");
});

test("POST /orders rejects an invalid body with 422", async () => {
  const res = await api("/orders", json({ items: [], address: ADDRESS }));
  assert.equal(res.status, 422);
});

test("payment is idempotent and an order cannot be paid twice", async () => {
  const item = await firstInStockItem();
  const orderRes = await api("/orders", json({ items: [{ item_id: item.id, qty: 1 }], address: ADDRESS }));
  assert.equal(orderRes.status, 200);
  const { order_id } = await orderRes.json();

  const key = randomUUID();
  const first = await api(`/orders/${order_id}/pay`, { method: "POST", headers: { "Idempotency-Key": key } });
  const a = await first.json();
  assert.equal(first.status, 200);
  assert.equal(a.replayed, false);

  const second = await api(`/orders/${order_id}/pay`, { method: "POST", headers: { "Idempotency-Key": key } });
  const b = await second.json();
  assert.equal(b.replayed, true);
  assert.equal(b.status, a.status);

  // A NEW key on the same, already-settled order must be refused.
  const third = await api(`/orders/${order_id}/pay`, { method: "POST", headers: { "Idempotency-Key": randomUUID() } });
  assert.equal(third.status, 409);
});

test("two simultaneous orders for the last stock: exactly one succeeds", async () => {
  const item = await firstInStockItem();
  const body = json({ items: [{ item_id: item.id, qty: item.stock }], address: ADDRESS });
  // qty is capped at 20 by validation, so this test needs an item with stock <= 20 (the seed data should have one).
  const [r1, r2] = await Promise.all([api("/orders", body), api("/orders", body)]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 409]);
});
