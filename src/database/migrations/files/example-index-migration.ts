import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "add_user_email_index",
  version: "2024-01-15T11-00-00",
  description:
    "Add compound index on user email and role for better query performance",
  skip: true, // This is an example migration file - skip during actual migrations

  async up(db) {
    console.log("Running migration: add_user_email_index");

    // Create a compound index for better query performance
    await db.collection("users").createIndex(
      { email: 1, role: 1 },
      {
        name: "email_role_compound_index",
        background: true, // Create index in background to avoid blocking operations
      }
    );

    // Create a partial index for active users only
    await db.collection("users").createIndex(
      { last_login_at: 1 },
      {
        name: "active_users_login_index",
        partialFilterExpression: { is_active: true },
        background: true,
      }
    );

    console.log("✅ Created compound indexes for users collection");
  },

  async down(db) {
    console.log("Rolling back migration: add_user_email_index");

    // Drop the indexes
    try {
      await db.collection("users").dropIndex("email_role_compound_index");
    } catch (error) {
      console.log("email_role_compound_index might not exist, continuing...");
    }

    try {
      await db.collection("users").dropIndex("active_users_login_index");
    } catch (error) {
      console.log("active_users_login_index might not exist, continuing...");
    }

    console.log("✅ Dropped compound indexes from users collection");
  },
};

export default migration;
