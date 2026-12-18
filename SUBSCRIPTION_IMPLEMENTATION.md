# Subscription Implementation

This document describes the subscription schema and service implementation that has been added to the quote-check-backend.

## Schema Structure

The subscription schema includes the following fields:

- `sub_id`: Unique subscription identifier
- `collection_method`: How the subscription is billed (e.g., "charge_automatically")
- `currency`: Currency code (e.g., "usd")
- `current_period_end`: End date of current billing period
- `current_period_start`: Start date of current billing period
- `customer_id`: Customer identifier from payment provider
- `price_id`: Price identifier from payment provider
- `latest_invoice`: Latest invoice identifier
- `status`: Subscription status (active, canceled, etc.)
- `start_date`: When the subscription started
- `user_id`: Reference to the user document
- `type`: Type of subscription (customer_trial, vendor_trial, etc.)
- `price`: Subscription price
- `cancel_at_period_end`: Whether to cancel at period end
- `subscription_item_id`: Subscription item identifier
- `previous_subscription`: Previous subscription data (optional)

## Plan Integration

The system now uses a `Plan` schema to define subscription plans:

- **Free Customer Plan**: $0/month, 5 quote uploads
- **Free Vendor Plan**: $0/month, 10 quote uploads

Plans are seeded automatically and contain:

- `name`: Plan name
- `description`: Plan description
- `product_id`: Unique plan identifier
- `price_id`: Price identifier from payment provider
- `recurring_interval`: Billing interval (month/year)
- `unit_amount`: Price amount
- `currency`: Currency code
- `quote_uploads_count`: Number of allowed quote uploads
- `type`: Plan type (customer/vendor)

## Service Methods

The `SubscriptionService` provides the following methods:

### `createTemporarySubscription(userId: string, userType: 'customer' | 'vendor')`

Creates a temporary subscription for new users during registration.

**Customer subscriptions:**

- Price: $0 (trial)
- Type: "customer_trial"
- Duration: 1 month

**Vendor subscriptions:**

- Price: $29.99
- Type: "vendor_trial"
- Duration: 1 month

### `getSubscriptionByUserId(userId: string)`

Retrieves a subscription by user ID.

### `updateSubscriptionStatus(userId: string, status: string)`

Updates the subscription status.

### `cancelSubscription(userId: string)`

Cancels a subscription and sets it to cancel at period end.

## Integration

The subscription service is automatically integrated into the registration and approval process:

1. **Customer Registration**: When a customer registers, a free plan subscription is created automatically using the customer free plan from the database.
2. **Vendor Registration**: When a vendor registers, a free plan subscription is created automatically using the vendor free plan from the database.
3. **Vendor Approval**: When an admin approves a vendor (sets status to VERIFIED), a free plan subscription is created automatically.

## Usage Example

```typescript
// In a controller or service
import { SubscriptionService } from "../common/services/subscription.service";

@Injectable()
export class SomeService {
  constructor(private subscriptionService: SubscriptionService) {}

  async getUserSubscription(userId: string) {
    return await this.subscriptionService.getSubscriptionByUserId(userId);
  }

  async cancelUserSubscription(userId: string) {
    return await this.subscriptionService.cancelSubscription(userId);
  }
}
```

## Database Collection

The subscription data is stored in the `subscriptions` collection with the following indexes:

- `user_id` (unique)
- `sub_id` (unique)
- `status`
- `customer_id`

The plan data is stored in the `plans` collection and is automatically seeded with free plans for both customers and vendors.

## Error Handling

The subscription creation during registration is wrapped in try-catch blocks to ensure that registration continues even if subscription creation fails. Errors are logged to the console for debugging purposes.
