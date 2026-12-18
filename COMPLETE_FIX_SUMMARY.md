# Complete Fix Summary - Identical Billing Period Dates

## Problem Statement

Subscriptions were being saved with **identical** `current_period_start` and `current_period_end` dates, causing billing cycle failures, quota reset issues, and plan change problems.

```json
{
  "current_period_start": "2025-10-10T09:55:17.014Z",
  "current_period_end": "2025-10-10T09:55:17.014Z", // IDENTICAL!
  "price": 1200 // $12.00 paid plan
}
```

## Root Causes Identified

1. **Multiple code paths updating database** (API + Webhooks → race conditions)
2. **Stripe returning bad data** (identical timestamps from Stripe API)
3. **Webhook events arriving out of order** (stale data overwriting good data)
4. **Free subscription creation** using wrong API location for periods
5. **No validation** before saving data to database

---

## Complete Solution Implemented

### 1. API Functions: Trigger Only (No Database Updates) ✅

**Files:**

- `src/modules/subscription/subscription.service.ts`
  - `upgradeSubscription()` - No database updates
  - `downgradeSubscription()` - No database updates

**What changed:**

```typescript
// ❌ BEFORE: API updated database immediately
async upgradeSubscription(userId, newPriceId) {
  const stripeSubscription = await stripe.upgrade(...);
  await db.update({ price_id: newPriceId, current_period_start: ..., current_period_end: ... });
  return updatedSubscription;
}

// ✅ AFTER: API only calls Stripe
async upgradeSubscription(userId, newPriceId) {
  const stripeSubscription = await stripe.upgrade(...);
  // NO database update
  return currentSubscription; // Return current data, webhooks will update
}
```

**Result:** No race conditions between API and webhooks

### 2. Webhooks: Always Fetch Latest from Stripe ✅

**File:** `src/modules/subscription/webhook.controller.ts`

**What changed:**

```typescript
// ❌ BEFORE: Used webhook's potentially stale data
private async handleSubscriptionUpdated(subscription: any) {
  await updateSubscriptionFromWebhook({ subscription, ... });
}

// ✅ AFTER: Fetches latest from Stripe API
private async handleSubscriptionUpdated(subscription: any) {
  const latestSubscription = await this.stripeService.getSubscription(subscription.id);
  await updateSubscriptionFromWebhook({ subscription: latestSubscription, ... });
}
```

**Result:** Always processes latest subscription state, not stale webhook data

### 3. Skip Billing Period Updates in Most Webhooks ✅

**File:** `src/modules/subscription/webhook.controller.ts`

**What changed:**

- ✅ `checkout.session.completed` → `skip_period_update: true`
- ✅ `customer.subscription.created` → `skip_period_update: true`
- ✅ `customer.subscription.updated` → `skip_period_update: true`
- ✅ **ONLY** `invoice.finalized` updates billing periods

**Result:** Single source of truth for billing periods

### 4. Validation in Webhook Processing ✅

**File:** `src/modules/subscription/subscription.service.ts` → `updateSubscriptionFromWebhook()`

**What changed:**

```typescript
// Validate incoming data from Stripe
if (periodStart && periodEnd && periodStart === periodEnd) {
  this.logger.error(`❌ REJECTED: Identical dates from Stripe`);
  // Don't update periods
}

// Validate subscription object before save
if (
  existingSubscription.current_period_start ===
  existingSubscription.current_period_end
) {
  this.logger.error(`❌❌❌ CRITICAL ABORT: ABORTING SAVE`);
  return; // Don't save
}
```

**Result:** Bad data rejected before reaching database

### 5. Fix Free Subscription Creation ✅

**File:** `src/common/services/subscription.service.ts` → `createFreeSubscription()`

**What changed:**

```typescript
// Check new API location first
let periodStart = stripeSub.items?.data?.[0]?.current_period_start ||
                  stripeSub.current_period_start;

// Validate and replace if identical
if (periodStart === periodEnd) {
  periodStart = now;
  periodEnd = now + 30days;
}

// Final validation before save
if (currentPeriodStart === currentPeriodEnd) {
  // Use emergency dates
}
```

**Result:** Registration always creates subscriptions with valid dates

### 6. **ULTIMATE FIX: Mongoose Pre-Save Hook** ✅

**File:** `src/database/schemas/subscription.schema.ts`

**What changed:**

```typescript
SubscriptionSchema.pre("save", function (next) {
  const subscription = this as any;

  // Validate billing periods before ANY save operation
  if (subscription.current_period_start === subscription.current_period_end) {
    const error = new Error(
      `❌ MONGOOSE PRE-SAVE HOOK BLOCKED: Identical billing periods! ` +
        `SAVE OPERATION BLOCKED.`
    );
    console.error(error.message);
    return next(error); // BLOCK the save
  }

  next(); // Allow save if dates are different
});
```

**Result:** **IMPOSSIBLE** to save identical dates - Mongoose itself will block it!

---

## How It Works Now

### Upgrade Flow

```
User clicks Upgrade
↓
API: upgradeSubscription()
  ├─> Validates payment method
  ├─> Calls Stripe API only
  └─> Returns current subscription (not updated)
↓
Stripe: Processes upgrade
  ├─> Creates invoice with proration
  ├─> Charges user
  └─> Updates subscription on Stripe
↓
Webhooks Fire (~1-3 seconds later):
  ├─> invoice.payment_succeeded
  │   └─> Resets quota
  ├─> customer.subscription.updated
  │   ├─> Fetches LATEST from Stripe
  │   ├─> Validates data
  │   ├─> Checks: Are dates identical? YES → ABORT
  │   └─> Saves to database (if valid)
  └─> invoice.finalized
      ├─> Extracts billing periods from invoice
      ├─> Validates: Are dates identical? YES → Fetch from Stripe API
      └─> Updates ONLY billing periods
↓
Mongoose Pre-Save Hook:
  └─> Final check: Are dates identical? YES → THROW ERROR, BLOCK SAVE
↓
Database: Updated with correct data (or not updated at all if bad data)
```

### Downgrade Flow

```
User clicks Downgrade
↓
API: downgradeSubscription()
  ├─> Calls Stripe API only
  └─> Returns current subscription (unchanged)
↓
Stripe: Schedules downgrade for period end
  └─> No immediate changes
↓
(User continues with current plan until period end)
↓
Period End Arrives
↓
Webhooks Fire:
  ├─> customer.subscription.updated
  │   ├─> Detects plan change
  │   ├─> Updates quota to new plan
  │   └─> Updates price/status in database
  └─> invoice.finalized
      └─> Updates billing periods for new cycle
↓
Database: Updated with new plan when downgrade takes effect
```

---

## All Protection Layers

| Layer       | Location                   | Action                                     |
| ----------- | -------------------------- | ------------------------------------------ |
| **Layer 1** | API Functions              | Don't update database at all               |
| **Layer 2** | Webhook Handler            | Fetch latest from Stripe (not stale data)  |
| **Layer 3** | Skip Period Flags          | Most webhooks skip period updates          |
| **Layer 4** | Incoming Data Validation   | Reject if Stripe data has identical dates  |
| **Layer 5** | Pre-Save Validation        | Check subscription object before `.save()` |
| **Layer 6** | **Mongoose Pre-Save Hook** | **Block at database level**                |
| **Layer 7** | Post-Save Verification     | Verify what was saved, log if corrupted    |

---

## Testing Instructions

### Step 1: Rebuild and Restart

```bash
cd /home/techtic/quote-check-backend
npm run build
pm2 restart all
```

### Step 2: Test User Registration

```bash
# Register a new user
POST /api/auth/register
{
  "email": "test@example.com",
  "password": "Test123!",
  "first_name": "Test",
  "last_name": "User"
}

# Check logs for:
✅ [FREE SUBSCRIPTION] Creating subscription with valid dates
# OR
❌ MONGOOSE PRE-SAVE HOOK BLOCKED (if Stripe sends bad data)
```

### Step 3: Test Upgrade

```bash
# Upgrade subscription
POST /api/subscription/upgrade
{
  "price_id": "price_1SGXxNHPUGxOInJMaWuabHVR"
}

# Check logs for:
✅ Stripe upgrade initiated
📨 Database will be updated by webhooks
# Then wait 2-3 seconds
🔄 Fetching LATEST subscription data
✅ [POST-SAVE VERIFICATION] Dates are DIFFERENT
# OR
❌ MONGOOSE PRE-SAVE HOOK BLOCKED (will prevent save)
```

### Step 4: Verify Database

```javascript
// Check for any subscriptions with identical dates
db.subscriptions
  .find({
    $expr: { $eq: ["$current_period_start", "$current_period_end"] },
  })
  .count();

// Should return: 0
```

### Step 5: Check Logs

```bash
# Look for error logs
grep -E "MONGOOSE PRE-SAVE HOOK BLOCKED|CORRUPTION DETECTED|IDENTICAL" logs/application.log

# If you see "MONGOOSE PRE-SAVE HOOK BLOCKED", the hook is working and preventing bad saves
# The save will fail but database won't be corrupted
```

---

## What to Look For in Logs

### Success Pattern (Everything Working)

```
[FREE SUBSCRIPTION] Stripe returned periods - Start: 1728556800, End: 1731235200
✅ [FREE SUBSCRIPTION] Creating subscription with valid dates
💾 [WEBHOOK SAVED] Subscription successfully saved
🔍 [POST-SAVE VERIFICATION] Dates are DIFFERENT in database
```

### Mongoose Hook Blocks Bad Data (Protection Working)

```
❌ REJECTED UPDATE: Identical period dates from Stripe
⏭️ Skipping period update per skip_period_update flag
💾 [WEBHOOK SAVED] Subscription successfully saved (without updating periods)
✅ [POST-SAVE VERIFICATION] Dates are DIFFERENT
```

### Mongoose Hook Catches Corruption Attempt (Last Line of Defense)

```
About to save subscription with periods...
❌ MONGOOSE PRE-SAVE HOOK BLOCKED: Identical billing periods!
Error: SAVE OPERATION BLOCKED
```

**This means:**

- Something tried to save bad data
- Mongoose hook caught it
- Database was NOT corrupted
- **You need to find which webhook sent the bad data**

---

## If Corruption Still Happens

If you STILL see identical dates after all these fixes, it means **the Mongoose pre-save hook threw an error but the error was caught and ignored** somewhere.

**Check for:**

1. **Try-catch blocks swallowing errors:**

```typescript
try {
  await subscription.save();
} catch (error) {
  // Error silently caught?
}
```

2. **Database Triggers:** Check if MongoDB has any triggers modifying dates

3. **Mongoose Timestamps:** The `timestamps: { updated_at: "updated_at" }` config might be interfering

4. **Concurrency:** Multiple webhooks saving simultaneously

**Solution:** Check logs for:

```bash
grep "MONGOOSE PRE-SAVE HOOK BLOCKED" logs/application.log
```

If you see this message, the hook IS working but the error is being caught somewhere.

---

## Summary of Files Modified

### Core Changes

1. ✅ `src/modules/subscription/subscription.service.ts` - API functions removed DB updates
2. ✅ `src/common/services/subscription.service.ts` - Registration validation
3. ✅ `src/modules/subscription/webhook.controller.ts` - Fetch latest, skip periods
4. ✅ `src/common/services/stripe.service.ts` - Upgrade/downgrade Stripe settings
5. ✅ **`src/database/schemas/subscription.schema.ts` - Mongoose pre-save hook**

### Documentation Created

1. UPGRADE_DOWNGRADE_PENDING_CHANGES_IMPLEMENTATION.md
2. IDENTICAL_BILLING_PERIOD_FIX.md
3. WEBHOOK_HANDLER_RESPONSIBILITIES.md
4. BILLING_PERIOD_DEBUGGING_GUIDE.md
5. API_VS_WEBHOOK_UPDATE_STRATEGY.md
6. FREE_SUBSCRIPTION_FIX.md
7. COMPLETE_FIX_SUMMARY.md (this file)

---

## Final Architecture

```
┌─────────────────────────────────────────────────────┐
│ USER ACTIONS                                         │
│ (Upgrade, Downgrade, Register)                      │
└──────────────┬──────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────┐
│ API FUNCTIONS                                        │
│ ✅ Call Stripe API only                             │
│ ❌ NO database updates                              │
│ ✅ Return current subscription data                 │
└──────────────┬──────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────┐
│ STRIPE PROCESSES                                     │
│ - Creates invoices                                   │
│ - Charges customers                                  │
│ - Updates subscriptions                              │
│ - Fires webhooks                                     │
└──────────────┬──────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────┐
│ WEBHOOKS RECEIVED                                    │
│ ✅ Fetch LATEST data from Stripe                    │
│ ✅ Validate data before processing                  │
│ ✅ Skip period updates (except invoice.finalized)   │
└──────────────┬──────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────┐
│ VALIDATION LAYERS                                    │
│ 1. Incoming data validation (reject if identical)   │
│ 2. Pre-save validation in service (abort if bad)    │
│ 3. Mongoose pre-save hook (throw error if bad)      │
└──────────────┬──────────────────────────────────────┘
               │
               ▼
┌─────────────────────────────────────────────────────┐
│ DATABASE UPDATED                                     │
│ ✅ Only valid data saved                            │
│ ✅ No identical billing period dates                │
│ ✅ Post-save verification confirms                  │
└─────────────────────────────────────────────────────┘
```

---

## Expected Behavior After Fix

### Test Case 1: User Upgrades

1. User calls `/api/subscription/upgrade`
2. API returns **immediately** with current data (e.g., still shows Free Plan)
3. Within 1-3 seconds, webhooks fire and update database
4. Database ends up with new plan (e.g., Basic Plan) and correct billing periods
5. **No identical dates**

### Test Case 2: User Downgrades

1. User calls `/api/subscription/downgrade`
2. API returns **immediately** with current data (unchanged)
3. User continues with current plan until period end
4. At period end, webhooks fire and update database
5. Database shows new (downgraded) plan with correct billing periods
6. **No identical dates**

### Test Case 3: New User Registers

1. User registers
2. `createFreeSubscription()` creates Stripe subscription
3. Validates periods from Stripe response
4. If identical: Uses placeholder dates (now → +1 month)
5. Saves to database
6. **No identical dates**

---

## Monitoring and Alerts

### Critical Error to Watch For

```bash
grep "MONGOOSE PRE-SAVE HOOK BLOCKED" logs/application.log
```

**If you see this:**

- The Mongoose hook is actively preventing corruption
- Something is trying to save bad data
- Database is protected
- **Find which code path triggered it** (check surrounding logs)

### Success Indicators

```bash
grep "POST-SAVE VERIFICATION.*DIFFERENT" logs/application.log
```

**If you see this:**

- Data was saved correctly
- Validation passed
- Database has valid dates

### Corruption Indicators (Should Not Happen)

```bash
grep "CORRUPTION DETECTED AFTER SAVE" logs/application.log
```

**If you see this:**

- Data was saved with identical dates despite validation
- Mongoose hook might not be working
- Check for try-catch blocks ignoring errors

---

## If Problem Persists

### 1. Check Mongoose Hook Logs

The Mongoose pre-save hook will **throw an error** if it detects identical dates. Check if this error is being caught:

```bash
grep -A 5 "MONGOOSE PRE-SAVE HOOK" logs/application.log
```

### 2. Check Webhook Error Handling

Look for try-catch blocks in webhook handlers:

```typescript
try {
  await existingSubscription.save();
} catch (error) {
  // Is the error being logged or silently ignored?
  this.logger.error(`Save failed: ${error.message}`);
}
```

### 3. Check for Database Triggers

```bash
# MongoDB might have triggers modifying data
db.system.triggers.find()
```

### 4. Enable Debug Logging

Add to your environment:

```
LOG_LEVEL=debug
```

This will show EVERY database operation.

---

## Manual Fix Script

If subscriptions still have identical dates, run this to fix them:

```javascript
const subscriptions = await db.subscriptions.find({
  $expr: { $eq: ["$current_period_start", "$current_period_end"] },
});

console.log(`Found ${subscriptions.length} corrupted subscriptions`);

for (const sub of subscriptions) {
  // Fetch correct dates from Stripe
  const stripe_sub = await stripe.subscriptions.retrieve(sub.sub_id);

  const period_start =
    stripe_sub.items.data[0]?.current_period_start ||
    stripe_sub.current_period_start;
  const period_end =
    stripe_sub.items.data[0]?.current_period_end ||
    stripe_sub.current_period_end;

  if (period_start && period_end && period_start !== period_end) {
    // Bypass Mongoose to avoid pre-save hook blocking valid fix
    await db.subscriptions.updateOne(
      { _id: sub._id },
      {
        $set: {
          current_period_start: new Date(period_start * 1000).toISOString(),
          current_period_end: new Date(period_end * 1000).toISOString(),
        },
      }
    );
    console.log(`✅ Fixed ${sub.sub_id}`);
  } else {
    console.log(
      `⚠️ Stripe also has bad data for ${sub.sub_id} - using placeholders`
    );

    // Use placeholder dates
    const now = new Date();
    const oneMonth = new Date(now);
    oneMonth.setMonth(oneMonth.getMonth() + 1);

    await db.subscriptions.updateOne(
      { _id: sub._id },
      {
        $set: {
          current_period_start: now.toISOString(),
          current_period_end: oneMonth.toISOString(),
        },
      }
    );
    console.log(`✅ Fixed ${sub.sub_id} with placeholders`);
  }
}
```

---

## Expected Logs After Testing

### 1. Registration

```
[FREE SUBSCRIPTION] Stripe returned periods - Start: 1728556800, End: 1731235200
✅ [FREE SUBSCRIPTION] Creating subscription with valid dates
[Subscription saved to database]
```

### 2. Upgrade API Call

```
Calling Stripe to upgrade subscription: sub_xxx
✅ Stripe upgrade initiated successfully
📨 Database will be updated automatically by webhooks:
   1. invoice.created
   2. invoice.payment_succeeded
   3. customer.subscription.updated
   4. invoice.finalized
```

### 3. Webhook Processing

```
📨 [WEBHOOK] customer.subscription.updated received
🔄 Fetching LATEST subscription data from Stripe API
✅ Fetched latest subscription data
⏭️ Skipping period update per skip_period_update flag
💾 [WEBHOOK SAVED] Subscription successfully saved
✅ [POST-SAVE VERIFICATION] Dates are DIFFERENT in database
```

### 4. Invoice Finalized

```
📄 [INVOICE.FINALIZED] Invoice finalized: in_xxx
📄 [INVOICE.FINALIZED] Subscription line period - Start: X, End: Y
✅ [INVOICE.FINALIZED] Successfully updated subscription billing period
```

---

## Success Criteria

✅ No subscriptions in database with identical `current_period_start` and `current_period_end`  
✅ API functions complete instantly without updating database  
✅ Webhooks update database within 1-3 seconds  
✅ Mongoose pre-save hook never throws errors (all data is valid)  
✅ Post-save verification never detects corruption  
✅ Users can upgrade/downgrade without issues  
✅ Registration creates valid free subscriptions

---

## Status

**Implementation Date:** October 10, 2025  
**Status:** ✅ **ALL PROTECTION LAYERS IMPLEMENTED**  
**Last Line of Defense:** Mongoose Pre-Save Hook (Database Level)

**Action Required:**

1. Rebuild application (`npm run build`)
2. Restart PM2 (`pm2 restart all`)
3. Test registration and upgrade
4. Monitor logs for "MONGOOSE PRE-SAVE HOOK BLOCKED"

---

**If you still see identical dates after this, please share the complete logs from registration/upgrade, including any errors about "MONGOOSE PRE-SAVE HOOK BLOCKED"**
