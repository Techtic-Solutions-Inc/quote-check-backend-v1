# Free Plan Seeder vs Subscription API - Comparison

## Issues Fixed

### ❌ Issue 1: Wrong `type` Field Value

**Before (WRONG):**

```typescript
// Seeder was saving:
type: "free"; // ❌ This was incorrect
```

**After (CORRECT):**

```typescript
// Seeder now saves:
type: config.type; // ✅ "customer" or "vendor" (matches subscription API)
```

**Subscription API (Reference):**

```typescript
// subscription.service.ts line 119
type: createPlanDto.type; // "customer" or "vendor"
```

### ❌ Issue 2: Different Save Method

**Before:**

```typescript
// Seeder used updateOne with upsert
const result = await this.planModel.updateOne(
  { name: config.name },
  { $set: plan_data },
  { upsert: true }
);
```

**After (CORRECT):**

```typescript
// Now matches subscription service approach
const existing_db_plan = await this.planModel.findOne({ name: config.name });

if (existing_db_plan) {
  // Update existing
  await this.planModel.updateOne({ name: config.name }, { $set: plan_data });
} else {
  // Create new (same as subscription service)
  const plan = new this.planModel(plan_data);
  await plan.save();
}
```

**Subscription API (Reference):**

```typescript
// subscription.service.ts lines 123-124
const plan = new this.planModel(planData);
const savedPlan = await plan.save();
```

### ✅ Issue 3: Added Missing Field

**Before:**

```typescript
// Missing bullet_points field
{
  name: config.name,
  description: config.description,
  // ... other fields ...
  // bullet_points was missing
}
```

**After (CORRECT):**

```typescript
{
  name: config.name,
  description: config.description,
  // ... other fields ...
  bullet_points: [],  // ✅ Added (matches subscription API)
}
```

## Complete Field Comparison

### Subscription Service (Create Plan API)

```typescript
const planData = {
  name: createPlanDto.name,
  description: createPlanDto.description,
  product_id: stripeProductId,
  price_id: stripePriceId,
  recurring_interval: createPlanDto.recurring_interval,
  unit_amount: createPlanDto.unit_amount,
  unit_amount_decimal: (createPlanDto.unit_amount / 100).toFixed(2),
  billing_scheme: "per_unit",
  currency: createPlanDto.currency,
  quote_uploads_count: createPlanDto.quote_uploads_count,
  vendor_quote_submissions_count:
    createPlanDto.vendor_quote_submissions_count || 0,
  bullet_points: createPlanDto.bullet_points || [],
  type: createPlanDto.type, // ← "customer" or "vendor"
  status: createPlanDto.status || PlanStatusEnum.ACTIVE,
};
```

### Free Plan Seeder (Fixed)

```typescript
const plan_data = {
  name: config.name,
  description: config.description,
  product_id: product.id,
  price_id: price.id,
  recurring_interval: "month",
  unit_amount: 0, // Free plan
  unit_amount_decimal: "0.00",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: config.quote_uploads_count,
  vendor_quote_submissions_count: config.vendor_quote_submissions_count,
  bullet_points: [],
  type: config.type, // ✅ "customer" or "vendor" (matches subscription API)
  status: "active",
};
```

## Key Differences Explained

| Field                   | Subscription API            | Seeder                    | Notes                          |
| ----------------------- | --------------------------- | ------------------------- | ------------------------------ |
| **type**                | "customer" or "vendor"      | ✅ "customer" or "vendor" | User role the plan is for      |
| **unit_amount**         | From DTO (e.g. 2999)        | 0                         | Seeder creates free plans only |
| **unit_amount_decimal** | Calculated from unit_amount | "0.00"                    | String representation          |
| **recurring_interval**  | From DTO                    | "month"                   | Hardcoded for free plans       |
| **currency**            | From DTO                    | "usd"                     | Hardcoded for free plans       |
| **bullet_points**       | From DTO or []              | []                        | Empty for seeded plans         |
| **Save method**         | new Model().save()          | ✅ new Model().save()     | Now matches API                |

## Understanding the `type` Field

### ❌ WRONG Understanding:

```
type = "free" or "premium"  // Plan tier
```

### ✅ CORRECT Understanding:

```
type = "customer" or "vendor"  // User role
Free vs Paid = determined by unit_amount (0 = free, >0 = paid)
```

## Database Schema Reference

```typescript
@Schema({ collection: "plans" })
export class Plan {
  @Prop({ type: String, required: true })
  name: string; // e.g. "Customer Free Plan"

  @Prop({ type: String })
  type: string; // "customer" or "vendor" (NOT "free" or "premium")

  @Prop({ type: Number })
  unit_amount: number; // 0 = free, >0 = paid

  // ... other fields
}
```

## Testing Verification

### Check Database After Seeding

```javascript
// Query to verify plans are saved correctly
db.plans.find({ unit_amount: 0 }).pretty()

// Expected result:
{
  name: "Customer Free Plan",
  type: "customer",  // ← Should be "customer", NOT "free"
  unit_amount: 0,
  product_id: "prod_xxxxx",
  price_id: "price_xxxxx",
  // ...
}
{
  name: "Vendor Free Plan",
  type: "vendor",  // ← Should be "vendor", NOT "free"
  unit_amount: 0,
  product_id: "prod_yyyyy",
  price_id: "price_yyyyy",
  // ...
}
```

## Summary

✅ **Fixed Issues:**

1. Changed `type: "free"` to `type: config.type` ("customer" or "vendor")
2. Changed save method to match subscription API (`new Model().save()`)
3. Added missing `bullet_points` field
4. Now properly creates AND updates plans in database

✅ **Now Matches Subscription API:**

- Same field structure
- Same data types
- Same save method
- Compatible with existing plan queries

✅ **Database Save Working:**

- Plans are now saved correctly
- Fields match schema requirements
- Type field has correct values
- Can be queried like API-created plans
