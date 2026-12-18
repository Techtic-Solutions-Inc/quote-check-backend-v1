import { Injectable } from "@nestjs/common";
import { InjectConnection } from "@nestjs/mongoose";
import { Connection } from "mongoose";

@Injectable()
export class CreateSubscriptionCollectionMigration {
  constructor(@InjectConnection() private connection: Connection) {}

  async up(): Promise<void> {
    console.log("Creating subscription collection indexes...");

    const db = this.connection.db;
    const collection = db.collection("subscriptions");

    // Create indexes
    await collection.createIndex({ user_id: 1 }, { unique: true });
    await collection.createIndex({ sub_id: 1 }, { unique: true });
    await collection.createIndex({ status: 1 });
    await collection.createIndex({ customer_id: 1 });

    console.log("✅ Subscription collection indexes created successfully");
  }

  async down(): Promise<void> {
    console.log("Dropping subscription collection...");

    const db = this.connection.db;
    await db.collection("subscriptions").drop();

    console.log("✅ Subscription collection dropped successfully");
  }
}
