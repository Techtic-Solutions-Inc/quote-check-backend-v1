import { Db } from "mongodb";
import { MigrationFile } from "../migration.service";

/**
 * Admin email campaigns: creates the three collections and their indexes.
 * The unique sg_event_id index is what stops duplicate webhook processing,
 * so it must exist before the SendGrid Event Webhook is turned on.
 */

const COLLECTIONS = {
  campaigns: "admin_email_campaigns",
  recipients: "admin_email_recipients",
  events: "admin_email_events",
} as const;

async function ensureCollection(db: Db, name: string): Promise<void> {
  const existing = await db.listCollections({ name }).toArray();
  if (existing.length === 0) {
    await db.createCollection(name);
  }
}

const migration: MigrationFile = {
  name: "create_admin_email_collections",
  version: "2026-12-07T10-00-00",
  description:
    "Create admin email campaign, recipient and webhook event collections with indexes",

  async up(db) {
    await ensureCollection(db, COLLECTIONS.campaigns);
    await ensureCollection(db, COLLECTIONS.recipients);
    await ensureCollection(db, COLLECTIONS.events);

    await db
      .collection(COLLECTIONS.campaigns)
      .createIndexes([
        { key: { created_at: -1 }, name: "created_at_-1" },
        { key: { status: 1 }, name: "status_1" },
      ]);

    await db.collection(COLLECTIONS.recipients).createIndexes([
      {
        key: { campaign_id: 1, email: 1 },
        name: "campaign_id_1_email_1",
        unique: true,
      },
      {
        key: { campaign_id: 1, send_status: 1 },
        name: "campaign_id_1_send_status_1",
      },
      {
        key: { campaign_id: 1, delivery_status: 1 },
        name: "campaign_id_1_delivery_status_1",
      },
      { key: { user_id: 1 }, name: "user_id_1" },
    ]);

    await db.collection(COLLECTIONS.events).createIndexes([
      { key: { sg_event_id: 1 }, name: "sg_event_id_1", unique: true },
      {
        key: { recipient_id: 1, occurred_at: 1 },
        name: "recipient_id_1_occurred_at_1",
      },
      { key: { campaign_id: 1, event: 1 }, name: "campaign_id_1_event_1" },
    ]);

    console.log("✅ Created admin email collections and indexes");
  },

  async down(db) {
    // Drops campaign history. Only run this on purpose.
    for (const name of Object.values(COLLECTIONS)) {
      const existing = await db.listCollections({ name }).toArray();
      if (existing.length > 0) {
        await db.collection(name).drop();
      }
    }
    console.log("✅ Dropped admin email collections");
  },
};

export default migration;
