import random
from datetime import datetime, timezone

from bson import ObjectId
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from db import db
from rate_limiter import rate_limit

app = FastAPI(title="Food Order API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class CartLine(BaseModel):
    item_id: str
    qty: int = Field(gt=0, le=20)


class OrderIn(BaseModel):
    items: list[CartLine] = Field(min_length=1)
    address: str = Field(min_length=5)


def to_oid(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(400, f"Invalid id: {value}")
    return ObjectId(value)


async def restock(lines: list[dict]) -> None:
    for line in lines:
        await db.menu.update_one(
            {"_id": to_oid(line["item_id"])},
            {"$inc": {"stock": line["qty"]}},
        )


def fake_gateway_charge(amount: float) -> bool:
    # Replace with a Razorpay/Stripe SDK call in production.
    # This simulates a 90% success rate.
    return random.random() < 0.9


@app.get("/menu", dependencies=[Depends(rate_limit)])
async def get_menu():
    items = await db.menu.find({"available": True}).to_list(200)
    return [
        {"id": str(i["_id"]), "name": i["name"], "price": i["price"], "stock": i["stock"]}
        for i in items
    ]


@app.post("/orders", dependencies=[Depends(rate_limit)])
async def create_order(body: OrderIn):
    reserved, lines, total = [], [], 0
    try:
        for line in body.items:
            # Atomic check-and-decrement: succeeds only if stock is enough.
            # This prevents overselling when two users buy the last item at once.
            item = await db.menu.find_one_and_update(
                {"_id": to_oid(line.item_id), "available": True, "stock": {"$gte": line.qty}},
                {"$inc": {"stock": -line.qty}},
                return_document=ReturnDocument.AFTER,
            )
            if not item:
                raise HTTPException(409, f"Item '{line.item_id}' is out of stock")
            reserved.append({"item_id": line.item_id, "qty": line.qty})
            total += item["price"] * line.qty
            lines.append({
                "item_id": line.item_id,
                "name": item["name"],
                "price": item["price"],
                "qty": line.qty,
            })
    except Exception:
        await restock(reserved)  # roll back partial reservations
        raise

    res = await db.orders.insert_one({
        "items": lines,
        "address": body.address,
        "total": total,
        "status": "PLACED",
        "payment_status": "PENDING",
        "created_at": datetime.now(timezone.utc),
    })
    return {"order_id": str(res.inserted_id), "total": total}


@app.post("/orders/{order_id}/pay", dependencies=[Depends(rate_limit)])
async def pay(order_id: str, idempotency_key: str = Header(...)):
    # Same key => same result. Retries never charge the customer twice.
    prev = await db.payments.find_one({"idempotency_key": idempotency_key})
    if prev:
        return {"status": prev["status"], "replayed": True}

    oid = to_oid(order_id)
    order = await db.orders.find_one({"_id": oid})
    if not order:
        raise HTTPException(404, "Order not found")
    if order["payment_status"] == "PAID":
        raise HTTPException(409, "Already paid")

    ok = fake_gateway_charge(order["total"])
    status = "SUCCESS" if ok else "FAILED"

    try:
        await db.payments.insert_one({
            "idempotency_key": idempotency_key,
            "order_id": order_id,
            "amount": order["total"],
            "status": status,
        })
    except DuplicateKeyError:
        # A concurrent request with the same key won the race
        raise HTTPException(409, "Duplicate payment request")

    if ok:
        await db.orders.update_one(
            {"_id": oid},
            {"$set": {"payment_status": "PAID", "status": "CONFIRMED"}},
        )
    else:
        await restock(order["items"])  # payment failed, so release the stock
        await db.orders.update_one(
            {"_id": oid},
            {"$set": {"payment_status": "FAILED", "status": "CANCELLED"}},
        )
    return {"status": status, "replayed": False}
