# Unlimited Plan Limits Guide

This guide explains how to create and manage plans with unlimited limits for quote uploads and vendor quote submissions.

## Overview

The system supports unlimited limits for both:

- **Quote Uploads** (`quote_uploads_count`): For customer plans
- **Vendor Quote Submissions** (`vendor_quote_submissions_count`): For vendor plans

## How It Works

### Unlimited Limit Value

- Use **`-1`** to indicate unlimited access
- Any positive number represents the actual limit
- `0` means no access to the feature

### Implementation Details

The system automatically handles unlimited limits in the following ways:

1. **Plan Limit Service**: Checks if limit is `-1` and grants unlimited access
2. **Quote Upload Service**: Never blocks uploads when limit is `-1`
3. **Limit Enforcement**: Bypasses all limit checks for unlimited plans

## Creating Plans with Unlimited Limits

### Example 1: Customer Plan with Unlimited Quote Uploads

```javascript
{
  name: "Enterprise Customer Plan",
  description: "Premium plan with unlimited quote uploads",
  product_id: "plan_enterprise_customer",
  price_id: "price_enterprise_customer",
  recurring_interval: "month",
  unit_amount: 9999, // $99.99
  unit_amount_decimal: "99.99",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: -1, // UNLIMITED
  type: "enterprise",
  status: "active"
}
```

### Example 2: Vendor Plan with Unlimited Quote Submissions

```javascript
{
  name: "Enterprise Vendor Plan",
  description: "Premium plan with unlimited quote submissions to leads",
  product_id: "plan_enterprise_vendor",
  price_id: "price_enterprise_vendor",
  recurring_interval: "month",
  unit_amount: 14999, // $149.99
  unit_amount_decimal: "149.99",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: 100,
  vendor_quote_submissions_count: -1, // UNLIMITED
  type: "enterprise",
  status: "active"
}
```

### Example 3: Mixed Plan (Limited Uploads, Unlimited Submissions)

```javascript
{
  name: "Professional Vendor Plan",
  description: "Professional plan with limited uploads but unlimited submissions",
  product_id: "plan_professional_vendor",
  price_id: "price_professional_vendor",
  recurring_interval: "month",
  unit_amount: 7999, // $79.99
  unit_amount_decimal: "79.99",
  billing_scheme: "per_unit",
  currency: "usd",
  quote_uploads_count: 50, // Limited to 50 uploads
  vendor_quote_submissions_count: -1, // UNLIMITED submissions
  type: "professional",
  status: "active"
}
```

## Admin API Usage

### Creating a Plan via API

When creating a plan through the admin API, simply set the limit to `-1`:

```bash
POST /api/admin/plans
Content-Type: application/json

{
  "name": "Unlimited Customer Plan",
  "description": "Plan with unlimited quote uploads",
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
}
```

### Updating an Existing Plan

To upgrade a plan to unlimited:

```bash
PATCH /api/admin/plans/{planId}
Content-Type: application/json

{
  "quote_uploads_count": -1
}
```

## Database Direct Updates

If you need to update plans directly in the database:

```javascript
// MongoDB example
db.plans.updateOne(
  { name: "Enterprise Plan" },
  { $set: { quote_uploads_count: -1 } }
);

// Or for vendor submissions
db.plans.updateOne(
  { name: "Vendor Enterprise Plan" },
  { $set: { vendor_quote_submissions_count: -1 } }
);
```

## User Experience

### For Users with Unlimited Plans

- **No limit warnings**: Users will never see "limit exceeded" messages
- **Unlimited uploads**: Can upload as many quotes as needed
- **No upgrade prompts**: System recognizes unlimited access

### For Vendors with Unlimited Submissions

- **No submission limits**: Can submit quotes to unlimited leads
- **No monthly reset needed**: Unlimited access continues indefinitely
- **Full feature access**: All vendor features available

## Technical Implementation

### Plan Limit Service

The `PlanLimitService` checks for unlimited limits:

```typescript
// If limit is -1, it means unlimited
const is_unlimited = limit === -1;
const has_access = is_unlimited || currentCount < limit;
```

### Quote Upload Service

The `QuoteUploadService` handles unlimited checks:

```typescript
async hasExceededQuoteUploadLimit(
  userId: string,
  role: RoleEnum,
  limit: number
): Promise<boolean> {
  // If limit is -1, it means unlimited, so never exceeded
  if (limit === -1) {
    return false;
  }

  const currentCount = await this.getQuoteUploadCount(userId, role);
  return currentCount >= limit;
}
```

## Best Practices

### 1. Use Unlimited Sparingly

- Reserve unlimited plans for enterprise/premium tiers
- Most users should have reasonable limits

### 2. Clear Communication

- Clearly label unlimited plans in your UI
- Use descriptive plan names (e.g., "Unlimited", "Enterprise")

### 3. Monitor Usage

- Track usage patterns even for unlimited plans
- Use analytics to understand feature adoption

### 4. Pricing Strategy

- Unlimited plans should be premium priced
- Consider usage-based pricing for very high-volume users

## Migration Guide

### Upgrading Existing Plans to Unlimited

1. **Identify the plan** to upgrade
2. **Update the limit** to `-1` via API or database
3. **Notify existing users** of the upgrade
4. **Monitor usage** after the change

### Example Migration

```javascript
// Before: Limited plan
{
  name: "Premium Plan",
  quote_uploads_count: 100
}

// After: Unlimited plan
{
  name: "Premium Unlimited Plan",
  quote_uploads_count: -1
}
```

## Troubleshooting

### Issue: Users still seeing limits

**Solution**: Ensure the plan's limit is set to `-1` and the user's subscription is active.

### Issue: Limit checks failing

**Solution**: Verify the `PlanLimitService` is correctly checking for `-1` values.

### Issue: Database showing wrong limit

**Solution**: Check the plan document in the database and ensure `quote_uploads_count` or `vendor_quote_submissions_count` is `-1`.

## API Response Examples

### Plan with Unlimited Limits

```json
{
  "success": true,
  "data": {
    "plan": {
      "name": "Enterprise Plan",
      "quote_uploads_count": -1,
      "vendor_quote_submissions_count": -1,
      "type": "enterprise"
    }
  }
}
```

### User Plan Details with Unlimited

```json
{
  "success": true,
  "data": {
    "limit": -1,
    "plan_name": "Enterprise Plan",
    "current_count": 150,
    "remaining": -1,
    "is_unlimited": true
  }
}
```

## Summary

- Use **`-1`** for unlimited limits
- Works for both `quote_uploads_count` and `vendor_quote_submissions_count`
- System automatically handles unlimited access
- No special configuration needed
- Perfect for enterprise/premium plans

For questions or issues, please contact the development team.
