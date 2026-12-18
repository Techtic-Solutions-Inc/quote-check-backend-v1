# Database Migration System

This project includes a comprehensive MongoDB migration system that allows you to manage database schema changes and data transformations in a structured, version-controlled way.

## 🚀 Quick Start

### Running Migrations

```bash
# Run all pending migrations
npm run migration:run

# Check migration status
npm run migration:status

# Create a new migration
npm run migration:create add_user_preferences "Add user preferences field"

# Rollback a specific migration
npm run migration:rollback add_user_preferences
```

## 📋 Available Commands

| Command              | Description                       | Usage                                           |
| -------------------- | --------------------------------- | ----------------------------------------------- |
| `migration:run`      | Run all pending migrations        | `npm run migration:run`                         |
| `migration:status`   | Show migration status and history | `npm run migration:status`                      |
| `migration:create`   | Create a new migration file       | `npm run migration:create <name> [description]` |
| `migration:rollback` | Rollback a specific migration     | `npm run migration:rollback <migration-name>`   |

## 📁 Migration File Structure

Migrations are stored in `src/database/migrations/files/` and follow this naming convention:

```
YYYY-MM-DDTHH-MM-SS_migration_name.ts
```

### Migration File Template

```typescript
import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "your_migration_name",
  version: "2024-01-15T10-30-00",
  description: "Description of what this migration does",

  async up(db) {
    // Write your migration logic here
    // This runs when applying the migration
    console.log("Running migration: your_migration_name");

    // Example: Add a new field
    await db
      .collection("users")
      .updateMany(
        { new_field: { $exists: false } },
        { $set: { new_field: "default_value" } }
      );
  },

  async down(db) {
    // Write your rollback logic here
    // This runs when rolling back the migration
    console.log("Rolling back migration: your_migration_name");

    // Example: Remove the field
    await db.collection("users").updateMany({}, { $unset: { new_field: 1 } });
  },
};

export default migration;
```

## 🔧 Migration Types

### 1. Schema Changes

Add, modify, or remove fields in collections:

```typescript
async up(db) {
  // Add new field with default value
  await db.collection('users').updateMany(
    { preferences: { $exists: false } },
    { $set: { preferences: { theme: 'light', notifications: true } } }
  );
}

async down(db) {
  // Remove the field
  await db.collection('users').updateMany(
    {},
    { $unset: { preferences: 1 } }
  );
}
```

### 2. Index Management

Create or drop indexes for better performance:

```typescript
async up(db) {
  // Create compound index
  await db.collection('users').createIndex(
    { email: 1, role: 1 },
    { name: 'email_role_index', background: true }
  );
}

async down(db) {
  // Drop the index
  await db.collection('users').dropIndex('email_role_index');
}
```

### 3. Data Transformations

Transform existing data to new formats:

```typescript
async up(db) {
  const users = await db.collection('users').find({}).toArray();

  for (const user of users) {
    // Transform phone number format
    if (user.phone && !user.phone.startsWith('+')) {
      const standardizedPhone = '+1' + user.phone.replace(/\D/g, '');
      await db.collection('users').updateOne(
        { _id: user._id },
        { $set: { phone: standardizedPhone } }
      );
    }
  }
}
```

### 4. Collection Operations

Create, rename, or drop collections:

```typescript
async up(db) {
  // Create new collection with validation
  await db.createCollection('user_sessions', {
    validator: {
      $jsonSchema: {
        bsonType: "object",
        required: ["user_id", "session_token", "created_at"],
        properties: {
          user_id: { bsonType: "objectId" },
          session_token: { bsonType: "string" },
          created_at: { bsonType: "date" }
        }
      }
    }
  });
}

async down(db) {
  // Drop the collection
  await db.collection('user_sessions').drop();
}
```

## 🛡️ Best Practices

### 1. Always Write Rollback Logic

Every migration should have a corresponding rollback in the `down()` function:

```typescript
async down(db) {
  // Always provide a way to undo the migration
  await db.collection('users').updateMany(
    {},
    { $unset: { new_field: 1 } }
  );
}
```

### 2. Use Background Index Creation

For large collections, create indexes in the background to avoid blocking operations:

```typescript
await db.collection("users").createIndex({ email: 1 }, { background: true });
```

### 3. Handle Errors Gracefully

Wrap operations in try-catch blocks and provide meaningful error messages:

```typescript
async up(db) {
  try {
    await db.collection('users').createIndex({ email: 1 });
  } catch (error) {
    if (error.code === 85) { // Index already exists
      console.log("Index already exists, skipping...");
    } else {
      throw error;
    }
  }
}
```

### 4. Test Migrations

Always test migrations on a copy of production data before running them in production.

### 5. Use Transactions for Complex Operations

For operations that need to be atomic:

```typescript
async up(db) {
  const session = db.client.startSession();

  try {
    await session.withTransaction(async () => {
      await db.collection('users').updateMany(
        { status: 'pending' },
        { $set: { status: 'active' } },
        { session }
      );

      await db.collection('user_logs').insertMany(
        [{ action: 'status_updated', timestamp: new Date() }],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }
}
```

## 📊 Migration Tracking

The system automatically tracks:

- ✅ Migration execution status
- ⏱️ Execution time
- 📅 Execution timestamp
- ❌ Error messages (if any)
- 📝 Migration metadata

View migration status with:

```bash
npm run migration:status
```

## 🚨 Production Deployment

### Before Deployment

1. **Test on staging**: Always run migrations on staging environment first
2. **Backup database**: Create a full database backup before running migrations
3. **Review migrations**: Check all pending migrations with `npm run migration:status`

### Deployment Process

1. Deploy your application code
2. Run migrations: `npm run migration:run`
3. Verify migration status: `npm run migration:status`
4. Test your application

### Rollback Plan

If a migration fails in production:

1. Check the error message in migration status
2. Fix the migration file
3. Run rollback if needed: `npm run migration:rollback <migration-name>`
4. Redeploy with the fixed migration

## 🔍 Troubleshooting

### Common Issues

**Migration fails with connection error:**

- Check your `MONGODB_URI` environment variable
- Ensure MongoDB is running and accessible

**Index creation fails:**

- Check if index already exists
- Use `background: true` for large collections
- Verify index specification syntax

**Data transformation errors:**

- Add validation before transforming data
- Use try-catch blocks for individual operations
- Consider using bulk operations for better performance

### Debug Mode

Run migrations with detailed logging by setting:

```bash
NODE_ENV=development npm run migration:run
```

## 📚 Examples

Check the `src/database/migrations/files/` directory for example migrations:

- `example-migration.ts` - Basic field addition
- `example-index-migration.ts` - Index management
- `example-data-migration.ts` - Data transformation

## 🤝 Contributing

When adding new migrations:

1. Use descriptive names that explain what the migration does
2. Include comprehensive rollback logic
3. Add comments explaining complex operations
4. Test the migration thoroughly before committing
5. Update this documentation if adding new patterns

---

**Remember**: Migrations are powerful tools that can modify your production data. Always test thoroughly and maintain backups!
