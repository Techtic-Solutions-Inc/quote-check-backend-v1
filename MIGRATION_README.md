# 🚀 MongoDB Migration System

A comprehensive database migration system for your NestJS MongoDB application. This system allows you to manage database schema changes, data transformations, and index management in a structured, version-controlled way.

## ✨ Features

- ✅ **Version-controlled migrations** - Track all database changes
- 🔄 **Rollback support** - Safely undo migrations when needed
- 📊 **Migration tracking** - Monitor execution status and performance
- 🛡️ **Error handling** - Comprehensive error reporting and recovery
- 🎯 **Multiple migration types** - Schema changes, data transformations, index management
- 📝 **CLI interface** - Easy-to-use command-line tools
- 🔧 **Production ready** - Safe for staging and production environments

## 🚀 Quick Start

### 1. Run Migrations

```bash
# Run all pending migrations
npm run migration:run

# Or use the convenient script
npm run migrate run
```

### 2. Check Status

```bash
# View migration status and history
npm run migration:status

# Or use the script
npm run migrate status
```

### 3. Create New Migration

```bash
# Create a new migration file
npm run migration:create add_user_preferences "Add user preferences field"

# Or use the script
npm run migrate create add_user_preferences "Add user preferences field"
```

### 4. Rollback Migration

```bash
# Rollback a specific migration
npm run migration:rollback add_user_preferences

# Or use the script (with confirmation prompt)
npm run migrate rollback add_user_preferences
```

## 📋 Available Commands

### NPM Scripts

| Command                                  | Description                       |
| ---------------------------------------- | --------------------------------- |
| `npm run migration:run`                  | Run all pending migrations        |
| `npm run migration:status`               | Show migration status and history |
| `npm run migration:create <name> [desc]` | Create a new migration file       |
| `npm run migration:rollback <name>`      | Rollback a specific migration     |
| `npm run migrate <command>`              | Use the convenient shell script   |

### Shell Script Commands

| Command                                | Description                |
| -------------------------------------- | -------------------------- |
| `npm run migrate run`                  | Run all pending migrations |
| `npm run migrate status`               | Show migration status      |
| `npm run migrate create <name> [desc]` | Create a new migration     |
| `npm run migrate rollback <name>`      | Rollback with confirmation |
| `npm run migrate help`                 | Show help message          |

## 📁 Project Structure

```
src/database/migrations/
├── migration.schema.ts          # Migration tracking schema
├── migration.service.ts         # Core migration service
├── migration.module.ts          # NestJS module
├── migration-runner.ts          # CLI runner
└── files/                       # Migration files directory
    ├── example-migration.ts
    ├── example-index-migration.ts
    └── example-data-migration.ts

scripts/
└── migrate.sh                   # Convenient shell script
```

## 🔧 Migration File Structure

Each migration file follows this structure:

```typescript
import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "migration_name",
  version: "2024-01-15T10-30-00",
  description: "What this migration does",

  async up(db) {
    // Migration logic - runs when applying
    console.log("Running migration: migration_name");

    // Your database operations here
    await db
      .collection("users")
      .updateMany(
        { new_field: { $exists: false } },
        { $set: { new_field: "default_value" } }
      );
  },

  async down(db) {
    // Rollback logic - runs when rolling back
    console.log("Rolling back migration: migration_name");

    // Undo the changes
    await db.collection("users").updateMany({}, { $unset: { new_field: 1 } });
  },
};

export default migration;
```

## 📚 Migration Examples

### 1. Adding a New Field

```typescript
async up(db) {
  await db.collection('users').updateMany(
    { preferences: { $exists: false } },
    { $set: { preferences: { theme: 'light', notifications: true } } }
  );
}

async down(db) {
  await db.collection('users').updateMany(
    {},
    { $unset: { preferences: 1 } }
  );
}
```

### 2. Creating Indexes

```typescript
async up(db) {
  await db.collection('users').createIndex(
    { email: 1, role: 1 },
    { name: 'email_role_index', background: true }
  );
}

async down(db) {
  await db.collection('users').dropIndex('email_role_index');
}
```

### 3. Data Transformation

```typescript
async up(db) {
  const users = await db.collection('users').find({}).toArray();

  for (const user of users) {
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

## 🛡️ Best Practices

### 1. Always Write Rollback Logic

Every migration should have a corresponding rollback in the `down()` function.

### 2. Use Background Index Creation

For large collections, create indexes in the background:

```typescript
await db.collection("users").createIndex({ email: 1 }, { background: true });
```

### 3. Handle Errors Gracefully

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

### 4. Test Before Production

- Always test migrations on staging first
- Create database backups before running migrations
- Review all pending migrations before deployment

## 🚨 Production Deployment

### Pre-deployment Checklist

- [ ] Test migrations on staging environment
- [ ] Create database backup
- [ ] Review pending migrations: `npm run migration:status`
- [ ] Ensure rollback procedures are tested

### Deployment Process

1. Deploy application code
2. Run migrations: `npm run migration:run`
3. Verify status: `npm run migration:status`
4. Test application functionality

### Rollback Procedure

If a migration fails:

1. Check error message in migration status
2. Fix the migration file if needed
3. Run rollback: `npm run migration:rollback <migration-name>`
4. Redeploy with fixed migration

## 🔍 Troubleshooting

### Common Issues

**Connection Error:**

- Verify `MONGODB_URI` in your `.env` file
- Ensure MongoDB is running and accessible

**Index Creation Fails:**

- Check if index already exists
- Use `background: true` for large collections
- Verify index specification syntax

**Data Transformation Errors:**

- Add validation before transforming data
- Use try-catch blocks for individual operations
- Consider bulk operations for better performance

### Debug Mode

Run with detailed logging:

```bash
NODE_ENV=development npm run migration:run
```

## 📊 Migration Tracking

The system automatically tracks:

- ✅ Execution status (success/failed/pending)
- ⏱️ Execution time in milliseconds
- 📅 Execution timestamp
- ❌ Error messages (if any)
- 📝 Custom metadata

View detailed status:

```bash
npm run migration:status
```

## 🤝 Contributing

When adding new migrations:

1. Use descriptive names that explain the purpose
2. Include comprehensive rollback logic
3. Add comments for complex operations
4. Test thoroughly before committing
5. Update documentation for new patterns

## 📖 Additional Resources

- [MIGRATION_GUIDE.md](./MIGRATION_GUIDE.md) - Detailed migration guide
- [Example migrations](./src/database/migrations/files/) - Working examples
- [MongoDB Documentation](https://docs.mongodb.com/) - Official MongoDB docs

---

**⚠️ Important**: Migrations can modify production data. Always test thoroughly and maintain backups!
