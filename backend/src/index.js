import express from "express";
import cors from "cors";
import { ObjectId } from "mongodb";
import { db } from "./db.js";
import { rateLimit } from "./rateLimiter.js";

const app = express();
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

// Validates the order body (the role Pydantic played in the FastAPI version).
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

// Simulated payment gateway (90% success). Replace with Razorpay/Stripe in production.
const fakeGatewayCharge = () => Math.random() < 0.9;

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

    // Same key => same result, so retries never charge twice.
    const prev = await db.collection("payments").findOne({ idempotency_key: key });
    if (prev) return res.json({ status: prev.status, replayed: true });

    const oid = toObjectId(req.params.orderId);
    const order = await db.collection("orders").findOne({ _id: oid });
    if (!order) throw new ApiError(404, "Order not found");
    if (order.payment_status === "PAID") throw new ApiError(409, "Already paid");

    const ok = fakeGatewayCharge();
    const status = ok ? "SUCCESS" : "FAILED";

    try {
      await db.collection("payments").insertOne({
        idempotency_key: key,
        order_id: req.params.orderId,
        amount: order.total,
        status,
      });
    } catch (err) {
      if (err.code === 11000) throw new ApiError(409, "Duplicate payment request");
      throw err;
    }

    if (ok) {
      await db.collection("orders").updateOne(
        { _id: oid },
        { $set: { payment_status: "PAID", status: "CONFIRMED" } }
      );
    } else {
      await restock(order.items); // payment failed, release the stock
      await db.collection("orders").updateOne(
        { _id: oid },
        { $set: { payment_status: "FAILED", status: "CANCELLED" } }
      );
    }
    res.json({ status, replayed: false });
  } catch (err) {
    next(err);
  }
});

// Central error handler
app.use((err, req, res, next) => {
  if (err instanceof ApiError) return res.status(err.status).json({ detail: err.detail });
  if (err.type === "entity.parse.failed") return res.status(400).json({ detail: "Invalid JSON" });
  console.error(err);
  res.status(500).json({ detail: "Internal server error" });
});

const PORT = process.env.PORT || 8000;
app.listen(PORT, () => console.log(`FastFork API running on http://localhost:${PORT}`));
