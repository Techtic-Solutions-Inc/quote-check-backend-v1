# Environment Configuration for Email Verification System

## Required Environment Variables

Create a `.env` file in your project root with the following variables:

```bash
# JWT Configuration
JWT_SECRET=your-super-secret-jwt-key-here
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=7d

# Database Configuration
MONGODB_URI=mongodb://localhost:27017/quote-check

# Redis Configuration (for Bull Queue)
REDIS_HOST=localhost
REDIS_PORT=6379

# Backend URL for email verification links
BACKEND_URL=http://localhost:5000

# Frontend URL (optional, for redirects)
FRONTEND_URL=http://localhost:3000

# Vendor frontend URL (for vendor emails - new lead links, dashboard, etc.)
# Falls back to FRONTEND_URL if not set
VENDOR_FRONTEND_URL=http://localhost:3001

# Support email for vendor rejection/suspension notifications
SUPPORT_EMAIL=support@quotecheckit.com

# OAuth Configuration (Google)
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
GOOGLE_CALLBACK_URL=http://localhost:5000/auth/google/callback

# OAuth Configuration (Facebook)
FACEBOOK_APP_ID=your-facebook-app-id
FACEBOOK_APP_SECRET=your-facebook-app-secret
FACEBOOK_CALLBACK_URL=http://localhost:5000/auth/facebook/callback

# Frontend Configuration
# The email verification page uses relative URLs and will work with your current domain.
# For custom redirects, you can modify the FRONTEND_URL environment variable.

# File Upload Configuration
MAX_FILE_SIZE=5
MAXIMUM_VENDOR_BUSINESS_DOCUMENT_FILE_SIZE=100

# SMTP Configuration for sending emails
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password

# Alternative SMTP providers:
# For Gmail (with App Password):
# SMTP_HOST=smtp.gmail.com
# SMTP_PORT=587
# SMTP_USER=your-email@gmail.com
# SMTP_PASS=your-16-digit-app-password

# For Outlook/Hotmail:
# SMTP_HOST=smtp-mail.outlook.com
# SMTP_PORT=587
# SMTP_USER=your-email@outlook.com
# SMTP_PASS=your-password

# For SendGrid:
# SMTP_HOST=smtp.sendgrid.net
# SMTP_PORT=587
# SMTP_USER=apikey
# SMTP_PASS=your-sendgrid-api-key

# Admin Emails (Admin Panel > Emails: bulk email to vendors + tracking)
# Sent through the MAIL_* SendGrid SMTP settings above.
# Verification Key from SendGrid > Settings > Mail Settings > Event Webhook
# (Signed Event Webhook). Required: without it the webhook rejects every
# request and no delivery/bounce/open stats are recorded.
SENDGRID_WEBHOOK_VERIFICATION_KEY=MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE...
# Optional. Messages handed to SendGrid per second (default 10)
ADMIN_EMAIL_SEND_RATE_PER_SECOND=10
# Optional. Most recipients one email may have (default 10000)
ADMIN_EMAIL_MAX_RECIPIENTS=10000
# Development only (ignored when NODE_ENV=production): accept unsigned webhook calls
# SENDGRID_WEBHOOK_ALLOW_UNSIGNED=true
# Optional. Admins can send to typed-in email addresses ("Custom Emails", max 50).
# On by default in every environment; set to false to turn it off.
# ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS=false

# For AWS SES:
# SMTP_HOST=email-smtp.us-east-1.amazonaws.com
# SMTP_PORT=587
# SMTP_USER=your-ses-smtp-username
# SMTP_PASS=your-ses-smtp-password

# Storage Provider Configuration
# Set to 's3' for AWS S3 or 'digitalocean' for DigitalOcean Spaces
# Default: 's3' (if not specified, will use S3)
STORAGE_PROVIDER=s3

# AWS S3 Configuration (for file uploads)
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-aws-access-key
AWS_SECRET_ACCESS_KEY=your-aws-secret-key
AWS_S3_BUCKET=your-s3-bucket-name

# DigitalOcean Spaces Configuration (for file uploads)
# DigitalOcean Spaces is S3-compatible and uses the same AWS SDK
DO_SPACES_REGION=nyc3
DO_SPACES_ENDPOINT=https://nyc3.digitaloceanspaces.com
DO_SPACES_ACCESS_KEY_ID=your-do-spaces-access-key
DO_SPACES_SECRET_ACCESS_KEY=your-do-spaces-secret-key
DO_SPACES_BUCKET=your-spaces-bucket-name

# OpenAI Configuration (for file processing and AI analysis)
OPENAI_API_KEY=your-openai-api-key-here

# OpenAI Model Selection (optional, defaults to gpt-4o if not specified)
# Available models: gpt-4o, gpt-4o-mini, gpt-4-turbo, gpt-3.5-turbo
# Recommended: gpt-4o (best accuracy and JSON reliability)
# Cost-effective: gpt-4o-mini (faster, cheaper, but slightly less accurate)
OPENAI_MODEL=gpt-4o

# Stripe Configuration
STRIPE_SECRET_KEY=your-stripe-secret-key
# Optional: only for migrate:vendors-stripe-live / migrate:customers-stripe-live --cancel-test-subscriptions
# STRIPE_TEST_SECRET_KEY=sk_test_...
STRIPE_VENDOR_PORTAL_CONFIG=bpc_1SFu4kHPUGxOInJMGFf6JTIq
STRIPE_CUSTOMER_PORTAL_CONFIG=your-customer-portal-config-id

# Google Maps API Configuration (for vendor suggestions)
GOOGLE_MAPS_API_KEY=your-google-maps-api-key-here

# Vendor Suggestion Configuration
# Minimum fairness score threshold - below this score, vendor suggestions will be offered
MIN_FAIRNESS_SCORE=50

# Maximum fairness score threshold - above this score, vendor suggestions will NOT be offered
# If fairness score > MAX value, the quote is considered too fair to need alternatives
# Vendor suggestions are only offered when: fairness_score < MIN_FAIRNESS_SCORE (unfair quote)
# Vendor suggestions are NOT offered when: fairness_score >= MIN or fairness_score > MAX
MAX_FAIRNESS_SCORE_VENDORS_SUGGETION=70

# Maximum number of vendors to suggest for paid plan customers
# Free plan customers always get 1 vendor
# Paid plan customers get up to this limit (mix of platform + Google Maps vendors)
PAID_PLAN_VENDOR_LIMIT=3

# File Processing Configuration
# Maximum file size (in KB) for processing in development environment
# Only applies when NODE_ENV=development
# In production, there is no file size limit for processing
PROCESS_MAX_FILE_SIZE=200

# Environment
# Set to 'development' to enable file size limits for processing
# Set to 'production' for unlimited file processing
NODE_ENV=development
```

## Gmail App Password Setup

If using Gmail, you'll need to create an App Password:

1. Go to your Google Account settings
2. Navigate to Security > 2-Step Verification
3. Create an App Password for "Mail"
4. Use the generated 16-digit password as `SMTP_PASS`

## File Processing Configuration

### Development Environment File Size Limits

When `NODE_ENV=development`:

- File processing is limited by `PROCESS_MAX_FILE_SIZE` (default: 200KB)
- This helps control costs during development and testing
- If a file exceeds this limit, processing will fail with a clear error message

### Production Environment

When `NODE_ENV=production`:

- No file size limits for processing
- Files can be processed up to the S3 upload limit (50MB)
- Full processing capabilities enabled

### Example Error Message (Development)

```
File size (2500KB) exceeds the development limit of 200KB.
Please use a smaller file or switch to production environment.
```

## Testing Configuration

For development/testing, you can use:

- **Gmail** with App Password
- **Mailtrap** for testing (free sandbox)
- **Ethereal Email** for testing (fake SMTP server)

## Redis Setup

The application uses Redis for the Bull queue system to handle asynchronous email processing.

### Installation

```bash
# Ubuntu/Debian
sudo apt-get install redis-server

# macOS
brew install redis

# Start Redis
redis-server
```

### Configuration

- `REDIS_HOST`: Redis server hostname (default: localhost)
- `REDIS_PORT`: Redis server port (default: 6379)

### Testing Connection

```bash
# Test Redis connection
redis-cli ping
# Should return: PONG
```

## Security Notes

- Never commit your `.env` file to version control
- Use strong, unique passwords for SMTP accounts
- Consider using environment-specific configurations for production
- Rotate SMTP passwords regularly

## Branding

The email system is configured to use **QuoteCheckIt.com** branding with:

- Primary color: #D82F44 (red)
- Secondary color: #000000 (black)
- Professional email templates
- Consistent branding across all emails
