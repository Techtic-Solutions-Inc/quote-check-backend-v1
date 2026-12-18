# Subscription Seeder

This document describes the subscription seeder functionality that creates free plan subscriptions for existing users based on their roles.

## Overview

The subscription seeder automatically creates free plan subscriptions for all existing users (customers and vendors) who don't already have a subscription. This ensures that all users have access to the free plan features.

## Features

- **Automatic Role Detection**: Determines subscription type based on user role (customer vs vendor)
- **Duplicate Prevention**: Skips users who already have subscriptions
- **Plan Integration**: Uses existing free plans from the database
- **Comprehensive Logging**: Provides detailed feedback on seeding progress
- **Error Handling**: Robust error handling with detailed error messages

## Files

### Core Files

- `src/database/seeders/subscription-seeder.service.ts` - Main seeder service
- `src/database/seeders/subscription-seeder.ts` - Standalone seeder script
- `scripts/seed-subscriptions.sh` - Shell script to run seeder

### Updated Files

- `src/database/seeders/seeder.module.ts` - Added subscription seeder to module
- `src/database/seeders/seeder.ts` - Added subscription seeding to main seeder

## How It Works

### 1. User Detection

The seeder finds all active users (excluding deleted users) with roles:

- `USER` (customers)
- `VENDOR` (vendors)

### 2. Plan Matching

For each user, it matches the appropriate free plan:

- **Customers**: Uses plan with `type: "customer"`
- **Vendors**: Uses plan with `type: "vendor"`

### 3. Subscription Creation

Creates a temporary subscription with:

- Unique subscription ID
- 1-month trial period
- Active status
- Appropriate plan details
- User association

### 4. Duplicate Prevention

Checks if user already has a subscription and skips if found.

## Usage

### Run All Seeders (Including Subscriptions)

```bash
npm run seed
# or
yarn seed
```

### Run Only Subscription Seeder

```bash
# Using the shell script
./scripts/seed-subscriptions.sh

# Or directly with ts-node
npx ts-node src/database/seeders/subscription-seeder.ts
```

### Run Main Seeder (All Seeders)

```bash
npx ts-node src/database/seeders/seeder.ts
```

## Prerequisites

1. **Plans Must Exist**: Run the plan seeder first to ensure free plans are available
2. **Users Must Exist**: Users should be registered in the system
3. **Database Connection**: Ensure MongoDB connection is configured

## Seeding Order

The recommended seeding order is:

1. **Roles** - Create role definitions
2. **Plans** - Create free plan templates
3. **Admin** - Create admin user
4. **Subscriptions** - Create subscriptions for existing users

## Output Example

```
🌱 Starting subscription seeding...
📋 Found 2 plans in database
👥 Found 15 active users (customers and vendors)
⏭️  Skipping user john@example.com - already has subscription
✅ Created subscription for jane@example.com (USER) with Customer Free Plan
✅ Created subscription for bob@example.com (VENDOR) with Vendor Free Plan
🎉 Subscription seeding completed!
📊 Summary:
   - Subscriptions created: 13
   - Subscriptions skipped: 2
   - Total users processed: 15
```

## Error Handling

The seeder handles various error scenarios:

- **No Plans Found**: Warns and exits gracefully
- **Database Errors**: Logs detailed error information
- **Invalid Data**: Skips problematic records and continues
- **Connection Issues**: Provides clear error messages

## Configuration

The seeder uses the following configuration:

- **Trial Period**: 1 month from creation date
- **Status**: Active
- **Collection Method**: Charge automatically
- **Currency**: From plan configuration
- **Price**: From plan configuration

## Maintenance

### Clear All Subscriptions

```typescript
// In the seeder service
await subscriptionSeeder.clear();
```

### Update Existing Subscriptions

The seeder only creates new subscriptions. To update existing ones, modify the subscription records directly or create a separate update script.

## Integration with Registration

This seeder complements the automatic subscription creation during user registration:

- **New Users**: Get subscriptions automatically during registration
- **Existing Users**: Get subscriptions via this seeder
- **Consistency**: Ensures all users have appropriate subscriptions

## Troubleshooting

### Common Issues

1. **"No plans found"**
   - Solution: Run the plan seeder first

2. **"Database connection failed"**
   - Solution: Check MongoDB connection and .env configuration

3. **"User already has subscription"**
   - This is normal behavior - the seeder skips users with existing subscriptions

### Debug Mode

For detailed debugging, check the console output which includes:

- Number of plans found
- Number of users processed
- Individual user processing status
- Summary statistics

## Future Enhancements

Potential improvements:

- **Batch Processing**: Process users in batches for better performance
- **Progress Tracking**: Add progress bars for large datasets
- **Custom Plans**: Support for custom plan assignments
- **Migration Support**: Handle subscription migrations between plans
