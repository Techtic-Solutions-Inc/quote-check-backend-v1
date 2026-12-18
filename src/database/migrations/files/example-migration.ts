import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "add_user_preferences_field",
  version: "2024-01-15T10-30-00",
  description: "Add user preferences field to users collection",
  skip: true, // This is an example migration file - skip during actual migrations

  async up(db) {
    console.log("Running migration: add_user_preferences_field");

    // Add a new field to all users
    await db.collection("users").updateMany(
      { preferences: { $exists: false } },
      {
        $set: {
          preferences: {
            theme: "light",
            notifications: true,
            language: "en",
          },
        },
      }
    );

    // Create an index on the new field
    await db.collection("users").createIndex({ "preferences.theme": 1 });

    console.log("✅ Added preferences field to users collection");
  },

  async down(db) {
    console.log("Rolling back migration: add_user_preferences_field");

    // Remove the preferences field from all users
    await db.collection("users").updateMany({}, { $unset: { preferences: 1 } });

    // Drop the index
    try {
      await db.collection("users").dropIndex("preferences.theme_1");
    } catch (error) {
      console.log("Index might not exist, continuing...");
    }

    console.log("✅ Removed preferences field from users collection");
  },
};

export default migration;
