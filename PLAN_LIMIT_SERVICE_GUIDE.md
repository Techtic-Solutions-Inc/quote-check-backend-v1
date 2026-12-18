# Plan Limit Service - Common Reusable Service

## Overview

The `PlanLimitService` is a **common, reusable service** that provides plan limit checking functionality for both customers and vendors. It can be used across any module that needs to enforce subscription-based limits.

---

## 🎯 Purpose

- ✅ **Centralized** plan limit logic
- ✅ **Reusable** across all modules
- ✅ **Consistent** error handling
- ✅ **Type-safe** with proper interfaces
- ✅ **Role-aware** (customer vs vendor)

---

## 📦 Installation

### 1. Import in Your Module

```typescript
import { PlanLimitService } from "../../common/services/plan-limit.service";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanSchema } from "../../database/schemas/plan.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: Plan.name, schema: PlanSchema },
      // ... other schemas
    ]),
  ],
  providers: [YourService, PlanLimitService],
  exports: [PlanLimitService], // Export if other modules need it
})
export class YourModule {}
```

### 2. Inject in Your Service

```typescript
constructor(
  private planLimitService: PlanLimitService,
  // ... other dependencies
) {}
```

---

## 🔧 API Methods

### 1. `enforcePlanLimit()` - Enforce Limits (Recommended)

**Use when**: You want to **block** an action if the limit is exceeded.

```typescript
async enforcePlanLimit(
  userId: string,
  userRole: RoleEnum,
  currentCount: number,
  actionName: string = "action"
): Promise<void>
```

**Behavior**: Throws `ForbiddenException` if limit exceeded.

**Example Usage**:

```typescript
// Get current count
const currentCount = await this.getUploadCount(userId);

// Check and enforce limit (throws exception if exceeded)
await this.planLimitService.enforcePlanLimit(
  userId,
  userRole,
  currentCount,
  "quote upload"
);

// Continue with action...
```

---

### 2. `checkPlanLimit()` - Check Without Throwing

**Use when**: You want to **check** the limit but handle the result yourself.

```typescript
async checkPlanLimit(
  userId: string,
  userRole: RoleEnum,
  currentCount: number,
  actionName: string = "action"
): Promise<PlanLimitCheckResult>
```

**Returns**:

```typescript
{
  has_access: boolean;
  current_count: number;
  limit: number;
  remaining: number;
  plan_name: string;
  plan_id: string;
  subscription_id: string;
  error_message?: string;
  upgrade_message?: string;
}
```

**Example Usage**:

```typescript
const currentCount = await this.getUploadCount(userId);

const result = await this.planLimitService.checkPlanLimit(
  userId,
  userRole,
  currentCount,
  "quote upload"
);

if (!result.has_access) {
  return {
    allowed: false,
    message: result.error_message,
    limit: result.limit,
    current: result.current_count,
  };
}

// Continue with action...
```

---

### 3. `getUserPlanDetails()` - Get Plan Information

**Use when**: You need **detailed plan information** for the user.

```typescript
async getUserPlanDetails(
  userId: string,
  userRole: RoleEnum
): Promise<UserPlanDetails>
```

**Returns**:

```typescript
{
  subscription: SubscriptionDocument;
  plan: PlanDocument;
  limit: number;
  plan_name: string;
}
```

**Example Usage**:

```typescript
const planDetails = await this.planLimitService.getUserPlanDetails(
  userId,
  userRole
);

console.log(`User on ${planDetails.plan_name} with limit ${planDetails.limit}`);
```

---

### 4. `getUserPlanLimit()` - Get Just the Limit

**Use when**: You only need the **limit number**.

```typescript
async getUserPlanLimit(
  userId: string,
  userRole: RoleEnum
): Promise<number>
```

**Example Usage**:

```typescript
const limit = await this.planLimitService.getUserPlanLimit(userId, userRole);

console.log(`User limit: ${limit}`);
```

---

### 5. `getPlanLimitInfo()` - Get Display Information

**Use when**: You want to **display** plan information to the user.

```typescript
async getPlanLimitInfo(
  userId: string,
  userRole: RoleEnum
): Promise<{
  limit: number;
  plan_name: string;
  plan_type: string;
  subscription_status: string;
}>
```

**Example Usage**:

```typescript
const info = await this.planLimitService.getPlanLimitInfo(userId, userRole);

return {
  plan: info.plan_name,
  limit: info.limit,
  status: info.subscription_status,
};
```

---

### 6. `hasFeatureAccess()` - Check Feature Availability

**Use when**: You want to check if a **feature is available** (limit > 0).

```typescript
async hasFeatureAccess(
  userId: string,
  userRole: RoleEnum,
  featureName: string
): Promise<boolean>
```

**Example Usage**:

```typescript
const canUpload = await this.planLimitService.hasFeatureAccess(
  userId,
  userRole,
  "quote uploads"
);

if (!canUpload) {
  return { error: "Quote uploads not available in your plan" };
}
```

---

## 💡 Usage Examples

### Example 1: Quote Upload Service (Current Usage)

```typescript
async saveQuoteUpload(
  quoteUploadData: QuoteUploadDto,
  user: JWTUserPayload
): Promise<QuoteUploadResponseDto> {
  // Get current count
  const currentCount = await this.quoteUploadService.getQuoteUploadCount(
    user._id,
    user.role
  );

  // Enforce limit (throws if exceeded)
  await this.planLimitService.enforcePlanLimit(
    user._id,
    user.role,
    currentCount,
    "quote upload"
  );

  // Get plan details for response
  const planDetails = await this.planLimitService.getUserPlanDetails(
    user._id,
    user.role
  );

  // Continue with upload...
  const savedUpload = await this.quoteUploadModel.save(data);

  return {
    success: true,
    upload_id: savedUpload._id,
    remaining_uploads: planDetails.limit - currentCount - 1,
    plan_name: planDetails.plan_name,
    plan_limit: planDetails.limit,
  };
}
```

---

### Example 2: API Request Limiter

```typescript
@Injectable()
export class ApiRequestService {
  constructor(private planLimitService: PlanLimitService) {}

  async makeApiCall(
    userId: string,
    userRole: RoleEnum,
    endpoint: string
  ): Promise<any> {
    // Get current API call count
    const currentCount = await this.getApiCallCount(userId);

    // Check if user can make more API calls
    const result = await this.planLimitService.checkPlanLimit(
      userId,
      userRole,
      currentCount,
      "API call"
    );

    if (!result.has_access) {
      throw new ForbiddenException({
        message: "API call limit reached",
        current_count: result.current_count,
        limit: result.limit,
        plan_name: result.plan_name,
        upgrade_message: result.upgrade_message,
      });
    }

    // Make API call...
    const response = await this.httpService.get(endpoint);

    // Increment counter
    await this.incrementApiCallCount(userId);

    return response.data;
  }
}
```

---

### Example 3: Dashboard Widget

```typescript
@Injectable()
export class DashboardService {
  constructor(private planLimitService: PlanLimitService) {}

  async getDashboardData(
    userId: string,
    userRole: RoleEnum
  ): Promise<DashboardDto> {
    // Get plan information for display
    const planInfo = await this.planLimitService.getPlanLimitInfo(
      userId,
      userRole
    );

    // Get current usage
    const currentUploads = await this.getUploadCount(userId);

    return {
      plan: {
        name: planInfo.plan_name,
        type: planInfo.plan_type,
        status: planInfo.subscription_status,
      },
      usage: {
        uploads: {
          current: currentUploads,
          limit: planInfo.limit,
          remaining: Math.max(0, planInfo.limit - currentUploads),
          percentage: (currentUploads / planInfo.limit) * 100,
        },
      },
    };
  }
}
```

---

### Example 4: Feature Gate

```typescript
@Injectable()
export class FeatureService {
  constructor(private planLimitService: PlanLimitService) {}

  async exportData(userId: string, userRole: RoleEnum): Promise<any> {
    // Check if export feature is available
    const hasAccess = await this.planLimitService.hasFeatureAccess(
      userId,
      userRole,
      "data export"
    );

    if (!hasAccess) {
      throw new ForbiddenException(
        "Data export is not available in your plan. Please upgrade."
      );
    }

    // Proceed with export...
    return await this.generateExport(userId);
  }
}
```

---

### Example 5: Conditional UI Display

```typescript
@Injectable()
export class UserProfileService {
  constructor(private planLimitService: PlanLimitService) {}

  async getUserProfile(
    userId: string,
    userRole: RoleEnum
  ): Promise<UserProfileDto> {
    // Get plan details
    const planDetails = await this.planLimitService.getUserPlanDetails(
      userId,
      userRole
    );

    // Get current usage
    const currentCount = await this.getUsageCount(userId);

    return {
      user: await this.getUser(userId),
      subscription: {
        plan_name: planDetails.plan_name,
        features: {
          uploads: {
            limit: planDetails.limit,
            used: currentCount,
            available: planDetails.limit - currentCount,
            show_upgrade: currentCount >= planDetails.limit * 0.8, // 80% threshold
          },
        },
      },
    };
  }
}
```

---

## 🚨 Error Handling

### Exceptions Thrown

| Method                 | Exception            | When            |
| ---------------------- | -------------------- | --------------- |
| `enforcePlanLimit()`   | `ForbiddenException` | Limit exceeded  |
| `getUserPlanDetails()` | `ForbiddenException` | No subscription |
| `getUserPlanDetails()` | `NotFoundException`  | Plan not found  |
| `getUserPlanLimit()`   | `ForbiddenException` | No subscription |
| `getUserPlanLimit()`   | `NotFoundException`  | Plan not found  |

### Error Response Format

When `enforcePlanLimit()` throws:

```json
{
  "statusCode": 403,
  "message": {
    "success": false,
    "message": "Quote upload limit reached. Please upgrade your plan.",
    "current_count": 5,
    "limit": 5,
    "plan_name": "Free Plan",
    "upgrade_message": "Upgrade to a higher plan to increase your quote upload limit."
  },
  "error": "Forbidden"
}
```

### Catching Exceptions

```typescript
try {
  await this.planLimitService.enforcePlanLimit(
    userId,
    userRole,
    currentCount,
    "upload"
  );
} catch (error) {
  if (error instanceof ForbiddenException) {
    // Handle limit exceeded
    return {
      success: false,
      error: error.message,
    };
  }
  throw error; // Re-throw other errors
}
```

---

## 🎭 Role-Based Limits

### Customer Limits

Uses `plan.quote_uploads_count`

```typescript
// For customers (role: "user")
const limit = plan.quote_uploads_count;
```

### Vendor Limits

Uses `plan.vendor_quote_submissions_count`

```typescript
// For vendors (role: "vendor")
const limit = plan.vendor_quote_submissions_count;
```

---

## 📊 Plan Configuration

### Example Plans

```javascript
// Customer Free Plan
{
  name: "Customer Free Plan",
  type: "customer",
  quote_uploads_count: 5,        // ← Customer limit
  vendor_quote_submissions_count: 0,
  unit_amount: 0
}

// Customer Premium Plan
{
  name: "Premium Plan",
  type: "customer",
  quote_uploads_count: 50,       // ← Customer limit
  vendor_quote_submissions_count: 0,
  unit_amount: 2999
}

// Vendor Free Plan
{
  name: "Vendor Free Plan",
  type: "vendor",
  quote_uploads_count: 0,
  vendor_quote_submissions_count: 3,  // ← Vendor limit
  unit_amount: 0
}

// Vendor Premium Plan
{
  name: "Vendor Premium Plan",
  type: "vendor",
  quote_uploads_count: 0,
  vendor_quote_submissions_count: 100, // ← Vendor limit
  unit_amount: 4999
}
```

---

## 🧪 Testing

### Unit Test Example

```typescript
describe("PlanLimitService", () => {
  let service: PlanLimitService;
  let subscriptionModel: Model<SubscriptionDocument>;
  let planModel: Model<PlanDocument>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlanLimitService,
        {
          provide: getModelToken(Subscription.name),
          useValue: mockSubscriptionModel,
        },
        {
          provide: getModelToken(Plan.name),
          useValue: mockPlanModel,
        },
      ],
    }).compile();

    service = module.get<PlanLimitService>(PlanLimitService);
  });

  it("should enforce limit when exceeded", async () => {
    // Mock: user has limit of 5, used 5
    mockSubscriptionModel.findOne.mockResolvedValue({
      price_id: "price_123",
      status: "active",
    });
    mockPlanModel.findOne.mockResolvedValue({
      name: "Free Plan",
      quote_uploads_count: 5,
    });

    await expect(
      service.enforcePlanLimit("user_id", RoleEnum.USER, 5, "quote upload")
    ).rejects.toThrow(ForbiddenException);
  });

  it("should allow when under limit", async () => {
    mockSubscriptionModel.findOne.mockResolvedValue({
      price_id: "price_123",
      status: "active",
    });
    mockPlanModel.findOne.mockResolvedValue({
      name: "Premium Plan",
      quote_uploads_count: 50,
    });

    await expect(
      service.enforcePlanLimit("user_id", RoleEnum.USER, 10, "quote upload")
    ).resolves.not.toThrow();
  });
});
```

---

## 📈 Benefits

### 1. **DRY Principle**

- ✅ Write once, use everywhere
- ✅ No code duplication
- ✅ Single source of truth

### 2. **Consistency**

- ✅ Same error messages
- ✅ Same behavior across modules
- ✅ Same validation logic

### 3. **Maintainability**

- ✅ Fix bugs in one place
- ✅ Add features once
- ✅ Easy to test

### 4. **Type Safety**

- ✅ TypeScript interfaces
- ✅ Compile-time checks
- ✅ IntelliSense support

---

## 🔗 Integration Checklist

When integrating into a new module:

- [ ] Import `PlanLimitService` in module
- [ ] Add `Subscription` and `Plan` schemas to `MongooseModule.forFeature()`
- [ ] Inject `PlanLimitService` in service constructor
- [ ] Choose appropriate method (`enforcePlanLimit()` recommended)
- [ ] Get current usage count before checking limit
- [ ] Handle exceptions appropriately
- [ ] Include plan info in response (optional)
- [ ] Add logging for debugging
- [ ] Write tests

---

## 🚀 Migration Guide

### Migrating from Hardcoded Limits

**Before**:

```typescript
const userLimit = QUOTE_UPLOAD_LIMITS[DEFAULT_SUBSCRIPTION_TIER].total;

if (currentCount >= userLimit) {
  throw new ForbiddenException("Limit reached");
}
```

**After**:

```typescript
await this.planLimitService.enforcePlanLimit(
  userId,
  userRole,
  currentCount,
  "quote upload"
);
```

---

## 📝 Related Documentation

- **`QUOTE_UPLOAD_PLAN_LIMITS.md`** - Quote upload specific implementation
- **`FREE_PLAN_PROTECTION_RULES.md`** - Free plan rules
- **`SUBSCRIPTION_QUOTA_RESET_FLOW.md`** - Quota reset logic

---

## ✅ Summary

| Feature                 | Status |
| ----------------------- | ------ |
| Reusable across modules | ✅     |
| Role-based limits       | ✅     |
| Customer support        | ✅     |
| Vendor support          | ✅     |
| Error handling          | ✅     |
| Type-safe               | ✅     |
| Well-documented         | ✅     |
| Easy to integrate       | ✅     |
| Production-ready        | ✅     |

---

**File**: `src/common/services/plan-limit.service.ts`  
**Status**: ✅ Ready for Production  
**Date**: October 9, 2025  
**Version**: 1.0
