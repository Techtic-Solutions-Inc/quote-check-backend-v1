# Subscription Plans API Enhancement

## Overview

The GET `/api/subscription/plans` endpoint has been enhanced to support monthly/yearly filtering functionality. This public endpoint allows clients to retrieve available subscription plans with optional billing interval filtering.

## Endpoint Details

**URL:** `GET /api/subscription/plans`  
**Authentication:** Not required (Public endpoint)  
**Controller:** `UserSubscriptionController`  
**Service Method:** `getUserPlans(userRole: string, interval?: string)`

## Parameters

| Parameter  | Type   | Required | Description                      | Example                |
| ---------- | ------ | -------- | -------------------------------- | ---------------------- |
| `type`     | string | Yes      | User type to filter plans        | `customer` or `vendor` |
| `interval` | string | No       | Filter plans by billing interval | `month` or `year`      |

## Request Examples

### Get All Customer Plans

```bash
GET /api/subscription/plans?type=customer
```

### Get Customer Plans (Monthly Only)

```bash
GET /api/subscription/plans?type=customer&interval=month
```

### Get Customer Plans (Yearly Only)

```bash
GET /api/subscription/plans?type=customer&interval=year
```

### Get All Vendor Plans

```bash
GET /api/subscription/plans?type=vendor
```

### Get Vendor Plans (Monthly Only)

```bash
GET /api/subscription/plans?type=vendor&interval=month
```

## Response Format

### Success Response (200)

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
      "status": "active",
      "bullet_points": [],
      "created_at": "2025-01-09T12:00:00.000Z",
      "updated_at": "2025-01-09T12:00:00.000Z"
    }
  ],
  "type": "customer",
  "interval": "month",
  "timestamp": "2025-01-09T12:00:00.000Z"
}
```

### Error Response (400)

```json
{
  "success": false,
  "status_code": 400,
  "message": "Invalid interval parameter. Must be either \"month\" or \"year\".",
  "error": "Bad Request",
  "timestamp": "2025-01-09T12:00:00.000Z"
}
```

## Implementation Details

### Service Layer Changes

The `getUserPlans` method in `SubscriptionService` has been enhanced:

```typescript
async getUserPlans(userRole: string, interval?: string): Promise<PlanResponseDto[]> {
  try {
    // Filter plans based on user role
    const planType = userRole === RoleEnum.USER ? "customer" : "vendor";

    // Build filter criteria
    const filter: any = {
      type: planType,
      status: PlanStatusEnum.ACTIVE,
    };

    // Add interval filter if provided
    if (interval && ["month", "year"].includes(interval.toLowerCase())) {
      filter.recurring_interval = interval.toLowerCase();
    }

    const plans = await this.planModel
      .find(filter)
      .sort({ unit_amount: 1 }); // Sort by price ascending

    return plans.map((plan) => this.mapPlanToResponse(plan));
  } catch (error) {
    this.logger.error("Error fetching user plans:", error.message);
    throw error;
  }
}
```

### Controller Layer Changes

The `getPublicPlans` method in `UserSubscriptionController` has been updated:

```typescript
async getPublicPlans(
  @Query("type") type: "customer" | "vendor",
  @Query("interval") interval?: "month" | "year"
): Promise<any> {
  // Validate type parameter
  if (!type || !["customer", "vendor"].includes(type)) {
    throw new BadRequestException(
      'Invalid type parameter. Must be either "customer" or "vendor".'
    );
  }

  // Validate interval parameter if provided
  if (interval && !["month", "year"].includes(interval)) {
    throw new BadRequestException(
      'Invalid interval parameter. Must be either "month" or "year".'
    );
  }

  // Map type to role for the service
  const userRole = type === "customer" ? RoleEnum.USER : RoleEnum.VENDOR;
  const plans = await this.subscriptionService.getUserPlans(userRole, interval);

  const response: any = {
    success: true,
    status_code: 200,
    message: `${type.charAt(0).toUpperCase() + type.slice(1)} plans retrieved successfully`,
    data: plans,
    type,
    timestamp: new Date().toISOString(),
  };

  // Add interval to response if provided
  if (interval) {
    response.interval = interval;
  }

  return response;
}
```

## Validation Rules

1. **Type Parameter:**
   - Required
   - Must be either `"customer"` or `"vendor"`
   - Case-sensitive

2. **Interval Parameter:**
   - Optional
   - If provided, must be either `"month"` or `"year"`
   - Case-insensitive (converted to lowercase)
   - If not provided, returns all plans regardless of interval

## Database Schema

The filtering is based on the `recurring_interval` field in the `plans` collection:

```typescript
@Prop({ type: String })
recurring_interval: string; // "month" or "year"
```

## Error Handling

The endpoint includes comprehensive error handling:

1. **Invalid Type:** Returns 400 with message about valid type values
2. **Invalid Interval:** Returns 400 with message about valid interval values
3. **Service Errors:** Logged and re-thrown as internal server errors

## Testing

A comprehensive test script is provided at `test-subscription-plans-endpoint.js` that covers:

- Getting all plans without interval filter
- Filtering by monthly interval
- Filtering by yearly interval
- Error handling for invalid parameters
- Both customer and vendor plan types

To run the tests:

```bash
node test-subscription-plans-endpoint.js
```

## API Documentation

The endpoint is fully documented with Swagger/OpenAPI annotations including:

- Operation summary and description
- Parameter documentation with examples
- Response schemas with examples
- Error response documentation

## Usage Examples

### Frontend Integration

```javascript
// Get all customer plans
const allCustomerPlans = await fetch("/api/subscription/plans?type=customer");

// Get only monthly customer plans
const monthlyCustomerPlans = await fetch(
  "/api/subscription/plans?type=customer&interval=month"
);

// Get only yearly customer plans
const yearlyCustomerPlans = await fetch(
  "/api/subscription/plans?type=customer&interval=year"
);
```

### cURL Examples

```bash
# Get all customer plans
curl -X GET "http://localhost:3000/api/subscription/plans?type=customer"

# Get monthly customer plans
curl -X GET "http://localhost:3000/api/subscription/plans?type=customer&interval=month"

# Get yearly customer plans
curl -X GET "http://localhost:3000/api/subscription/plans?type=customer&interval=year"

# Get all vendor plans
curl -X GET "http://localhost:3000/api/subscription/plans?type=vendor"

# Get monthly vendor plans
curl -X GET "http://localhost:3000/api/subscription/plans?type=vendor&interval=month"
```

## Benefits

1. **Flexible Filtering:** Clients can now filter plans by billing interval
2. **Backward Compatible:** Existing implementations continue to work without changes
3. **Public Access:** No authentication required for plan discovery
4. **Comprehensive Validation:** Proper error handling for invalid parameters
5. **Well Documented:** Full Swagger documentation with examples

## Future Enhancements

Potential future enhancements could include:

1. **Multiple Interval Support:** Allow comma-separated intervals (e.g., `interval=month,year`)
2. **Price Range Filtering:** Add min/max price parameters
3. **Feature Filtering:** Filter by specific features or capabilities
4. **Sorting Options:** Allow custom sorting by price, features, etc.
5. **Pagination:** Add pagination support for large plan catalogs
