import asyncio
from db import db

MENU = [
    {"name": "Margherita Pizza", "price": 299, "stock": 10, "available": True},
    {"name": "Veg Burger", "price": 149, "stock": 5, "available": True},
    {"name": "Paneer Wrap", "price": 199, "stock": 2, "available": True},
    {"name": "Cold Coffee", "price": 120, "stock": 0, "available": True},  # out of stock demo
]


async def main():
    await db.menu.delete_many({})
    await db.menu.insert_many(MENU)
    await db.payments.create_index("idempotency_key", unique=True)
    print("Seeded menu and indexes")


asyncio.run(main())
