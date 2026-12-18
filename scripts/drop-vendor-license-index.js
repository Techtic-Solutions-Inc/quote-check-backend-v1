/**
 * One-time script: drop the unique index on vendors.business_license_number
 * so multiple vendors without a license (e.g. OTHER category) can register.
 * Uniqueness is enforced in application code instead.
 *
 * Run: node scripts/drop-vendor-license-index.js
 * (from project root; ensure .env has MONGODB_URI)
 */
require("dotenv").config();
const { MongoClient } = require("mongodb");

const INDEX_NAME = "business_license_number_1";
const COLLECTION = "vendors";

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error("❌ MONGODB_URI not set in .env");
    process.exit(1);
  }

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db();
    const collection = db.collection(COLLECTION);

    const indexes = await collection.indexes();
    const hasIndex = indexes.some((idx) => idx.name === INDEX_NAME);
    if (!hasIndex) {
      console.log(`✅ Index "${INDEX_NAME}" does not exist. Nothing to do.`);
      return;
    }

    await collection.dropIndex(INDEX_NAME);
    console.log(`✅ Dropped index "${INDEX_NAME}" from ${COLLECTION}.`);
  } catch (err) {
    if (err.code === 27 || err.codeName === "IndexNotFound") {
      console.log(`✅ Index "${INDEX_NAME}" does not exist. Nothing to do.`);
    } else {
      console.error("❌ Error:", err.message);
      process.exit(1);
    }
  } finally {
    await client.close();
  }
}

main();
