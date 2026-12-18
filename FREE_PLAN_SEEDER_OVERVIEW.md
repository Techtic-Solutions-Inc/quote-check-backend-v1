# Free Plan Seeder - Visual Overview

## 📁 File Structure

```
quote-check-backend/
│
├── src/
│   └── database/
│       └── seeders/
│           ├── free-plan-stripe-seeder.service.ts  ✨ NEW - Main seeder logic
│           ├── free-plan-stripe-seeder.ts          ✨ NEW - Standalone runner
│           ├── seeder.module.ts                    🔧 UPDATED - Added new service
│           └── seeder.ts                           (Can be updated to include)
│
├── scripts/
│   └── seed-free-plans.sh                          ✨ NEW - Shell script runner
│
├── package.json                                     🔧 UPDATED - Added npm script
│
└── Documentation/
    ├── FREE_PLAN_SEEDER_README.md                  ✨ NEW - Detailed docs
    ├── FREE_PLAN_SETUP_GUIDE.md                    ✨ NEW - Setup guide
    ├── FREE_PLAN_IMPLEMENTATION_SUMMARY.md         ✨ NEW - Quick reference
    └── FREE_PLAN_SEEDER_OVERVIEW.md                ✨ NEW - This file
```

## 🔄 Process Flow

```
┌──────────────────┐
│   Run Seeder     │
│ npm run          │
│ seed:free-plans  │
└────────┬─────────┘
         │
         ▼
┌─────────────────────────────────────────────────────┐
│  FreePlanStripeSeederService                        │
│                                                      │
│  Step 1: Check Database                             │
│  ┌────────────────────────────────────────────┐    │
│  │ Query plans collection for existing plans  │    │
│  └────────────────┬───────────────────────────┘    │
│                   │                                  │
│                   ▼                                  │
│  Step 2: Check Stripe (By ID)                       │
│  ┌────────────────────────────────────────────┐    │
│  │ If plan exists in DB, verify in Stripe    │    │
│  │ stripe.products.retrieve(product_id)       │    │
│  │ stripe.prices.retrieve(price_id)           │    │
│  └────────────────┬───────────────────────────┘    │
│                   │                                  │
│                   ▼                                  │
│  Step 3: Search Stripe (By Name)                    │
│  ┌────────────────────────────────────────────┐    │
│  │ If not found by ID, search by name        │    │
│  │ stripe.products.search({ name: ... })      │    │
│  └────────────────┬───────────────────────────┘    │
│                   │                                  │
│                   ▼                                  │
│  Step 4: Create If Missing                          │
│  ┌────────────────────────────────────────────┐    │
│  │ Create product: stripe.products.create()  │    │
│  │ Create price ($0): stripe.prices.create()  │    │
│  └────────────────┬───────────────────────────┘    │
│                   │                                  │
│                   ▼                                  │
│  Step 5: Update Database                            │
│  ┌────────────────────────────────────────────┐    │
│  │ Upsert plan with actual Stripe IDs        │    │
│  │ planModel.updateOne(..., { upsert: true }) │    │
│  └────────────────┬───────────────────────────┘    │
│                   │                                  │
└───────────────────┼──────────────────────────────────┘
                    │
                    ▼
         ┌──────────────────┐
         │  ✅ Complete      │
         │  Plans in:        │
         │  • Stripe         │
         │  • Database       │
         └──────────────────┘
```

## 📊 Data Flow

```
Input Configuration
─────────────────────
{
  name: "Customer Free Plan"
  description: "..."
  type: "customer"
  quote_uploads_count: 5
}
         │
         ▼
┌─────────────────────┐
│   Stripe API        │
│  ┌───────────────┐  │
│  │   Product     │  │
│  │  prod_xxxxx   │  │
│  └───────┬───────┘  │
│          │          │
│          ▼          │
│  ┌───────────────┐  │
│  │    Price      │  │
│  │  price_xxxxx  │  │
│  │   ($0.00)     │  │
│  └───────────────┘  │
└──────────┬──────────┘
           │
           ▼
    ┌──────────────────────────────┐
    │   MongoDB Collection: plans  │
    │  ┌────────────────────────┐  │
    │  │ name: "Customer..."    │  │
    │  │ product_id: "prod_..." │  │
    │  │ price_id: "price_..."  │  │
    │  │ unit_amount: 0         │  │
    │  │ type: "free"           │  │
    │  │ quote_uploads: 5       │  │
    │  └────────────────────────┘  │
    └──────────────────────────────┘
```

## 🎯 Use Cases

### Use Case 1: First-Time Setup

```
Situation: New installation, no plans exist
Action:    npm run seed:free-plans
Result:    ✅ Creates 2 products in Stripe
           ✅ Creates 2 prices in Stripe
           ✅ Creates 2 plan records in DB

Output:
✓ Created new product in Stripe: prod_xxxxx
✓ Created new price in Stripe: price_xxxxx
✓ Created new product in Stripe: prod_yyyyy
✓ Created new price in Stripe: price_yyyyy
```

### Use Case 2: Re-running Seeder

```
Situation: Plans already exist
Action:    npm run seed:free-plans
Result:    ✅ Finds existing products
           ✅ Finds existing prices
           ✅ Updates DB records if needed
           ✅ No duplicates created

Output:
✓ Product already exists in Stripe: prod_xxxxx
✓ Price already exists in Stripe: price_xxxxx
✓ Product already exists in Stripe: prod_yyyyy
✓ Price already exists in Stripe: price_yyyyy
```

### Use Case 3: Partial Setup

```
Situation: Plans in DB but not in Stripe
Action:    npm run seed:free-plans
Result:    ✅ Creates missing Stripe products
           ✅ Creates missing Stripe prices
           ✅ Updates DB with real IDs

Output:
✓ Plan found in DB, creating in Stripe...
✓ Created new product in Stripe: prod_xxxxx
✓ Created new price in Stripe: price_xxxxx
✓ Updated database with Stripe IDs
```

## 🔧 Integration Examples

### Example 1: User Registration

```typescript
// auth.service.ts
async register(registerDto: RegisterDto) {
  // ... create user ...

  // Assign free plan
  const plan_type = user.role === "VENDOR" ?
    "Vendor Free Plan" : "Customer Free Plan";

  const free_plan = await this.planModel.findOne({
    name: plan_type,
    type: "free"
  });

  // Create Stripe subscription
  const subscription = await this.stripeService.createSubscription({
    customer_id: stripe_customer.id,
    price_id: free_plan.price_id  // ← Uses seeded plan
  });
}
```

### Example 2: Plan Upgrade

```typescript
// subscription.service.ts
async upgrade_plan(user_id: string, new_price_id: string) {
  const current_subscription = await this.get_user_subscription(user_id);

  // Upgrade from free to paid
  await this.stripeService.updateSubscription(
    current_subscription.sub_id,
    { price_id: new_price_id }
  );
}
```

### Example 3: Check User Limits

```typescript
// quote.service.ts
async can_upload_quote(user_id: string): Promise<boolean> {
  const subscription = await this.get_user_subscription(user_id);
  const plan = await this.planModel.findOne({
    price_id: subscription.price_id
  });

  const uploads_this_month = await this.count_uploads(user_id);

  return uploads_this_month < plan.quote_uploads_count;  // ← Uses plan limits
}
```

## 📈 Decision Tree

```
                    START
                      │
                      ▼
         ┌────────────────────────┐
         │ Plan exists in DB?     │
         └──────┬─────────┬───────┘
                │         │
            YES │         │ NO
                │         │
                ▼         ▼
    ┌─────────────┐   ┌──────────────┐
    │ Check Stripe│   │ Create in    │
    │ by ID       │   │ Stripe first │
    └──────┬──────┘   └──────┬───────┘
           │                 │
     ┌─────┴─────┐           │
     │           │           │
  EXISTS    NOT FOUND        │
     │           │           │
     │           ▼           │
     │     ┌──────────┐      │
     │     │ Search   │      │
     │     │ by name  │      │
     │     └────┬─────┘      │
     │          │            │
     │     ┌────┴────┐       │
     │     │         │       │
     │  FOUND    NOT FOUND   │
     │     │         │       │
     ▼     ▼         ▼       ▼
  ┌──────────────────────────┐
  │  Use existing IDs   OR   │
  │  Create new product      │
  └────────┬─────────────────┘
           │
           ▼
  ┌────────────────┐
  │ Update DB with │
  │ Stripe IDs     │
  └────────┬───────┘
           │
           ▼
         DONE ✅
```

## 🎨 Component Diagram

```
┌─────────────────────────────────────────────────┐
│           Application Layer                     │
│  ┌──────────────────────────────────────────┐  │
│  │  free-plan-stripe-seeder.ts              │  │
│  │  (Entry Point / Runner)                  │  │
│  └────────────────┬─────────────────────────┘  │
│                   │                             │
│                   ▼                             │
│  ┌──────────────────────────────────────────┐  │
│  │  FreePlanStripeSeederService             │  │
│  │  • seed()                                │  │
│  │  • create_or_update_free_plan()          │  │
│  └──────────┬──────────────┬────────────────┘  │
└─────────────┼──────────────┼────────────────────┘
              │              │
    ┌─────────┘              └──────────┐
    │                                   │
    ▼                                   ▼
┌─────────────────┐          ┌──────────────────┐
│  StripeService  │          │   Plan Model     │
│  • getStripe()  │          │   (MongoDB)      │
│  • getProduct() │          │  • findOne()     │
│  • getPrice()   │          │  • updateOne()   │
│  • create...()  │          └──────────────────┘
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   Stripe API    │
│  (External)     │
│  • Products     │
│  • Prices       │
└─────────────────┘
```

## 🚀 Quick Command Reference

```bash
# Main command (use this)
npm run seed:free-plans

# Alternative: shell script
./scripts/seed-free-plans.sh

# Alternative: direct execution
ts-node -r tsconfig-paths/register \
  src/database/seeders/free-plan-stripe-seeder.ts

# Verify in database
mongosh --eval "db.plans.find({ type: 'free' }).pretty()"

# Check Stripe (if CLI installed)
stripe products list
stripe prices list

# View logs
tail -f logs/app.log
```

## 📝 Checklist for Success

### Before Running

- [ ] `STRIPE_SECRET_KEY` in `.env`
- [ ] `MONGODB_URI` in `.env`
- [ ] MongoDB is running
- [ ] Dependencies installed (`npm install`)

### After Running

- [ ] Check console output for success messages
- [ ] Verify 2 products in Stripe dashboard
- [ ] Verify 2 plans in database
- [ ] Test creating subscription with free plan
- [ ] Run seeder again to verify idempotency

### Production Deployment

- [ ] Backup database
- [ ] Use production Stripe key
- [ ] Run seeder
- [ ] Verify in Stripe production dashboard
- [ ] Test subscription creation
- [ ] Monitor logs

## 💡 Tips & Tricks

### Tip 1: Always Use Test Mode First

```bash
# Set test key in .env
STRIPE_SECRET_KEY=sk_test_...

# Run seeder
npm run seed:free-plans

# Verify everything works before production
```

### Tip 2: Check Stripe Dashboard

```
Stripe Dashboard → Products → Filter by "Free Plan"
Should see:
• Customer Free Plan ($0.00/month)
• Vendor Free Plan ($0.00/month)
```

### Tip 3: Verify Database Records

```javascript
// Quick check
db.plans.find({ type: "free" }).count(); // Should be 2

// Detailed check
db.plans.find({ type: "free" }).forEach((plan) => {
  print(`${plan.name}: ${plan.product_id} / ${plan.price_id}`);
});
```

### Tip 4: Re-run is Safe

The seeder is idempotent - running it multiple times:

- ✅ Won't create duplicates
- ✅ Will update DB if needed
- ✅ Will verify Stripe has correct data

### Tip 5: Customize Plans Easily

Edit `free-plan-stripe-seeder.service.ts`:

```typescript
// Change limits
quote_uploads_count: 10,  // Was 5

// Add new fields
additional_feature: true,
```

## 🎓 Learning Path

1. **Understand the Problem**
   - Need free plans in Stripe
   - Need to sync with database
   - Need to avoid duplicates

2. **Review the Code**
   - Start with `free-plan-stripe-seeder.service.ts`
   - See how it checks for existing plans
   - See how it creates missing resources

3. **Run the Seeder**
   - Execute: `npm run seed:free-plans`
   - Watch console output
   - Check Stripe dashboard

4. **Verify Results**
   - Database has plan records
   - Stripe has products/prices
   - IDs match between both

5. **Test Integration**
   - Create test subscription
   - Use free plan price_id
   - Verify subscription created

6. **Customize**
   - Modify plan limits
   - Add new plans
   - Extend functionality

## 📚 Documentation Map

```
START HERE
    │
    ├─→ FREE_PLAN_SEEDER_OVERVIEW.md (You are here!)
    │   Quick visual guide
    │
    ├─→ FREE_PLAN_IMPLEMENTATION_SUMMARY.md
    │   TL;DR and quick reference
    │
    ├─→ FREE_PLAN_SEEDER_README.md
    │   Detailed technical docs
    │
    └─→ FREE_PLAN_SETUP_GUIDE.md
        Complete setup and integration guide
```

## ✅ Success Criteria

Your implementation is successful when:

1. ✅ Seeder runs without errors
2. ✅ Two products visible in Stripe
3. ✅ Two plans in database with Stripe IDs
4. ✅ Can create subscription using free plan
5. ✅ Re-running seeder doesn't create duplicates
6. ✅ Plan limits enforced in application

## 🎉 Conclusion

You now have a complete, production-ready free plan seeder that:

- Integrates with Stripe
- Syncs with your database
- Prevents duplicates
- Handles errors gracefully
- Is well-documented
- Follows best practices

**Ready to use!** 🚀
