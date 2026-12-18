# Downgrade Scheduled Behavior - Final Implementation

## How Downgrades Work Now

When a user downgrades, the **current subscription stays active** until the next billing cycle. The database tracks the pending downgrade request.

---

## Downgrade Flow

### Step 1: User Requests Downgrade

```
User → POST /api/subscription/downgrade { "price_id": "price_free" }
         ↓
API: downgradeSubscription()
  ├─> Validates current subscription: Basic Plan ($12)
  ├─> Validates new plan: Free Plan ($0)
  ├─> Calls Stripe: Schedule downgrade at period end
  └─> Returns CURRENT subscription (Basic Plan $12)
         ↓
Database: UNCHANGED (still shows Basic Plan $12)
```

**API Response:**

```json
{
  "sub_id": "sub_xxx",
  "price_id": "price_basic", // Still Basic Plan
  "price": 1200, // Still $12.00
  "type": "customer",
  "status": "active"
}
```

### Step 2: Webhook Fires After Downgrade Request

```
customer.subscription.updated webhook fires
         ↓
Webhook detects: Plan change from Basic ($12) to Free ($0)
         ↓
Logic: Is this downgrade? YES (newPrice < oldPrice)
       Did billing period change? NO (still in same cycle)
         ↓
Conclusion: SCHEDULED downgrade, NOT active yet
         ↓
Database Update:
  ├─> Keep: price_id = "price_basic" (current plan)
  ├─> Keep: price = 1200 (current price)
  ├─> Store: previous_subscription = {
  │           price_id: "price_free",
  │           name: "Free Plan",
  │           scheduled_at_period_end: true
  │         }
  └─> Save to database
```

**Database After Webhook:**

```json
{
  "sub_id": "sub_xxx",
  "price_id": "price_basic", // ✅ Still Basic Plan (ACTIVE)
  "price": 1200, // ✅ Still $12.00 (ACTIVE)
  "type": "customer",
  "status": "active",
  "previous_subscription": {
    "price_id": "price_free", // ⏰ PENDING Free Plan
    "name": "Free Plan",
    "scheduled_at_period_end": true // 🔔 Flag: Scheduled, not active
  },
  "current_period_end": "2025-11-10" // Change will happen at this date
}
```

**User Experience:**

- ✅ User can still use Basic Plan features
- ✅ User has Basic Plan quota (12 uploads/month)
- ✅ User is charged Basic Plan price until period end
- ⏰ At 2025-11-10, downgrade will take effect

### Step 3: Period End Arrives (Next Billing Cycle)

```
Date: 2025-11-10 arrives
         ↓
Stripe: Applies scheduled downgrade automatically
         ↓
customer.subscription.updated webhook fires
         ↓
Webhook detects: Plan change from Basic ($12) to Free ($0)
         ↓
Logic: Is this downgrade? YES
       Did billing period change? YES (new billing cycle started)
         ↓
Conclusion: Downgrade taking effect NOW
         ↓
Database Update:
  ├─> Update: price_id = "price_free" (new plan)
  ├─> Update: price = 0 (new price)
  ├─> Update: previous_subscription = {
  │             price_id: "price_basic",
  │             name: "Basic Plan",
  │             scheduled_at_period_end: undefined  // Clear flag
  │           }
  └─> Save to database
         ↓
invoice.payment_succeeded webhook fires
  ├─> Updates billing periods for new cycle
  └─> Resets quota to Free Plan limits
```

**Database After Period End:**

```json
{
  "sub_id": "sub_xxx",
  "price_id": "price_free", // ✅ NOW Free Plan (ACTIVE)
  "price": 0, // ✅ NOW $0.00 (ACTIVE)
  "type": "customer",
  "status": "active",
  "previous_subscription": {
    "price_id": "price_basic", // History: Was on Basic Plan
    "name": "Basic Plan"
    // scheduled_at_period_end removed - no longer pending
  },
  "current_period_start": "2025-11-10", // New billing cycle
  "current_period_end": "2025-12-10"
}
```

**User Experience:**

- ✅ User now on Free Plan
- ✅ Quota reduced to Free Plan limits (2 uploads/month)
- ✅ No more charges

---

## Upgrade Flow (For Comparison)

Upgrades are **immediate** (different from downgrades):

```
User → POST /api/subscription/upgrade { "price_id": "price_premium" }
         ↓
API: Only calls Stripe
Database: UNCHANGED
         ↓
Stripe: Processes upgrade immediately, charges proration
         ↓
customer.subscription.updated webhook fires
         ↓
Logic: Is this upgrade? YES (newPrice > oldPrice)
       Did billing period change? YES (new cycle starts)
         ↓
Conclusion: Upgrade taking effect NOW
         ↓
Database Update:
  ├─> Update: price_id = "price_premium" IMMEDIATELY
  ├─> Update: price = 2999 IMMEDIATELY
  └─> Save
         ↓
invoice.payment_succeeded webhook fires
  ├─> Updates billing periods for new cycle
  └─> Resets quota to Premium limits IMMEDIATELY
```

**Result:** User gets Premium features immediately after payment succeeds

---

## Key Differences

| Aspect             | Upgrade               | Downgrade                           |
| ------------------ | --------------------- | ----------------------------------- |
| **When Applied**   | Immediately           | At period end                       |
| **Billing Period** | New cycle starts now  | Current cycle continues             |
| **Proration**      | Charged immediately   | No charge (already paid for period) |
| **Quota**          | Increased immediately | Stays same until period end         |
| **Database**       | Updated immediately   | Updated at period end               |
| **Tracking**       | No pending state      | `scheduled_at_period_end: true`     |

---

## Detection Logic

### How We Know If Downgrade Is Scheduled vs Active

```typescript
const isDowngrade = newPrice < oldPrice;
const currentPeriodChanged =
  periodStart &&
  existingSubscription.current_period_start &&
  convertToUTC(periodStart) !== existingSubscription.current_period_start;

if (isDowngrade && !currentPeriodChanged) {
  // SCHEDULED: Billing period hasn't changed yet
  // Store as pending, don't update price_id
} else if (isDowngrade && currentPeriodChanged) {
  // ACTIVE: Billing period changed (period end arrived)
  // Update price_id NOW
}
```

**Key Indicator:** If billing period changed, the downgrade is taking effect. If not, it's just scheduled.

---

## Database States

### During Scheduled Downgrade Period

```json
{
  "price_id": "price_basic", // ✅ Current ACTIVE plan
  "price": 1200, // ✅ Current price
  "previous_subscription": {
    "price_id": "price_free", // ⏰ PENDING plan
    "name": "Free Plan",
    "scheduled_at_period_end": true // 🔔 Scheduled flag
  },
  "current_period_end": "2025-11-10" // When change will happen
}
```

**Interpretation:**

- User is on Basic Plan ($12) RIGHT NOW
- Downgrade to Free Plan is SCHEDULED for 2025-11-10
- Use `price_id` for current limits/features
- Use `previous_subscription.price_id` to show pending change to user

### After Downgrade Takes Effect

```json
{
  "price_id": "price_free", // ✅ NEW active plan
  "price": 0, // ✅ NEW price
  "previous_subscription": {
    "price_id": "price_basic", // 📜 History: previous plan
    "name": "Basic Plan"
    // No scheduled_at_period_end flag
  },
  "current_period_start": "2025-11-10", // New billing cycle
  "current_period_end": "2025-12-10"
}
```

**Interpretation:**

- User is NOW on Free Plan ($0)
- Was previously on Basic Plan (history)
- No pending changes

---

## API Response Examples

### Downgrade API Response (Immediate)

```json
{
  "success": true,
  "message": "Subscription downgraded successfully. Change will take effect at the end of current period.",
  "data": {
    "sub_id": "sub_xxx",
    "price_id": "price_basic", // Still current plan
    "price": 1200, // Still current price
    "type": "customer",
    "status": "active",
    "current_period_end": "2025-11-10" // When change happens
    // NOTE: previous_subscription not shown yet (webhook will add it)
  }
}
```

### Get Subscription Response (During Scheduled Period)

```json
{
  "sub_id": "sub_xxx",
  "price_id": "price_basic", // Current ACTIVE plan
  "price": 1200,
  "previous_subscription": {
    "price_id": "price_free", // PENDING plan
    "name": "Free Plan",
    "scheduled_at_period_end": true // Scheduled flag
  },
  "current_period_end": "2025-11-10"
}
```

**UI can show:** "You're on Basic Plan. Scheduled to downgrade to Free Plan on 2025-11-10"

---

## Frontend Integration

### Display Current vs Pending Plan

```typescript
const subscription = await api.getSubscription();

// Current active plan
const currentPlan = subscription.price_id;  // "price_basic"
const currentPrice = subscription.price;    // 1200

// Check for pending downgrade
if (subscription.previous_subscription?.scheduled_at_period_end) {
  const pendingPlan = subscription.previous_subscription.price_id;
  const pendingName = subscription.previous_subscription.name;
  const effectiveDate = subscription.current_period_end;

  // Show to user:
  console.log(`Current: ${currentPlan}`);
  console.log(`Scheduled: ${pendingName} on ${effectiveDate}`);

  // Show "Cancel Downgrade" button
  <button>Cancel Scheduled Downgrade</button>
}
```

### Cancel Scheduled Downgrade

```typescript
// User can upgrade before downgrade takes effect
POST /api/subscription/upgrade
{
  "price_id": "price_basic"  // Upgrade to current plan (cancels downgrade)
}

// This will:
// 1. Cancel the scheduled downgrade on Stripe
// 2. Clear the scheduled_at_period_end flag
// 3. Keep user on Basic Plan
```

---

## Log Examples

### Downgrade Scheduled

```
[DOWNGRADE API] Downgrade scheduled: sub_xxx → Free Plan at 2025-11-10
[DOWNGRADE API] User keeps Basic Plan until 2025-11-10
[subscription.updated] Plan change detected: price_basic → price_free
⚠️ [WEBHOOK] Downgrade SCHEDULED: price_basic ($12.00) → price_free ($0.00) at next cycle, NOT applying now
[WEBHOOK] Pending downgrade stored in DB, current plan price_basic stays active
✅ [WEBHOOK] Subscription saved
```

### Downgrade Takes Effect (At Period End)

```
[subscription.updated] Plan change detected: price_basic → price_free
✅ [WEBHOOK] Downgrade taking effect NOW: price_basic ($12.00) → price_free ($0.00)
[WEBHOOK] Saving sub_xxx: Price=0, Status=active, Periods=2025-11-10 → 2025-12-10
✅ [WEBHOOK] Subscription saved
[payment_succeeded] Updating periods for sub_xxx
✅ [payment_succeeded] Periods updated successfully
💰 [payment_succeeded] Renewal - resetting quota
✅ [payment_succeeded] Quota reset complete
```

---

## Summary

✅ **Downgrades are scheduled** - not immediate  
✅ **Database tracks pending downgrade** - `scheduled_at_period_end: true`  
✅ **Current plan stays active** - user keeps benefits until period end  
✅ **Downgrade applies at period end** - when billing cycle changes  
✅ **Webhooks detect and apply** - based on billing period change  
✅ **Clear logging** - easy to track scheduled vs active changes

---

## Status

✅ **Implementation Complete**  
✅ **Built Successfully**  
⚠️ **Restart Required to Test**

**Test it:** Schedule a downgrade, check database shows pending change with `scheduled_at_period_end: true`, verify current plan stays active!
