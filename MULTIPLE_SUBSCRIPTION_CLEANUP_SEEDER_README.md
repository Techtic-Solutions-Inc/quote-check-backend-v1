# Multiple Subscription Cleanup Seeder

This seeder is designed to identify and clean up users who have multiple active subscription plans, ensuring data consistency and proper subscription management.

## Overview

The seeder addresses the following scenarios:

1. **Users with multiple active subscriptions** - Some users may have multiple active subscription plans
2. **Invalid price_ids** - Subscriptions with price_ids that don't exist in the plans collection
3. **Multiple valid subscriptions** - Users with multiple subscriptions that have valid price_ids

## How It Works

### 1. Detection Phase

- Finds all users who have more than one active subscription
- Categorizes subscriptions into valid and invalid based on price_id existence in plans collection

### 2. Cleanup Logic

- **Invalid subscriptions**: Cancels subscriptions with price_ids not found in the plans collection
- **Multiple valid subscriptions**: Keeps the most recent subscription and cancels the others
- **Single valid subscription**: Leaves it unchanged

### 3. Cancellation Process

- **Cancels subscription in Stripe** using `cancelSubscriptionImmediately()`
- **Updates subscription status to "canceled"** in database
- **Adds cancellation timestamp and reason** for audit trail
- **Maintains detailed logs** for all operations
- **Handles Stripe API failures gracefully** (continues with database updates)

## Usage

### Method 1: Using the Standalone Script (Recommended)

```bash
# Build the project first
npm run build

# Run the cleanup seeder
node scripts/run-multiple-subscription-cleanup.js
```

### Method 2: Using NestJS Application Context

```typescript
import { NestFactory } from "@nestjs/core";
import { SeedModule } from "./dist/database/seeders/seeder.module";
import { MultipleSubscriptionCleanupSeederService } from "./dist/database/seeders/multiple-subscription-cleanup-seeder.service";

async function runCleanup() {
  const app = await NestFactory.createApplicationContext(SeedModule);
  const seederService = app.get(MultipleSubscriptionCleanupSeederService);

  // Get statistics before running
  const stats = await seederService.getCleanupStats();
  console.log("Cleanup Statistics:", stats);

  // Run the cleanup
  await seederService.seed();

  await app.close();
}

runCleanup();
```

## Features

### 🔍 **Smart Detection**

- Uses MongoDB aggregation to efficiently find users with multiple subscriptions
- Validates price_ids against the plans collection
- Provides detailed logging for transparency

### 🛡️ **Safe Operations**

- Shows statistics before making changes
- Requires user confirmation for destructive operations
- Maintains detailed audit logs

### 📊 **Statistics & Reporting**

- Pre-cleanup statistics showing affected users and subscriptions
- Real-time progress logging
- Comprehensive error handling

## Configuration

The seeder uses the following database collections:

- `subscriptions` - To find and update subscription records
- `plans` - To validate price_ids
- `users` - To get user information for logging

## Safety Features

1. **Dry Run Capability**: The `getCleanupStats()` method shows what would be affected without making changes
2. **User Confirmation**: Interactive confirmation before making changes
3. **Detailed Logging**: Comprehensive logs for all operations
4. **Error Handling**: Graceful error handling with detailed error messages

## Example Output

```
🚀 Starting Multiple Subscription Cleanup Seeder...
📊 Getting cleanup statistics...
📈 Cleanup Statistics:
   - Users with multiple subscriptions: 5
   - Total subscriptions to process: 12
   - Total subscriptions to cancel: 7

⚠️  This will cancel 7 subscriptions. Continue? (y/N): y

🔄 Running multiple subscription cleanup...
🔍 Finding users with multiple active subscriptions...
Found 5 users with multiple active subscriptions
🔄 Processing subscriptions for user: john@example.com (507f1f77bcf86cd799439011)
User john@example.com has 3 active subscriptions
User john@example.com: 2 valid, 1 invalid subscriptions
❌ Canceling subscription sub_invalid123 for user 507f1f77bcf86cd799439011. Reason: Invalid price_id not found in plans collection
✅ Successfully canceled subscription sub_invalid123 in Stripe
✅ Successfully canceled subscription sub_invalid123 in database
Keeping subscription sub_recent456 for user john@example.com (keeping 1 out of 2 valid subscriptions)
Will cancel 1 subscriptions for user john@example.com
❌ Canceling subscription sub_old789 for user 507f1f77bcf86cd799439011. Reason: Multiple valid subscriptions found (2 total), keeping only the most recent one
✅ Successfully canceled subscription sub_old789 in Stripe
✅ Successfully canceled subscription sub_old789 in database
✅ Multiple subscription cleanup seeder completed successfully!
```

## Database Schema Requirements

The seeder expects the following fields in the subscription schema:

- `user_id`: ObjectId reference to user
- `status`: String (e.g., "active", "canceled")
- `price_id`: String identifier for the plan
- `sub_id`: String identifier for the subscription
- `created_at`: Date timestamp

## Error Handling

The seeder includes comprehensive error handling:

- Database connection errors
- Invalid user references
- Subscription update failures
- Graceful rollback on critical errors

## Monitoring

After running the seeder, you can monitor the results by:

1. Checking the application logs for detailed operation logs
2. Querying the database for canceled subscriptions
3. Verifying that users now have only one active subscription

## Best Practices

1. **Run during low-traffic periods** to minimize impact
2. **Backup your database** before running the seeder
3. **Test in a staging environment** first
4. **Monitor the logs** during execution
5. **Verify results** after completion

## Troubleshooting

### Common Issues

1. **"No users with multiple subscriptions found"**
   - This is normal if your database is already clean
   - The seeder will exit gracefully

2. **Database connection errors**
   - Ensure MongoDB is running and accessible
   - Check your connection string in environment variables

3. **Permission errors**
   - Ensure the application has read/write access to the database
   - Check user permissions for the MongoDB user

### Getting Help

If you encounter issues:

1. Check the application logs for detailed error messages
2. Verify your database connection and permissions
3. Ensure all required environment variables are set
4. Test with a small dataset first

## Related Files

- `src/database/seeders/multiple-subscription-cleanup-seeder.service.ts` - Main seeder service
- `src/database/seeders/seeder.module.ts` - Module configuration
- `scripts/run-multiple-subscription-cleanup.js` - Standalone execution script
