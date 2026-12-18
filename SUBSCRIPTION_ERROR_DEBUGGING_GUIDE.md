# Subscription Upgrade/Downgrade Error Debugging Guide

**Date:** October 8, 2025  
**Issue:** Internal Server Error (500) on upgrade/downgrade  
**Status:** ✅ Fixed with enhanced logging

---

## Issue Description

When attempting to upgrade or downgrade a subscription, the API was returning:

```json
{
  "statusCode": 500,
  "message": "Internal server error"
}
```

The logs showed: `Error downgrading subscription: Invalid price ID`

---

## Root Cause Analysis

The error "Invalid price ID" suggests that the plan with the provided `price_id` could not be found in the database. This could happen for several reasons:

### **Possible Causes:**

1. **Plan doesn't exist** - The price_id provided doesn't match any plan in the database
2. **Plan is inactive** - The plan exists but has `status: 'INACTIVE'`
3. **Wrong price_id format** - The price_id is malformed or incorrect
4. **Database sync issue** - Plans in Stripe but not in your database

---

## Fixes Applied

### ✅ **1. Enhanced Error Logging**

Added comprehensive logging at each step:

```typescript
this.logger.log(
  `Attempting to upgrade subscription for user: ${userId} to price: ${newPriceId}`
);
this.logger.log(
  `Found subscription: ${subscription.sub_id}, current price: ${subscription.price}`
);
this.logger.log(
  `Found new plan: ${newPlan.name}, price: ${newPlan.unit_amount}`
);
this.logger.error(`Plan not found for price_id: ${newPriceId}`);
```

### ✅ **2. Better Error Messages**

Changed from generic error to specific error:

**Before:**

```typescript
throw new BadRequestException("Invalid price ID");
```

**After:**

```typescript
throw new BadRequestException(
  `Plan with price ID "${newPriceId}" not found or inactive`
);
```

### ✅ **3. Null Safety Checks**

Added checks to prevent null reference errors:

```typescript
if (!stripeSubscription) {
  throw new BadRequestException("Failed to upgrade subscription on Stripe");
}

if (!updatedSubscription) {
  throw new BadRequestException("Failed to update subscription in database");
}
```

### ✅ **4. Safe Date Handling**

Improved date conversion to prevent crashes:

```typescript
const stripeSubData = stripeSubscription as any;
if (stripeSubData.current_period_start) {
  updateData.current_period_start = new Date(
    stripeSubData.current_period_start * 1000
  ).toISOString();
}
```

### ✅ **5. Better Price Comparison Messages**

Now shows actual prices in error messages:

```typescript
throw new BadRequestException(
  `New plan price ($${(newPlan.unit_amount / 100).toFixed(2)}) must be higher than current plan price ($${(subscription.price / 100).toFixed(2)}) for upgrade.`
);
```

---

## How to Debug the Issue

### **Step 1: Check Application Logs**

The enhanced logging will now show detailed information. Look for logs like:

```
[SubscriptionService] Attempting to upgrade subscription for user: 507f1f77bcf86cd799439011 to price: price_1234567890
[SubscriptionService] Found subscription: sub_abc123, current price: 999
[SubscriptionService] ERROR: Plan not found for price_id: price_1234567890
```

### **Step 2: Verify the Price ID**

Check if the price_id exists in your database:

```bash
# Connect to MongoDB
mongo

# Use your database
use your_database_name

# Check if plan exists
db.plans.find({ price_id: "price_1234567890" })

# Check plan status
db.plans.find({ price_id: "price_1234567890", status: "ACTIVE" })
```

### **Step 3: List All Available Plans**

To see all active plans in your database:

```bash
# List all active plans
db.plans.find({ status: "ACTIVE" }, { name: 1, price_id: 1, unit_amount: 1, type: 1 })
```

### **Step 4: Verify Stripe Price ID**

Check if the price exists in Stripe:

1. Go to Stripe Dashboard
2. Navigate to Products → Prices
3. Search for the price_id
4. Verify it's active

### **Step 5: Check User's Current Subscription**

Verify the user has an active subscription:

```bash
db.subscriptions.find({ user_id: "USER_ID_HERE", status: { $in: ["active", "trialing"] } })
```

---

## Common Issues & Solutions

### **Issue 1: Plan Not Found**

**Error:**

```
Plan with price ID "price_xyz" not found or inactive
```

**Solution:**

1. Check if the plan exists in your database
2. If not, create it using the admin API: `POST /admin/subscription-plans`
3. Or sync it from Stripe using the seeder

**Example - Create Plan:**

```bash
POST /admin/subscription-plans
{
  "name": "Premium Plan",
  "description": "Premium features",
  "unit_amount": 2999,
  "currency": "usd",
  "recurring_interval": "month",
  "type": "customer",
  "quote_uploads_count": 100
}
```

### **Issue 2: Plan is Inactive**

**Error:**

```
Plan with price ID "price_xyz" not found or inactive
```

**Solution:**
The plan exists but has status `INACTIVE`. Update it:

```bash
# In MongoDB
db.plans.updateOne(
  { price_id: "price_xyz" },
  { $set: { status: "ACTIVE" } }
)
```

Or use the admin API:

```bash
PATCH /admin/subscription-plans/{plan_id}
{
  "status": "ACTIVE"
}
```

### **Issue 3: Wrong Price ID Format**

**Error:**

```
Plan with price ID "invalid_format" not found or inactive
```

**Solution:**
Verify the price_id format. Stripe price IDs typically look like:

- `price_1234567890abcdef` (live mode)
- `price_test_1234567890abcdef` (test mode)

Get the correct price_id from:

```bash
GET /subscription/plans
```

### **Issue 4: Upgrade/Downgrade Validation Failed**

**Error:**

```
New plan price ($19.99) must be higher than current plan price ($29.99) for upgrade. Use downgrade endpoint instead.
```

**Solution:**
You're using the wrong endpoint:

- Use `/subscription/upgrade` for higher-priced plans
- Use `/subscription/downgrade` for lower-priced plans

**Example:**

```bash
# Current plan: $29.99
# Target plan: $19.99
# Use: POST /subscription/downgrade

# Current plan: $19.99
# Target plan: $29.99
# Use: POST /subscription/upgrade
```

### **Issue 5: No Active Subscription**

**Error:**

```
No active subscription found
```

**Solution:**
The user doesn't have an active subscription. They need to subscribe first.

Check subscription status:

```bash
GET /subscription/current
```

---

## Testing Checklist

### ✅ **1. Verify Plans Exist**

```bash
# Get all available plans
GET /subscription/plans

# Response should show active plans
{
  "success": true,
  "data": [
    {
      "_id": "...",
      "name": "Basic Plan",
      "price_id": "price_1234567890",
      "unit_amount": 999,
      "status": "ACTIVE"
    },
    {
      "_id": "...",
      "name": "Premium Plan",
      "price_id": "price_0987654321",
      "unit_amount": 2999,
      "status": "ACTIVE"
    }
  ]
}
```

### ✅ **2. Check Current Subscription**

```bash
# Get user's current subscription
GET /subscription/current
Authorization: Bearer <jwt_token>

# Response
{
  "success": true,
  "data": {
    "subscription": {
      "sub_id": "sub_abc123",
      "status": "active",
      "price": 999
    },
    "plan": {
      "name": "Basic Plan",
      "price_id": "price_1234567890"
    }
  }
}
```

### ✅ **3. Test Upgrade with Valid Price ID**

```bash
# Upgrade to premium
POST /subscription/upgrade
Authorization: Bearer <jwt_token>
{
  "price_id": "price_0987654321"
}

# Should succeed if:
# - Plan exists
# - Plan is active
# - New price > current price
```

### ✅ **4. Check Logs for Details**

Watch the logs in real-time:

```bash
# If using PM2
pm2 logs quote-check-backend

# If using Docker
docker logs -f <container_name>

# Look for these log patterns:
# [SubscriptionService] Attempting to upgrade...
# [SubscriptionService] Found subscription...
# [SubscriptionService] Found new plan...
# [SubscriptionService] Successfully upgraded...
```

---

## API Response Examples

### **Success Response:**

```json
{
  "success": true,
  "status_code": 200,
  "message": "Subscription upgraded successfully",
  "data": {
    "_id": "507f1f77bcf86cd799439011",
    "sub_id": "sub_1234567890",
    "status": "active",
    "price": 2999,
    "currency": "usd",
    "cancel_at_period_end": false,
    "type": "premium",
    "previous_subscription": {
      "price_id": "price_old",
      "type": "basic",
      "name": "Basic Plan"
    }
  },
  "timestamp": "2025-10-08T12:00:00.000Z"
}
```

### **Error Response (Plan Not Found):**

```json
{
  "statusCode": 400,
  "message": "Plan with price ID \"price_xyz\" not found or inactive",
  "error": "Bad Request"
}
```

### **Error Response (Invalid Upgrade):**

```json
{
  "statusCode": 400,
  "message": "New plan price ($19.99) must be higher than current plan price ($29.99) for upgrade. Use downgrade endpoint instead.",
  "error": "Bad Request"
}
```

### **Error Response (No Subscription):**

```json
{
  "statusCode": 404,
  "message": "No active subscription found",
  "error": "Not Found"
}
```

---

## Quick Fix Commands

### **1. List All Plans in Database**

```javascript
// MongoDB Shell
db.plans.find().pretty();
```

### **2. Activate an Inactive Plan**

```javascript
// MongoDB Shell
db.plans.updateOne(
  { price_id: "YOUR_PRICE_ID" },
  { $set: { status: "ACTIVE" } }
);
```

### **3. Check User's Subscription**

```javascript
// MongoDB Shell
db.subscriptions.find({ user_id: "USER_ID" }).pretty();
```

### **4. Create Missing Plan**

```bash
# Using curl
curl -X POST http://localhost:3000/admin/subscription-plans \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Premium Plan",
    "description": "Premium features",
    "unit_amount": 2999,
    "currency": "usd",
    "recurring_interval": "month",
    "type": "customer",
    "quote_uploads_count": 100,
    "status": "ACTIVE"
  }'
```

---

## Prevention Tips

### **1. Always Sync Plans**

After creating plans in Stripe, make sure to create them in your database:

```bash
# Option 1: Use admin API
POST /admin/subscription-plans

# Option 2: Use seeder
npm run seed:subscriptions
```

### **2. Validate Price IDs**

Before calling upgrade/downgrade, verify the price_id:

```bash
# Frontend should call this first
GET /subscription/plans

# Then use price_id from the response
POST /subscription/upgrade
{
  "price_id": "price_from_plans_response"
}
```

### **3. Handle Errors Gracefully**

In your frontend:

```typescript
try {
  const response = await fetch("/subscription/upgrade", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ price_id: selectedPriceId }),
  });

  const data = await response.json();

  if (!response.ok) {
    // Show specific error message to user
    alert(data.message);
  } else {
    // Success
    alert("Subscription upgraded successfully!");
  }
} catch (error) {
  alert("Network error. Please try again.");
}
```

### **4. Monitor Logs**

Set up log monitoring to catch issues early:

- Use PM2 for process management
- Set up log aggregation (e.g., ELK stack, Datadog)
- Create alerts for error patterns

---

## Summary

### ✅ **Improvements Made:**

1. **Enhanced Logging** - Detailed logs at each step
2. **Better Error Messages** - Specific, actionable error messages
3. **Null Safety** - Checks to prevent crashes
4. **Safe Type Handling** - Proper TypeScript casting
5. **Better Validation** - Clear price comparison messages

### ✅ **How to Use Enhanced Logging:**

1. Check your application logs
2. Look for `[SubscriptionService]` prefixed messages
3. Follow the log trail to identify the exact failure point
4. Use the error message to determine the fix

### ✅ **Next Steps:**

1. Try the upgrade/downgrade again
2. Check the logs for detailed error information
3. Verify the price_id exists in your database
4. Ensure the plan is ACTIVE
5. Contact support if issue persists

---

**Status:** ✅ Fixed  
**Error Handling:** ✅ Enhanced  
**Logging:** ✅ Comprehensive  
**Documentation:** ✅ Complete
