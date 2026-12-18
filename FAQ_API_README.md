# FAQ Management API Documentation

## Overview

The FAQ (Frequently Asked Questions) Management API provides comprehensive CRUD operations for managing FAQ content. The API supports both public access for customers/vendors to read FAQs and admin-only access for full management capabilities.

## Features

- **Public access**: Customers and vendors can read active FAQs without authentication
- **Admin CRUD**: Full create, read, update, delete operations for admin users
- **Category filtering**: Organize FAQs by categories
- **Search functionality**: Search through questions and answers
- **Sort ordering**: Control display order of FAQs
- **Active/inactive status**: Control FAQ visibility

## API Endpoints

### Public Endpoints (No Authentication Required)

#### 1. Get Public FAQs

```
GET /faq/public
```

**Description**: Retrieve all active FAQs for public access
**Query Parameters**:

- `category` (optional): Filter by category name
- `page` (optional): Page number for pagination (default: 1)
- `limit` (optional): Number of items per page (default: 10)
- `is_category_wise` (optional): Return FAQs grouped by category (default: false)

**Response**:

- When `is_category_wise=false` (default): List of active FAQs with metadata
- When `is_category_wise=true`: FAQs grouped by category with category-wise metadata

### Admin Endpoints (Authentication Required)

#### 1. Create FAQ

```
POST /faq
```

**Authentication**: Required (Admin only)
**Body**: CreateFaqDto

- `question` (string, required): FAQ question
- `answer` (string, required): FAQ answer
- `category` (string, optional): FAQ category
- `sort_order` (number, optional): Display order
- `is_active` (boolean, optional): Whether FAQ is active

#### 2. Get All FAQs (Admin)

```
GET /faq
```

**Authentication**: Required (Admin only)
**Query Parameters**:

- `category` (optional): Filter by category
- `is_active` (optional): Filter by active status
- `search` (optional): Search in questions and answers

#### 3. Get FAQ by ID

```
GET /faq/:id
```

**Authentication**: Required (Admin only)
**Parameters**:

- `id` (string): FAQ ID

#### 4. Update FAQ

```
PUT /faq/:id
```

**Authentication**: Required (Admin only)
**Parameters**:

- `id` (string): FAQ ID
  **Body**: UpdateFaqDto (all fields optional)

#### 5. Delete FAQ

```
DELETE /faq/:id
```

**Authentication**: Required (Admin only)
**Parameters**:

- `id` (string): FAQ ID

## Data Models

### FAQ Schema

```typescript
{
  _id: string;           // Unique identifier
  question: string;       // FAQ question
  answer: string;         // FAQ answer
  category?: string;      // FAQ category
  sort_order: number;     // Display order
  is_active: boolean;     // Active status
  created_by?: string;    // Creator email
  updated_by?: string;    // Last updater email
  created_at: Date;       // Creation timestamp
  updated_at: Date;       // Last update timestamp
}
```

### Category-wise Response Format

When `is_category_wise=true`, the response format changes to:

```typescript
{
  categories: [
    {
      category: string;        // Category name
      faqs: FaqResponseDto[]; // Array of FAQs in this category
      total: number;          // Number of FAQs in this category
    }
  ];
  total_categories: number;   // Total number of categories
  total_faqs: number;         // Total number of FAQs across all categories
}
```

### Default Categories

- Getting Started
- Quotes
- Vendors
- Pricing
- Account Management
- Support
- Security

## Usage Examples

### Public Access (No Authentication)

```bash
# Get all active FAQs
curl -X GET "http://localhost:3000/faq/public"

# Get FAQs by category
curl -X GET "http://localhost:3000/faq/public?category=Getting Started"

# Get FAQs grouped by category
curl -X GET "http://localhost:3000/faq/public?is_category_wise=true"

# Get FAQs with pagination
curl -X GET "http://localhost:3000/faq/public?page=1&limit=5"
```

### Admin Operations

```bash
# Create new FAQ
curl -X POST "http://localhost:3000/faq" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "question": "How do I contact support?",
    "answer": "You can reach us at support@quotecheckit.com",
    "category": "Support",
    "sort_order": 1,
    "is_active": true
  }'

# Get all FAQs with filtering
curl -X GET "http://localhost:3000/faq?category=Support&search=support" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

# Update FAQ
curl -X PUT "http://localhost:3000/faq/FAQ_ID" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "question": "Updated question",
    "answer": "Updated answer"
  }'

# Delete FAQ
curl -X DELETE "http://localhost:3000/faq/FAQ_ID" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

## Security & Access Control

### Public Access

- **Who**: Customers, Vendors, Guests
- **What**: Read active FAQs only
- **Authentication**: None required
- **Endpoints**: `/faq/public`

### Admin Access

- **Who**: Admin users only
- **What**: Full CRUD operations
- **Authentication**: JWT token required
- **Authorization**: Admin role verification
- **Endpoints**: All `/faq/*` endpoints (except `/faq/public`)

## Error Handling

- **401 Unauthorized**: Invalid or missing token
- **403 Forbidden**: Non-admin user attempting admin operations
- **404 Not Found**: FAQ with specified ID not found
- **400 Bad Request**: Invalid data provided

## Database Seeding

The system comes with pre-seeded FAQs covering:

- Getting Started (3 FAQs)
- Quotes (2 FAQs)
- Vendors (3 FAQs)
- Pricing (1 FAQ)
- Account Management (1 FAQ)
- Support (1 FAQ)
- Security (1 FAQ)

## Frontend Integration

### For Public Users (Customers/Vendors)

```javascript
// Fetch FAQs for display
const response = await fetch("/faq/public");
const { faqs } = await response.json();

// Filter by category
const supportFaqs = await fetch("/faq/public?category=Support");

// Get FAQs grouped by category
const categoryWiseFaqs = await fetch("/faq/public?is_category_wise=true");
const { categories, total_categories, total_faqs } =
  await categoryWiseFaqs.json();
```

### For Admin Users

```javascript
// Full CRUD operations with authentication
const headers = {
  Authorization: `Bearer ${token}`,
  "Content-Type": "application/json",
};

// Create FAQ
await fetch("/faq", {
  method: "POST",
  headers,
  body: JSON.stringify(faqData),
});

// Update FAQ
await fetch(`/faq/${faqId}`, {
  method: "PUT",
  headers,
  body: JSON.stringify(updateData),
});
```

## Best Practices

1. **Categories**: Use consistent category names for better organization
2. **Sort Order**: Use sequential numbers (1, 2, 3...) for predictable ordering
3. **Content**: Keep questions concise and answers comprehensive
4. **Status**: Use `is_active` to control visibility without deletion
5. **Search**: Use descriptive questions for better search results
