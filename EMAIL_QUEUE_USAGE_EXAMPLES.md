# Email Queue Usage Examples

This document provides practical examples of how to use the email queue system in the QuoteCheckIt backend.

## Basic Usage

### Example 1: Sending Verification Email

```typescript
import { Injectable } from "@nestjs/common";
import { EmailQueueService } from "../common/queues/email-queue.service";

@Injectable()
export class AuthService {
  constructor(private readonly email_queue_service: EmailQueueService) {}

  async sendVerificationEmail(user: User, token: string) {
    const verification_url = `${process.env.FRONTEND_URL}/verify-email?token=${token}`;

    await this.email_queue_service.addEmailJob({
      type: "verification",
      data: {
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        verificationToken: token,
        verificationUrl: verification_url,
      },
    });

    console.log(`Verification email queued for ${user.email}`);
  }
}
```

### Example 2: Sending Password Reset Email

```typescript
async sendPasswordResetEmail(user: User, reset_token: string) {
  const reset_url = `${process.env.FRONTEND_URL}/reset-password?token=${reset_token}`;

  await this.email_queue_service.addEmailJob({
    type: "password-reset",
    data: {
      email: user.email,
      resetToken: reset_token,
      resetUrl: reset_url,
    },
  });

  console.log(`Password reset email queued for ${user.email}`);
}
```

### Example 3: Sending Payment Success Email

```typescript
async sendPaymentSuccessEmail(
  user: User,
  payment_details: {
    plan_name: string;
    amount: string;
    transaction_id: string;
    payment_date: string;
  }
) {
  await this.email_queue_service.addEmailJob({
    type: "payment-success",
    data: {
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      planName: payment_details.plan_name,
      amount: payment_details.amount,
      transactionId: payment_details.transaction_id,
      paymentDate: payment_details.payment_date,
    },
  });

  console.log(`Payment success email queued for ${user.email}`);
}
```

## Advanced Usage

### Example 4: Priority Emails

High-priority emails (like password resets) should be processed first:

```typescript
async sendPasswordResetEmail(user: User, reset_token: string) {
  const reset_url = `${process.env.FRONTEND_URL}/reset-password?token=${reset_token}`;

  await this.email_queue_service.addEmailJob(
    {
      type: "password-reset",
      data: {
        email: user.email,
        resetToken: reset_token,
        resetUrl: reset_url,
      },
    },
    {
      priority: 10, // Higher priority (default is 0)
    }
  );
}
```

### Example 5: Delayed Emails

Send welcome email 5 minutes after registration:

```typescript
async sendDelayedWelcomeEmail(user: User) {
  await this.email_queue_service.addEmailJob(
    {
      type: "generic",
      data: {
        to: user.email,
        subject: "Welcome to QuoteCheckIt.com!",
        template: "welcome-email",
        context: {
          firstName: user.first_name,
          lastName: user.last_name,
        },
      },
    },
    {
      delay: 5 * 60 * 1000, // 5 minutes
    }
  );
}
```

### Example 6: Custom Retry Logic

Send email with custom retry attempts:

```typescript
async sendCriticalEmail(email_data: any) {
  await this.email_queue_service.addEmailJob(
    {
      type: "generic",
      data: email_data,
    },
    {
      attempts: 5, // Retry 5 times instead of default 3
      backoff: {
        type: "exponential",
        delay: 5000, // Start with 5 second delay
      },
    }
  );
}
```

## Admin Notifications

### Example 7: Admin Notification with Preferences

```typescript
async sendAdminNotification(
  admin: User,
  notification_data: AdminNotificationData,
  preferences: {
    send_email_enabled: boolean;
    customer_registration: boolean;
    vendor_registration: boolean;
    successful_payment: boolean;
  }
) {
  await this.email_queue_service.addEmailJob({
    type: "admin-notification",
    data: notification_data,
    adminPreferences: preferences,
  });
}
```

## Queue Management

### Example 8: Get Queue Statistics

```typescript
@Injectable()
export class QueueMonitorService {
  constructor(private readonly email_queue_service: EmailQueueService) {}

  async getQueueStats() {
    const stats = await this.email_queue_service.getQueueStats();

    console.log("Queue Statistics:");
    console.log(`- Waiting: ${stats.waiting}`);
    console.log(`- Active: ${stats.active}`);
    console.log(`- Completed: ${stats.completed}`);
    console.log(`- Failed: ${stats.failed}`);
    console.log(`- Delayed: ${stats.delayed}`);
    console.log(`- Total: ${stats.total}`);

    return stats;
  }
}
```

### Example 9: Pause Queue for Maintenance

```typescript
async pauseQueueForMaintenance() {
  await this.email_queue_service.pause();
  console.log("Email queue paused for maintenance");

  // Perform maintenance tasks...

  await this.email_queue_service.resume();
  console.log("Email queue resumed");
}
```

### Example 10: Clean Old Jobs

```typescript
async cleanupOldJobs() {
  // Clean completed jobs older than 24 hours
  const cleaned_completed = await this.email_queue_service.cleanCompletedJobs();
  console.log(`Cleaned ${cleaned_completed.length} completed jobs`);

  // Clean failed jobs older than 7 days
  const cleaned_failed = await this.email_queue_service.cleanFailedJobs();
  console.log(`Cleaned ${cleaned_failed.length} failed jobs`);
}
```

## Error Handling

### Example 11: Handle Job Failures

```typescript
import { Queue } from "bull";

@Injectable()
export class EmailQueueMonitorService {
  constructor(@InjectQueue("email-queue") private readonly email_queue: Queue) {
    this.setupEventListeners();
  }

  private setupEventListeners() {
    this.email_queue.on("completed", (job) => {
      console.log(`✅ Email job ${job.id} completed successfully`);
    });

    this.email_queue.on("failed", (job, error) => {
      console.error(`❌ Email job ${job.id} failed:`, error.message);

      // Send alert to administrators
      this.sendFailureAlert(job, error);
    });

    this.email_queue.on("stalled", (jobId) => {
      console.warn(`⚠️ Email job ${jobId} stalled`);
    });
  }

  private async sendFailureAlert(job: Job, error: Error) {
    // Implement your alerting logic here
    // e.g., send email to admins, log to monitoring service, etc.
    console.error("Sending failure alert to administrators");
  }
}
```

## Integration Examples

### Example 12: Complete Registration Flow

```typescript
@Injectable()
export class RegistrationService {
  constructor(
    private readonly email_queue_service: EmailQueueService,
    private readonly user_service: UserService
  ) {}

  async registerUser(registration_data: RegisterDto) {
    // Create user
    const user = await this.user_service.createUser(registration_data);

    // Generate verification token
    const verification_token = this.generateVerificationToken();
    await this.user_service.setVerificationToken(user._id, verification_token);

    // Queue verification email
    await this.email_queue_service.addEmailJob({
      type: "verification",
      data: {
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        verificationToken: verification_token,
        verificationUrl: `${process.env.FRONTEND_URL}/verify-email?token=${verification_token}`,
      },
    });

    // Queue welcome email (delayed)
    await this.email_queue_service.addEmailJob(
      {
        type: "generic",
        data: {
          to: user.email,
          subject: "Welcome to QuoteCheckIt.com!",
          template: "welcome-email",
          context: {
            firstName: user.first_name,
            lastName: user.last_name,
          },
        },
      },
      {
        delay: 5 * 60 * 1000, // 5 minutes
      }
    );

    return user;
  }
}
```

### Example 13: Payment Success Flow

```typescript
@Injectable()
export class PaymentService {
  constructor(
    private readonly email_queue_service: EmailQueueService,
    private readonly subscription_service: SubscriptionService
  ) {}

  async handlePaymentSuccess(payment_event: StripePaymentIntent) {
    // Update subscription
    const subscription = await this.subscription_service.updateSubscription(
      payment_event.customer,
      payment_event.metadata.subscription_id
    );

    // Queue customer email
    await this.email_queue_service.addEmailJob({
      type: "payment-success",
      data: {
        email: subscription.user.email,
        firstName: subscription.user.first_name,
        lastName: subscription.user.last_name,
        planName: subscription.plan.name,
        amount: `$${(payment_event.amount / 100).toFixed(2)}`,
        transactionId: payment_event.id,
        paymentDate: new Date().toLocaleDateString(),
      },
    });

    // Queue admin notification
    const admin = await this.getAdminUser();
    const admin_preferences = await this.getAdminPreferences(admin._id);

    await this.email_queue_service.addEmailJob({
      type: "payment-success-admin",
      data: {
        adminEmail: admin.email,
        adminName: admin.first_name,
        customerName: `${subscription.user.first_name} ${subscription.user.last_name}`,
        customerEmail: subscription.user.email,
        planName: subscription.plan.name,
        amount: `$${(payment_event.amount / 100).toFixed(2)}`,
        transactionId: payment_event.id,
        paymentDate: new Date().toLocaleDateString(),
        paymentType: "recurring",
      },
      adminPreferences: admin_preferences,
    });

    return subscription;
  }
}
```

## Testing

### Example 14: Testing Email Queue

```typescript
describe("EmailQueueService", () => {
  let email_queue_service: EmailQueueService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [EmailQueueService],
    }).compile();

    email_queue_service = module.get<EmailQueueService>(EmailQueueService);
  });

  it("should add email job to queue", async () => {
    const job = await email_queue_service.addEmailJob({
      type: "verification",
      data: {
        email: "test@example.com",
        firstName: "Test",
        lastName: "User",
        verificationToken: "test-token",
        verificationUrl: "http://localhost:3000/verify?token=test-token",
      },
    });

    expect(job).toBeDefined();
    expect(job.id).toBeDefined();
  });

  it("should get queue statistics", async () => {
    const stats = await email_queue_service.getQueueStats();

    expect(stats).toHaveProperty("waiting");
    expect(stats).toHaveProperty("active");
    expect(stats).toHaveProperty("completed");
    expect(stats).toHaveProperty("failed");
  });
});
```

## Best Practices

1. **Always use the queue**: Don't send emails directly from services
2. **Set appropriate priorities**: Use higher priority for critical emails
3. **Monitor queue health**: Set up alerts for failed jobs
4. **Clean old jobs regularly**: Prevent Redis bloat
5. **Handle failures gracefully**: Log errors and notify administrators
6. **Test retry logic**: Ensure emails are retried on failures
7. **Use delays wisely**: Don't abuse delayed emails for rate limiting

## Common Patterns

### Pattern 1: Fire and Forget

```typescript
// Don't wait for email to be sent
this.email_queue_service.addEmailJob({...}).catch(err => {
  console.error("Failed to queue email:", err);
});
```

### Pattern 2: Wait for Completion

```typescript
// Wait for email to be queued
const job = await this.email_queue_service.addEmailJob({...});
console.log(`Email queued with job ID: ${job.id}`);
```

### Pattern 3: Batch Emails

```typescript
// Send multiple emails at once
const emails = [
  /* array of email data */
];
const jobs = await Promise.all(
  emails.map((email_data) => this.email_queue_service.addEmailJob(email_data))
);
console.log(`Queued ${jobs.length} emails`);
```

## Troubleshooting

### Email Not Being Sent

1. Check if Redis is running: `redis-cli ping`
2. Check queue statistics: `email_queue_service.getQueueStats()`
3. Check application logs for errors
4. Verify email configuration (SMTP settings)

### High Queue Backlog

1. Check if processor is running
2. Review failed jobs for errors
3. Increase processor workers
4. Check Redis connection

### Memory Issues

1. Clean old jobs more frequently
2. Reduce job retention time
3. Increase Redis memory limit
4. Monitor Redis memory usage
