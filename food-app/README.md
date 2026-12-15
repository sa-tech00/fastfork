# 🍴 FastFork

**FastFork** is a full-stack food ordering app built with **FastAPI**, **MongoDB**, and **React (Vite)**. It covers the problems that come up most in full-stack interviews: live stock management, preventing overselling, payment idempotency, and API rate limiting.

---

## ✨ Features

- 📋 **Live menu** with real-time stock counts
- 🛒 **Cart and order placement** with server-side total calculation
- 🚫 **Out-of-stock handling**: items at zero stock are disabled, and the API returns `409 Conflict` when stock runs out mid-order
- ⚛️ **Atomic stock updates**: `find_one_and_update` with a `$gte` check prevents overselling when two users buy the last item at once
- ↩️ **Automatic rollback**: if one item in a multi-item order fails, stock already reserved for the other items is restored
- 💳 **Mock payment gateway** with a 90% simulated success rate
- 🔁 **Idempotent payments**: the `Idempotency-Key` header ensures retries never charge a customer twice
- 🔓 **Stock release on failed payment**: reserved items return to inventory if the charge fails
- 🚦 **Rate limiting**: sliding-window limiter, 20 requests per 60 seconds per IP, returns `429` with `Retry-After`

---

## 🧱 Tech Stack

| Layer    | Technology                          |
|----------|-------------------------------------|
| Backend  | FastAPI, Motor (async MongoDB), Pydantic |
| Database | MongoDB                             |
| Frontend | React 18, Vite                      |

---

## 📁 Project Structure

```
fastfork/
├── backend/
│   ├── main.py            # API routes: menu, orders, payment
│   ├── db.py              # MongoDB connection
│   ├── rate_limiter.py    # Sliding-window rate limiter
│   ├── seed.py            # Seeds menu items and indexes
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── App.jsx        # Menu, cart, order, and payment UI
    │   └── main.jsx
    ├── index.html
    ├── package.json
    └── vite.config.js
```

---

## 🚀 Getting Started

### Prerequisites
- Python 3.10+
- Node.js 18+
- MongoDB running on `localhost:27017`

### 1. Backend

```bash
cd backend
pip install -r requirements.txt
python seed.py
uvicorn main:app --reload --port 8000
```

API docs (Swagger): http://localhost:8000/docs

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

> To use a different MongoDB, set the `MONGO_URI` environment variable before starting the server.

---

## 🔌 API Endpoints

| Method | Endpoint                   | Description                          | Status Codes          |
|--------|----------------------------|--------------------------------------|-----------------------|
| GET    | `/menu`                    | List available menu items with stock | 200, 429              |
| POST   | `/orders`                  | Place an order (reserves stock)      | 200, 409, 422, 429    |
| POST   | `/orders/{order_id}/pay`   | Pay for an order (needs `Idempotency-Key` header) | 200, 404, 409, 429 |

### Example: place an order

```json
POST /orders
{
  "items": [
    { "item_id": "<menu id>", "qty": 2 }
  ],
  "address": "Flat 4B, Bandra West, Mumbai"
}
```

### Example: pay for an order

```
POST /orders/<order_id>/pay
Idempotency-Key: 3f2a9c1e-7b4d-4e8a-9f0a-1c2d3e4f5a6b
```

---

## 🧪 Testing Idempotency and Rate Limiting

- **Idempotency:** send the same `Idempotency-Key` twice. The second response has `"replayed": true` and no second charge is made.
- **Rate limiting:** send more than 20 requests in a minute from one IP. The next request returns `429` with a `Retry-After` header.

---

## 🎯 Interview Talking Points

- **Why atomic `find_one_and_update` instead of read-then-write?** Read-then-write has a race condition. Two requests can both read `stock = 1` and both succeed.
- **Why idempotency keys?** Network retries are common. Without a key, a retry can charge the customer twice.
- **Why is the rate limiter in memory?** It's fine for one server. For several servers, move the counters to Redis so every instance shares them.
- **What happens if Redis goes down?** You can fail open (allow requests) or fail closed (block them). Choose based on how important availability is compared to abuse protection.

---

## 🔮 Possible Next Steps

- JWT authentication and an admin page for restocking
- Redis-backed rate limiter
- MongoDB transactions for order placement
- Order status tracking (`PLACED → CONFIRMED → DELIVERED`)

---

## 📄 License

MIT. Built as a learning project.
