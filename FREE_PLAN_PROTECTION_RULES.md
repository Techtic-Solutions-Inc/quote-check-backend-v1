# Free Plan Protection Rules

## Overview

Free plans are protected with strict validation rules to maintain system integrity. This document explains the protection rules for free plan creation and modification.

---

## 🛡️ Protection Rules

### Rule 1: One Free Plan Per User Type

**Policy**: Only **ONE** free plan (unit_amount = 0) is allowed per user type (customer/vendor).

**Affected Operations**:

- ✅ **Create Plan**: Prevents duplicate free plans
- ✅ **Update Plan**: Prevents converting paid plans to free if free plan exists

**Rationale**:

- Ensures consistent free tier experience
- Prevents confusion with multiple free options
- Simplifies subscription logic

---

### Rule 2: Free Plan Prices Are Immutable

**Policy**: Free plan prices **cannot** be changed from $0.00 to any other amount.

**Affected Operations**:

- ✅ **Update Plan**: Blocks price changes for free plans

**Rationale**:

- Free plans serve as the base tier
- Users on free plans expect them to remain free
- Changing free plan prices would break subscription logic

---

### Rule 3: Users Cannot Cancel Free Plans

**Policy**: Users **cannot** cancel their subscription if on a free plan.

**Affected Operations**:

- ✅ **Cancel Subscription**: Rejects cancellation for free plans

**Rationale**:

- Free plans are the lowest tier (nowhere to downgrade)
- Users must have an active subscription
- See `FREE_PLAN_CANCELLATION_POLICY.md` for details

---

## 📝 API Behavior

### Create Plan API

**Endpoint**: `POST /api/admin/subscription-plans`

#### ✅ Success Case: First Free Plan

**Request**:

```json
{
  "name": "Free Plan",
  "description": "Free plan for customers",
  "type": "customer",
  "unit_amount": 0,
  "currency": "usd",
  "recurring_interval": "month",
  "quote_uploads_count": 5
}
```

**Response** (201 Created):

```json
{
  "success": true,
  "status_code": 201,
  "message": "Plan created successfully",
  "data": {
    "_id": "plan_xxx",
    "name": "Free Plan",
    "type": "customer",
    "unit_amount": 0
  }
}
```

---

#### ❌ Error Case: Duplicate Free Plan

**Request**:

```json
{
  "name": "Another Free Plan",
  "type": "customer",
  "unit_amount": 0,
  ...
}
```

**Response** (400 Bad Request):

```json
{
  "success": false,
  "status_code": 400,
  "message": "A free plan already exists for customer users. Only one free plan per user type is allowed. Existing plan: \"Free Plan\" (plan_xxx)",
  "timestamp": "2025-10-09T12:00:00.000Z"
}
```

---

### Update Plan API

**Endpoint**: `PATCH /api/admin/subscription-plans/:id`

#### ❌ Error Case 1: Changing Free Plan Price

**Request** (Trying to change free plan to $9.99):

```json
{
  "unit_amount": 999
}
```

**Response** (400 Bad Request):

```json
{
  "success": false,
  "status_code": 400,
  "message": "Cannot change the price of a free plan. Free plans must remain at $0.00. Plan \"Free Plan\" is a free customer plan and cannot be converted to a paid plan.",
  "timestamp": "2025-10-09T12:00:00.000Z"
}
```

---

#### ❌ Error Case 2: Converting Paid to Free (Duplicate)

**Request** (Trying to convert Premium to Free when Free already exists):

```json
{
  "unit_amount": 0
}
```

**Response** (400 Bad Request):

```json
{
  "success": false,
  "status_code": 400,
  "message": "Cannot convert this plan to a free plan. A free plan already exists for customer users: \"Free Plan\" (plan_xxx). Only one free plan per user type is allowed.",
  "timestamp": "2025-10-09T12:00:00.000Z"
}
```

---

#### ✅ Success Case: Updating Free Plan Name/Description

**Request** (Updating non-price fields):

```json
{
  "name": "Customer Free Plan",
  "description": "Updated description",
  "quote_uploads_count": 10
}
```

**Response** (200 OK):

```json
{
  "success": true,
  "status_code": 200,
  "message": "Plan updated successfully",
  "data": {
    "_id": "plan_xxx",
    "name": "Customer Free Plan",
    "unit_amount": 0,
    "quote_uploads_count": 10
  }
}
```

---

## 🧪 Testing Scenarios

### Test Case 1: Create First Free Plan ✅

```
Given: No free plan exists for customer type
When: Admin creates free plan (unit_amount = 0, type = customer)
Then:
  - Status: 201 Created
  - Free plan created successfully
```

---

### Test Case 2: Create Duplicate Free Plan ❌

```
Given: Free plan already exists for customer type
When: Admin tries to create another free plan (unit_amount = 0, type = customer)
Then:
  - Status: 400 Bad Request
  - Error: "A free plan already exists for customer users..."
  - No plan created
```

---

### Test Case 3: Create Free Plan for Different Type ✅

```
Given: Free plan exists for customer type
When: Admin creates free plan for vendor type (unit_amount = 0, type = vendor)
Then:
  - Status: 201 Created
  - Vendor free plan created successfully
  - Two free plans now exist (one per type)
```

---

### Test Case 4: Update Free Plan Price ❌

```
Given: Free plan exists (unit_amount = 0)
When: Admin tries to update unit_amount to 999
Then:
  - Status: 400 Bad Request
  - Error: "Cannot change the price of a free plan..."
  - Price remains at 0
```

---

### Test Case 5: Update Free Plan Name ✅

```
Given: Free plan exists
When: Admin updates name or description (not price)
Then:
  - Status: 200 OK
  - Non-price fields updated successfully
  - Price remains at 0
```

---

### Test Case 6: Convert Paid to Free (No Existing Free) ✅

```
Given: No free plan exists for customer type
      Premium plan exists (unit_amount = 2999)
When: Admin updates Premium plan unit_amount to 0
Then:
  - Status: 200 OK
  - Premium plan converted to free plan
  - Warning logged about conversion
```

---

### Test Case 7: Convert Paid to Free (Free Exists) ❌

```
Given: Free plan already exists for customer type
       Premium plan exists (unit_amount = 2999)
When: Admin tries to update Premium plan unit_amount to 0
Then:
  - Status: 400 Bad Request
  - Error: "Cannot convert this plan to a free plan..."
  - Premium plan remains paid
```

---

## 💻 Backend Implementation

### Create Plan Validation

**Location**: `src/modules/subscription/subscription.service.ts` (Lines 68-86)

```typescript
// Check if trying to create a free plan (unit_amount = 0)
if (createPlanDto.unit_amount === 0) {
  // Check if a free plan already exists for this type
  const existingFreePlan = await this.planModel.findOne({
    unit_amount: 0,
    type: createPlanDto.type,
    status: PlanStatusEnum.ACTIVE,
  });

  if (existingFreePlan) {
    throw new BadRequestException(
      `A free plan already exists for ${createPlanDto.type} users...`
    );
  }
}
```

---

### Update Plan Validation

**Location**: `src/modules/subscription/subscription.service.ts` (Lines 239-267)

```typescript
// Check if this is a free plan
const isFreePlan = plan.unit_amount === 0;

// Prevent changing the price of free plans
if (
  isFreePlan &&
  updatePlanDto.unit_amount !== undefined &&
  updatePlanDto.unit_amount !== 0
) {
  throw new BadRequestException(`Cannot change the price of a free plan...`);
}

// Prevent changing a paid plan to free if free plan already exists
if (!isFreePlan && updatePlanDto.unit_amount === 0) {
  const existingFreePlan = await this.planModel.findOne({
    unit_amount: 0,
    type: plan.type,
    status: PlanStatusEnum.ACTIVE,
    _id: { $ne: plan._id },
  });

  if (existingFreePlan) {
    throw new BadRequestException(`Cannot convert this plan to a free plan...`);
  }
}
```

---

## 📊 System State

### Expected Database State

| User Type | Free Plans | Paid Plans | Total |
| --------- | ---------- | ---------- | ----- |
| Customer  | 1 (max)    | Multiple   | N     |
| Vendor    | 1 (max)    | Multiple   | N     |

### Valid Configurations

✅ **Valid**:

- 1 customer free plan + N customer paid plans
- 1 vendor free plan + N vendor paid plans
- 1 customer free + 1 vendor free + any paid plans

❌ **Invalid**:

- 2+ customer free plans
- 2+ vendor free plans
- Free plan with unit_amount ≠ 0

---

## 🔍 Database Queries

### Check Free Plans Status

```javascript
// Count free plans by type
db.plans.aggregate([
  { $match: { unit_amount: 0, status: "active" } },
  { $group: { _id: "$type", count: { $sum: 1 } } },
]);

// Expected result:
// [
//   { _id: "customer", count: 1 },
//   { _id: "vendor", count: 1 }
// ]
```

### Find All Free Plans

```javascript
db.plans
  .find({
    unit_amount: 0,
    status: "active",
  })
  .pretty();
```

### Verify No Duplicate Free Plans

```javascript
// This should return 0 for each type
db.plans.aggregate([
  { $match: { unit_amount: 0, status: "active" } },
  { $group: { _id: "$type", count: { $sum: 1 } } },
  { $match: { count: { $gt: 1 } } },
]);
```

---

## 🚨 Error Messages Reference

| Scenario                     | Error Message                                                                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicate free plan (create) | "A free plan already exists for {type} users. Only one free plan per user type is allowed. Existing plan: \"{name}\" ({id})"                             |
| Change free plan price       | "Cannot change the price of a free plan. Free plans must remain at $0.00. Plan \"{name}\" is a free {type} plan and cannot be converted to a paid plan." |
| Convert to free (duplicate)  | "Cannot convert this plan to a free plan. A free plan already exists for {type} users: \"{name}\" ({id}). Only one free plan per user type is allowed."  |
| Cancel free plan             | "Cannot cancel free plan subscription. Free plans are the base tier and cannot be canceled."                                                             |

---

## 🛠️ Admin Operations

### What Admins CAN Do

✅ Update free plan name
✅ Update free plan description
✅ Update free plan quotas (quote_uploads_count, etc.)
✅ Update free plan bullet points
✅ Deactivate/activate free plan
✅ Create paid plans (any price > 0)

### What Admins CANNOT Do

❌ Create duplicate free plans for same type
❌ Change free plan price from $0 to any other amount
❌ Convert paid plan to free if free plan exists
❌ Delete the only free plan (should deactivate instead)

---

## 📋 Best Practices

### When Setting Up New Environment

1. ✅ Run free plan seeder first
2. ✅ Verify one free plan per type exists
3. ✅ Create paid plans after free plans
4. ✅ Test cancellation flow (paid → free)

### When Managing Plans

1. ✅ Keep free plans simple and consistent
2. ✅ Update quotas carefully (affects all free users)
3. ✅ Use deactivate instead of delete for free plans
4. ✅ Document any free plan changes

### When Debugging

1. Check free plan count: Should be exactly 2 (customer + vendor)
2. Verify free plan prices: Should be 0
3. Check for inactive free plans: Might cause issues
4. Verify Stripe sync: Free plans should exist in Stripe

---

## 🔗 Related Documentation

- **`FREE_PLAN_CANCELLATION_POLICY.md`** - User cancellation restrictions
- **`CANCELLATION_RESTRICTION_SUMMARY.md`** - Cancellation implementation
- **`FREE_PLAN_SEEDER_README.md`** - How free plans are seeded
- **`SUBSCRIPTION_MANAGEMENT_FLOW.md`** - Complete subscription flows

---

## ✅ Implementation Checklist

- [x] Validate no duplicate free plans on create
- [x] Prevent free plan price changes on update
- [x] Check duplicate before converting paid to free
- [x] Update API controller documentation
- [x] Add proper error messages
- [x] Create comprehensive documentation
- [x] No linter errors
- [x] Backward compatible

---

## 📞 Support Scenarios

### Admin asks: "Why can't I create another free plan?"

> "The system allows only one free plan per user type (customer/vendor) to maintain consistency. You already have a free plan for {type} users. If you need to modify it, please update the existing free plan instead of creating a new one."

### Admin asks: "Why can't I change the free plan to $9.99?"

> "Free plans must remain at $0.00 to maintain system integrity. If you want to create a $9.99 plan, please create a new paid plan instead. Users on free plans will need to upgrade to the new paid plan, which maintains proper subscription flow."

### Admin asks: "How do I replace the free plan?"

> "To replace a free plan:
>
> 1. Create a new plan with a different name and $0.00 price
> 2. Deactivate the old free plan
> 3. Users will automatically use the new free plan
>
> Note: The system will reject creation if an active free plan exists. You must deactivate the old one first."

---

**Status**: ✅ Fully Implemented & Protected  
**Date**: October 9, 2025  
**Version**: 1.0
