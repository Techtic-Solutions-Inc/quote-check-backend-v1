# Email Queue Implementation with Bull and Redis

This document describes the implementation of an asynchronous email queue system using Bull and Redis for the QuoteCheckIt backend.

## Overview

The email queue system allows emails to be sent asynchronously, preventing blocking operations and improving application performance. Failed emails are automatically retried with exponential backoff.

## Architecture

### Components

1. **EmailQueueModule** (`src/common/queues/email-queue.module.ts`)
   - Configures the Bull queue for email processing
   - Exports EmailQueueService for use across the application

2. **EmailQueueProcessor** (`src/common/queues/email-queue.processor.ts`)
   - Processes email jobs from the queue
   - Handles all email types (verification, password reset, notifications, etc.)
   - Implements retry logic and error handling

3. **EmailQueueService** (`src/common/queues/email-queue.service.ts`)
   - Provides methods to add email jobs to the queue
   - Manages queue operations (pause, resume, clean, etc.)
   - Provides queue statistics and monitoring

4. **Bull Configuration** (`src/configs/bull.config.ts`)
   - Redis connection settings
   - Default job options (retries, backoff, cleanup)

## Installation

### Required Packages

```bash
npm install bull @nestjs/bull
```

### Redis Setup

Make sure Redis is installed and running:

```bash
# Ubuntu/Debian
sudo apt-get install redis-server

# macOS
brew install redis

# Start Redis
redis-server
```

## Configuration

### Environment Variables

Add the following to your `.env` file:

```env
# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=your_redis_password  # Optional
REDIS_DB=0
```

### Bull Configuration

The Bull module is configured in `src/configs/bull.config.ts` with the following settings:

- **Redis Connection**: Configurable via environment variables
- **Default Job Options**:
  - Attempts: 3 retries
  - Backoff: Exponential (starts at 2 seconds)
  - Remove completed jobs after 24 hours
  - Remove failed jobs after 7 days

## Usage

### Adding Email Jobs to Queue

```typescript
import { EmailQueueService } from "./common/queues/email-queue.service";

@Injectable()
export class YourService {
  constructor(private readonly email_queue_service: EmailQueueService) {}

  async sendVerificationEmail(user: User) {
    await this.email_queue_service.addEmailJob({
      type: "verification",
      data: {
        email: user.email,
        firstName: user.first_name,
        lastName: user.last_name,
        verificationToken: token,
        verificationUrl: `${process.env.FRONTEND_URL}/verify-email?token=${token}`,
      },
    });
  }

  async sendPasswordResetEmail(user: User, reset_token: string) {
    await this.email_queue_service.addEmailJob({
      type: "password-reset",
      data: {
        email: user.email,
        resetToken: reset_token,
        resetUrl: `${process.env.FRONTEND_URL}/reset-password?token=${reset_token}`,
      },
    });
  }

  async sendPaymentSuccessEmail(payment_data: PaymentSuccessData) {
    await this.email_queue_service.addEmailJob({
      type: "payment-success",
      data: payment_data,
    });
  }
}
```

### Email Types

The following email types are supported:

- `verification` - Email verification
- `password-reset` - Password reset request
- `admin-notification` - Admin notifications
- `account-restoration` - Account restored
- `account-suspension` - Account suspended
- `vendor-approval` - Vendor approved
- `vendor-rejection` - Vendor rejected
- `upgrade-payment-failed` - Upgrade payment failed
- `recurring-payment-failed` - Recurring payment failed
- `payment-success` - Payment successful
- `payment-success-admin` - Payment success admin notification
- `payment-failure-admin` - Payment failure admin notification
- `generic` - Generic email with custom template

### Job Options

You can customize job options when adding to the queue:

```typescript
await this.email_queue_service.addEmailJob(
  {
    type: "verification",
    data: email_data,
  },
  {
    delay: 5000, // Delay 5 seconds before processing
    attempts: 5, // Retry 5 times instead of default 3
    priority: 10, // Higher priority (default is 0)
  }
);
```

## Queue Management

### Get Queue Statistics

```typescript
const stats = await this.email_queue_service.getQueueStats();
console.log(stats);
// {
//   waiting: 10,
//   active: 2,
//   completed: 150,
//   failed: 3,
//   delayed: 5,
//   total: 170
// }
```

### Get All Jobs

```typescript
const jobs = await this.email_queue_service.getJobs();
console.log(jobs);
```

### Get Specific Job

```typescript
const job = await this.email_queue_service.getJob("job_id");
console.log(job.data); // Email data
console.log(job.progress()); // Progress percentage
console.log(job.finishedOn); // Completion time
```

### Pause/Resume Queue

```typescript
// Pause queue
await this.email_queue_service.pause();

// Resume queue
await this.email_queue_service.resume();

// Check if paused
const is_paused = await this.email_queue_service.isPaused();
```

### Clean Old Jobs

```typescript
// Clean completed jobs older than 24 hours (default)
await this.email_queue_service.cleanCompletedJobs();

// Clean failed jobs older than 7 days (default)
await this.email_queue_service.cleanFailedJobs();

// Custom cleanup
await this.email_queue_service.cleanCompletedJobs(
  12 * 60 * 60 * 1000, // 12 hours
  500 // Max 500 jobs
);
```

## Monitoring

### Queue Events

The Bull queue emits various events that can be monitored:

```typescript
import { Queue } from "bull";

@Injectable()
export class QueueMonitorService {
  constructor(@InjectQueue("email-queue") private readonly email_queue: Queue) {
    this.email_queue.on("completed", (job) => {
      console.log(`Job ${job.id} completed`);
    });

    this.email_queue.on("failed", (job, error) => {
      console.error(`Job ${job.id} failed:`, error);
    });

    this.email_queue.on("stalled", (jobId) => {
      console.warn(`Job ${jobId} stalled`);
    });
  }
}
```

### Bull Board (Optional)

For a visual dashboard, you can install Bull Board:

```bash
npm install @bull-board/api @bull-board/express
```

Then create a monitoring endpoint:

```typescript
import { createBullBoard } from "@bull-board/api";
import { BullAdapter } from "@bull-board/api/bullAdapter";
import { ExpressAdapter } from "@bull-board/express";
import { Queue } from "bull";

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath("/admin/queues");

createBullBoard({
  queues: [new BullAdapter(emailQueue)],
  serverAdapter,
});

app.use("/admin/queues", serverAdapter.getRouter());
```

## Error Handling

### Retry Logic

- Failed jobs are automatically retried 3 times by default
- Exponential backoff starts at 2 seconds
- Backoff formula: `delay = 2 * (attempt_number - 1)`

### Failed Job Handling

Failed jobs are kept in the queue for 7 days by default. You can:

1. **Manual Retry**:

```typescript
const job = await this.email_queue_service.getJob("job_id");
await job.retry();
```

2. **Clean Failed Jobs**:

```typescript
await this.email_queue_service.cleanFailedJobs();
```

## Best Practices

1. **Always use the queue for emails**: Don't send emails directly from services
2. **Monitor queue size**: Set up alerts for large queue backlogs
3. **Clean old jobs regularly**: Run cleanup jobs to prevent Redis bloat
4. **Handle failures gracefully**: Log failures and notify administrators
5. **Use appropriate priorities**: High-priority emails (password resets) should have higher priority
6. **Test retry logic**: Ensure emails are retried properly on failures

## Troubleshooting

### Redis Connection Issues

```bash
# Check if Redis is running
redis-cli ping
# Should return: PONG

# Check Redis logs
redis-cli monitor
```

### Queue Not Processing

1. Check if Redis is connected
2. Check if EmailQueueProcessor is running
3. Check queue statistics for stuck jobs
4. Review application logs for errors

### High Memory Usage

1. Reduce job retention time
2. Clean old jobs more frequently
3. Increase Redis memory limit
4. Consider using Redis persistence

## Migration from Direct Email Sending

To migrate existing email sending code:

### Before (Direct)

```typescript
await this.email_service.sendVerificationEmail({
  email: user.email,
  firstName: user.first_name,
  lastName: user.last_name,
  verificationToken: token,
  verificationUrl: url,
});
```

### After (Queue)

```typescript
await this.email_queue_service.addEmailJob({
  type: "verification",
  data: {
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    verificationToken: token,
    verificationUrl: url,
  },
});
```

## Performance Considerations

1. **Async Processing**: Emails don't block API responses
2. **Scalability**: Multiple workers can process the queue
3. **Reliability**: Automatic retries ensure email delivery
4. **Monitoring**: Queue statistics provide visibility
5. **Resource Management**: Redis handles job persistence

## Security Considerations

1. **Redis Password**: Always use a strong Redis password in production
2. **Network Security**: Use Redis over TLS in production
3. **Access Control**: Limit Redis access to application servers
4. **Data Privacy**: Don't log sensitive email content

## Testing

### Unit Tests

```typescript
describe("EmailQueueService", () => {
  it("should add email job to queue", async () => {
    const job = await email_queue_service.addEmailJob({
      type: "verification",
      data: mock_email_data,
    });
    expect(job).toBeDefined();
  });
});
```

### Integration Tests

```typescript
describe("Email Queue Integration", () => {
  it("should process email job", async () => {
    await email_queue_service.addEmailJob({
      type: "verification",
      data: mock_email_data,
    });

    // Wait for processing
    await new Promise((resolve) => setTimeout(resolve, 5000));

    const stats = await email_queue_service.getQueueStats();
    expect(stats.completed).toBeGreaterThan(0);
  });
});
```

## Conclusion

The email queue implementation provides a robust, scalable solution for sending emails asynchronously. It improves application performance, ensures reliable email delivery, and provides monitoring capabilities for production environments.
