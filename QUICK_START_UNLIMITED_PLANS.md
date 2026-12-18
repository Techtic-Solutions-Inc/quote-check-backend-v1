# Quick Start: Unlimited Plans

## TL;DR

To create a plan with unlimited limits, set the limit to **`-1`**:

```javascript
{
  name: "Unlimited Plan",
  quote_uploads_count: -1, // Unlimited uploads
  vendor_quote_submissions_count: -1 // Unlimited submissions
}
```

## Quick Examples

### Customer Plan with Unlimited Uploads

```javascript
{
  name: "Enterprise Customer Plan",
  quote_uploads_count: -1,
  type: "enterprise",
  unit_amount: 19999
}
```

### Vendor Plan with Unlimited Submissions

```javascript
{
  name: "Premium Vendor Plan",
  vendor_quote_submissions_count: -1,
  type: "premium",
  unit_amount: 29999
}
```

### Both Unlimited

```javascript
{
  name: "Ultimate Enterprise Plan",
  quote_uploads_count: -1,
  vendor_quote_submissions_count: -1,
  type: "enterprise",
  unit_amount: 49999
}
```

## API Usage

### Create Unlimited Plan

```bash
POST /api/admin/plans
{
  "name": "Unlimited Plan",
  "quote_uploads_count": -1,
  "vendor_quote_submissions_count": -1
}
```

### Update Existing Plan

```bash
PATCH /api/admin/plans/{planId}
{
  "quote_uploads_count": -1
}
```

## Database Update

```javascript
db.plans.updateOne(
  { name: "Your Plan" },
  { $set: { quote_uploads_count: -1 } }
);
```

## How It Works

- **`-1`** = Unlimited
- **Any positive number** = Actual limit
- **`0`** = No access

## Files Changed

1. ✅ `src/database/schemas/plan.schema.ts` - Updated comments
2. ✅ `src/common/services/plan-limit.service.ts` - Added unlimited logic
3. ✅ `src/common/services/quote-upload.service.ts` - Added unlimited check

## Documentation

- 📖 [Complete Guide](./UNLIMITED_PLAN_LIMITS_GUIDE.md)
- 💡 [Examples](./UNLIMITED_PLAN_EXAMPLES.md)
- 📋 [Implementation Summary](./UNLIMITED_LIMITS_IMPLEMENTATION_SUMMARY.md)

## Testing

Users with unlimited plans will:

- ✅ Never see "limit exceeded" messages
- ✅ Can upload/submit unlimited quotes
- ✅ No restrictions on usage

## Need Help?

See the comprehensive guides above or contact the development team.
