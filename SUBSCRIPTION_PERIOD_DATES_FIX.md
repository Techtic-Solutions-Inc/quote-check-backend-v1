# Subscription Period Dates Fix

## Issue

The `current_period_start` and `current_period_end` fields were being stored incorrectly in the database when processing Stripe webhook events for subscription updates.

## Root Cause

Stripe has **two different data structures** for subscription objects:

### 1. Direct API Fetch (subscriptions.retrieve, subscriptions.update)

When fetching a subscription via Stripe API, the dates are at the **top level**:

```typescript
subscription.current_period_start; // ✅ Available here
subscription.current_period_end; // ✅ Available here
```

### 2. Webhook Events (customer.subscription.\*)

In webhook payloads, the dates are nested inside the **subscription items array**:

```typescript
subscription.items.data[0].current_period_start; // ✅ Available here
subscription.items.data[0].current_period_end; // ✅ Available here
subscription.current_period_start; // ❌ May be undefined
subscription.current_period_end; // ❌ May be undefined
```

**The original code only checked the subscription object**, which worked for direct API calls but **failed for webhook events**, causing the dates to fall back to the current time.

## Example from Stripe Webhook Data

```json
{
  "object": {
    "id": "sub_1SGZD7HPUGxOInJMT968GHUP",
    "items": {
      "data": [
        {
          "current_period_end": 1762753789,
          "current_period_start": 1760075389,
          "price": {
            "id": "price_1SGXxNHPUGxOInJMaWuabHVR"
          }
        }
      ]
    }
  }
}
```

## Solution

Updated the `updateSubscriptionFromWebhook` method in `subscription.service.ts` to handle **both data structures** by checking the subscription object first (for API calls), then falling back to subscription items (for webhooks):

```typescript
// Extract period dates - check subscription object first (API format), then items (webhook format)
const periodStart =
  subscription.current_period_start || subscriptionItem.current_period_start;
const periodEnd =
  subscription.current_period_end || subscriptionItem.current_period_end;
```

This ensures the method works correctly for:

- ✅ Webhook events (`customer.subscription.created`, `customer.subscription.updated`)
- ✅ Direct API calls when fetching subscription data
- ✅ Manual subscription updates from the upgrade/downgrade API

### Changes Made

1. **Extract Period Dates from Both Sources** (lines 1034-1043):

```typescript
// Extract period dates - check subscription object first (API format), then items (webhook format)
const periodStart =
  subscription.current_period_start || subscriptionItem.current_period_start;
const periodEnd =
  subscription.current_period_end || subscriptionItem.current_period_end;

this.logger.log(
  `Subscription period - Start: ${periodStart}, End: ${periodEnd}`
);
this.logger.log(
  `Source: subscription.current_period_start=${subscription.current_period_start}, subscriptionItem.current_period_start=${subscriptionItem.current_period_start}`
);
```

2. **For Updating Existing Subscriptions** (lines 1168-1177):

```typescript
// Extract period dates using the extracted values (works for both API and webhook formats)
existingSubscription.current_period_start = safeParseDate(
  periodStart,
  undefined,
  "current_period_start"
);
existingSubscription.current_period_end = safeParseDate(
  periodEnd,
  undefined,
  "current_period_end"
);
```

3. **For Creating New Subscriptions** (lines 1252-1261):

```typescript
// Extract period dates using the extracted values (works for both API and webhook formats)
current_period_end: safeParseDate(
  periodEnd,
  undefined,
  "current_period_end"
),
current_period_start: safeParseDate(
  periodStart,
  undefined,
  "current_period_start"
),
```

4. **Simplified Date Conversion Function** - Replaced complex fallback logic with simple conversion:

```typescript
// Utility function to convert Unix timestamp to UTC ISO string
private convertUnixToUTC(unixTimestamp: number): string {
  const date = new Date(unixTimestamp * 1000);
  return date.toISOString(); // Always in UTC
}
```

Instead of falling back to current time when timestamps are missing, the code now:

- ✅ Validates timestamps exist before conversion
- ✅ Logs warnings if timestamps are missing
- ✅ Skips the field update rather than saving incorrect current time
- ✅ Throws error for new subscriptions with missing dates (critical validation)

5. **Enhanced Webhook Logging** in `webhook.controller.ts` (lines 190-193):

```typescript
this.logger.log("Subscription updated:", subscription.id);
this.logger.log(
  `Subscription status: ${subscription.status}, Period: ${subscription.items?.data?.[0]?.current_period_start} - ${subscription.items?.data?.[0]?.current_period_end}`
);
```

## Files Modified

- `/home/techtic/quote-check-backend/src/modules/subscription/subscription.service.ts`
- `/home/techtic/quote-check-backend/src/modules/subscription/webhook.controller.ts`

## Impact

- ✅ Subscription billing periods will now be stored correctly in the database
- ✅ Period dates will accurately reflect when the subscription started and when it will renew
- ✅ Better logging for debugging subscription updates
- ✅ Correct handling for both new subscriptions and subscription updates (upgrades/downgrades)

## Testing

After deploying this fix:

1. Create a new subscription via checkout
2. Verify the `current_period_start` and `current_period_end` are correctly stored
3. Upgrade/downgrade a subscription
4. Verify the period dates update correctly
5. Check webhook logs to confirm the correct timestamps are being extracted

## Debug Logging Added

To help diagnose any issues with date parsing, enhanced logging has been added:

1. **Subscription item data logging**: Full JSON of the subscription item before parsing
2. **Date parsing logging**: Shows each field being parsed with before/after values
3. **Fallback warnings**: Clear warnings when timestamps are missing or invalid

### Expected Log Output

#### For Webhook Events:

```
[SubscriptionService] Subscription period - Start: 1760079129, End: 1762757529
[SubscriptionService] Source: subscription.current_period_start=undefined, subscriptionItem.current_period_start=1760079129
[SubscriptionService] Subscription item data: {"id":"si_...","current_period_start":1760079129,"current_period_end":1762757529,...}
[SubscriptionService] Parsing date for current_period_start: 1760079129
[SubscriptionService] Successfully parsed current_period_start: 1760079129 -> 2025-10-10T06:52:09.000Z
[SubscriptionService] Parsing date for current_period_end: 1762757529
[SubscriptionService] Successfully parsed current_period_end: 1762757529 -> 2025-11-10T06:52:09.000Z
```

#### For Direct API Calls (e.g., from upgrade):

```
[SubscriptionService] Subscription period - Start: 1760079129, End: 1762757529
[SubscriptionService] Source: subscription.current_period_start=1760079129, subscriptionItem.current_period_start=1760079129
[SubscriptionService] Subscription item data: {"id":"si_...","current_period_start":1760079129,"current_period_end":1762757529,...}
[SubscriptionService] Parsing date for current_period_start: 1760079129
[SubscriptionService] Successfully parsed current_period_start: 1760079129 -> 2025-10-10T06:52:09.000Z
```

If you see warnings like "No timestamp provided" or "using fallback", this indicates both data sources are missing the period dates.

## Key Insight

The critical discovery was that **Stripe uses different data structures** depending on how you access the subscription:

- **API calls** (`subscriptions.retrieve`, `subscriptions.update`): dates at `subscription.current_period_start`
- **Webhook events** (`customer.subscription.*`): dates at `subscription.items.data[0].current_period_start`

The solution uses a **fallback pattern** to check both locations:

```typescript
const periodStart =
  subscription.current_period_start || subscriptionItem.current_period_start;
```

This ensures compatibility with both data structures and explains why:

1. ✅ The upgrade API returned correct dates (uses Stripe API structure)
2. ❌ The webhook overwrote them with wrong dates (was only checking webhook structure)
3. ✅ Now both work correctly with the same code

## Timeline of the Issue

1. **User upgrades subscription via API** → Correct dates saved (API structure has dates at top level)
2. **Stripe sends webhook event** → Webhook handler runs
3. **Webhook handler looks for dates at top level** → Not found (webhook structure has dates in items array)
4. **safeParseDate gets undefined** → Falls back to `new Date()` (current time)
5. **Database updated with wrong dates** → Both periods show the update timestamp
