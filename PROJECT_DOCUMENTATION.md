# QuoteCheckIt.com Backend – Complete Project Documentation

> **Version:** 1.0.0  
> **Last Updated:** March 20, 2025  
> **Framework:** NestJS 11 | **Language:** TypeScript | **Database:** MongoDB

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture & Tech Stack](#2-architecture--tech-stack)
3. [Project Structure](#3-project-structure)
4. [Feature Modules](#4-feature-modules)
5. [API Endpoints Reference](#5-api-endpoints-reference)
6. [Database Schemas](#6-database-schemas)
7. [Authentication & Authorization](#7-authentication--authorization)
8. [Email System & Templates](#8-email-system--templates)
9. [Integrations & External Services](#9-integrations--external-services)
10. [Configuration & Environment](#10-configuration--environment)
11. [Scripts & Commands](#11-scripts--commands)

---

## 1. Project Overview

**QuoteCheckIt.com** is a platform that helps customers verify the fairness and transparency of quotes they receive from vendors. The backend provides:

- **AI-powered quote analysis** – Upload PDF/image quotes, extract content via OCR, and analyze fairness using **Google Gemini**
- **Invite bid system** – Customers invite vendors to submit competitive bids; vendors can be suggested based on unfair quotes
- **Subscription management** – Free and paid plans with Stripe integration
- **Vendor management** – Business profiles, optional document upload, admin approval
- **Admin dashboard** – KPIs, failed quotes, subscription history, sub-admin management
- **Content management** – CMS pages, FAQs, disclaimers, website config

---

## 2. Architecture & Tech Stack

| Layer | Technology |
|-------|------------|
| **Framework** | NestJS 11 |
| **Language** | TypeScript |
| **Database** | MongoDB (Mongoose) |
| **Queue** | Bull (Redis) |
| **Auth** | JWT + Passport (local, Google, Facebook) |
| **Payments** | Stripe |
| **Storage** | AWS S3 / DigitalOcean Spaces |
| **AI** | Google Gemini (gemini-2.5-pro) |
| **Email** | Nodemailer + Handlebars |
| **Push** | Firebase Cloud Messaging (FCM) |

---

## 3. Project Structure

```
src/
├── main.ts                    # Entry point (raw body for Stripe webhooks)
├── app.module.ts              # Root module
├── app.controller.ts          # Health, Swagger JSON
│
├── common/                    # Shared code
│   ├── guards/                # JwtAuthGuard, RolesGuard
│   ├── decorators/            # @Roles, @User, @Public, etc.
│   ├── strategies/            # JWT strategy
│   ├── services/              # Email, Stripe, Gemini, FCM, PDF, Swagger
│   ├── queues/                # Email queue (Bull)
│   ├── mailer/                # Mailer config
│   ├── templates/             # Handlebars (.hbs) email templates
│   ├── constants/             # Roles, status enums
│   ├── types/                 # JWT types, etc.
│   └── middleware/            # Logger, PDF Content-Type
│
├── modules/                   # Feature modules
│   ├── auth/                  # Registration, login, OAuth, password reset
│   ├── guest/                 # Guest login, convert to user
│   ├── vendor/                # Business profile, documents, admin
│   ├── customer/              # Customer CRUD, profile, bulk actions
│   ├── quote/                 # Quote uploads
│   ├── file-processing/       # AI quote analysis (Gemini)
│   ├── invite-bid/            # Invite bids, vendor submissions
│   ├── vendor-suggestion/     # Suggest vendors for unfair quotes
│   ├── subscription/          # Plans, Stripe, webhooks
│   ├── admin/                 # Subscriptions, failed quotes
│   ├── dashboard/             # KPIs, metrics
│   ├── contact/               # Contact form
│   ├── cms/                   # CMS pages
│   ├── faq/                   # FAQs
│   ├── disclaimer/            # Disclaimers
│   ├── sub-admin/             # Sub-admin management
│   ├── website-config/        # Platform config
│   ├── report/                # PDF reports
│   ├── notification/          # In-app + FCM push
│   └── upload/                # S3/DO Spaces presigned URLs
│
├── database/
│   ├── schemas/               # Mongoose schemas
│   ├── seeders/               # Seed scripts
│   └── migrations/            # Migration runner
│
└── configs/                   # Bull, mailer configs
```

---

## 4. Feature Modules (Deep Dive)

### 4.1 Auth Module

**What we do:**

- **Customer registration** – Creates user with `USER` role. Password is hashed with bcrypt. Sends verification email (queued via Bull). User must verify email before login. Admin gets notification email (if enabled in preferences).
- **Vendor registration** – Creates user with `VENDOR` role and linked vendor profile. Business documents are **optional** (no longer mandatory). Admin gets notification. Vendor must be approved by admin before full access.
- **Customer login** – Validates email/password, checks status (ACTIVE/SUSPENDED/DELETED), enforces email verification. If guest with same IP/user-agent exists, transfers quote count to new user. Returns JWT access + refresh tokens.
- **Vendor login** – Same as customer but restricted to `VENDOR` role. Checks vendor approval status.
- **Admin login** – Separate endpoint for admin/sub-admin login.
- **OAuth (Google, Facebook)** – Social login; creates or links user. Email verification skipped for OAuth users.
- **Email verification** – Token-based verification link. Resend verification if user tries to login unverified.
- **Forgot password** – Generates reset token, sends email with link (queued, high priority).
- **Reset password** – Validates token, updates password.
- **Token refresh** – Exchanges refresh token for new access token. Validates token type and user status.
- **Profile (me)** – Returns current user with subscription, vendor profile (if vendor), etc.

### 4.2 Guest Module

**What we do:**

- **Guest login** – Creates or reuses guest session by IP + user_agent. No email required. Returns JWT with `GUEST` role. Used so users can try quote upload before full registration.
- **Convert to user** – Guest provides email/password; we create full user, transfer quote upload count from guest to user, deactivate guest session. User gets verification email.

### 4.3 Quote Module

**What we do:**

- **Upload** – Accepts quote file via presigned URL (S3/DO Spaces) or direct multipart. Stores file reference, uploader_id, uploader_role, zip_code (optional), ai_service (default: `gemini`). Validates file type (PDF, images) and size.
- **List uploads** – Paginated list of user's quote uploads (supports admin view).
- **Get upload** – Single upload by ID with permission check.
- **Delete uploads** – Delete one or multiple uploads (cascade to processed quotes where applicable).

### 4.4 File Processing Module

**What we do:**

- **Process quote** – Async job. Downloads file from URL (axios, 50MB max, 2min timeout). OCR: **pdf-parse** for PDFs, **Tesseract.js** for images (JPEG, PNG, GIF), **Puppeteer** fallback for complex PDFs. Validates extracted text (rejects if empty or file under 100 bytes). Sends extracted text to **Google Gemini** (gemini-2.5-pro) for structured analysis. Returns immediately with `processing` status; results stored in DB when done.
- **AI analysis (Gemini)** – Extracts: vendor info (name, date, location, zip, service category, license), line items (name, quantity, unit_price, total_price, classification_tag, verdict, benchmark_price_range, price_deviation_percentage), quote totals, transparency issues (missing model numbers, vague descriptions, red flags), fairness score (0–100), transparency score. Uses `FairnessScale` seeder for verdict labels.
- **Get processed data** – Returns full analysis when status is `completed`.
- **Processing status** – Returns `processing`, `completed`, `failed`, or `hold`.
- **Retry** – Retries failed processing.
- **Cancel** – Cancels processing in `hold` or `processing` state, clears hold data.
- **Development limit** – When `NODE_ENV=development`, processing is limited by `PROCESS_MAX_FILE_SIZE` (default 200KB) to control costs.

### 4.5 Invite Bid Module

**What we do:**

- **Create invite** – Customer creates invite from processed quote. Requires zip code (from quote upload or processed quote). Finds vendors in that zip with matching service category (platform vendors + optionally Google Maps). Creates `InviteBid` and `VendorInviteTracking` for each vendor. Sends email to each vendor (new lead notification) and in-app notification.
- **Vendor: My invites** – List invites sent to vendor (by zip + service category). Paginated.
- **Vendor: My bids** – List vendor's submitted bids with status (PENDING, APPROVED, REJECTED, CLOSED).
- **Vendor: Submit bid** – Vendor submits prices for each line item. Validates against invite's line items. Creates `VendorBidSubmission`. Customer gets in-app + email notification (new bid).
- **Customer: Compare** – Returns all bids for an invite with side-by-side comparison.
- **Customer: Approve bid** – Creates Stripe PaymentIntents for **customer fee** and **vendor fee**. Captures both. On success: marks bid APPROVED, closes other pending bids, closes invite, sends payment summary emails to customer and vendor, notifies admin (if enabled). On failure: sends payment-failed emails.
- **Customer: Reject bid** – Marks bid REJECTED. Vendor notified.
- **Cancel invite** – Customer can cancel invite; all related bids and tracking updated.

### 4.6 Vendor Suggestion Module

**What we do:**

- **Get suggestions** – For a processed quote, if fairness score is between `MIN_FAIRNESS_SCORE` (default 50) and `MAX_FAIRNESS_SCORE_VENDORS_SUGGETION` (default 70), we suggest alternative vendors. Sources: (1) platform vendors in same zip + service category, (2) Google Maps places API (businesses near zip). Free plan: 1 vendor; paid plan: up to `PAID_PLAN_VENDOR_LIMIT` (default 3). Results cached in `VendorSuggestion` collection.
- **Refetch** – Clears cache and fetches fresh suggestions (e.g., after zip change).

### 4.7 Subscription Module

**What we do:**

- **Plans** – List plans from DB (Stripe product/price IDs). Free plan has price 0.
- **Current** – Returns active subscription, billing period, plan details. Handles Stripe API changes (billing period from subscription items or top-level).
- **Upgrade** – Creates/updates Stripe subscription. Webhook-driven flow for subscription lifecycle.
- **Cancel** – Cancels at period end. User retains access until end of billing.
- **Payment methods** – List, add (via SetupIntent), remove. Stored in `payment_methods` with Stripe IDs.
- **Stripe webhooks** – Handles `customer.subscription.updated`, `invoice.payment_succeeded`, `invoice.payment_failed`, `payment_method.attached/detached`, `customer.updated`. Sends payment success/failure emails, updates subscription status, sends plan-change notifications.

### 4.8 Vendor Module

**What we do:**

- **Business profile** – Create/update vendor profile: business name, license, service categories, service areas (zip codes), contact info. **Business documents are optional** (can be added/removed later).
- **Documents** – Upload via presigned URL or direct. Supports document types (e.g., license, insurance). Vendors can remove specific document types.
- **Admin** – Admin views vendor, approves or rejects. On approval: vendor status ACTIVE, email sent. On rejection: email with reason. Admin can also suspend/restore vendor.

### 4.9 Customer Module (Admin)

**What we do:**

- **List customers** – Paginated list with search (name, email), filters.
- **Update customer** – Admin updates customer profile.
- **Status** – Suspend or activate customer. Suspended users get specific error on login.
- **Delete** – Soft delete (status DELETED).
- **Bulk delete** – Delete multiple customers by IDs.

### 4.10 Contact Module

**What we do:**

- **Submit** – Public form. Saves to `contact_forms`. Sends confirmation email to submitter and notification email to admins (based on `AdminNotificationPreferences`). Reference ID generated (e.g., CF-XXXXX).
- **Admin submissions** – List with pagination, search.
- **Admin reply** – Admin can reply to submission; reply email sent to original submitter.

### 4.11 CMS Module

**What we do:**

- **Pages** – Get/update CMS pages by `pageKey` (e.g., about, terms, privacy). Content stored as HTML/rich text. Public endpoints for frontend; admin can update.

### 4.12 FAQ Module

**What we do:**

- **Public** – List FAQs for frontend (e.g., accordion).
- **Admin** – Create, update, delete FAQs. Ordering supported.

### 4.13 Disclaimer Module

**What we do:**

- **Customer/Vendor** – Get disclaimer content by key (customer disclaimer, vendor disclaimer). Used for signup/registration flows.
- **Admin** – Get all, update by key.

### 4.14 Sub-Admin Module

**What we do:**

- **Create** – Creates user with `SUB_ADMIN` role. Auto-generates secure password. Sends credentials email (sub-admin-credentials template). Email pre-verified.
- **List** – Paginated list with search, status filter.
- **Update** – Update profile (name, phone, address).
- **Status** – Activate/deactivate sub-admin.

### 4.15 Website Config Module

**What we do:**

- **Public** – Returns logo URL, platform name, etc. for frontend branding.
- **Admin** – Update config values.

### 4.16 Report Module

**What we do:**

- **Generate PDF** – For a completed processed quote. Uses Puppeteer/html-pdf-node to render PDF with company theme (red #D82F44, black). Includes: vendor info, line items with verdicts, fairness score, transparency issues, quote totals, recommendations. Uploads to S3/DO Spaces (or local in dev). Optional: send email with download link to specified address. Returns report URL.

### 4.17 Notification Module

**What we do:**

- **Create** – Creates in-app notification. If `recipient_id` provided, sends FCM push to that user; otherwise sends to all admin devices.
- **List** – User's notifications with pagination.
- **Unread count** – Count of unread for user.
- **Mark read** – Mark single notification as read.
- **FCM register** – Register device token for push. Used for vendor new leads, customer new bids, admin alerts.

### 4.18 Upload Module

**What we do:**

- **Vendor business document** – Presigned URL for S3/DO Spaces upload, or direct multipart. Used for vendor license, insurance, etc.
- **Quote document** – Presigned URL or direct for quote file upload.
- **Website asset** – Presigned URL for admin asset uploads (e.g., logo).

### 4.19 Admin Module

**What we do:**

- **Subscriptions** – List subscription history, customer-specific history. Admin can manage subscription (e.g., cancel, change plan).
- **Failed quotes** – List processed quotes with `processing_status: failed`. Includes user details, upload details, error message, AI model used. Unread count for badge. Mark as read.
- **Dashboard** – KPIs: quote stats (today/week/month), user stats (customers/vendors), vendor stats (pending/approved/rejected), revenue stats. Quote metrics, user split by role, service category breakdown. Supports date range filters.

---

## 5. API Endpoints Reference

**Base URL:** `/api` (global prefix)

| Module | Method | Path | Description |
|--------|--------|------|-------------|
| **App** | GET | `/` | Root |
| | GET | `/health` | Health check |
| | GET | `/swagger-json` | Swagger JSON |
| **Auth** | POST | `/auth/register` | Register |
| | POST | `/auth/login` | Login |
| | POST | `/auth/refresh` | Refresh token |
| | POST | `/auth/verify-email` | Verify email |
| | POST | `/auth/forgot-password` | Forgot password |
| | POST | `/auth/reset-password` | Reset password |
| | GET | `/auth/me` | Current user |
| | GET | `/auth/google` | Google OAuth |
| | GET | `/auth/facebook` | Facebook OAuth |
| **Guest** | POST | `/guest/login` | Guest login |
| | POST | `/guest/convert-to-user` | Convert to user |
| **Quote** | POST | `/quote/upload` | Upload quote |
| | GET | `/quote/uploads` | List uploads |
| | GET | `/quote/uploads/:id` | Get upload |
| | DELETE | `/quote/uploads` | Delete uploads |
| **File Processing** | POST | `/file-processing/process/:quoteUploadId` | Process quote |
| | GET | `/file-processing/processed-data/:quoteUploadId` | Get processed data |
| | GET | `/file-processing/processing-status/:quoteUploadId` | Processing status |
| | POST | `/file-processing/retry/:quoteUploadId` | Retry processing |
| | POST | `/file-processing/cancel/:processedQuoteId` | Cancel processing |
| **Invite Bid** | POST | `/invite-bids` | Create invite |
| | GET | `/invite-bids/vendor/my-invites` | Vendor invites |
| | GET | `/invite-bids/vendor/my-bids` | Vendor bids |
| | POST | `/invite-bids/vendor/submit-bid` | Submit bid |
| | GET | `/invite-bids/customer/compare` | Compare bids |
| | POST | `/invite-bids/customer/approve-bid` | Approve bid |
| | POST | `/invite-bids/customer/reject-bid` | Reject bid |
| **Vendor Suggestion** | GET | `/vendor-suggestions/:processedQuoteId` | Get suggestions |
| | POST | `/vendor-suggestions/:processedQuoteId/refetch` | Refetch |
| **Subscription** | GET | `/subscription/plans` | List plans |
| | GET | `/subscription/current` | Current subscription |
| | POST | `/subscription/upgrade` | Upgrade |
| | POST | `/subscription/cancel` | Cancel |
| | GET | `/subscription/payment-methods` | Payment methods |
| | POST | `/subscription/payment-methods/setup-intent` | Setup intent |
| **Webhooks** | POST | `/webhooks/stripe` | Stripe webhooks |
| **Vendor** | POST | `/vendor/business-profile` | Create profile |
| | GET | `/vendor/business-profile` | Get profile |
| | PATCH | `/vendor/profile` | Update profile |
| | GET | `/vendor/admin/:vendorId` | Admin view |
| **Customer** | GET | `/customers/admin` | Admin list |
| | PUT | `/customers/admin/:id` | Admin update |
| | PATCH | `/customers/admin/:id/status` | Status |
| | DELETE | `/customers/admin/:id` | Delete |
| | DELETE | `/customers/bulk` | Bulk delete |
| **Contact** | POST | `/contact/submit` | Submit form |
| | GET | `/contact/admin/submissions` | Admin submissions |
| **Dashboard** | GET | `/admin/dashboard/kpis` | KPIs |
| | GET | `/admin/dashboard/quotes/metrics` | Quote metrics |
| | GET | `/admin/dashboard/users/split` | User split |
| | GET | `/admin/dashboard/service-categories/breakdown` | Service breakdown |
| **Report** | POST | `/pdf-reports/generate` | Generate PDF |
| **Notification** | GET | `/api/notifications` | List |
| | GET | `/api/notifications/unread-count` | Unread count |
| | PATCH | `/api/notifications/:id/read` | Mark read |
| | POST | `/api/notifications/fcm/register` | FCM register |
| **Upload** | POST | `/upload/vendor-business-document-url` | Vendor doc URL |
| | PUT | `/upload/vendor-business-document` | Vendor doc upload |
| | POST | `/upload/quote-document-url` | Quote doc URL |
| | PUT | `/upload/quote-document` | Quote doc upload |
| | POST | `/upload/website-asset-url` | Website asset URL |
| **CMS** | GET | `/cms/pages` | List pages |
| | GET | `/cms/pages/:pageKey` | Get page |
| | PATCH | `/cms/pages/:pageKey` | Update page |
| **FAQ** | GET | `/faq/public` | Public FAQs |
| | POST | `/faq` | Create FAQ |
| | GET | `/faq` | List FAQs |
| | PATCH | `/faq/:id` | Update FAQ |
| | DELETE | `/faq/:id` | Delete FAQ |
| **Disclaimer** | GET | `/disclaimer/customer` | Customer disclaimer |
| | GET | `/disclaimer/vendor` | Vendor disclaimer |
| | GET | `/disclaimer/admin/all` | All disclaimers |
| | PATCH | `/disclaimer/admin/:disclaimerKey` | Update disclaimer |
| **Sub-Admin** | POST | `/admin/sub-admins` | Create |
| | GET | `/admin/sub-admins` | List |
| | PATCH | `/admin/sub-admins/:id` | Update |
| | PATCH | `/admin/sub-admins/:id/status` | Status |
| **Website Config** | PATCH | `/website-config` | Update |
| | GET | `/website-config/public` | Public config |
| **Admin Subscriptions** | GET | `/admin/subscriptions/history` | History |
| | GET | `/admin/subscriptions/customers/:customerId/history` | Customer history |
| | PATCH | `/admin/subscriptions/subscription/:id/manage` | Manage |
| **Failed Quotes** | GET | `/admin/failed-quotes` | List |
| | GET | `/admin/failed-quotes/unread-count` | Unread count |
| | PATCH | `/admin/failed-quotes/:id/mark-as-read` | Mark read |

---

## 6. Database Schemas

| Schema | Collection | Purpose |
|--------|------------|---------|
| **User** | users | Users (email, role, status, Stripe customer ID, quote limits) |
| **Guest** | guests | Guest sessions |
| **Vendor** | vendors | Business profile, service areas, documents |
| **VendorDocument** | (embedded) | Business documents |
| **Plan** | plans | Subscription plans (Stripe product/price IDs) |
| **Subscription** | subscriptions | Stripe subscriptions, billing periods |
| **SubscriptionHistory** | subscription_history | Payment/plan change history |
| **PaymentMethod** | payment_methods | Stripe payment methods |
| **QuoteUpload** | quote_uploads | Uploaded quote files |
| **ProcessedQuote** | processed_quotes | AI analysis, line items, fairness/transparency |
| **InviteBid** | invite_bids | Customer invite bids |
| **VendorBidSubmission** | vendor_bid_submissions | Vendor bids, payment status |
| **VendorInviteTracking** | vendor_invite_tracking | Vendor invite tracking |
| **VendorSuggestion** | vendor_suggestions | Suggested vendors for quotes |
| **ContactForm** | contact_forms | Contact submissions |
| **CmsPage** | cms_pages | CMS pages |
| **Faq** | faqs | FAQs |
| **Disclaimer** | disclaimers | Disclaimers |
| **WebsiteConfig** | website_config | Platform config |
| **Notification** | notifications | In-app notifications |
| **FcmDeviceToken** | fcm_device_tokens | FCM device tokens |
| **Report** | reports | Generated PDF reports |
| **FairnessScale** | fairness_scales | Fairness score labels |
| **AdminNotificationPreferences** | admin_notification_preferences | Admin email preferences |
| **Role** | roles | Role definitions |

---

## 7. Authentication & Authorization

### 7.1 JWT

- **Access tokens** – 15 minutes default
- **Refresh tokens** – 30 days default
- **Strategy** – `JwtStrategy` validates token type, expiry, user status
- **Supports** – User and Guest entities

### 7.2 Guards

- **JwtAuthGuard** – Validates JWT
- **RolesGuard** – Role-based access using `@Roles()` decorator

### 7.3 Roles

| Role | Description |
|------|-------------|
| `ADMIN` | Full admin access |
| `SUB_ADMIN` | Limited admin access |
| `VENDOR` | Vendor/business users |
| `USER` | Customer users |
| `GUEST` | Unauthenticated/guest users |

### 7.4 User Status

- `ACTIVE` – Normal access
- `SUSPENDED` – Access denied, specific error message
- `DELETED` – Soft deleted

### 7.5 OAuth

- **Google** – OAuth 2.0
- **Facebook** – OAuth

---

## 8. Email System & Templates

### 8.1 Email Queue

- **Queue** – Bull `email-queue`
- **Backend** – Redis
- **Retries** – 3 attempts, exponential backoff
- **Deduplication** – Payment success emails

### 8.2 Email Templates (Handlebars)

| Template | Purpose |
|----------|---------|
| `email-verification.hbs` | Email verification link |
| `password-reset.hbs` | Password reset link |
| `account-suspension.hbs` | Account suspended notification |
| `account-restoration.hbs` | Account restored notification |
| `vendor-approval-notification.hbs` | Vendor approved |
| `vendor-rejection-notification.hbs` | Vendor rejected |
| `payment-success.hbs` | Payment success (customer) |
| `payment-success-admin-notification.hbs` | Payment success (admin) |
| `upgrade-payment-failed.hbs` | Upgrade payment failed |
| `recurring-payment-failed.hbs` | Recurring payment failed |
| `customer-bid-approval-payment-failed.hbs` | Customer bid payment failed |
| `vendor-bid-approval-payment-failed.hbs` | Vendor bid payment failed |
| `contact-form-confirmation.hbs` | Contact form confirmation |
| `contact-form-notification.hbs` | Contact form (admin) |
| `contact-form-reply.hbs` | Contact form reply |
| `vendor-new-lead-notification.hbs` | New lead for vendor |
| `customer-new-bid-notification.hbs` | New bid for customer |
| `sub-admin-credentials.hbs` | Sub-admin credentials |
| `pdf-report-notification.hbs` | PDF report ready |
| `pdf-quote-report.hbs` | PDF quote report |
| `customer-registration-notification.hbs` | New customer (admin) |
| `vendor-registration-notification.hbs` | New vendor (admin) |
| `bid-approval-admin-notification.hbs` | Bid approval (admin) |
| `payment-failure-admin-notification.hbs` | Payment failure (admin) |
| `plan-change-notification.hbs` | Plan change |
| `customer-bid-payment-summary.hbs` | Customer bid payment summary |
| `vendor-bid-payment-summary.hbs` | Vendor bid payment summary |
| `invite-bid-payment-summary.hbs` | Invite bid payment summary |

### 8.3 Mailer Config

- **Provider** – SMTP (Gmail default)
- **Adapter** – Handlebars
- **From** – QuoteCheckIt.com

---

## 9. Integrations & External Services

| Service | Purpose |
|---------|---------|
| **Stripe** | Subscriptions, payment methods, webhooks, bid approval payments (customer + vendor fees) |
| **AWS S3** | Presigned URLs for uploads, PDF reports |
| **DigitalOcean Spaces** | S3-compatible storage (production alternative to S3) |
| **Google Gemini** | Quote analysis – **primary AI service** (gemini-2.5-pro). Extracts structure, line items, fairness/transparency scores |
| **Google Maps API** | Vendor suggestions – finds businesses near zip code for invite bids |
| **Firebase (FCM)** | Push notifications to mobile/web devices |
| **Nodemailer** | SMTP email delivery (via Bull queue) |

### Stripe Webhooks

- `customer.subscription.updated`
- `invoice.payment_succeeded` / `invoice.payment.paid`
- `invoice.payment_failed`
- `payment_method.attached` / `payment_method.detached`
- `customer.updated`

---

## 10. Configuration & Environment

### Required Environment Variables

```bash
# Application
PORT=3000
NODE_ENV=development
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3001
BACKEND_URL=
FRONTEND_URL=
VENDOR_FRONTEND_URL=
SUPPORT_EMAIL=

# JWT
JWT_SECRET=
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=30d

# Database
MONGODB_URI=mongodb://localhost:27017/quote-check

# Redis (Bull)
REDIS_HOST=localhost
REDIS_PORT=6379

# Storage (S3 or DigitalOcean)
STORAGE_PROVIDER=s3|digitalocean
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=us-east-1
AWS_S3_BUCKET=

# DigitalOcean Spaces
DO_SPACES_REGION=nyc3
DO_SPACES_ENDPOINT=
DO_SPACES_ACCESS_KEY_ID=
DO_SPACES_SECRET_ACCESS_KEY=
DO_SPACES_BUCKET=

# Stripe
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_VENDOR_PORTAL_CONFIG=
STRIPE_CUSTOMER_PORTAL_CONFIG=

# Google Gemini (AI quote analysis)
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-pro

# Google Maps
GOOGLE_MAPS_API_KEY=

# Vendor Suggestion
MIN_FAIRNESS_SCORE=50
MAX_FAIRNESS_SCORE_VENDORS_SUGGETION=70
PAID_PLAN_VENDOR_LIMIT=3

# Firebase FCM
FCM_PROJECT_ID=
FCM_CLIENT_EMAIL=
FCM_PRIVATE_KEY=

# Email (SMTP)
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=
MAIL_PASS=

# OAuth
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=
FACEBOOK_APP_ID=
FACEBOOK_APP_SECRET=
FACEBOOK_CALLBACK_URL=

# File Upload
MAX_FILE_SIZE=5
MAXIMUM_VENDOR_BUSINESS_DOCUMENT_FILE_SIZE=100
PROCESS_MAX_FILE_SIZE=200

# Platform
LOGO_URL=
```

---

## 11. Scripts & Commands

| Command | Description |
|---------|-------------|
| `yarn start:dev` | Development with hot reload |
| `yarn start:debug` | Debug mode |
| `yarn build` | Build for production |
| `yarn start:prod` | Production start |
| `yarn seed` | Run database seeders |
| `yarn seed:admin-notifications` | Seed admin notification preferences |
| `yarn seed:cleanup-multiple-subscriptions` | Cleanup multiple subscriptions |
| `yarn migration:run` | Run migrations |
| `yarn migration:rollback` | Rollback migrations |
| `yarn migration:status` | Migration status |
| `yarn migration:create` | Create migration |
| `yarn lint` | ESLint |
| `yarn format` | Prettier format |
| `yarn test` | Run tests |
| `yarn test:e2e` | E2E tests |

---

## Static Assets & Swagger

- **Static files** – `/static`
- **Uploads** – `/uploads` (PDFs with correct Content-Type)
- **Swagger docs** – `http://localhost:5000/api/docs` (or configured PORT)
- **Health** – `http://localhost:5000/api/health`

---

## Summary

This backend powers the **QuoteCheckIt.com** platform with:

- **AI quote analysis** – Google Gemini extracts and analyzes quote content; outputs fairness/transparency scores, line-item verdicts, market benchmarks
- **Invite bid marketplace** – Customers invite vendors by zip + category; vendors submit bids; customer approves with Stripe payment (customer + vendor fees)
- **Stripe subscriptions** – Free/paid plans, payment methods, webhook-driven lifecycle
- **Vendor onboarding** – Business profile (documents optional), admin approval/rejection
- **Admin dashboard** – KPIs, quote metrics, user split, service categories, failed quotes, subscription history
- **Sub-admin management** – Create with auto-generated credentials, activate/deactivate
- **Email** – Bull queue, Handlebars templates, SMTP
- **Push notifications** – FCM for vendors (new leads), customers (new bids), admins
- **PDF reports** – Generated from processed quotes, stored in S3/DO Spaces, optional email delivery
- **Content** – CMS pages, FAQs, disclaimers, contact form, website config

For detailed API usage, refer to the Swagger documentation at `/api/docs` when the server is running.
