import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "add_address_fields_to_users",
  version: "2024-12-19T11-00-00",
  description:
    "Add city, state, and country fields to users collection for enhanced address information",

  async up(db) {
    console.log("Running migration: add_address_fields_to_users");

    // Add the new address fields to all users who don't have them
    await db.collection("users").updateMany(
      { city: { $exists: false } },
      {
        $set: {
          city: null,
          state: null,
          country: null,
        },
      }
    );

    // Create indexes on the new fields for better query performance
    await db.collection("users").createIndex({ city: 1 });
    await db.collection("users").createIndex({ state: 1 });
    await db.collection("users").createIndex({ country: 1 });

    console.log("✅ Added city, state, and country fields to users collection");
  },

  async down(db) {
    console.log("Rolling back migration: add_address_fields_to_users");

    // Remove the new fields from all users
    await db.collection("users").updateMany(
      {},
      {
        $unset: {
          city: 1,
          state: 1,
          country: 1,
        },
      }
    );

    // Drop the indexes
    try {
      await db.collection("users").dropIndex("city_1");
    } catch (error) {
      console.log("city index might not exist, continuing...");
    }

    try {
      await db.collection("users").dropIndex("state_1");
    } catch (error) {
      console.log("state index might not exist, continuing...");
    }

    try {
      await db.collection("users").dropIndex("country_1");
    } catch (error) {
      console.log("country index might not exist, continuing...");
    }

    console.log("✅ Rolled back address fields migration");
  },
};

export default migration;
