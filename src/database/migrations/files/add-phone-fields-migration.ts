import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "add_phone_fields_to_users",
  version: "2024-12-19T10-00-00",
  description:
    "Add phone_number and country_code fields to users collection and migrate existing phone data",

  async up(db) {
    console.log("Running migration: add_phone_fields_to_users");

    // First, let's check if there are any existing users with phone data
    const usersWithPhone = await db
      .collection("users")
      .find({ phone: { $exists: true, $ne: null } })
      .toArray();

    if (usersWithPhone.length > 0) {
      console.log(
        `Found ${usersWithPhone.length} users with existing phone data`
      );

      // For each user with existing phone data, we'll need to parse it
      // This is a basic implementation - you might want to enhance this based on your data format
      for (const user of usersWithPhone) {
        const phone = user.phone;
        let phone_number = phone;
        let country_code = null;

        // Basic parsing logic - adjust based on your existing data format
        if (phone && phone.startsWith("+")) {
          // If phone starts with +, try to extract country code
          const match = phone.match(/^(\+\d{1,4})(.*)$/);
          if (match) {
            country_code = match[1];
            phone_number = match[2];
          }
        }

        // Update the user with new fields
        await db.collection("users").updateOne(
          { _id: user._id },
          {
            $set: {
              phone_number: phone_number,
              country_code: country_code,
            },
            $unset: {
              phone: 1, // Remove the old phone field
            },
          }
        );
      }

      console.log("✅ Migrated existing phone data to new fields");
    }

    // Add the new fields to all users who don't have them
    await db.collection("users").updateMany(
      { phone_number: { $exists: false } },
      {
        $set: {
          phone_number: null,
          country_code: null,
        },
      }
    );

    // Create indexes on the new fields for better query performance
    await db.collection("users").createIndex({ phone_number: 1 });
    await db.collection("users").createIndex({ country_code: 1 });

    console.log(
      "✅ Added phone_number and country_code fields to users collection"
    );
  },

  async down(db) {
    console.log("Rolling back migration: add_phone_fields_to_users");

    // Combine phone_number and country_code back into phone field
    const usersWithPhoneData = await db
      .collection("users")
      .find({
        $or: [
          { phone_number: { $exists: true, $ne: null } },
          { country_code: { $exists: true, $ne: null } },
        ],
      })
      .toArray();

    for (const user of usersWithPhoneData) {
      let phone = null;

      if (user.country_code && user.phone_number) {
        phone = user.country_code + user.phone_number;
      } else if (user.phone_number) {
        phone = user.phone_number;
      }

      await db.collection("users").updateOne(
        { _id: user._id },
        {
          $set: {
            phone: phone,
          },
          $unset: {
            phone_number: 1,
            country_code: 1,
          },
        }
      );
    }

    // Remove the new fields from all users
    await db.collection("users").updateMany(
      {},
      {
        $unset: {
          phone_number: 1,
          country_code: 1,
        },
      }
    );

    // Drop the indexes
    try {
      await db.collection("users").dropIndex("phone_number_1");
    } catch (error) {
      console.log("phone_number index might not exist, continuing...");
    }

    try {
      await db.collection("users").dropIndex("country_code_1");
    } catch (error) {
      console.log("country_code index might not exist, continuing...");
    }

    console.log("✅ Rolled back phone fields migration");
  },
};

export default migration;
