# QuoteCheckIt.com - Comprehensive Project Documentation

## Table of Contents

1. [Project Overview](#project-overview)
2. [Business Purpose & Value Proposition](#business-purpose--value-proposition)
3. [System Architecture](#system-architecture)
4. [Core Modules & Features](#core-modules--features)
5. [Business Flows](#business-flows)
6. [Data Structure Overview](#data-structure-overview)
7. [System Capabilities Overview](#system-capabilities-overview)
8. [Authentication & Authorization](#authentication--authorization)
9. [Payment Processing (Stripe Integration)](#payment-processing-stripe-integration)
10. [File Processing Workflow](#file-processing-workflow)
11. [Subscription Management](#subscription-management)
12. [Vendor Management System](#vendor-management-system)
13. [Admin Features](#admin-features)
14. [Email & Notification System](#email--notification-system)
15. [Technology & Infrastructure](#technology--infrastructure)

---

## Project Overview

**QuoteCheckIt.com** is a comprehensive SaaS platform that helps customers analyze contractor quotes for fairness, transparency, and market competitiveness. The platform uses AI-powered OCR and analysis to extract, structure, and evaluate quote documents, providing users with detailed insights and recommendations.

### Key Statistics

- **Platform Type**: SaaS (Software as a Service)
- **Primary Services**: Quote analysis, vendor marketplace, subscription management
- **AI Technology**: OpenAI GPT-4o-mini and Google Gemini for quote analysis
- **Payment Processing**: Stripe for subscription payments
- **File Processing**: OCR and AI-powered analysis

---

## Business Purpose & Value Proposition

### For Customers (Users)

- **Quote Analysis**: Upload contractor quotes (PDF/images) and receive AI-powered analysis
- **Fairness Scoring**: Get a 0-100 fairness score with color-coded verdicts
- **Transparency Assessment**: Identify missing information and red flags
- **Market Comparison**: Compare quote prices against market benchmarks
- **PDF Reports**: Generate professional PDF reports with detailed analysis
- **Subscription Plans**: Choose from free, basic, premium plans with different quote upload limits

### For Vendors

- **Lead Generation**: Receive invitations to bid on customer quotes
- **Quote Submission**: Submit competitive quotes for customer projects
- **Business Profile Management**: Maintain business information, documents, and service areas
- **Dashboard Metrics**: Track new leads, bids submitted, and accepted jobs
- **Subscription Plans**: Vendor-specific plans with bid submission quotas

### For Administrators

- **User Management**: Manage customers, vendors, and sub-admins
- **Vendor Approval**: Review and approve/reject vendor registrations
- **Quote Management**: View all quotes, customer data, and processing status
- **Subscription Management**: Create, update, and manage subscription plans
- **Dashboard KPIs**: Real-time metrics on users, quotes, revenue, and more
- **Payment History**: Track all payments and invoices
- **Failed Quote Management**: Review and handle failed quote processing

---

## System Architecture

### High-Level Architecture

The platform follows a client-server architecture:

**Frontend Layer**

- User interface (web application)
- Communicates with backend via REST API

**Backend Layer**

- Authentication & User Management
- Quote Management
- Subscription Management
- Vendor Management
- File Processing & AI Analysis
- Admin Panel

**External Services**

- Database: Stores all application data
- Payment Processing: Handles subscription payments
- AI Services: Processes quotes for analysis

### System Components

The platform consists of the following main functional areas:

- **Authentication & User Management**: User registration, login, password management
- **Quote Management**: Upload, processing, and analysis of quotes
- **Subscription Management**: Plan management and billing
- **Vendor Management**: Vendor profiles, approvals, and business information
- **Customer Management**: Customer profiles and quote history
- **Admin Panel**: System administration and management
- **File Processing**: OCR extraction and AI analysis
- **Dashboard**: Key performance indicators and metrics
- **Content Management**: CMS pages, FAQs, and website content
- **Contact System**: Contact form handling
- **Notification System**: In-app and push notifications
- **Bidding System**: Vendor invitation and bid submission
- **Report Generation**: PDF report creation and delivery

---

## Core Modules & Features

### 1. Authentication & User Management

**Purpose**: Handle user registration, login, password management, and social login

**Key Features**:

- Customer registration with email verification
- Vendor registration with business profile creation
- Admin and sub-admin login
- Social login (Google, Facebook)
- Password reset flow
- Email verification
- Session management
- Guest user support

**User Roles**:

- **USER**: Regular customers who upload quotes
- **VENDOR**: Service providers who bid on quotes
- **ADMIN**: Full system access
- **SUB_ADMIN**: Limited admin access
- **GUEST**: Unauthenticated users with limited access

### 2. Quote Management

**Purpose**: Manage quote uploads and retrieval

**Key Features**:

- Quote file upload (PDF, images)
- Quote listing with filters (date, location, service type, fairness score)
- Quote detail view with processed data
- Quote deletion
- Quote cancellation (before processing completes)
- Admin quote management with customer data
- CSV export functionality
- Plan limit enforcement

**Quote Upload Process**:

1. User uploads file → File stored securely
2. Quote metadata saved
3. User's quote upload count incremented
4. Plan limit checked (prevents exceeding subscription limits)
5. Processing can be initiated separately

### 3. File Processing & AI Analysis

**Purpose**: OCR extraction and AI analysis of quote documents

**Key Features**:

- Asynchronous file processing (returns immediately)
- OCR text extraction from PDF and images
- AI-powered data structuring using OpenAI GPT-4o-mini or Google Gemini
- Fairness analysis with scoring (0-100)
- Transparency analysis with red flags
- Line item breakdown and pricing analysis
- Market comparison and benchmarking
- Processing status tracking
- Retry mechanism for failed processing

**Processing Workflow**:

1. **File Validation**: Check file accessibility and format
2. **OCR Extraction**: Extract text from PDF/image
3. **AI Structuring**: Use AI to structure extracted data
4. **Analysis**: Perform fairness and transparency analysis
5. **Storage**: Save processed data
6. **Status Update**: Update processing status (processing → completed/failed)

### 4. Subscription Management

**Purpose**: Manage subscription plans, payments, and billing

**Key Features**:

- Plan management (create, update, delete)
- Subscription purchase flow
- Upgrade/downgrade subscriptions
- Subscription cancellation (at period end)
- Payment method management
- Payment history tracking
- Automatic payment processing
- Free plan auto-assignment
- Scheduled downgrades
- Subscription history tracking

**Subscription Types**:

- **Customer Plans**: Based on quote upload limits
  - Free: Limited uploads (e.g., 5/month)
  - Basic: More uploads (e.g., 20/month)
  - Premium: Unlimited uploads
- **Vendor Plans**: Based on bid submission limits
  - Free: Limited bids (e.g., 5/month)
  - Basic: More bids (e.g., 20/month)
  - Premium: Unlimited bids

### 5. Vendor Management

**Purpose**: Manage vendor profiles, approvals, and business information

**Key Features**:

- Vendor registration with business profile
- Business profile management (name, license, categories, zip codes)
- Business document upload/management
- Vendor approval workflow (PENDING → VERIFIED/REJECTED)
- Vendor status management (VERIFIED, SUSPENDED, REJECTED)
- Vendor dashboard metrics (new leads, bids submitted, accepted jobs)
- Vendor listing for admin with filters
- CSV export functionality
- Vendor restoration (for deleted accounts)

**Vendor Status Flow**:

```
PENDING → VERIFIED (approved by admin)
PENDING → REJECTED (rejected by admin)
VERIFIED → SUSPENDED (admin action)
SUSPENDED → VERIFIED (admin reactivation)
```

### 6. Admin Panel

**Purpose**: Administrative features for system management

**Key Features**:

- User management (customers, vendors, sub-admins)
- Vendor approval/rejection
- Quote management with customer data
- Subscription management
- Payment history viewing
- Dashboard KPIs (users, quotes, revenue)
- Failed quote management
- Subscription history tracking
- User status management (ACTIVE, SUSPENDED, DELETED, INACTIVE)

### 7. Dashboard & Analytics

**Purpose**: Provide KPIs and metrics for admin dashboard

**Key Metrics**:

- Total users (customers, vendors)
- Total quotes (today, weekly, monthly, lifetime)
- Revenue statistics
- Vendor status breakdown
- Quote processing statistics
- Free vs Premium user counts

### 8. Vendor Bidding System

**Purpose**: Manage vendor bidding on customer quotes

**Key Features**:

- Customer creates invite bid from processed quote
- Vendors receive invitations based on service category and zip code
- Vendors submit competitive quotes
- Customer reviews and accepts/rejects bids
- Bid status tracking (PENDING, APPROVED, REJECTED, CANCELLED)
- Vendor tracking of viewed/unviewed invites

### 9. PDF Report Generation

**Purpose**: Generate PDF reports for processed quotes

**Key Features**:

- Professional PDF report generation
- Brand-consistent design
- Includes vendor info, fairness score, line items, recommendations
- Secure file storage
- Email notification with report link
- Report history tracking

### 10. Notification System

**Purpose**: In-app and push notifications

**Key Features**:

- In-app notifications
- Push notifications to mobile devices
- Device management
- Notification preferences
- Vendor approval/rejection notifications
- New lead notifications
- Bid status notifications

---

## Business Flows

### 1. Customer Registration & Quote Upload Flow

```
1. Customer Registration
   ├─> User registers with email/password
   ├─> Email verification sent
   ├─> Free subscription auto-created
   └─> Admin notification sent

2. Email Verification
   ├─> User clicks verification link
   ├─> Email marked as verified
   └─> User can now login

3. Quote Upload
   ├─> User uploads quote file (PDF/image)
   ├─> File stored (S3/local)
   ├─> Quote metadata saved
   ├─> Upload count incremented
   ├─> Plan limit checked
   └─> Quote ready for processing

4. Quote Processing
   ├─> User initiates processing
   ├─> OCR extracts text
   ├─> AI structures data
   ├─> Fairness analysis performed
   ├─> Results saved to database
   └─> User can view processed quote

5. PDF Report Generation
   ├─> User requests PDF report
   ├─> Report generated with analysis
   ├─> Report stored (S3/local)
   ├─> Email sent with download link
   └─> Report history saved
```

### 2. Vendor Registration & Bidding Flow

```
1. Vendor Registration
   ├─> Vendor registers with business info
   ├─> Business profile created (PENDING status)
   ├─> Free subscription auto-created
   ├─> Email verification sent
   └─> Admin notification sent

2. Vendor Approval
   ├─> Admin reviews vendor profile
   ├─> Admin approves/rejects vendor
   ├─> Status updated (VERIFIED/REJECTED)
   ├─> Email notification sent
   └─> In-app notification created

3. Customer Creates Invite Bid
   ├─> Customer processes quote
   ├─> Customer creates invite bid
   ├─> Vendors matched by service category & zip code
   └─> Invitations sent to matched vendors

4. Vendor Bidding
   ├─> Vendor receives invitation
   ├─> Vendor views quote details
   ├─> Vendor submits competitive quote
   ├─> Bid status: PENDING
   └─> Customer notified

5. Bid Acceptance
   ├─> Customer reviews bids
   ├─> Customer accepts/rejects bid
   ├─> Bid status updated
   ├─> Vendor notified
   └─> Metrics updated
```

### 3. Subscription Purchase & Management Flow

```
1. Plan Selection
   ├─> User views available plans
   ├─> User selects plan
   └─> Stripe checkout initiated

2. Payment Processing
   ├─> User adds payment method
   ├─> Stripe creates customer
   ├─> Subscription created in Stripe
   ├─> Webhook received
   └─> Subscription saved to database

3. Subscription Activation
   ├─> Subscription status: active
   ├─> Plan limits applied
   ├─> Billing period set
   └─> Email confirmation sent

4. Subscription Management
   ├─> Upgrade: Immediate, prorated charge
   ├─> Downgrade: Scheduled for period end
   ├─> Cancel: Scheduled for period end
   └─> Reactivate: Remove cancellation

5. Payment Failure Handling
   ├─> Stripe webhook: payment_failed
   ├─> Retry logic (3 attempts)
   ├─> If fails: Subscription paused
   ├─> Email notification sent
   └─> Admin notified
```

### 4. Payment Webhook Flow

```
Stripe Webhook Events:
├─> invoice.payment_succeeded
│   ├─> Update subscription status
│   ├─> Update billing period dates
│   ├─> Send payment success email
│   └─> Update payment history
│
├─> invoice.payment_failed
│   ├─> Mark payment as failed
│   ├─> Send payment failure email
│   ├─> Retry payment (if applicable)
│   └─> Admin notification
│
├─> customer.subscription.updated
│   ├─> Update subscription details
│   ├─> Handle upgrades/downgrades
│   └─> Update plan limits
│
├─> customer.subscription.deleted
│   ├─> Mark subscription as cancelled
│   ├─> Create free subscription
│   └─> Update user access
│
└─> customer.subscription.created
    ├─> Save subscription to database
    ├─> Link to user
    └─> Apply plan limits
```

---

## Data Structure Overview

### Core Data Entities

#### 1. Users

**Purpose**: Store user account information

**Key Information Stored**:

- User identification (email, name, phone)
- Account status (ACTIVE, INACTIVE, SUSPENDED, DELETED)
- Role assignment (USER, VENDOR, ADMIN, SUB_ADMIN, GUEST)
- Email verification status
- Profile information (address, zip code, profile picture)
- Usage tracking (quote uploads count, bid submissions)
- Admin overrides (custom upload limits)
- Authentication tokens (email verification, password reset)
- Activity tracking (last login, IP address)

#### 2. Subscriptions

**Purpose**: Track user subscription plans and billing

**Key Information Stored**:

- Subscription identification (Stripe subscription ID)
- User association
- Plan details (price, currency, billing cycle)
- Subscription status (active, trialing, past_due, canceled, unpaid)
- Billing period dates (start, end)
- Cancellation settings
- Scheduled downgrades
- Payment method information
- Invoice tracking

#### 3. Plans

**Purpose**: Define available subscription plans

**Key Information Stored**:

- Plan name and description
- Pricing information (amount, currency, billing interval)
- Feature limits (quote uploads, bid submissions)
- Plan type (customer or vendor)
- Plan status (ACTIVE, INACTIVE)
- Historical plan details (for existing subscribers)
- Feature bullet points

#### 4. Quote Uploads

**Purpose**: Store uploaded quote files and metadata

**Key Information Stored**:

- File information (name, URL, size, type)
- Uploader details (user ID, role)
- Quote metadata (contractor name, service type, location, zip code)
- AI service preference (OpenAI or Gemini)
- Upload timestamps
- Deletion status (soft delete)

#### 5. Processed Quotes

**Purpose**: Store AI-analyzed quote data

**Key Information Stored**:

- Processing status (processing, completed, failed)
- Vendor information (name, date, location, service category, contact, license)
- Line items (item name, quantity, prices, classification, verdict, benchmark ranges)
- Quote totals (subtotal, taxes/fees, grand total)
- Transparency issues (missing information, red flags)
- Fairness analysis (score 0-100, verdict, reasoning)
- Transparency analysis (score, red flags)
- Terms and conditions
- Report summary
- Processing metadata (confidence scores, duration, AI model used)

#### 6. Vendors

**Purpose**: Store vendor business profiles

**Key Information Stored**:

- Business information (name, license number, address)
- Service details (categories, zip codes, service areas)
- Business documents (licenses, insurance, certifications)
- Vendor status (PENDING, VERIFIED, REJECTED, SUSPENDED)
- Rejection notes (if applicable)
- Rating information
- Timestamps

#### 7. Invite Bids

**Purpose**: Track customer invitations for vendor bidding

**Key Information Stored**:

- Customer information
- Associated quote and processed quote
- Service category and zip code
- Bid status (ACTIVE, CLOSED, CANCELLED)
- Timestamps

#### 8. Vendor Bid Submissions

**Purpose**: Store vendor bids on customer quotes

**Key Information Stored**:

- Invite bid association
- Vendor information
- Quote amount and details
- Bid status (PENDING, APPROVED, REJECTED, CANCELLED)
- Timestamps

#### 9. Payment Methods

**Purpose**: Store user payment methods

**Key Information Stored**:

- User association
- Payment method identification
- Card information (brand, last 4 digits, expiration)
- Default payment method flag
- Active status
- Timestamps

#### 10. Reports

**Purpose**: Track generated PDF reports

**Key Information Stored**:

- User and quote associations
- Report file information (URL, name, size)
- Email delivery status
- Timestamps

---

## System Capabilities Overview

### Authentication & User Management

- Customer registration and email verification
- Vendor registration with business profile
- Admin and sub-admin login
- Social login (Google, Facebook)
- Password reset functionality
- User profile management
- Session management

### Quote Management

- Upload quote files (PDF, images)
- List and filter quotes (by date, location, service type, fairness score)
- View quote details with processed data
- Delete quotes
- Cancel quote processing (before completion)
- Admin quote management with customer data
- Export quotes to CSV

### File Processing

- Start quote processing
- Retrieve processed quote data
- Check processing status
- Retry failed processing

### Subscription Management

- View available plans (public access)
- View current subscription
- Upgrade subscription (immediate, prorated)
- Downgrade subscription (scheduled for period end)
- Cancel subscription (scheduled for period end)
- Reactivate subscription
- Manage payment methods
- View payment history

### Vendor Features

- View and update vendor profile
- Manage business profile
- Update business documents
- View dashboard metrics
- View and respond to invite bids
- Submit bids on customer quotes

### Admin Features

- List and manage users
- List and manage vendors
- Approve/reject vendor applications
- View all quotes with customer data
- View dashboard KPIs
- Manage subscription plans (create, update, delete)
- View payment history
- Handle failed quote processing

---

## Authentication & Authorization

### Session Management

- Users receive access tokens for authenticated sessions
- Access tokens expire after a short period (15 minutes)
- Refresh tokens allow users to obtain new access tokens
- Refresh tokens expire after a longer period (30 days)

### Role-Based Access Control

#### USER Role (Customers)

- Upload and manage own quotes
- View processed quotes
- Manage own subscription
- View own payment history
- Generate PDF reports

#### VENDOR Role (Service Providers)

- Manage business profile
- View and respond to invite bids
- Submit bids on quotes
- Manage own subscription
- View dashboard metrics

#### ADMIN Role (Administrators)

- Full system access
- Manage all users and vendors
- Create/update subscription plans
- View all quotes and payments
- Access dashboard KPIs
- Manage failed quotes
- Export data to CSV

#### SUB_ADMIN Role (Sub-Administrators)

- Limited admin access
- View users and vendors
- View quotes and payments
- Cannot create/update plans

### Security Features

- Token-based authentication
- Role verification for all protected endpoints
- Users can only access their own data (unless admin)
- Secure password storage
- Email verification required
- Password reset with expiration

---

## Payment Processing (Stripe Integration)

### Stripe Integration Flow

1. **Customer Creation**
   - User registers → Stripe customer created
   - Customer ID stored in user document

2. **Payment Method Management**
   - Setup Intent created for secure card collection
   - Payment methods attached to customer
   - Default payment method set

3. **Subscription Creation**
   - User selects plan
   - Stripe subscription created
   - Webhook received → Subscription saved to database

4. **Webhook Events Handled**
   - `invoice.payment_succeeded`: Update subscription, send email
   - `invoice.payment_failed`: Retry payment, notify user/admin
   - `customer.subscription.updated`: Handle upgrades/downgrades
   - `customer.subscription.deleted`: Cancel subscription, create free plan
   - `customer.subscription.created`: Save subscription

5. **Subscription Management**
   - **Upgrade**: Immediate, prorated charge
   - **Downgrade**: Scheduled for period end
   - **Cancel**: Scheduled for period end
   - **Reactivate**: Remove cancellation flag

### Payment Failure Handling

- Automatic retry (3 attempts)
- Email notifications on failure
- Admin notifications
- Subscription paused if payment fails repeatedly
- Auto-downgrade to free plan after extended failure

---

## File Processing Workflow

### Processing Pipeline

```
1. File Upload
   └─> Quote file stored (S3/local)

2. Processing Initiation
   └─> User initiates processing

3. OCR Extraction
   ├─> PDF: Extract text from PDF files
   ├─> Images: Extract text from image files
   └─> Text extracted with confidence score

4. AI Structuring
   ├─> Extract vendor information
   ├─> Parse line items
   ├─> Calculate totals
   └─> Identify terms and conditions

5. AI Analysis
   ├─> Fairness Analysis
   │   ├─> Compare prices to market benchmarks
   │   ├─> Calculate fairness score (0-100)
   │   └─> Generate verdict (Fair/Overpriced/Underpriced)
   │
   └─> Transparency Analysis
       ├─> Check for missing information
       ├─> Identify red flags
       └─> Calculate transparency score

6. Data Storage
   └─> Save processed data

7. Status Update
   └─> processing → completed/failed
```

### AI Services

- **OpenAI GPT-4o-mini**: Primary AI service for data structuring and analysis
- **Google Gemini**: Alternative AI service (configurable per quote)

### Processing Status

- `not_started`: Processing not initiated
- `processing`: Currently being processed
- `completed`: Successfully processed
- `failed`: Processing failed (error stored)

### Retry Mechanism

- Failed processing can be retried
- Previous failed record removed
- New processing initiated

---

## Subscription Management

### Plan Types

#### Customer Plans

- **Free Plan**: Limited quote uploads (e.g., 5/month)
- **Basic Plan**: More uploads (e.g., 20/month)
- **Premium Plan**: Unlimited uploads

#### Vendor Plans

- **Free Plan**: Limited bid submissions (e.g., 5/month)
- **Basic Plan**: More bids (e.g., 20/month)
- **Premium Plan**: Unlimited bids

### Subscription Lifecycle

```
1. Registration
   └─> Free plan auto-assigned

2. Plan Purchase
   ├─> User selects paid plan
   ├─> Payment processed via Stripe
   ├─> Subscription created
   └─> Plan limits applied

3. Active Subscription
   ├─> Monthly/yearly billing
   ├─> Plan limits enforced
   └─> Access to premium features

4. Upgrade/Downgrade
   ├─> Upgrade: Immediate, prorated
   ├─> Downgrade: Scheduled for period end
   └─> Can cancel scheduled downgrade

5. Cancellation
   ├─> User cancels subscription
   ├─> Access until period end
   └─> Auto-downgrade to free plan

6. Payment Failure
   ├─> Retry attempts (3x)
   ├─> If fails: Subscription paused
   └─> Auto-downgrade after extended failure
```

### Plan Limit Enforcement

- Quote upload limits checked before upload
- Bid submission limits checked before bid
- Admin can override limits per user
- Unlimited plans have no restrictions

### Billing Period Management

- Billing periods tracked via Stripe webhooks
- Period start/end dates updated automatically
- Quota resets at period start
- Current cycle tracking for limit calculations

---

## Vendor Management System

### Vendor Registration Flow

```
1. Vendor Registration
   ├─> User account created (VENDOR role)
   ├─> Business profile created (PENDING status)
   ├─> Free subscription assigned
   └─> Admin notification sent

2. Admin Review
   ├─> Admin views vendor profile
   ├─> Reviews business documents
   ├─> Checks business license
   └─> Makes approval decision

3. Approval/Rejection
   ├─> APPROVED: Status → VERIFIED
   │   ├─> Email notification sent
   │   ├─> In-app notification created
   │   └─> Vendor can now receive leads
   │
   └─> REJECTED: Status → REJECTED
       ├─> Rejection note saved
       ├─> Email notification sent
       └─> In-app notification created
```

### Vendor Status Management

- **PENDING**: Awaiting admin approval
- **VERIFIED**: Approved and active
- **REJECTED**: Application rejected
- **SUSPENDED**: Temporarily suspended by admin

### Vendor Dashboard Metrics

- **New Leads Count**: Unviewed invite bids
- **Bids Submitted**: Total bids submitted (excluding cancelled)
- **Accepted Jobs**: Approved bid submissions
- **Remaining Quotes**: Remaining bid quota (for limited plans)
- **Subscription Details**: Current plan and limits

### Vendor Bidding System

- Vendors matched to invite bids by:
  - Service category
  - Service zip codes
- Vendors can view quote details
- Vendors submit competitive quotes
- Customers review and accept/reject bids

---

## Admin Features

### User Management

- View all users (customers, vendors, admins)
- Filter by role, status, email, name
- Update user status (ACTIVE, SUSPENDED, DELETED, INACTIVE)
- Set suspension reason
- Override quote upload limits per user
- Restore deleted users

### Vendor Management

- View all vendors with business details
- Filter by status, service category, zip code
- Approve/reject vendor applications
- Update vendor business information
- Manage vendor status
- Export vendors to CSV

### Quote Management

- View all quotes with customer data
- Filter by date, location, service type, fairness score
- View processed quote details
- Manage failed quotes
- Export quotes to CSV
- View quote statistics

### Subscription Management

- Create subscription plans
- Update plan details
- Delete plans (with validation)
- View plan statistics
- Manage user subscriptions
- View subscription history

### Dashboard KPIs

- Total users (customers, vendors)
- Total quotes (today, weekly, monthly, lifetime)
- Revenue statistics
- Vendor status breakdown
- Free vs Premium user counts

### Payment Management

- View payment history
- Filter by user, date, status, amount
- Export payment history to CSV
- View invoice details
- Track payment failures

### Failed Quote Management

- View all failed quote processing
- Retry failed processing
- Mark as read by admin
- View processing errors

---

## Email & Notification System

### Email Templates

- Email verification
- Password reset
- Payment success/failure
- Vendor approval/rejection
- Account suspension/restoration
- Contact form notifications
- PDF report delivery
- Plan change notifications

### Email Queue System

- Asynchronous email processing
- Retry mechanism for failed emails
- Professional email templates
- Outlook-compatible HTML templates

### Notification System

- In-app notifications
- Push notifications to mobile devices
- Device management
- Notification preferences
- Real-time updates

### Notification Types

- Vendor approval/rejection
- New lead (vendor)
- Bid status updates
- Payment success/failure
- Account status changes
- New customer/vendor registration (admin)

---

## Technology & Infrastructure

### Core Technologies

- **Backend Framework**: Modern Node.js framework
- **Database**: MongoDB (NoSQL database)
- **Payment Processing**: Stripe
- **File Storage**: Cloud storage (AWS S3 in production)
- **AI Services**: OpenAI GPT-4o-mini and Google Gemini
- **Email Service**: SMTP-based email delivery
- **Push Notifications**: Firebase Cloud Messaging

### External Integrations

- **Stripe**: Payment processing and subscription management
- **AWS S3**: Secure file storage
- **Firebase**: Push notifications
- **Google Maps**: Location services
- **OpenAI**: AI-powered quote analysis
- **Google Gemini**: Alternative AI service

### System Infrastructure

- **Production Environment**: Cloud-hosted with process management
- **Database**: Cloud-hosted MongoDB
- **File Storage**: Cloud storage service
- **Queue System**: Background job processing
- **Monitoring**: Application logs and error tracking

### Data Management

- **Migrations**: Database schema version control
- **Seeders**: Initial data setup (admin users, plans, content)
- **Backups**: Regular data backups

---

## Key Business Rules

### Quote Upload Limits

- Free plan: Limited uploads per billing cycle
- Premium plan: Unlimited uploads
- Admin can override limits per user
- Limits reset at billing period start
- Completed quotes count toward limit
- Cancelled quotes restore limit

### Vendor Bidding Limits

- Free plan: Limited bid submissions per billing cycle
- Premium plan: Unlimited bids
- Limits reset at billing period start
- Cancelled bids don't count toward limit

### Subscription Rules

- Only one free plan per user type (customer/vendor)
- Free plans cannot be cancelled
- Upgrades are immediate with prorated charges
- Downgrades take effect at period end
- Cancellations take effect at period end
- Payment failures trigger retry logic
- Extended payment failures result in auto-downgrade

### Vendor Approval Rules

- Vendors start with PENDING status
- Admin must approve before vendor can receive leads
- Rejected vendors can be re-approved
- Suspended vendors cannot receive leads
- Business license numbers must be unique

### File Processing Rules

- Only PDF and image files supported
- File size limits enforced
- Processing is async (returns immediately)
- Failed processing can be retried
- Processing status tracked in database

---

## Security Considerations

### Authentication Security

- Passwords securely hashed
- Session tokens with expiration
- Token refresh mechanism
- Email verification required
- Password reset with expiration

### Authorization Security

- Role-based access control
- Endpoint-level permission checks
- Users can only access their own data (unless admin)
- Data retention through soft delete

### Data Security

- Sensitive data encryption
- Payment data stored securely (PCI compliant)
- File upload validation
- Injection attack prevention
- Cross-site scripting (XSS) protection

### API Security

- Cross-origin resource sharing (CORS) configuration
- Rate limiting capabilities
- Input validation
- Error message sanitization

---

## Future Enhancements (Potential)

1. **Multi-currency Support**: Support for different currencies
2. **Advanced Analytics**: More detailed analytics and reporting
3. **Mobile App**: Native mobile applications
4. **Real-time Chat**: Communication between customers and vendors
5. **Review System**: Customer reviews for vendors
6. **Integration APIs**: Third-party integrations
7. **Advanced AI Features**: More sophisticated analysis
8. **Bulk Operations**: Bulk quote processing
9. **Custom Plans**: Admin-created custom subscription plans
10. **White-label Solution**: Multi-tenant support

---

## Conclusion

QuoteCheckIt.com is a comprehensive SaaS platform that combines AI-powered quote analysis with a marketplace for connecting customers and vendors. The system is built with scalability, security, and user experience in mind, using modern technologies and best practices.

The platform serves three main user types:

- **Customers**: Analyze quotes and find vendors
- **Vendors**: Receive leads and submit bids
- **Administrators**: Manage the platform and users

The architecture is modular and extensible, allowing for future enhancements and scaling as the business grows.

---

**Document Version**: 1.0  
**Last Updated**: 2025-01-XX  
**Maintained By**: Development Team
