# Free Plan Stripe Seeder

This seeder creates free subscription plans for customers and vendors in both Stripe and the database.

## Features

- ✅ Creates free plans in Stripe for customers and vendors
- ✅ Checks if products and prices already exist in Stripe before creating
- ✅ Updates database with actual Stripe product and price IDs
- ✅ Idempotent - safe to run multiple times without creating duplicates

## Plans Created

### Customer Free Plan

- **Name**: Customer Free Plan
- **Price**: $0/month
- **Quote Uploads**: 5 per month
- **Type**: free

### Vendor Free Plan

- **Name**: Vendor Free Plan
- **Price**: $0/month
- **Quote Uploads**: 10 per month
- **Quote Submissions**: 20 per month
- **Type**: free

## Usage

### Method 1: Using NPM Script (Recommended)

```bash
npm run seed:free-plans
```

### Method 2: Using Shell Script

```bash
./scripts/seed-free-plans.sh
```

### Method 3: Direct TypeScript Execution

```bash
ts-node -r tsconfig-paths/register src/database/seeders/free-plan-stripe-seeder.ts
```

## Prerequisites

1. **Environment Variables**: Ensure `STRIPE_SECRET_KEY` is set in your `.env` file
2. **Database Connection**: Valid `MONGODB_URI` in `.env` file
3. **Dependencies**: Run `npm install` to ensure all dependencies are installed

## How It Works

1. **Check Database**: Looks for existing free plans in the database
2. **Check Stripe**: If database records exist, verifies products/prices in Stripe
3. **Search Stripe**: Searches for products by name if not found via ID
4. **Create If Missing**: Creates products and prices in Stripe if they don't exist
5. **Update Database**: Upserts plan records with actual Stripe IDs

## Output Example

```
🚀 Starting Free Plan Stripe Seeder...
-------------------------------------------
🌱 Starting free plan Stripe seeding...
✓ Created new product in Stripe: prod_xxxxx (Customer Free Plan)
✓ Created new price in Stripe: price_xxxxx (Customer Free Plan)
✓ Updated database with plan: Customer Free Plan (Product: prod_xxxxx, Price: price_xxxxx)
✓ Created new product in Stripe: prod_yyyyy (Vendor Free Plan)
✓ Created new price in Stripe: price_yyyyy (Vendor Free Plan)
✓ Updated database with plan: Vendor Free Plan (Product: prod_yyyyy, Price: price_yyyyy)
✅ Free plan Stripe seeding completed successfully!
-------------------------------------------
🎉 Free Plan Stripe Seeder complete
```

## Idempotency

The seeder is designed to be idempotent, meaning you can run it multiple times safely:

- If products already exist in Stripe (found by ID or name), they won't be duplicated
- If prices already exist for a product, new ones won't be created
- Database records are upserted (update if exists, insert if not)

## Error Handling

The seeder includes comprehensive error handling:

- Validates Stripe API key exists
- Checks for existing products/prices before creating
- Logs detailed information about each step
- Exits with error code 1 if something fails

## Troubleshooting

### "STRIPE_SECRET_KEY not found"

- Ensure your `.env` file contains `STRIPE_SECRET_KEY=sk_test_...` or `STRIPE_SECRET_KEY=sk_live_...`

### "MongoDB connection error"

- Verify `MONGODB_URI` in `.env` is correct and MongoDB is running

### "Product already exists but with different name"

- The seeder searches by exact name match. If you renamed a product in Stripe, update the name in the seeder code

## Related Files

- **Service**: `src/database/seeders/free-plan-stripe-seeder.service.ts`
- **Runner**: `src/database/seeders/free-plan-stripe-seeder.ts`
- **Module**: `src/database/seeders/seeder.module.ts`
- **Shell Script**: `scripts/seed-free-plans.sh`
- **Package Script**: `package.json` (seed:free-plans)

## Integration

This seeder can be integrated into your main seeding process by adding it to `src/database/seeders/seeder.ts`:

```typescript
// Run free plan Stripe seeder
const freePlanStripeSeeder = app.get(FreePlanStripeSeederService);
await freePlanStripeSeeder.seed();
```

## Notes

- Free plans have `unit_amount: 0` in Stripe (no charge)
- Plans are marked as `active` in the database
- Recurring interval is set to `month`
- Currency is set to `usd`
