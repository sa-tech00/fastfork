import express from "express";
import cors from "cors";
import { ObjectId } from "mongodb";
import { db } from "./db.js";
import { rateLimit } from "./rateLimiter.js";

const app = express();
// Behind a reverse proxy (Render, Nginx...) set TRUST_PROXY=1 so req.ip is the real client IP.
app.set("trust proxy", Number(process.env.TRUST_PROXY || 0));
app.use(cors({ origin: process.env.CORS_ORIGIN || "http://localhost:5173" }));
app.use(express.json());

class ApiError extends Error {
  constructor(status, detail) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

function toObjectId(value) {
  if (typeof value !== "string" || !ObjectId.isValid(value)) {
    throw new ApiError(400, `Invalid id: ${value}`);
  }
  return new ObjectId(value);
}

// Validates the order body.
function parseOrder(body) {
  const items = body?.items;
  const address = body?.address;
  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(422, "items must be a non-empty array");
  }
  for (const line of items) {
    if (typeof line?.item_id !== "string") throw new ApiError(422, "item_id must be a string");
    if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > 20) {
      throw new ApiError(422, "qty must be an integer from 1 to 20");
    }
  }
  if (typeof address !== "string" || address.trim().length < 5) {
    throw new ApiError(422, "address must be at least 5 characters");
  }
  return { items, address: address.trim() };
}

async function restock(lines) {
  for (const line of lines) {
    await db.collection("menu").updateOne(
      { _id: toObjectId(line.item_id) },
      { $inc: { stock: line.qty } }
    );
  }
}

// Simulated payment gateway (90% success). PAYMENT_FORCE=success|fail makes tests deterministic.
// Replace with Razorpay/Stripe in production.
const fakeGatewayCharge = () => {
  if (process.env.PAYMENT_FORCE === "success") return true;
  if (process.env.PAYMENT_FORCE === "fail") return false;
  return Math.random() < 0.9;
};

// GET /menu
app.get("/menu", rateLimit, async (req, res, next) => {
  try {
    const items = await db.collection("menu").find({ available: true }).limit(200).toArray();
    res.json(items.map((i) => ({ id: String(i._id), name: i.name, price: i.price, stock: i.stock })));
  } catch (err) {
    next(err);
  }
});

// POST /orders
app.post("/orders", rateLimit, async (req, res, next) => {
  const reserved = [];
  try {
    const { items, address } = parseOrder(req.body);
    const lines = [];
    let total = 0;

    for (const line of items) {
      // Atomic check-and-decrement: succeeds only if enough stock exists.
      const item = await db.collection("menu").findOneAndUpdate(
        { _id: toObjectId(line.item_id), available: true, stock: { $gte: line.qty } },
        { $inc: { stock: -line.qty } },
        { returnDocument: "after" }
      );
      if (!item) throw new ApiError(409, `Item '${line.item_id}' is out of stock`);

      reserved.push({ item_id: line.item_id, qty: line.qty });
      total += item.price * line.qty;
      lines.push({ item_id: line.item_id, name: item.name, price: item.price, qty: line.qty });
    }

    const result = await db.collection("orders").insertOne({
      items: lines,
      address,
      total,
      status: "PLACED",
      payment_status: "PENDING",
      created_at: new Date(),
    });
    res.json({ order_id: String(result.insertedId), total });
  } catch (err) {
    await restock(reserved).catch(() => {}); // roll back partial reservations
    next(err);
  }
});

// POST /orders/:orderId/pay
app.post("/orders/:orderId/pay", rateLimit, async (req, res, next) => {
  try {
    const key = req.get("idempotency-key");
    if (!key) throw new ApiError(422, "Missing Idempotency-Key header");
    const oid = toObjectId(req.params.orderId);
    const payments = db.collection("payments");
    const orders = db.collection("orders");

    // 1. Claim the idempotency key. The unique index makes this atomic,
    //    so two simultaneous requests with the same key cannot both continue.
    try {
      await payments.insertOne({
        idempotency_key: key,
        order_id: req.params.orderId,
        status: "PROCESSING",
        created_at: new Date(),
      });
    } catch (err) {
      if (err.code !== 11000) throw err;
      const prev = await payments.findOne({ idempotency_key: key });
      if (prev.order_id !== req.params.orderId) {
        throw new ApiError(422, "Idempotency-Key was already used for a different order");
      }
      if (prev.status === "PROCESSING") {
        throw new ApiError(409, "Payment is already being processed");
      }
      return res.json({ status: prev.status, replayed: true });
    }

    // 2. Atomically move the order PENDING -> PROCESSING.
    //    Only a PLACED + PENDING order is payable, so failed, cancelled,
    //    expired and already-paid orders are rejected here.
    const order = await orders.findOneAndUpdate(
      { _id: oid, status: "PLACED", payment_status: "PENDING" },
      { $set: { payment_status: "PROCESSING" } },
      { returnDocument: "after" }
    );
    if (!order) {
      await payments.deleteOne({ idempotency_key: key }); // free the key
      const exists = await orders.findOne({ _id: oid }, { projection: { _id: 1 } });
      if (!exists) throw new ApiError(404, "Order not found");
      throw new ApiError(409, "Order is not payable");
    }

    // 3. Charge, then settle the order exactly once.
    const ok = fakeGatewayCharge();
    const status = ok ? "SUCCESS" : "FAILED";

    if (ok) {
      await orders.updateOne(
        { _id: oid },
        { $set: { payment_status: "PAID", status: "CONFIRMED" } }
      );
    } else {
      await restock(order.items); // payment failed, release the stock (once)
      await orders.updateOne(
        { _id: oid },
        { $set: { payment_status: "FAILED", status: "CANCELLED" } }
      );
    }

    await payments.updateOne(
      { idempotency_key: key },
      { $set: { status, amount: order.total, completed_at: new Date() } }
    );
    res.json({ status, replayed: false });
  } catch (err) {
    next(err);
  }
});

// Release stock held by orders that were never paid.
const ORDER_TTL_MS = (Number(process.env.ORDER_TTL_SECONDS) || 300) * 1000;

async function expireUnpaidOrders() {
  const cutoff = new Date(Date.now() - ORDER_TTL_MS);
  while (true) {
    const order = await db.collection("orders").findOneAndUpdate(
      { status: "PLACED", payment_status: "PENDING", created_at: { $lt: cutoff } },
      { $set: { status: "EXPIRED", payment_status: "EXPIRED" } },
      { returnDocument: "after" }
    );
    if (!order) break;
    await restock(order.items);
  }
}

// Central error handler
app.use((err, req, res, next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ detail: err.detail });
  if (err.type === "entity.parse.failed") return res.status(400).json({ detail: "Invalid JSON" });
  console.error(err);
  res.status(500).json({ detail: "Internal server error" });
});

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => console.log(`FastFork API running on http://localhost:${PORT}`));

setInterval(() => expireUnpaidOrders().catch(console.error), 30_000).unref();
