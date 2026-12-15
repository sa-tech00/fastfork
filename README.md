<<<<<<< HEAD
# 🍴 FastFork

A full-stack food ordering app built with **FastAPI**, **MongoDB**, and **React (Vite)**.

FastFork covers the problems that come up most in full-stack interviews: live stock management, preventing overselling, idempotent payments, and API rate limiting.

![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-yellow.svg)

---

## Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [API Reference](#-api-reference)
- [Testing](#-testing)
- [Key Design Decisions](#-key-design-decisions)
- [Roadmap](#-roadmap)
- [License](#-license)

---

## ✨ Features

- 📋 **Live menu** with real-time stock counts
- 🛒 **Cart and ordering** with server-side total calculation
- 🚫 **Out-of-stock handling**: sold-out items are disabled in the UI, and the API returns `409 Conflict` if stock runs out mid-order
- ⚛️ **Atomic stock updates** using `find_one_and_update` with a `$gte` check, which prevents overselling under concurrent requests
- ↩️ **Automatic rollback**: if one item in a multi-item order fails, stock already reserved for the others is restored
- 💳 **Mock payment gateway** with a simulated 90% success rate
- 🔁 **Idempotent payments** via the `Idempotency-Key` header, so retries never double-charge
- 🔓 **Stock release on failed payment**
- 🚦 **Rate limiting**: sliding window, 20 requests per 60 seconds per IP, returns `429` with `Retry-After`

---

## 🧱 Tech Stack

| Layer    | Technology                                |
|----------|-------------------------------------------|
| Backend  | FastAPI, Motor (async MongoDB), Pydantic  |
| Database | MongoDB                                   |
| Frontend | React 18, Vite                            |

---

## 📁 Project Structure

```
fastfork/
├── backend/
│   ├── main.py            # Routes: menu, orders, payment
│   ├── db.py              # MongoDB connection
│   ├── rate_limiter.py    # Sliding-window rate limiter
│   ├── seed.py            # Seeds menu items and indexes
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── App.jsx        # Menu, cart, order, and payment UI
    │   └── main.jsx
    ├── index.html
=======
# 🍴 FastFork: MERN Food Ordering App

A full-stack food ordering app built with **MongoDB**, **Express**, **React**, and **Node.js**.
It covers common interview topics: live stock, preventing overselling, idempotent payments, and four rate-limiting algorithms.

## Tech Stack
| Layer    | Technology                                 |
|----------|--------------------------------------------|
| Database | MongoDB                                    |
| Backend  | Node.js, Express, MongoDB Node driver      |
| Frontend | React 18, Vite                             |

## Features
- 📋 Live menu with stock counts
- 🛒 Cart with server-side total calculation
- 🚫 Out-of-stock handling (`409 Conflict` when stock runs out mid-order)
- ⚛️ Atomic stock updates (`findOneAndUpdate` with `$gte`), so two users can't buy the last item
- ↩️ Rollback of reserved stock if an order fails partway
- 💳 Mock payment gateway (90% success)
- 🔁 Idempotent payments via the `Idempotency-Key` header
- 🔓 Stock released when payment fails
- 🚦 Rate limiting with four algorithms: `fixed_window`, `sliding_window`, `token_bucket`, `leaky_bucket`

## Project Structure
```
fastfork-mern/
├── backend/
│   ├── src/
│   │   ├── index.js         # Express app, routes, error handling
│   │   ├── db.js            # MongoDB connection
│   │   ├── rateLimiter.js   # Four rate-limiting algorithms
│   │   └── seed.js          # Seeds menu and indexes
│   ├── .env.example
│   └── package.json
└── frontend/
    ├── src/
    │   ├── App.jsx
    │   ├── main.jsx
    │   └── index.css
    ├── index.html
    ├── .env.example
>>>>>>> dee8023 (some minour chnages)
    ├── package.json
    └── vite.config.js
```

<<<<<<< HEAD
---

## 🚀 Getting Started

### Prerequisites

- Python 3.10+
- Node.js 18+
- MongoDB running on `localhost:27017` ([install guide](https://www.mongodb.com/docs/manual/installation/))

### 1. Clone the repository

```bash
git clone https://github.com/YOUR_USERNAME/fastfork.git
cd fastfork
```

### 2. Start the backend

```bash
cd backend
pip install -r requirements.txt
python seed.py
uvicorn main:app --reload --port 8000
```

Swagger docs: http://localhost:8000/docs

### 3. Start the frontend

In a new terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

> To use a different MongoDB instance, set the `MONGO_URI` environment variable before starting the server.

---

## 🔌 API Reference

| Method | Endpoint                 | Description                                        | Status Codes       |
|--------|--------------------------|----------------------------------------------------|--------------------|
| GET    | `/menu`                  | List available items with stock                    | 200, 429           |
| POST   | `/orders`                | Place an order and reserve stock                   | 200, 409, 422, 429 |
| POST   | `/orders/{order_id}/pay` | Pay for an order (requires `Idempotency-Key` header) | 200, 404, 409, 429 |

**Place an order**

```http
POST /orders
Content-Type: application/json

{
  "items": [{ "item_id": "<menu id>", "qty": 2 }],
  "address": "Flat 4B, Bandra West, Mumbai"
}
```

**Pay for an order**

```http
POST /orders/<order_id>/pay
Idempotency-Key: 3f2a9c1e-7b4d-4e8a-9f0a-1c2d3e4f5a6b
```

---

## 🧪 Testing

- **Idempotency:** send the same `Idempotency-Key` twice. The second response returns `"replayed": true`, and no second charge is made.
- **Rate limiting:** send more than 20 requests in a minute from one IP. The next request returns `429` with a `Retry-After` header.
- **Concurrency:** send two orders for the last unit of stock at the same time. Only one succeeds.

---

## 🧠 Key Design Decisions
=======
## Getting Started

### Prerequisites
- Node.js 18+
- MongoDB running on `localhost:27017` ([install guide](https://www.mongodb.com/docs/manual/installation/))

### 1. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run seed
npm run dev          # http://localhost:8000
```

### 2. Frontend
In a new terminal:
```bash
cd frontend
cp .env.example .env
npm install
npm run dev          # http://localhost:5173
```

## Configuration
`backend/.env`:
```
PORT=8000
MONGO_URI=mongodb://localhost:27017
RATE_LIMIT_ALGO=sliding_window   # fixed_window | sliding_window | token_bucket | leaky_bucket
```

## API

| Method | Endpoint                 | Description                                   | Status codes           |
|--------|--------------------------|-----------------------------------------------|------------------------|
| GET    | `/menu`                  | List available items with stock               | 200, 429               |
| POST   | `/orders`                | Place an order and reserve stock              | 200, 409, 422, 429     |
| POST   | `/orders/:orderId/pay`   | Pay (requires `Idempotency-Key` header)       | 200, 400, 404, 409, 422, 429 |

Errors return `{ "detail": "message" }`.

## Testing
- **Rate limit:** send 25 requests to `/menu`. The first 20 return `200`, and then `429` with a `Retry-After` header.
- **Idempotency:** call `/orders/:id/pay` twice with the same `Idempotency-Key`. The second response has `"replayed": true`.
- **Concurrency:** order the last unit of an item from two browser tabs. Only one succeeds.

## Key Design Decisions
- **Atomic check-and-decrement** instead of read-then-write, which has a race condition.
- **Idempotency keys** so network retries can't double-charge.
- **In-memory rate limiter**: fine for one server. For several servers, store counters in Redis and run the check as an atomic Lua script.

## Roadmap
- [ ] JWT authentication
- [ ] Admin page for menu and stock management
- [ ] Redis-backed rate limiter
- [ ] MongoDB transactions for order placement
- [ ] Order status tracking
- [ ] Automated tests

## License
MIT
>>>>>>> dee8023 (some minour chnages)
