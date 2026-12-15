import { MongoClient } from "mongodb";

export const client = new MongoClient(process.env.MONGO_URI || "mongodb://localhost:27017");
await client.connect();
export const db = client.db("food_app");
