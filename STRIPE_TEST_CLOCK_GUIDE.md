# Stripe Test Clock Guide

## Overview

When testing subscription cancellations with Stripe's Test Clock feature, you may encounter errors during the automatic free plan migration. This guide explains why this happens and how to resolve it.

## The Issue

When a subscription is canceled and the period ends, our webhook handler automatically tries to move the user to a free plan. However, if you're using **Stripe Test Clocks** to simulate time advancement, you'll see this error:

```
Test clock advancement underway - cannot perform modifications: clock_xxxxx
```

### Why This Happens

Stripe **intentionally locks all modifications** while a test clock is advancing time. This prevents data inconsistencies during time simulation. This is expected behavior and not a bug in your code.

## Solutions

### Solution 1: Wait and Resend Webhook (Recommended)

1. **Wait** for the test clock to finish advancing (usually 5-30 seconds)
2. Go to **Stripe Dashboard → Developers → Webhooks**
3. Find the failed `customer.subscription.deleted` event
4. Click **"Resend"** to trigger the webhook again
5. The free plan subscription will be created successfully

### Solution 2: Manual Subscription Creation

After the test clock finishes advancing, manually create the free plan subscription:

```bash
# Get the customer ID and free plan price ID from your database/logs
stripe subscriptions create \
  --customer cus_xxxxx \
  --items '[{"price":"price_1xxxxx"}]'
```

This will:

- Create the subscription in Stripe
- Trigger a webhook to update your database
- Move the user to the free plan

### Solution 3: Use Real-Time Testing

For a smoother testing experience, avoid using test clocks for testing the full cancellation flow. Instead:

1. Create a subscription with a very short period (e.g., 1 minute trial)
2. Let it expire naturally
3. Watch the real-time webhook processing

## Identifying the Issue

Look for these log messages in your webhook logs:

```
⏰ Test clock is advancing - cannot create free plan subscription yet.
💡 Solution: Wait for test clock to finish, then resend the webhook...
```

## Test Clock Best Practices

### When to Use Test Clocks

✅ Testing renewal cycles
✅ Testing trial expirations
✅ Testing payment retries
✅ Testing dunning sequences

### When NOT to Use Test Clocks

❌ Testing immediate actions (subscription creation, updates)
❌ Testing webhook processing that requires immediate Stripe API calls
❌ Testing actions that need to create new Stripe resources during time advancement

## Production Behavior

This issue **only affects testing** with test clocks. In production:

- Time advances naturally
- No locking occurs
- Webhooks process immediately
- Free plan migration works seamlessly

## Debugging Steps

If users aren't being moved to free plans after cancellation:

### 1. Check if Free Plans Exist

```bash
# Check your database for free plans
db.plans.find({ unit_amount: 0, status: "active" })
```

Expected results:

- At least one plan with `type: "customer"` and `unit_amount: 0`
- At least one plan with `type: "vendor"` and `unit_amount: 0`

### 2. Check Webhook Logs

Look for:

- `customer.subscription.deleted` events
- Error messages about test clocks
- Success messages about free plan creation

### 3. Check Stripe Dashboard

- **Webhooks**: Verify events are being sent
- **Subscriptions**: Check if free plan subscription was created
- **Test Clocks**: Check if any clocks are currently advancing

### 4. Check User's Subscription Status

```bash
# Check user's current subscriptions
db.subscriptions.find({ user_id: ObjectId("xxx") }).sort({ created_at: -1 })
```

Expected after cancellation:

- Old subscription with `status: "canceled"`
- New subscription with `unit_amount: 0` and `status: "active"`

## Related Files

- `src/modules/subscription/webhook.controller.ts` - Webhook handler with test clock error handling
- `src/modules/subscription/subscription.service.ts` - `moveUserToFreePlan()` method
- `src/database/seeders/free-plan-stripe-seeder.service.ts` - Free plan seeder

## Need Help?

If you're still experiencing issues:

1. Check that free plans are properly seeded
2. Verify webhook endpoint is configured correctly
3. Check application logs for detailed error messages
4. Review Stripe Dashboard webhook logs
5. Ensure STRIPE_WEBHOOK_SECRET is configured correctly

## Quick Reference

| Scenario                     | Action Required                       |
| ---------------------------- | ------------------------------------- |
| Test clock advancing         | Wait, then resend webhook             |
| Free plans missing           | Run seeder: `npm run seed:free-plans` |
| Webhook not received         | Check Stripe webhook configuration    |
| User stuck in canceled state | Manually create free subscription     |
