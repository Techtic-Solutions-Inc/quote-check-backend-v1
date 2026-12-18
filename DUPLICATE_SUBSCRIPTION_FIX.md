# Duplicate Subscription Fix

## Problem

Multiple webhook events (`checkout.session.completed` and `customer.subscription.created`) were firing simultaneously, causing duplicate subscription entries in the database.

## Solution Implemented

### 1. Database Level Protection

- **Unique index on `sub_id`**: Prevents duplicate subscriptions at database level
- **Compound indexes**: For efficient queries on `user_id + status` and `user_id + price_id`

### 2. Application Level Protection

- **Enhanced duplicate check**: Checks for existing subscriptions by `sub_id` OR by `user_id + price_id + active status`
- **Duplicate key error handling**: Gracefully handles E11000 errors when duplicates are attempted

### 3. Setup Required

#### Create Database Indexes

Run these commands in MongoDB shell or MongoDB Compass:

```javascript
// Connect to your database
use quote-check

// Create unique index on sub_id
db.subscriptions.createIndex({ "sub_id": 1 }, { unique: true })

// Create compound indexes for efficient queries
db.subscriptions.createIndex({ "user_id": 1, "status": 1 })
db.subscriptions.createIndex({ "user_id": 1, "price_id": 1 })
```

#### Clean Up Existing Duplicates (if any)

```javascript
// Find duplicate subscriptions
db.subscriptions.aggregate([
  {
    $group: {
      _id: "$sub_id",
      count: { $sum: 1 },
      ids: { $push: "$_id" },
    },
  },
  {
    $match: { count: { $gt: 1 } },
  },
]);

// For each duplicate found, keep the first one and delete the rest
// Replace DUPLICATE_SUB_ID with actual sub_id from above query
db.subscriptions.find({ sub_id: "DUPLICATE_SUB_ID" }).sort({ created_at: 1 });

// Delete duplicates (keep the oldest one)
// Replace IDS_TO_DELETE with actual _id values
db.subscriptions.deleteMany({
  _id: { $in: [ObjectId("ID1"), ObjectId("ID2")] },
});
```

## Changes Made

### Files Modified:

1. **`src/database/schemas/subscription.schema.ts`**
   - Added unique index on `sub_id`
   - Added compound indexes for queries

2. **`src/modules/subscription/subscription.service.ts`**
   - Enhanced duplicate check logic
   - Added duplicate key error handling
   - Better logging for duplicate detection

## Testing

After deploying these changes:

1. Restart your application
2. Test a new subscription purchase
3. Verify only one subscription is created
4. Check logs for duplicate detection messages

## Monitoring

Watch for these log messages:

- ✅ `Existing subscription found: YES` - Duplicate prevented
- ✅ `Duplicate subscription detected for sub_id: xxx. Skipping creation.` - Database-level duplicate prevented
- ✅ `Using existing subscription xxx for user yyy` - Existing subscription reused
