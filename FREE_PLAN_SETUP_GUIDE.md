# Free Plan Setup Guide

Complete guide for setting up free subscription plans for customers and vendors using Stripe.

## Overview

This guide covers the complete process of creating free subscription plans in Stripe and syncing them with your database. The system supports two types of free plans:

1. **Customer Free Plan** - For regular users
2. **Vendor Free Plan** - For vendors/suppliers

## Quick Start

```bash
# 1. Ensure environment variables are set
# Check .env file for STRIPE_SECRET_KEY and MONGODB_URI

# 2. Run the free plan seeder
npm run seed:free-plans

# 3. Verify plans in Stripe dashboard and database
```

## Detailed Setup

### Step 1: Environment Configuration

Ensure your `.env` file contains:

```env
# Stripe Configuration
STRIPE_SECRET_KEY=sk_test_... # or sk_live_...

# Database Configuration
MONGODB_URI=mongodb://localhost:27017/your-database

# Other required variables...
```

### Step 2: Run Free Plan Seeder

Choose one of the following methods:

#### Method A: NPM Script (Recommended)

```bash
npm run seed:free-plans
```

#### Method B: Shell Script

```bash
./scripts/seed-free-plans.sh
```

#### Method C: Direct Execution

```bash
ts-node -r tsconfig-paths/register src/database/seeders/free-plan-stripe-seeder.ts
```

### Step 3: Verify Plans Created

#### In Stripe Dashboard

1. Go to Stripe Dashboard → Products
2. Look for "Customer Free Plan" and "Vendor Free Plan"
3. Verify prices are set to $0.00

#### In Database

```javascript
// MongoDB query
db.plans.find({ type: "free" })

// Expected output:
{
  name: "Customer Free Plan",
  product_id: "prod_xxxxx",
  price_id: "price_xxxxx",
  type: "free",
  unit_amount: 0,
  quote_uploads_count: 5
}
{
  name: "Vendor Free Plan",
  product_id: "prod_yyyyy",
  price_id: "price_yyyyy",
  type: "free",
  unit_amount: 0,
  quote_uploads_count: 10,
  vendor_quote_submissions_count: 20
}
```

## Plan Specifications

### Customer Free Plan

| Feature               | Value              |
| --------------------- | ------------------ |
| **Name**              | Customer Free Plan |
| **Price**             | $0.00/month        |
| **Quote Uploads**     | 5 per month        |
| **Quote Submissions** | N/A                |
| **Type**              | free               |
| **Currency**          | USD                |
| **Billing Cycle**     | Monthly            |

### Vendor Free Plan

| Feature               | Value            |
| --------------------- | ---------------- |
| **Name**              | Vendor Free Plan |
| **Price**             | $0.00/month      |
| **Quote Uploads**     | 10 per month     |
| **Quote Submissions** | 20 per month     |
| **Type**              | free             |
| **Currency**          | USD              |
| **Billing Cycle**     | Monthly          |

## How It Works

### 1. Check for Existing Plans

The seeder first checks:

- Database for existing plan records
- Stripe for existing products (by ID and name)
- Stripe for existing prices

### 2. Create Missing Resources

If resources don't exist:

- Creates product in Stripe
- Creates price (set to $0) in Stripe
- Stores IDs in database

### 3. Update Database

Upserts plan records with:

- Actual Stripe product ID
- Actual Stripe price ID
- Plan metadata and limits

### 4. Skip Duplicates

If plans already exist:

- Logs that plans exist
- Returns without creating duplicates
- Safe to run multiple times

## Architecture

```
┌─────────────────────────────────────────┐
│  free-plan-stripe-seeder.service.ts     │
│  ┌────────────────────────────────────┐ │
│  │ 1. Check Database for Plans        │ │
│  └────────────────────────────────────┘ │
│                ↓                         │
│  ┌────────────────────────────────────┐ │
│  │ 2. Check Stripe for Products       │ │
│  └────────────────────────────────────┘ │
│                ↓                         │
│  ┌────────────────────────────────────┐ │
│  │ 3. Create if Missing               │ │
│  │    - Product in Stripe              │ │
│  │    - Price in Stripe ($0)          │ │
│  └────────────────────────────────────┘ │
│                ↓                         │
│  ┌────────────────────────────────────┐ │
│  │ 4. Upsert Database Records         │ │
│  └────────────────────────────────────┘ │
└─────────────────────────────────────────┘
```

## Integration with Subscription Flow

After setting up free plans, they can be used in:

### 1. User Registration

```typescript
// During registration, assign free plan to new users
const free_plan = await this.planModel.findOne({
  type: "free",
  name: userRole === "VENDOR" ? "Vendor Free Plan" : "Customer Free Plan",
});
```

### 2. Subscription Creation

```typescript
// Create subscription with free plan
const subscription = await this.stripeService.createSubscription({
  customer_id: stripe_customer.id,
  price_id: free_plan.price_id,
});
```

### 3. Plan Upgrades

```typescript
// Upgrade from free to paid plan
await this.stripeService.updateSubscription(subscription_id, {
  price_id: premium_plan.price_id,
});
```

## Seeding Order Recommendation

For a fresh setup, run seeders in this order:

```bash
# 1. Create roles
npm run seed  # Or individual role seeder

# 2. Create free plans in Stripe
npm run seed:free-plans

# 3. Create users (if needed)
# Users will auto-get free plans during registration

# 4. Create subscriptions for existing users (if any)
# This is handled by subscription-seeder
```

## Customization

### Modify Plan Limits

Edit `src/database/seeders/free-plan-stripe-seeder.service.ts`:

```typescript
const freePlanConfigs = [
  {
    name: "Customer Free Plan",
    // ... other config
    quote_uploads_count: 10, // Change from 5 to 10
  },
  // ... vendor config
];
```

### Add New Plan Types

Add to the `freePlanConfigs` array:

```typescript
{
  name: "Premium Customer Plan",
  description: "Premium plan for customers",
  product_id_prefix: "plan_premium_customer",
  price_id_prefix: "price_premium_customer",
  type: "customer",
  quote_uploads_count: 50,
  vendor_quote_submissions_count: 0,
}
```

## Error Handling

### Common Errors

#### 1. "STRIPE_SECRET_KEY not found"

**Solution**: Add Stripe key to `.env`:

```env
STRIPE_SECRET_KEY=sk_test_your_key_here
```

#### 2. "MongoDB connection error"

**Solution**: Check database connection:

```bash
# Test MongoDB connection
mongosh $MONGODB_URI
```

#### 3. "Product already exists but not found"

**Solution**: Check product name in Stripe matches exactly:

- "Customer Free Plan" (case-sensitive)
- "Vendor Free Plan" (case-sensitive)

### Debug Mode

For debugging, check logs:

```typescript
// Logs show:
✓ Product already exists in Stripe: prod_xxxxx
✓ Price already exists in Stripe: price_xxxxx
✓ Updated database with plan: Customer Free Plan
```

## Testing

### Test in Stripe Test Mode

1. Use test API key: `sk_test_...`
2. Verify products in test mode dashboard
3. Test subscription creation

### Test Database Records

```javascript
// Check plans exist
db.plans.find({ type: "free" }).count();
// Should return 2

// Check plan details
db.plans.findOne({ name: "Customer Free Plan" });
```

### Test Subscription Creation

```bash
# After seeding, test creating a subscription
curl -X POST http://localhost:5000/api/subscription/purchase \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{ "price_id": "price_xxxxx" }'
```

## Production Deployment

### Pre-deployment Checklist

- [ ] Environment variables configured
- [ ] Stripe account in production mode
- [ ] Database backup created
- [ ] Plans tested in test mode

### Deployment Steps

1. **Switch to Production Keys**

```env
STRIPE_SECRET_KEY=sk_live_...
```

2. **Run Seeder in Production**

```bash
npm run seed:free-plans
```

3. **Verify Production Plans**

- Check Stripe production dashboard
- Verify database records
- Test subscription creation

4. **Monitor Logs**

```bash
# Check application logs for errors
pm2 logs
# or
tail -f logs/app.log
```

## Maintenance

### Update Plan Limits

To update existing plan limits:

1. Update the seeder configuration
2. Update Stripe product metadata manually
3. Update database records:

```javascript
db.plans.updateOne(
  { name: "Customer Free Plan" },
  { $set: { quote_uploads_count: 10 } }
);
```

### Archive Old Plans

To archive plans no longer needed:

```typescript
// Use Stripe service
await stripeService.archiveProduct(product_id);
await stripeService.archivePrice(price_id);

// Update database
db.plans.updateOne(
  { product_id: product_id },
  { $set: { status: "inactive" } }
);
```

## Troubleshooting

### Plans Not Showing in Database

1. Check MongoDB connection
2. Verify seeder completed without errors
3. Check database name in connection string

### Stripe Products Not Created

1. Verify API key has write permissions
2. Check Stripe account status
3. Review Stripe API logs in dashboard

### Duplicate Plans Created

This shouldn't happen as seeder is idempotent, but if it does:

1. Delete duplicate products in Stripe
2. Update database to reference correct IDs
3. Run seeder again to verify

## Related Documentation

- [FREE_PLAN_SEEDER_README.md](./FREE_PLAN_SEEDER_README.md) - Detailed seeder documentation
- [SUBSCRIPTION_SEEDER_README.md](./SUBSCRIPTION_SEEDER_README.md) - Subscription creation
- [SUBSCRIPTION_PURCHASE_FLOW_README.md](./SUBSCRIPTION_PURCHASE_FLOW_README.md) - Purchase flow
- [STRIPE_CUSTOMER_PORTAL.md](./STRIPE_CUSTOMER_PORTAL.md) - Customer portal setup

## Support

For issues or questions:

1. Check error logs
2. Review Stripe dashboard
3. Verify database records
4. Check environment configuration
