# Public Plans API - No Authentication Required

## Overview

The `/api/subscription/plans` endpoint is now **public** and does not require authentication. This allows anyone to view available subscription plans before signing up.

---

## 🔓 Public Endpoint

### GET `/api/subscription/plans`

**Status**: ✅ Public - No authentication required

**Purpose**: Allow users to view subscription plans before creating an account

**Query Parameters**:

- `type` (required): User type - either `customer` or `vendor`

---

## 📝 API Documentation

### Endpoint Details

```
GET /api/subscription/plans?type=customer
GET /api/subscription/plans?type=vendor
```

**Authentication**: ❌ Not required (Public endpoint)

**Query Parameters**:
| Parameter | Type | Required | Values | Description |
|-----------|------|----------|--------|-------------|
| `type` | string | ✅ Yes | `customer` or `vendor` | User type to filter plans |

---

## 📊 Request Examples

### Example 1: Get Customer Plans

**Request**:

```bash
curl -X GET "https://api.example.com/api/subscription/plans?type=customer"
```

**Response** (200 OK):

```json
{
  "success": true,
  "status_code": 200,
  "message": "Customer plans retrieved successfully",
  "data": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "name": "Free Plan",
      "description": "Basic plan with limited features",
      "type": "customer",
      "unit_amount": 0,
      "unit_amount_decimal": "0.00",
      "currency": "usd",
      "recurring_interval": "month",
      "quote_uploads_count": 5,
      "vendor_quote_submissions_count": 0,
      "bullet_points": [
        "5 quote uploads per month",
        "Basic support",
        "Community access"
      ],
      "status": "active",
      "created_at": "2025-01-01T00:00:00.000Z",
      "updated_at": "2025-01-01T00:00:00.000Z"
    },
    {
      "_id": "507f1f77bcf86cd799439012",
      "name": "Premium Plan",
      "description": "Full-featured plan for power users",
      "type": "customer",
      "unit_amount": 2999,
      "unit_amount_decimal": "29.99",
      "currency": "usd",
      "recurring_interval": "month",
      "quote_uploads_count": 50,
      "vendor_quote_submissions_count": 0,
      "bullet_points": [
        "50 quote uploads per month",
        "Priority support",
        "Advanced analytics",
        "API access"
      ],
      "status": "active",
      "created_at": "2025-01-01T00:00:00.000Z",
      "updated_at": "2025-01-01T00:00:00.000Z"
    }
  ],
  "type": "customer",
  "timestamp": "2025-10-09T12:00:00.000Z"
}
```

---

### Example 2: Get Vendor Plans

**Request**:

```bash
curl -X GET "https://api.example.com/api/subscription/plans?type=vendor"
```

**Response** (200 OK):

```json
{
  "success": true,
  "status_code": 200,
  "message": "Vendor plans retrieved successfully",
  "data": [
    {
      "_id": "507f1f77bcf86cd799439013",
      "name": "Vendor Free Plan",
      "description": "Basic plan for vendors",
      "type": "vendor",
      "unit_amount": 0,
      "unit_amount_decimal": "0.00",
      "currency": "usd",
      "recurring_interval": "month",
      "quote_uploads_count": 0,
      "vendor_quote_submissions_count": 3,
      "bullet_points": [
        "3 quote submissions per month",
        "Basic vendor dashboard",
        "Lead notifications"
      ],
      "status": "active"
    },
    {
      "_id": "507f1f77bcf86cd799439014",
      "name": "Vendor Premium Plan",
      "description": "Premium plan for professional vendors",
      "type": "vendor",
      "unit_amount": 4999,
      "unit_amount_decimal": "49.99",
      "currency": "usd",
      "recurring_interval": "month",
      "quote_uploads_count": 0,
      "vendor_quote_submissions_count": 100,
      "bullet_points": [
        "100 quote submissions per month",
        "Premium vendor dashboard",
        "Priority lead matching",
        "Advanced analytics"
      ],
      "status": "active"
    }
  ],
  "type": "vendor",
  "timestamp": "2025-10-09T12:00:00.000Z"
}
```

---

### Example 3: Missing Type Parameter

**Request**:

```bash
curl -X GET "https://api.example.com/api/subscription/plans"
```

**Response** (400 Bad Request):

```json
{
  "statusCode": 400,
  "message": "Invalid type parameter. Must be either \"customer\" or \"vendor\".",
  "error": "Bad Request"
}
```

---

### Example 4: Invalid Type Parameter

**Request**:

```bash
curl -X GET "https://api.example.com/api/subscription/plans?type=admin"
```

**Response** (400 Bad Request):

```json
{
  "statusCode": 400,
  "message": "Invalid type parameter. Must be either \"customer\" or \"vendor\".",
  "error": "Bad Request"
}
```

---

## 💻 Frontend Implementation

### React/Next.js Example

```typescript
import { useState, useEffect } from 'react';

interface Plan {
  _id: string;
  name: string;
  description: string;
  type: string;
  unit_amount: number;
  unit_amount_decimal: string;
  currency: string;
  recurring_interval: string;
  quote_uploads_count: number;
  vendor_quote_submissions_count: number;
  bullet_points: string[];
  status: string;
}

interface PlansResponse {
  success: boolean;
  status_code: number;
  message: string;
  data: Plan[];
  type: string;
  timestamp: string;
}

// Public hook - no authentication needed
export function usePublicPlans(userType: 'customer' | 'vendor') {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchPlans = async () => {
      try {
        setLoading(true);
        const response = await fetch(
          `/api/subscription/plans?type=${userType}`
        );

        if (!response.ok) {
          throw new Error('Failed to fetch plans');
        }

        const data: PlansResponse = await response.json();
        setPlans(data.data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchPlans();
  }, [userType]);

  return { plans, loading, error };
}

// Usage in component
function PricingPage({ userType }: { userType: 'customer' | 'vendor' }) {
  const { plans, loading, error } = usePublicPlans(userType);

  if (loading) return <div>Loading plans...</div>;
  if (error) return <div>Error: {error}</div>;

  return (
    <div className="pricing-page">
      <h1>{userType === 'customer' ? 'Customer' : 'Vendor'} Plans</h1>

      <div className="plans-grid">
        {plans.map((plan) => (
          <div key={plan._id} className="plan-card">
            <h3>{plan.name}</h3>
            <p className="price">
              ${plan.unit_amount_decimal}/{plan.recurring_interval}
            </p>
            <p className="description">{plan.description}</p>

            <ul className="features">
              {plan.bullet_points.map((point, idx) => (
                <li key={idx}>{point}</li>
              ))}
            </ul>

            <div className="plan-limits">
              {userType === 'customer' ? (
                <span>{plan.quote_uploads_count} quote uploads/month</span>
              ) : (
                <span>{plan.vendor_quote_submissions_count} quote submissions/month</span>
              )}
            </div>

            <button onClick={() => handleSelectPlan(plan)}>
              {plan.unit_amount === 0 ? 'Start Free' : 'Subscribe'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
```

---

### Vue.js Example

```vue
<template>
  <div class="pricing-page">
    <h1>{{ userType === "customer" ? "Customer" : "Vendor" }} Plans</h1>

    <div v-if="loading">Loading plans...</div>
    <div v-else-if="error">Error: {{ error }}</div>

    <div v-else class="plans-grid">
      <div v-for="plan in plans" :key="plan._id" class="plan-card">
        <h3>{{ plan.name }}</h3>
        <p class="price">
          ${{ plan.unit_amount_decimal }}/{{ plan.recurring_interval }}
        </p>
        <p>{{ plan.description }}</p>

        <ul>
          <li v-for="(point, idx) in plan.bullet_points" :key="idx">
            {{ point }}
          </li>
        </ul>

        <button @click="selectPlan(plan)">
          {{ plan.unit_amount === 0 ? "Start Free" : "Subscribe" }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from "vue";

interface Plan {
  _id: string;
  name: string;
  description: string;
  unit_amount: number;
  unit_amount_decimal: string;
  quote_uploads_count: number;
  vendor_quote_submissions_count: number;
  bullet_points: string[];
}

const props = defineProps<{
  userType: "customer" | "vendor";
}>();

const plans = ref<Plan[]>([]);
const loading = ref(true);
const error = ref<string | null>(null);

const fetchPlans = async () => {
  try {
    loading.value = true;
    const response = await fetch(
      `/api/subscription/plans?type=${props.userType}`
    );

    if (!response.ok) {
      throw new Error("Failed to fetch plans");
    }

    const data = await response.json();
    plans.value = data.data;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  fetchPlans();
});
</script>
```

---

### Vanilla JavaScript Example

```javascript
// Fetch plans without authentication
async function fetchPublicPlans(userType) {
  try {
    const response = await fetch(`/api/subscription/plans?type=${userType}`);

    if (!response.ok) {
      throw new Error("Failed to fetch plans");
    }

    const data = await response.json();
    return data.data; // Array of plans
  } catch (error) {
    console.error("Error fetching plans:", error);
    throw error;
  }
}

// Usage
fetchPublicPlans("customer").then((plans) => {
  console.log("Customer plans:", plans);
  displayPlans(plans);
});

fetchPublicPlans("vendor").then((plans) => {
  console.log("Vendor plans:", plans);
  displayPlans(plans);
});
```

---

## 🎯 Use Cases

### Use Case 1: Public Pricing Page

**Scenario**: Show pricing to visitors before they sign up

```typescript
// No authentication needed!
const customerPlans = await fetch('/api/subscription/plans?type=customer');
const vendorPlans = await fetch('/api/subscription/plans?type=vendor');

// Display both on pricing page with tabs
<Tabs>
  <Tab label="For Customers">
    <PlanCards plans={customerPlans} />
  </Tab>
  <Tab label="For Vendors">
    <PlanCards plans={vendorPlans} />
  </Tab>
</Tabs>
```

---

### Use Case 2: Marketing Landing Page

**Scenario**: Show specific plan for marketing campaign

```typescript
// Landing page for customer acquisition
const plans = await fetch('/api/subscription/plans?type=customer');
const premiumPlan = plans.data.find(p => p.name === 'Premium Plan');

// Show premium plan features
<MarketingHero
  plan={premiumPlan}
  price={premiumPlan.unit_amount_decimal}
  features={premiumPlan.bullet_points}
/>
```

---

### Use Case 3: Sign-Up Flow Plan Selection

**Scenario**: Let users choose plan during registration

```typescript
// Step 1: User selects role (customer/vendor)
const userType = selectedRole === 'user' ? 'customer' : 'vendor';

// Step 2: Fetch plans for that role
const response = await fetch(`/api/subscription/plans?type=${userType}`);
const { data: plans } = await response.json();

// Step 3: Show plan selection
<PlanSelector
  plans={plans}
  onSelect={(planId) => proceedToSignup(planId)}
/>
```

---

### Use Case 4: Compare Plans Widget

**Scenario**: Show plan comparison table

```typescript
async function loadPlanComparison() {
  const [customerRes, vendorRes] = await Promise.all([
    fetch("/api/subscription/plans?type=customer"),
    fetch("/api/subscription/plans?type=vendor"),
  ]);

  const customerPlans = await customerRes.json();
  const vendorPlans = await vendorRes.json();

  return {
    customer: customerPlans.data,
    vendor: vendorPlans.data,
  };
}
```

---

## 🔐 Security Considerations

### What's Safe to Expose Publicly?

✅ **Safe to show**:

- Plan names
- Descriptions
- Prices
- Features (bullet points)
- Upload/submission counts
- Currency and billing interval
- Plan status (active/inactive)

❌ **Not exposed** (not in this endpoint):

- User-specific subscription details
- Payment methods
- Billing history
- Customer IDs
- Personal information

### Why This is Safe

1. **Read-only**: No data modification
2. **Public information**: Prices should be transparent
3. **No sensitive data**: No user or payment info
4. **Business requirement**: Users need to see plans before signup
5. **Standard practice**: Most SaaS pricing pages are public

---

## 🎨 UI/UX Recommendations

### 1. Plan Cards Layout

```jsx
<div className="plan-card">
  <div className="plan-header">
    <h3>{plan.name}</h3>
    {plan.unit_amount === 0 && <span className="badge">Free</span>}
    {plan.recommended && <span className="badge">Popular</span>}
  </div>

  <div className="plan-price">
    <span className="amount">${plan.unit_amount_decimal}</span>
    <span className="interval">/{plan.recurring_interval}</span>
  </div>

  <p className="description">{plan.description}</p>

  <ul className="features">
    {plan.bullet_points.map((point) => (
      <li key={point}>
        <CheckIcon /> {point}
      </li>
    ))}
  </ul>

  <div className="plan-limits">
    {type === "customer" && (
      <span>📊 {plan.quote_uploads_count} quote uploads</span>
    )}
    {type === "vendor" && (
      <span>📝 {plan.vendor_quote_submissions_count} quote submissions</span>
    )}
  </div>

  <button className="select-plan-btn">
    {plan.unit_amount === 0
      ? "Get Started Free"
      : `Subscribe for $${plan.unit_amount_decimal}`}
  </button>
</div>
```

---

### 2. Role Toggle

```jsx
<div className="pricing-page">
  <div className="role-selector">
    <button
      className={userType === "customer" ? "active" : ""}
      onClick={() => setUserType("customer")}
    >
      For Customers
    </button>
    <button
      className={userType === "vendor" ? "active" : ""}
      onClick={() => setUserType("vendor")}
    >
      For Vendors
    </button>
  </div>

  <PlanGrid plans={plans} type={userType} />
</div>
```

---

### 3. Comparison Table

```jsx
<table className="plan-comparison">
  <thead>
    <tr>
      <th>Feature</th>
      {plans.map((plan) => (
        <th key={plan._id}>{plan.name}</th>
      ))}
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Price</td>
      {plans.map((plan) => (
        <td key={plan._id}>
          ${plan.unit_amount_decimal}/{plan.recurring_interval}
        </td>
      ))}
    </tr>
    <tr>
      <td>Upload Limit</td>
      {plans.map((plan) => (
        <td key={plan._id}>
          {type === "customer"
            ? plan.quote_uploads_count
            : plan.vendor_quote_submissions_count}
        </td>
      ))}
    </tr>
    {/* More comparison rows... */}
  </tbody>
</table>
```

---

## 🧪 Testing

### Manual Testing

```bash
# Test customer plans
curl "http://localhost:3000/api/subscription/plans?type=customer"

# Test vendor plans
curl "http://localhost:3000/api/subscription/plans?type=vendor"

# Test missing parameter
curl "http://localhost:3000/api/subscription/plans"
# Expected: 400 error

# Test invalid parameter
curl "http://localhost:3000/api/subscription/plans?type=invalid"
# Expected: 400 error
```

---

### Automated Tests

```typescript
describe("GET /api/subscription/plans (Public)", () => {
  it("should return customer plans without authentication", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/subscription/plans?type=customer")
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toBeInstanceOf(Array);
    expect(response.body.type).toBe("customer");
  });

  it("should return vendor plans without authentication", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/subscription/plans?type=vendor")
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toBeInstanceOf(Array);
    expect(response.body.type).toBe("vendor");
  });

  it("should reject missing type parameter", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/subscription/plans")
      .expect(400);

    expect(response.body.message).toContain("Invalid type parameter");
  });

  it("should reject invalid type parameter", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/subscription/plans?type=admin")
      .expect(400);

    expect(response.body.message).toContain("Invalid type parameter");
  });

  it("should only return active plans", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/subscription/plans?type=customer")
      .expect(200);

    response.body.data.forEach((plan) => {
      expect(plan.status).toBe("active");
    });
  });

  it("should only return plans matching the type", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/subscription/plans?type=customer")
      .expect(200);

    response.body.data.forEach((plan) => {
      expect(plan.type).toBe("customer");
    });
  });
});
```

---

## 📋 Migration Notes

### Backward Compatibility

✅ **Backward Compatible**: Existing authenticated endpoints still work

**Old authenticated endpoint** (still works):

```typescript
// For logged-in users, can also use /api/subscription/current
GET / api / subscription / current;
Authorization: Bearer<token>;
```

**New public endpoint**:

```typescript
// For anyone (no auth required)
GET /api/subscription/plans?type=customer
GET /api/subscription/plans?type=vendor
```

---

## 🚨 Important Notes

### CORS Configuration

Make sure your CORS configuration allows public access:

```typescript
// In main.ts
app.enableCors({
  origin: [
    "http://localhost:3000",
    "https://yourfrontend.com",
    "https://marketing.yoursite.com", // Marketing pages
  ],
  credentials: true,
});
```

### Rate Limiting

Consider adding rate limiting for public endpoints:

```typescript
// In main.ts or controller
import { ThrottlerGuard } from '@nestjs/throttler';

@UseGuards(ThrottlerGuard)
@Get('plans')
async getPublicPlans() {
  // Limited to prevent abuse
}
```

---

## 🔍 Monitoring

### Metrics to Track

| Metric                        | Purpose                |
| ----------------------------- | ---------------------- |
| Public plan requests          | Understand traffic     |
| Customer vs Vendor ratio      | User type distribution |
| Plans viewed before signup    | Conversion funnel      |
| Invalid type parameter errors | API misuse             |

### Log Messages

```
[UserSubscriptionController] Customer plans retrieved successfully
[UserSubscriptionController] Vendor plans retrieved successfully
[UserSubscriptionController] Invalid type parameter: admin
```

---

## 📚 Related Documentation

- **`SUBSCRIPTION_MANAGEMENT_FLOW.md`** - Complete subscription flows
- **`FREE_PLAN_PROTECTION_RULES.md`** - Free plan rules
- **`PLAN_LIMIT_SERVICE_GUIDE.md`** - Plan limit checking

---

## ✅ Implementation Checklist

- [x] Removed authentication guards from plans endpoint
- [x] Added type query parameter
- [x] Added validation for type parameter
- [x] Added BadRequestException import
- [x] Updated API documentation (Swagger)
- [x] Added detailed response examples
- [x] Added authentication back to other endpoints
- [x] Created comprehensive documentation
- [x] No linter errors
- [x] Backward compatible

---

## 🚀 Summary

### What Changed

| Endpoint                      | Before                    | After                     |
| ----------------------------- | ------------------------- | ------------------------- |
| `GET /api/subscription/plans` | 🔒 Authenticated          | 🔓 Public                 |
| Parameter                     | Uses `user.role` from JWT | Uses `?type=` query param |
| Usage                         | Only logged-in users      | Anyone can access         |

### Benefits

✅ **Better UX**: Users see pricing before signup  
✅ **Marketing**: Can show plans on landing pages  
✅ **Transparency**: Pricing is publicly visible  
✅ **Flexible**: Works for both customer and vendor  
✅ **Standard**: Follows SaaS best practices

---

**Status**: ✅ Implemented and Production-Ready  
**Endpoint**: `GET /api/subscription/plans?type={customer|vendor}`  
**Authentication**: ❌ Not Required (Public)  
**Date**: October 9, 2025  
**Version**: 1.0
