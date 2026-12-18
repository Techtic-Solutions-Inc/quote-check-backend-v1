# Unlimited Plan Examples

This document provides practical examples of how to create plans with unlimited limits using the plan seeder or API.

## Plan Seeder Examples

### Example 1: Customer Plan with Unlimited Quote Uploads

```typescript
const customerUnlimitedPlan = {
  name: "Customer Unlimited Plan",
  description: "Premium plan with unlimited quote uploads for customers",
  product_id: "plan_unlimited_customer",
  price_id: "price_unlimited_customer",
  recurring_interval: "month",
  unit_amount: 19999,
  unit_amount_decimal: "199.99",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: -1, // UNLIMITED
  type: "unlimited",
  status: "active",
  bullet_points: [
    "Unlimited quote uploads",
    "Priority customer support",
    "Advanced analytics dashboard",
    "Custom integrations",
  ],
};
```

### Example 2: Vendor Plan with Unlimited Quote Submissions

```typescript
const vendorUnlimitedPlan = {
  name: "Vendor Unlimited Plan",
  description: "Premium plan with unlimited quote submissions to leads",
  product_id: "plan_unlimited_vendor",
  price_id: "price_unlimited_vendor",
  recurring_interval: "month",
  unit_amount: 29999,
  unit_amount_decimal: "299.99",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: 100,
  vendor_quote_submissions_count: -1, // UNLIMITED submissions
  type: "unlimited",
  status: "active",
  bullet_points: [
    "Unlimited quote submissions to leads",
    "100 quote uploads per month",
    "Priority vendor support",
    "Advanced lead management",
    "Custom reporting",
  ],
};
```

### Example 3: Enterprise Plan (Both Unlimited)

```typescript
const enterprisePlan = {
  name: "Enterprise Plan",
  description: "Ultimate plan with unlimited everything",
  product_id: "plan_enterprise",
  price_id: "price_enterprise",
  recurring_interval: "year",
  unit_amount: 199999,
  unit_amount_decimal: "1999.99",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: -1, // UNLIMITED
  vendor_quote_submissions_count: -1, // UNLIMITED
  type: "enterprise",
  status: "active",
  bullet_points: [
    "Unlimited quote uploads",
    "Unlimited quote submissions",
    "Dedicated account manager",
    "Custom integrations",
    "White-label options",
    "Priority support 24/7",
  ],
};
```

### Example 4: Professional Plan (Mixed Limits)

```typescript
const professionalPlan = {
  name: "Professional Vendor Plan",
  description: "Professional plan with generous limits",
  product_id: "plan_professional_vendor",
  price_id: "price_professional_vendor",
  recurring_interval: "month",
  unit_amount: 7999,
  unit_amount_decimal: "79.99",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: 50, // Limited to 50
  vendor_quote_submissions_count: -1, // UNLIMITED
  type: "professional",
  status: "active",
  bullet_points: [
    "50 quote uploads per month",
    "Unlimited quote submissions",
    "Standard support",
    "Basic analytics",
  ],
};
```

## Complete Seeder Implementation

Here's a complete example of how to add these plans to your seeder:

```typescript
import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Plan, PlanDocument } from "../../database/schemas/plan.schema";

@Injectable()
export class PlanSeederService {
  constructor(
    @InjectModel(Plan.name)
    private readonly planModel: Model<PlanDocument>
  ) {}

  async seed() {
    console.info("🌱 Seeding unlimited plans...");

    const unlimitedPlans = [
      {
        name: "Customer Unlimited Plan",
        description: "Premium plan with unlimited quote uploads for customers",
        product_id: "plan_unlimited_customer",
        price_id: "price_unlimited_customer",
        recurring_interval: "month",
        unit_amount: 19999,
        unit_amount_decimal: "199.99",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: -1,
        type: "unlimited",
        status: "active",
        bullet_points: [
          "Unlimited quote uploads",
          "Priority customer support",
          "Advanced analytics dashboard",
        ],
      },
      {
        name: "Vendor Unlimited Plan",
        description: "Premium plan with unlimited quote submissions to leads",
        product_id: "plan_unlimited_vendor",
        price_id: "price_unlimited_vendor",
        recurring_interval: "month",
        unit_amount: 29999,
        unit_amount_decimal: "299.99",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: 100,
        vendor_quote_submissions_count: -1,
        type: "unlimited",
        status: "active",
        bullet_points: [
          "Unlimited quote submissions to leads",
          "100 quote uploads per month",
          "Priority vendor support",
        ],
      },
      {
        name: "Enterprise Plan",
        description: "Ultimate plan with unlimited everything",
        product_id: "plan_enterprise",
        price_id: "price_enterprise",
        recurring_interval: "year",
        unit_amount: 199999,
        unit_amount_decimal: "1999.99",
        billing_scheme: "per_unit",
        currency: "usd",
        quote_uploads_count: -1,
        vendor_quote_submissions_count: -1,
        type: "enterprise",
        status: "active",
        bullet_points: [
          "Unlimited quote uploads",
          "Unlimited quote submissions",
          "Dedicated account manager",
          "Custom integrations",
        ],
      },
    ];

    const operations = unlimitedPlans.map((plan) => ({
      updateOne: {
        filter: { product_id: plan.product_id },
        update: { $set: plan },
        upsert: true,
      },
    }));

    await this.planModel.bulkWrite(operations);
    console.info("✅ Unlimited plans seeded successfully");
  }
}
```

## API Usage Examples

### Creating Unlimited Plan via API

```bash
# Customer Unlimited Plan
curl -X POST http://localhost:3000/api/admin/plans \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -d '{
    "name": "Customer Unlimited Plan",
    "description": "Premium plan with unlimited quote uploads",
    "product_id": "plan_unlimited_customer",
    "price_id": "price_unlimited_customer",
    "recurring_interval": "month",
    "unit_amount": 19999,
    "unit_amount_decimal": "199.99",
    "billing_scheme": "per_unit",
    "currency": "usd",
    "quote_uploads_count": -1,
    "type": "unlimited",
    "status": "active",
    "bullet_points": [
      "Unlimited quote uploads",
      "Priority support",
      "Advanced analytics"
    ]
  }'
```

### Updating Existing Plan to Unlimited

```bash
# Upgrade existing plan to unlimited
curl -X PATCH http://localhost:3000/api/admin/plans/{planId} \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -d '{
    "quote_uploads_count": -1
  }'
```

## Testing Unlimited Plans

### Test Scenario 1: Unlimited Uploads

```javascript
// User with unlimited plan should never hit limit
const user = await getUserWithUnlimitedPlan();
const limit = await getPlanLimit(user.id);

// Limit should be -1
console.log(limit); // -1

// User should be able to upload unlimited quotes
for (let i = 0; i < 1000; i++) {
  await uploadQuote(user.id);
  const canUpload = await checkCanUpload(user.id);
  console.log(`Upload ${i + 1}: Can upload = ${canUpload}`); // Always true
}
```

### Test Scenario 2: Unlimited Submissions

```javascript
// Vendor with unlimited submissions should never hit limit
const vendor = await getVendorWithUnlimitedPlan();
const limit = await getVendorSubmissionLimit(vendor.id);

// Limit should be -1
console.log(limit); // -1

// Vendor should be able to submit unlimited quotes
for (let i = 0; i < 500; i++) {
  await submitQuoteToLead(vendor.id, leadId);
  const canSubmit = await checkCanSubmit(vendor.id);
  console.log(`Submission ${i + 1}: Can submit = ${canSubmit}`); // Always true
}
```

## Common Patterns

### Pattern 1: Free → Basic → Unlimited

```typescript
const planTiers = {
  free: {
    quote_uploads_count: 5,
    vendor_quote_submissions_count: 10,
  },
  basic: {
    quote_uploads_count: 50,
    vendor_quote_submissions_count: 100,
  },
  unlimited: {
    quote_uploads_count: -1,
    vendor_quote_submissions_count: -1,
  },
};
```

### Pattern 2: Gradual Unlimited Access

```typescript
const planTiers = {
  starter: {
    quote_uploads_count: 10,
    vendor_quote_submissions_count: 25,
  },
  professional: {
    quote_uploads_count: 50,
    vendor_quote_submissions_count: -1, // Unlimited submissions
  },
  enterprise: {
    quote_uploads_count: -1, // Unlimited uploads
    vendor_quote_submissions_count: -1, // Unlimited submissions
  },
};
```

## Best Practices

1. **Use -1 consistently**: Always use `-1` for unlimited, never `999999` or `Infinity`
2. **Clear naming**: Name plans clearly (e.g., "Unlimited", "Enterprise")
3. **Document limits**: Clearly document what's unlimited in plan descriptions
4. **Test thoroughly**: Test unlimited plans with high usage scenarios
5. **Monitor usage**: Track usage even for unlimited plans for analytics

## Troubleshooting

### Issue: Plan not showing as unlimited

**Check:**

- Is the limit set to `-1` in the database?
- Is the user's subscription active?
- Is the plan status set to "active"?

### Issue: Users still seeing limits

**Solution:**

```javascript
// Verify the plan limit
const plan = await Plan.findOne({ product_id: "plan_unlimited" });
console.log(plan.quote_uploads_count); // Should be -1

// Verify user's subscription
const subscription = await Subscription.findOne({ user_id: userId });
console.log(subscription.status); // Should be "active"
```

## Summary

- Use `-1` for unlimited limits
- Works for both customer and vendor plans
- System automatically handles unlimited access
- Perfect for premium/enterprise tiers
- Easy to implement and test

For more information, see [UNLIMITED_PLAN_LIMITS_GUIDE.md](./UNLIMITED_PLAN_LIMITS_GUIDE.md)
