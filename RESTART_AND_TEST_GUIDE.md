# Restart and Test Guide

## ⚠️ CRITICAL: Restart Required

The Mongoose pre-save hook will ONLY work after restarting the application!

---

## How to Restart

### Option 1: If running in terminal (Ctrl+C to stop)

```bash
# Stop current process
Ctrl+C

# Start again
cd /home/techtic/quote-check-backend
npm run start:dev
```

### Option 2: If running as background process

```bash
# Find and kill the process
pkill -f "nest start"

# OR find the PID and kill it
ps aux | grep "nest start"
kill <PID>

# Start again
npm run start:dev
```

---

## What to Watch in Logs

### Simplified Log Format

```
[UPGRADE API] Stripe upgrade initiated: sub_xxx → Premium Plan ($29.99)
[WEBHOOK] Processing subscription sub_xxx, skip_periods: true
[WEBHOOK] Saving sub_xxx: Price=2999, Status=active, Periods=2025-10-10 → 2025-11-10
✅ [WEBHOOK] Subscription saved
✅ [WEBHOOK] DB verified: 2025-10-10 → 2025-11-10
[invoice.finalized] Updating periods for sub_xxx
✅ [invoice.finalized] Periods updated successfully
💰 [invoice.payment_succeeded] Upgrade payment - resetting quota
✅ [invoice.payment_succeeded] Quota reset complete
```

### If Mongoose Hook Blocks Bad Data (Good!)

```
❌ [WEBHOOK] ABORT SAVE: Identical periods 2025-10-10T09:55:17.014Z, subscription NOT saved
```

OR

```
❌ MONGOOSE PRE-SAVE HOOK BLOCKED: Attempted to save subscription sub_xxx with IDENTICAL billing periods!
Error: SAVE OPERATION BLOCKED
```

**This is GOOD** - it means protection is working!

---

## Test Checklist

### Test 1: User Registration

```bash
POST /api/auth/register
{
  "email": "test@example.com",
  "password": "Test123!",
  "first_name": "Test",
  "last_name": "User"
}

# Check logs for:
[FREE SUBSCRIPTION] Stripe returned periods - Start: X, End: Y
✅ [FREE SUBSCRIPTION] Creating subscription with valid dates

# Check database:
db.subscriptions.findOne({ user_id: ObjectId("...") })
# Verify: current_period_start !== current_period_end
```

### Test 2: Upgrade Subscription

```bash
POST /api/subscription/upgrade
{
  "price_id": "price_premium"
}

# Check logs for:
✅ [UPGRADE API] Stripe upgrade initiated
📨 [UPGRADE API] Webhooks will update database
# Wait 1-3 seconds
✅ [WEBHOOK] Subscription saved
✅ [invoice.payment_succeeded] Quota reset complete

# Check database:
db.subscriptions.findOne({ sub_id: "sub_xxx" })
# Verify:
# - price updated to new plan
# - current_period_start !== current_period_end
# - status = active
```

### Test 3: Downgrade Subscription

```bash
POST /api/subscription/downgrade
{
  "price_id": "price_basic"
}

# Check logs for:
✅ [DOWNGRADE API] Downgrade scheduled
📨 [DOWNGRADE API] User keeps Current Plan until [date]

# Check database immediately:
db.subscriptions.findOne({ sub_id: "sub_xxx" })
# Verify: price still shows current plan (NOT downgraded yet)

# Wait until period end, then check again:
# Verify: price updated to downgraded plan
```

### Test 4: Check for Corruption

```javascript
// This should return 0
db.subscriptions
  .find({
    $expr: { $eq: ["$current_period_start", "$current_period_end"] },
  })
  .count();
```

---

## Troubleshooting

### If Identical Dates Still Appear

1. **Check if Mongoose hook fired:**

   ```bash
   grep "MONGOOSE PRE-SAVE HOOK" logs/application.log
   ```

   - If you see this, the hook IS working but the error is being caught
   - Look for try-catch blocks that might be ignoring the error

2. **Check which webhook is the culprit:**

   ```bash
   grep -B 5 "CORRUPTION IN DB" logs/application.log
   ```

   - This will show which code path saved the bad data

3. **Check if application restarted:**

   ```bash
   ps aux | grep "nest start"
   ```

   - If PID is old, restart didn't work

4. **Manually fix corrupted data:**
   ```javascript
   // Run the fix script from COMPLETE_FIX_SUMMARY.md
   ```

---

## Success Criteria

✅ API calls return immediately (< 100ms)  
✅ Webhooks update database within 1-3 seconds  
✅ No subscriptions with identical billing periods  
✅ Logs show clear tracking of each operation  
✅ Mongoose hook never fires (all data is valid)  
✅ Post-save verification always passes

---

## Quick Reference: Log Grep Commands

```bash
# Watch all important logs
tail -f logs/application.log | grep -E "UPGRADE API|DOWNGRADE API|WEBHOOK|invoice"

# Check for errors
grep -E "❌|REJECTED|ABORT|BLOCKED|CORRUPTION" logs/application.log | tail -20

# Check for successes
grep "✅" logs/application.log | tail -20

# Find subscription updates
grep "sub_1SGcvfHPUGxOInJMMUg3ImTZ" logs/application.log
```

---

**Status:** ✅ Code compiled, ready to restart and test  
**Action Required:** RESTART APPLICATION  
**Expected Result:** No more identical billing period dates
