import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "migrate_user_phone_format",
  version: "2024-01-15T12-00-00",
  description: "Standardize phone number format in users collection",
  skip: true, // This is an example migration file - skip during actual migrations

  async up(db) {
    console.log("Running migration: migrate_user_phone_format");

    // Get all users with phone numbers
    const users = await db
      .collection("users")
      .find({
        phone: { $exists: true, $nin: [null, ""] },
      })
      .toArray();

    let updatedCount = 0;

    for (const user of users) {
      if (user.phone) {
        // Standardize phone format (example: remove spaces, add country code if missing)
        let standardizedPhone = user.phone
          .replace(/\s+/g, "")
          .replace(/-/g, "");

        // If phone doesn't start with +, assume it's a US number and add +1
        if (!standardizedPhone.startsWith("+")) {
          if (standardizedPhone.length === 10) {
            standardizedPhone = "+1" + standardizedPhone;
          } else if (
            standardizedPhone.length === 11 &&
            standardizedPhone.startsWith("1")
          ) {
            standardizedPhone = "+" + standardizedPhone;
          }
        }

        // Only update if the phone number actually changed
        if (standardizedPhone !== user.phone) {
          await db
            .collection("users")
            .updateOne(
              { _id: user._id },
              { $set: { phone: standardizedPhone } }
            );
          updatedCount++;
        }
      }
    }

    console.log(`✅ Standardized phone format for ${updatedCount} users`);
  },

  async down(db) {
    console.log("Rolling back migration: migrate_user_phone_format");
    console.log(
      "⚠️ Warning: This rollback cannot restore original phone formats"
    );
    console.log("Original phone formats were not preserved during migration");

    // Note: This is a destructive migration where we can't easily rollback
    // In a real scenario, you might want to store original values in a backup field
    console.log("✅ Rollback completed (no changes made)");
  },
};

export default migration;
