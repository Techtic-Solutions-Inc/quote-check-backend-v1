# Subscription Seeder with Stripe Integration

## Summary

Updated the subscription seeder to create **real Stripe subscriptions** for customers and vendors using the free plans created by the free plan seeder.

## What Changed

### Before (Old Implementation)

```typescript
// Created temporary/fake subscriptions
sub_id: `temp_${planType}_${user._id}_${Date.now()}`,
customer_id: `temp_customer_${user._id}_${Date.now()}`,
// No actual Stripe integration
```

### After (New Implementation)

```typescript
// Creates real Stripe customers and subscriptions
const stripeCustomer = await stripeService.createCustomer({...});
const stripeSubscription = await stripeService.createSubscription({...});
// Saves actual Stripe IDs
sub_id: stripeSubscription.id,
customer_id: stripeCustomer.id,
```

---

## Key Improvements

### 1. ✅ Real Stripe Integration

**Now Creates:**

- Real Stripe customers for each user
- Real Stripe subscriptions with actual IDs
- Proper subscription tracking in Stripe dashboard

### 2. ✅ Proper Plan Assignment

**Before:**

```typescript
// Wrong: searched for type "free" (doesn't exist)
const freePlan = freePlans.find((plan) => plan.type === "free");
```

**After:**

```typescript
// Correct: searches by unit_amount: 0 and type: "customer"/"vendor"
const freePlan = freePlans.find(
  (plan) => plan.type === userType && plan.unit_amount === 0
);
```

### 3. ✅ Customer Role Mapping

```typescript
// Maps user roles correctly
const userType = user.role === RoleEnum.USER ? "customer" : "vendor";
```

- **USER role** → Gets "customer" free plan
- **VENDOR role** → Gets "vendor" free plan

### 4. ✅ Stripe Customer Management

```typescript
// Checks if customer exists first
let stripeCustomer = await stripeService.findCustomerByEmail(user.email);

if (!stripeCustomer) {
  // Creates new customer
  stripeCustomer = await stripeService.createCustomer({
    email: user.email,
    name: user.email,
    metadata: { user_id, role },
  });
}
```

### 5. ✅ Better Error Handling

```typescript
try {
  // Create Stripe subscription...
} catch (error) {
  console.error(
    `❌ Error creating subscription for ${user.email}:`,
    error.message
  );
  subscriptionsSkipped++;
  // Continues with next user instead of failing completely
}
```

---

## How It Works

### Step-by-Step Process

1. **Load Free Plans**

   ```typescript
   // Finds all plans with unit_amount: 0
   const freePlans = await this.planModel.find({ unit_amount: 0 }).exec();
   ```

2. **Get Active Users**

   ```typescript
   // Gets all customers and vendors (excluding deleted)
   const activeUsers = await this.userModel
     .find({
       status: { $ne: UserStatusEnum.DELETED },
       role: { $in: [RoleEnum.USER, RoleEnum.VENDOR] },
     })
     .exec();
   ```

3. **For Each User:**
   - Check if subscription already exists (skip if yes)
   - Determine user type (customer or vendor)
   - Find matching free plan
   - Create/find Stripe customer
   - Create Stripe subscription
   - Save to database with real Stripe IDs

---

## Output Example

```
🌱 Starting subscription seeding...
📋 Found 2 free plan(s) in database
   - Free Plan (customer): Product prod_xxxxx, Price price_xxxxx
   - Free Plan (vendor): Product prod_yyyyy, Price price_yyyyy
👥 Found 5 active users (customers and vendors)
⏭️  Skipping user admin@example.com - already has subscription
   Creating Stripe customer for john@example.com...
   Creating Stripe subscription for john@example.com with Free Plan...
✅ Created subscription for john@example.com (USER) with Free Plan
   Stripe Subscription ID: sub_xxxxx
   Stripe Customer ID: cus_xxxxx
   Creating Stripe customer for vendor@example.com...
   Creating Stripe subscription for vendor@example.com with Free Plan...
✅ Created subscription for vendor@example.com (VENDOR) with Free Plan
   Stripe Subscription ID: sub_yyyyy
   Stripe Customer ID: cus_yyyyy
🎉 Subscription seeding completed!
📊 Summary:
   - Subscriptions created: 4
   - Subscriptions skipped: 1
   - Total users processed: 5
```

---

## Database Structure

### Subscription Document

```typescript
{
  sub_id: "sub_1ABC...",              // Real Stripe subscription ID
  customer_id: "cus_ABC...",          // Real Stripe customer ID
  price_id: "price_1SFtQnHPUG...",   // From free plan
  status: "active",
  type: "customer",                   // or "vendor"
  price: 0,                           // Free plan
  user_id: ObjectId("..."),
  current_period_start: "2025-10-08...",
  current_period_end: "2025-11-08...",
  // ... other fields
}
```

---

## Verification

### Check in Stripe Dashboard

1. Go to **Customers** section
   - Should see customers created with user emails

2. Go to **Subscriptions** section
   - Should see active subscriptions
   - Each should be linked to free plan ($0.00)

### Check in Database

```bash
# View all subscriptions
mongosh --eval "db.subscriptions.find().pretty()"

# Count subscriptions
mongosh --eval "db.subscriptions.count()"

# Check subscription details
mongosh --eval "db.subscriptions.findOne({ type: 'customer' })"
```

---

## Integration with System

### Registration Flow

When new users register, they automatically get assigned free plans:

```typescript
// During user registration
1. Create user account
2. Create Stripe customer
3. Create Stripe subscription with free plan
4. Save subscription to database
```

### Subscription Upgrade

Users can upgrade from free to paid plans:

```typescript
// When user upgrades
await stripeService.updateSubscription(subscriptionId, {
  price_id: premium_plan.price_id,
});
```

---

## Prerequisites

Before running the subscription seeder:

1. ✅ Free plans must exist in database (run free plan seeder first)
2. ✅ Free plans must exist in Stripe
3. ✅ Stripe API key must be configured
4. ✅ Users must exist in database

---

## Running the Seeder

### As Part of Main Seeder

```bash
npm run seed
```

The seeding order is:

1. Roles
2. Free Plans (Stripe + DB)
3. Admin
4. **Subscriptions** ← Creates Stripe subscriptions
5. CMS/FAQ/Config

### Standalone (if needed)

```bash
# Not currently configured as standalone
# But included in main seed command
```

---

## Error Handling

### Common Scenarios

#### User Already Has Subscription

```
⏭️  Skipping user john@example.com - already has subscription
```

✅ Safe - skips without error

#### No Free Plan Found

```
⚠️  No free plan found for customer. Skipping user jane@example.com
```

✅ Safe - continues with next user

#### Stripe API Error

```
❌ Error creating subscription for bob@example.com: API connection failed
```

✅ Safe - logs error and continues

---

## Benefits

### 1. Real Stripe Data

- ✅ Subscriptions visible in Stripe dashboard
- ✅ Can manage from Stripe portal
- ✅ Webhooks work properly

### 2. Production Ready

- ✅ Uses actual Stripe APIs
- ✅ Proper error handling
- ✅ Idempotent (safe to re-run)

### 3. Correct Plan Assignment

- ✅ Customers get customer free plan
- ✅ Vendors get vendor free plan
- ✅ Based on actual plan data from database

### 4. No Manual Cleanup

- ✅ No temporary IDs to clean up
- ✅ All IDs are real Stripe IDs
- ✅ Data matches Stripe exactly

---

## Related Files

- **Seeder**: `src/database/seeders/subscription-seeder.service.ts`
- **Free Plan Seeder**: `src/database/seeders/free-plan-stripe-seeder.service.ts`
- **Stripe Service**: `src/common/services/stripe.service.ts`
- **Subscription Schema**: `src/database/schemas/subscription.schema.ts`

---

## Summary

✅ **Before**: Created fake/temporary subscriptions  
✅ **After**: Creates real Stripe subscriptions for all users with proper free plan assignment

**Status**: Production-ready! 🚀
