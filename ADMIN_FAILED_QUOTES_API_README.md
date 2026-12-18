# Admin Failed Quotes Management API

## Overview

This module provides admin-only APIs to monitor and manage failed processed quotes. When a quote processing fails, admins can track unread failures and review detailed information about each failure including error messages, user details, and quote upload information.

## Features

- 🔢 **Unread Count Tracking**: Get count of failed quotes not yet reviewed by admin
- 📋 **Detailed Failure Reports**: View comprehensive details about failed quotes
- 👤 **User Information**: See who uploaded the failed quote
- 📄 **Quote Details**: Access complete quote upload information
- ✅ **Auto-Mark as Read**: Automatically mark failures as read when viewed

## Database Schema Updates

### ProcessedQuote Schema Enhancement

A new field has been added to track admin review status:

```typescript
@Prop({ type: Boolean, default: false })
admin_read?: boolean;
```

**New Index:**
```typescript
ProcessedQuoteSchema.index({ processing_status: 1, admin_read: 1 });
```

This optimizes queries for failed quotes filtering.

## API Endpoints

### 1. Get Unread Failed Quotes Count

**Endpoint:** `GET /api/admin/failed-quotes/unread-count`

**Authentication:** Required (Admin only)

**Description:** Fetches the count of failed processed quotes that haven't been reviewed by admin yet.

#### Request

```bash
curl -X GET \
  'https://your-api.com/api/admin/failed-quotes/unread-count' \
  -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
```

#### Response (200 OK)

```json
{
  "success": true,
  "message": "Unread failed quotes count retrieved successfully",
  "data": {
    "unread_count": 5
  }
}
```

#### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `unread_count` | number | Count of failed quotes not yet reviewed by admin |

---

### 2. Get Failed Quotes with Pagination and Search

**Endpoint:** `GET /api/admin/failed-quotes`

**Authentication:** Required (Admin only)

**Description:** Fetches failed processed quotes with complete details. Supports pagination and search by user information (first name, last name, or email). **This endpoint does NOT automatically mark quotes as read.** Use the mark-as-read endpoint to mark individual quotes as read.

#### Query Parameters

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `page` | number | No | 1 | Page number (minimum: 1) |
| `limit` | number | No | 10 | Items per page (minimum: 1, maximum: 100) |
| `search` | string | No | - | Search term to find users by first name, last name, or email (partial match, case-insensitive) |

#### Request Examples

**Basic request (page 1, 10 items):**
```bash
curl -X GET \
  'https://your-api.com/api/admin/failed-quotes' \
  -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
```

**With pagination:**
```bash
curl -X GET \
  'https://your-api.com/api/admin/failed-quotes?page=2&limit=20' \
  -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
```

**Search by user (searches first name, last name, and email):**
```bash
curl -X GET \
  'https://your-api.com/api/admin/failed-quotes?search=john' \
  -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
```

**Combined search and pagination:**
```bash
curl -X GET \
  'https://your-api.com/api/admin/failed-quotes?search=john&page=1&limit=15' \
  -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
```

#### Response (200 OK)

```json
{
  "success": true,
  "message": "Failed quotes retrieved successfully",
  "data": {
    "total_count": 50,
    "current_page": 1,
    "per_page": 10,
    "total_pages": 5,
    "failed_quotes": [
      {
        "processed_quote_id": "507f1f77bcf86cd799439013",
        "error_message": "Failed to extract text from PDF: Invalid file format",
        "processing_status": "failed",
        "failed_at": "2024-11-06T10:35:00.000Z",
        "admin_read": false,
        "user_details": {
          "user_id": "507f1f77bcf86cd799439011",
          "email": "john.doe@example.com",
          "first_name": "John",
          "last_name": "Doe",
          "phone_number": "+1234567890",
          "role": "CUSTOMER",
          "created_at": "2024-01-15T10:30:00.000Z"
        },
        "quote_details": {
          "quote_upload_id": "507f1f77bcf86cd799439012",
          "file_name": "electrical_quote_2024.pdf",
          "file_url": "https://example.com/uploads/quote.pdf",
          "file_size": 1048576,
          "mime_type": "application/pdf",
          "contractor_name": "ABC Electrical Services",
          "service_type": "electrical",
          "location": "New York, NY",
          "zip_code": "10001",
          "uploaded_at": "2024-11-06T10:30:00.000Z"
        },
        "openai_model_used": "gpt-4",
        "ocr_confidence_score": 85.5,
        "processing_duration_ms": 5000
      },
      {
        "processed_quote_id": "507f1f77bcf86cd799439014",
        "error_message": "OpenAI API timeout after 60 seconds",
        "processing_status": "failed",
        "failed_at": "2024-11-06T11:00:00.000Z",
        "admin_read": true,
        "user_details": {
          "user_id": "507f1f77bcf86cd799439015",
          "email": "jane.smith@example.com",
          "first_name": "Jane",
          "last_name": "Smith",
          "phone_number": "+1987654321",
          "role": "CUSTOMER",
          "created_at": "2024-02-20T14:15:00.000Z"
        },
        "quote_details": {
          "quote_upload_id": "507f1f77bcf86cd799439016",
          "file_name": "plumbing_quote.pdf",
          "file_url": "https://example.com/uploads/quote2.pdf",
          "file_size": 2097152,
          "mime_type": "application/pdf",
          "contractor_name": "XYZ Plumbing",
          "service_type": "plumbing",
          "location": "Los Angeles, CA",
          "zip_code": "90001",
          "uploaded_at": "2024-11-06T10:45:00.000Z"
        },
        "openai_model_used": "gpt-4-turbo",
        "ocr_confidence_score": 92.3,
        "processing_duration_ms": 60000
      }
    ]
  }
}
```

#### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `total_count` | number | Total number of failed quotes matching search criteria |
| `current_page` | number | Current page number |
| `per_page` | number | Number of items per page |
| `total_pages` | number | Total number of pages available |
| `failed_quotes` | array | Array of failed quote objects with detailed information |

##### Failed Quote Object

| Field | Type | Description |
|-------|------|-------------|
| `processed_quote_id` | string | ID of the processed quote record |
| `error_message` | string | Detailed error message explaining why processing failed |
| `processing_status` | string | Status (always "failed" for this endpoint) |
| `failed_at` | string (ISO 8601) | Timestamp when processing failed |
| `admin_read` | boolean | Whether admin has read/reviewed this failed quote |
| `user_details` | object | Information about the user who uploaded the quote |
| `quote_details` | object | Information about the uploaded quote file |
| `openai_model_used` | string | OpenAI model used for processing (optional) |
| `ocr_confidence_score` | number | OCR confidence score (optional) |
| `processing_duration_ms` | number | Processing duration in milliseconds (optional) |

##### User Details Object

| Field | Type | Description |
|-------|------|-------------|
| `user_id` | string | User's unique identifier |
| `email` | string | User's email address |
| `first_name` | string | User's first name |
| `last_name` | string | User's last name |
| `phone_number` | string | User's phone number (optional) |
| `role` | string | User's role (CUSTOMER, VENDOR, etc.) |
| `created_at` | string (ISO 8601) | Account creation timestamp |

##### Quote Details Object

| Field | Type | Description |
|-------|------|-------------|
| `quote_upload_id` | string | Quote upload record ID |
| `file_name` | string | Original file name |
| `file_url` | string | URL to access the uploaded file |
| `file_size` | number | File size in bytes |
| `mime_type` | string | MIME type of the file |
| `contractor_name` | string | Contractor name (optional) |
| `service_type` | string | Service type (optional) |
| `location` | string | Project location (optional) |
| `zip_code` | string | ZIP code (optional) |
| `uploaded_at` | string (ISO 8601) | Upload timestamp |

---

### 3. Mark Failed Quote as Read

**Endpoint:** `PATCH /api/admin/failed-quotes/:id/mark-as-read`

**Authentication:** Required (Admin only)

**Description:** Marks a specific failed processed quote as read by admin. This decreases the unread count by 1.

#### Request

```bash
curl -X PATCH \
  'https://your-api.com/api/admin/failed-quotes/507f1f77bcf86cd799439013/mark-as-read' \
  -H 'Authorization: Bearer YOUR_ADMIN_JWT_TOKEN'
```

#### URL Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | string | Yes | The processed quote ID to mark as read |

#### Response (200 OK)

```json
{
  "success": true,
  "message": "Quote marked as read by admin",
  "data": {
    "processed_quote_id": "507f1f77bcf86cd799439013",
    "message": "Quote marked as read by admin successfully"
  }
}
```

#### Response Fields

| Field | Type | Description |
|-------|------|-------------|
| `processed_quote_id` | string | ID of the quote that was marked as read |
| `message` | string | Confirmation message |

#### Error Response (404 Not Found)

```json
{
  "success": false,
  "message": "Failed processed quote with ID 507f1f77bcf86cd799439013 not found",
  "error": "NOT_FOUND"
}
```

---

## Error Responses

### 401 Unauthorized

Missing or invalid authentication token.

```json
{
  "success": false,
  "message": "Unauthorized",
  "error": "UNAUTHORIZED"
}
```

### 403 Forbidden

User doesn't have admin privileges.

```json
{
  "success": false,
  "message": "You do not have permission to access this resource",
  "error": "FORBIDDEN"
}
```

### 500 Internal Server Error

Server error while processing the request.

```json
{
  "success": false,
  "message": "Failed to retrieve failed quotes",
  "error": "INTERNAL_SERVER_ERROR"
}
```

---

## Workflow Example

### Typical Admin Workflow

1. **Check for new failures**
   ```bash
   # Get unread count
   GET /api/admin/failed-quotes/unread-count
   # Response: { "data": { "unread_count": 5 } }
   ```

2. **Review failed quotes (with pagination)**
   ```bash
   # Fetch first page of failed quotes
   GET /api/admin/failed-quotes?page=1&limit=10
   # Response: Returns detailed list with pagination info
   ```

3. **Search for specific user's failed quotes**
   ```bash
   # Search by any user info (first name, last name, or email)
   GET /api/admin/failed-quotes?search=john
   # Response: Returns failed quotes for users matching "john" in any field
   ```

4. **Mark individual quotes as read**
   ```bash
   # Mark a specific quote as read
   PATCH /api/admin/failed-quotes/507f1f77bcf86cd799439013/mark-as-read
   # Response: Confirms quote marked as read
   ```

5. **Verify count decreased**
   ```bash
   # Check unread count again
   GET /api/admin/failed-quotes/unread-count
   # Response: { "data": { "unread_count": 4 } } // Decreased by 1
   ```

---

## Use Cases

### 1. Dashboard Badge/Notification
Display unread failed quotes count as a notification badge:

```typescript
async function getDashboardNotifications() {
  const response = await fetch('/api/admin/failed-quotes/unread-count', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const { data } = await response.json();
  
  // Show badge if count > 0
  if (data.unread_count > 0) {
    showNotificationBadge(data.unread_count);
  }
}
```

### 2. Failed Quotes Management Page
Load and display failed quotes with pagination:

```typescript
async function loadFailedQuotes(page = 1, limit = 10) {
  const response = await fetch(
    `/api/admin/failed-quotes?page=${page}&limit=${limit}`, 
    { headers: { 'Authorization': `Bearer ${token}` } }
  );
  const { data } = await response.json();
  
  // Display failed quotes in a table
  displayFailedQuotesTable(data.failed_quotes);
  
  // Display pagination controls
  displayPagination(data.current_page, data.total_pages);
}
```

### 3. Search Failed Quotes by User
Search for specific user's failed quotes by typing any part of their name or email:

```typescript
async function searchFailedQuotes(searchTerm) {
  const queryString = new URLSearchParams({
    search: searchTerm,
    page: '1',
    limit: '10'
  }).toString();
  
  const response = await fetch(
    `/api/admin/failed-quotes?${queryString}`,
    { headers: { 'Authorization': `Bearer ${token}` } }
  );
  const { data } = await response.json();
  
  displayFailedQuotesTable(data.failed_quotes);
}

// Example usage - searches first name, last name, and email:
searchFailedQuotes('john'); // Finds John Doe, Johnny Smith, john@example.com, etc.
searchFailedQuotes('example.com'); // Finds all users with example.com in email
searchFailedQuotes('doe'); // Finds anyone with "doe" in first name, last name, or email
```

### 4. Mark Quote as Read
Mark individual quote as read after reviewing:

```typescript
async function markQuoteAsRead(quoteId) {
  const response = await fetch(
    `/api/admin/failed-quotes/${quoteId}/mark-as-read`,
    {
      method: 'PATCH',
      headers: { 'Authorization': `Bearer ${token}` }
    }
  );
  const result = await response.json();
  
  if (result.success) {
    // Refresh unread count
    await getDashboardNotifications();
  }
}
```

### 3. Alert System
Send alerts for critical failures:

```typescript
async function checkForCriticalFailures() {
  const response = await fetch('/api/admin/failed-quotes/unread-count', {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const { data } = await response.json();
  
  if (data.unread_count > 10) {
    sendAdminAlert('High number of failed quote processing detected');
  }
}
```

---

## Common Error Messages

Failed quotes may contain various error messages. Here are common ones:

| Error Message Pattern | Likely Cause |
|----------------------|--------------|
| `Failed to extract text from PDF: ...` | OCR/text extraction failure |
| `OpenAI API timeout after...` | AI processing timeout |
| `Invalid file format` | Unsupported or corrupted file |
| `File size exceeds maximum...` | File too large |
| `No text extracted from file` | Empty or image-only PDF |
| `OpenAI API rate limit exceeded` | API rate limiting |
| `Insufficient credits or quota` | API quota exhausted |

---

## Technical Implementation

### Files Created/Modified

1. **Schema Update**
   - `src/database/schemas/processed-quote.schema.ts` - Added `admin_read` field

2. **DTOs**
   - `src/modules/admin/dto/failed-quotes.dto.ts` - Request/response DTOs

3. **Service**
   - `src/modules/admin/services/failed-quotes.service.ts` - Business logic

4. **Controller**
   - `src/modules/admin/controllers/failed-quotes.controller.ts` - API endpoints

5. **Module**
   - `src/modules/admin/admin.module.ts` - Updated with new dependencies

### Database Queries

#### Count Query
```typescript
await processedQuoteModel.countDocuments({
  processing_status: "failed",
  admin_read: { $ne: true }
});
```

#### List Query
```typescript
await processedQuoteModel.find({
  processing_status: "failed"
}).sort({ created_at: -1 });
```

#### Mark as Read Query
```typescript
await processedQuoteModel.updateMany(
  {
    processing_status: "failed",
    admin_read: { $ne: true }
  },
  { $set: { admin_read: true } }
);
```

---

## Security Considerations

- ✅ **JWT Authentication Required**: All endpoints protected by JwtAuthGuard
- ✅ **Admin Role Required**: RolesGuard ensures only admin users can access
- ✅ **No User Modification**: Read-only operations, no data modification by users
- ✅ **Secure File URLs**: File URLs are pre-signed and time-limited
- ✅ **Error Message Safety**: Sensitive information not exposed in error messages

---

## Testing

### Manual Testing Steps

1. **Create some failed quote processing**
   - Upload invalid PDF files
   - Or cause processing to fail intentionally

2. **Test unread count**
   ```bash
   curl -X GET 'http://localhost:3000/api/admin/failed-quotes/unread-count' \
     -H 'Authorization: Bearer YOUR_ADMIN_TOKEN'
   ```

3. **Test fetching failed quotes**
   ```bash
   curl -X GET 'http://localhost:3000/api/admin/failed-quotes' \
     -H 'Authorization: Bearer YOUR_ADMIN_TOKEN'
   ```

4. **Verify count is now 0**
   ```bash
   curl -X GET 'http://localhost:3000/api/admin/failed-quotes/unread-count' \
     -H 'Authorization: Bearer YOUR_ADMIN_TOKEN'
   ```

---

## Integration with Frontend

### React Example

```typescript
import { useState, useEffect } from 'react';

function FailedQuotesPage() {
  const [unreadCount, setUnreadCount] = useState(0);
  const [failedQuotes, setFailedQuotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');

  // Fetch unread count on mount
  useEffect(() => {
    fetchUnreadCount();
    loadFailedQuotes();
  }, [currentPage]);

  async function fetchUnreadCount() {
    const response = await fetch('/api/admin/failed-quotes/unread-count', {
      headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
    });
    const { data } = await response.json();
    setUnreadCount(data.unread_count);
  }

  async function loadFailedQuotes() {
    setLoading(true);
    const params: any = {
      page: currentPage.toString(),
      limit: '10',
    };
    
    if (searchTerm) {
      params.search = searchTerm;
    }
    
    const queryParams = new URLSearchParams(params);
    
    const response = await fetch(
      `/api/admin/failed-quotes?${queryParams}`, 
      {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      }
    );
    const { data } = await response.json();
    setFailedQuotes(data.failed_quotes);
    setTotalPages(data.total_pages);
    setLoading(false);
  }

  async function markAsRead(quoteId) {
    const response = await fetch(
      `/api/admin/failed-quotes/${quoteId}/mark-as-read`,
      {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      }
    );
    
    if (response.ok) {
      // Refresh data
      await fetchUnreadCount();
      await loadFailedQuotes();
    }
  }

  function handleSearch(e) {
    e.preventDefault();
    setCurrentPage(1); // Reset to first page
    loadFailedQuotes();
  }

  return (
    <div>
      <h1>
        Failed Quotes 
        {unreadCount > 0 && <span className="badge">{unreadCount}</span>}
      </h1>
      
      {/* Search Form */}
      <form onSubmit={handleSearch}>
        <input
          type="text"
          placeholder="Email"
          value={searchParams.email}
          onChange={(e) => setSearchParams({...searchParams, email: e.target.value})}
        />
        <input
          type="text"
          placeholder="First Name"
          value={searchParams.first_name}
          onChange={(e) => setSearchParams({...searchParams, first_name: e.target.value})}
        />
        <input
          type="text"
          placeholder="Last Name"
          value={searchParams.last_name}
          onChange={(e) => setSearchParams({...searchParams, last_name: e.target.value})}
        />
        <button type="submit">Search</button>
        <button type="button" onClick={() => {
          setSearchParams({ email: '', first_name: '', last_name: '' });
          setCurrentPage(1);
        }}>Clear</button>
      </form>
      
      {loading && <p>Loading...</p>}
      
      {/* Failed Quotes Table */}
      <table>
        <thead>
          <tr>
            <th>User</th>
            <th>File Name</th>
            <th>Error</th>
            <th>Failed At</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {failedQuotes.map(quote => (
            <tr key={quote.processed_quote_id}>
              <td>{quote.user_details.email}</td>
              <td>{quote.quote_details.file_name}</td>
              <td>{quote.error_message}</td>
              <td>{new Date(quote.failed_at).toLocaleString()}</td>
              <td>
                <button onClick={() => markAsRead(quote.processed_quote_id)}>
                  Mark as Read
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      
      {/* Pagination */}
      <div className="pagination">
        <button 
          disabled={currentPage === 1}
          onClick={() => setCurrentPage(currentPage - 1)}
        >
          Previous
        </button>
        <span>Page {currentPage} of {totalPages}</span>
        <button 
          disabled={currentPage === totalPages}
          onClick={() => setCurrentPage(currentPage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
```

---

## Future Enhancements

Potential improvements for this feature:

1. ✅ **Pagination**: Implemented - supports pagination with page/limit params
2. ✅ **User Search**: Implemented - search by email, first name, last name
3. ✅ **Individual Mark as Read**: Implemented - mark specific quotes as read
4. **Date Range Filter**: Filter by failed date range
5. **Error Type Filter**: Filter by specific error patterns
6. **Retry Mechanism**: Add endpoint to retry failed quote processing
7. **Export**: Export failed quotes list to CSV/Excel
8. **Email Notifications**: Notify admins when failures exceed threshold
9. **Analytics**: Track failure patterns and common error types
10. **Bulk Actions**: Mark multiple quotes as read at once

---

## Support

For questions or issues related to the Failed Quotes Management API, please contact the development team or refer to the main API documentation.

---

**Last Updated:** November 6, 2024
**Version:** 1.0.0

