# Stripe Webhook vs API Data Structure Differences

## Quick Reference

When working with Stripe subscriptions, be aware that the data structure differs between API calls and webhook events:

### API Calls (subscriptions.retrieve, subscriptions.update)

```typescript
const subscription = await stripe.subscriptions.retrieve(subId);

// ✅ Dates available at top level
subscription.current_period_start; // Available
subscription.current_period_end; // Available

// ✅ Also available in items
subscription.items.data[0].current_period_start; // Also available
subscription.items.data[0].current_period_end; // Also available
```

### Webhook Events (customer.subscription.\*)

```typescript
// In webhook handler
const subscription = event.data.object;

// ❌ May be undefined at top level (depending on webhook type)
subscription.current_period_start; // May be undefined
subscription.current_period_end; // May be undefined

// ✅ Always available in items array
subscription.items.data[0].current_period_start; // Available
subscription.items.data[0].current_period_end; // Available
```

## Safe Access Pattern

To handle both cases, use a fallback pattern:

```typescript
const subscriptionItem = subscription.items.data[0];

// Check subscription object first (API format), then items (webhook format)
const periodStart =
  subscription.current_period_start || subscriptionItem.current_period_start;
const periodEnd =
  subscription.current_period_end || subscriptionItem.current_period_end;

// Now safely parse the dates
const current_period_start = new Date(periodStart * 1000).toISOString();
const current_period_end = new Date(periodEnd * 1000).toISOString();
```

## Why This Matters

### Problem Scenario

1. User upgrades via API → Correct dates saved (from top-level fields)
2. Webhook fires → Handler can't find dates at top level
3. Falls back to current time → Wrong dates overwrite correct ones
4. Database now has incorrect billing period dates

### Solution

Use the fallback pattern above to check both locations, ensuring compatibility with both data structures.

## Other Fields to Watch

This pattern may apply to other fields as well. When working with subscription data, always consider:

1. Where is this field in the API response?
2. Where is this field in webhook events?
3. Do I need to check both locations?

## Testing

To verify your code handles both structures:

1. **Test with direct API call**: Call your endpoint that fetches from Stripe API
2. **Test with webhook**: Trigger a Stripe webhook event
3. **Compare results**: Ensure both produce the same database state

## Reference

- [Stripe Subscription Object](https://stripe.com/docs/api/subscriptions/object)
- [Stripe Webhooks](https://stripe.com/docs/webhooks)
- [Subscription Items](https://stripe.com/docs/api/subscription_items/object)
