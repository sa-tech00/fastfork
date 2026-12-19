import { client, db } from "./db.js";

const MENU = [
  { name: "Margherita Pizza", price: 299, stock: 10, available: true },
  { name: "Veg Burger",       price: 149, stock: 5,  available: true },
  { name: "Paneer Wrap",      price: 199, stock: 2,  available: true },
  { name: "Cold Coffee",      price: 120, stock: 0,  available: true }, // out-of-stock demo
];

await db.collection("menu").deleteMany({});
await db.collection("menu").insertMany(MENU);
await db.collection("payments").createIndex({ idempotency_key: 1 }, { unique: true });
await db.collection("orders").createIndex({ status: 1, payment_status: 1, created_at: 1 });
console.log("Seeded menu and indexes");
await client.close();
