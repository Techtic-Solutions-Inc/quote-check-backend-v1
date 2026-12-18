# Quote Uploads API Enhancement

## Overview

Enhanced the GET `/api/quote/uploads` endpoint with comprehensive pagination, searching, sorting, and filtering capabilities, along with upload count statistics.

## Features Implemented

### 1. Enhanced Query Parameters (`QuoteUploadsQueryDto`)

#### Pagination

- `page`: Page number (default: 1, minimum: 1)
- `limit`: Items per page (default: 10, minimum: 1, maximum: 100)

#### Search

- `search`: Global search across file_name, contractor_name, location, and service_type (case-insensitive)

#### Filters

- `service_type`: Filter by service type (case-insensitive)
- `contractor_name`: Filter by contractor name (case-insensitive)
- `location`: Filter by location (case-insensitive)
- `zip_code`: Filter by ZIP code (exact match)
- `mime_type`: Filter by file type (exact match)
- `date_from`: Filter by start date (ISO string)
- `date_to`: Filter by end date (ISO string)
- `period`: Filter by upload period (lifetime, current_cycle, this_month, this_year)
- `user_id`: Filter by user ID (admin/subadmin only)

#### Sorting

- `sort_by`: Sort field (created_at, file_name, file_size, contractor_name, service_type)
- `sort_order`: Sort order (asc, desc)

### 2. Enhanced Response (`QuoteUploadListResponseDto`)

#### Pagination Metadata

- `total`: Total number of uploads matching filters
- `page`: Current page number
- `limit`: Items per page
- `total_pages`: Total number of pages
- `has_next`: Whether there is a next page
- `has_prev`: Whether there is a previous page

#### Upload Statistics

- `lifetime_uploads`: Total lifetime uploads for the user
- `current_cycle_uploads`: Uploads from the beginning of current month

#### Data

- `uploads`: Array of quote uploads with processed quote data
- `success`: Operation success status
- `message`: Success message

### 3. Enhanced Service Logic

#### Access Control

- Regular users: Can only access their own uploads
- Admin/SubAdmin: Can access all uploads or filter by specific user_id

#### Search Implementation

- Case-insensitive regex search across multiple fields
- Supports partial matching

#### Filter Implementation

- Multiple filter types supported
- Date range filtering with ISO string support
- Case-insensitive text filters where appropriate

#### Performance Optimizations

- Efficient MongoDB queries with proper indexing
- Pagination to limit data transfer
- Lean queries for better performance

## API Usage Examples

### Basic Pagination

```
GET /api/quote/uploads?page=1&limit=10
```

### Search and Filter

```
GET /api/quote/uploads?search=electrical&service_type=electrical&location=New York
```

### Date Range Filtering

```
GET /api/quote/uploads?date_from=2024-01-01T00:00:00.000Z&date_to=2024-12-31T23:59:59.999Z
```

### Sorting

```
GET /api/quote/uploads?sort_by=file_name&sort_order=asc
```

### Admin Access

```
GET /api/quote/uploads?user_id=507f1f77bcf86cd799439011
```

### Period Filtering

```
GET /api/quote/uploads?period=current_cycle
GET /api/quote/uploads?period=this_month
GET /api/quote/uploads?period=this_year
GET /api/quote/uploads?period=lifetime
```

## Response Example

```json
{
  "success": true,
  "uploads": [
    {
      "_id": "507f1f77bcf86cd799439011",
      "uploader_id": "507f1f77bcf86cd799439012",
      "file_name": "electrical_quote_2024.pdf",
      "file_url": "https://s3.amazonaws.com/bucket/...",
      "file_size": 1048576,
      "mime_type": "application/pdf",
      "contractor_name": "ABC Electrical Services",
      "service_type": "electrical",
      "location": "New York, NY",
      "zip_code": "10001",
      "created_at": "2024-01-15T10:30:00.000Z",
      "updated_at": "2024-01-15T10:30:00.000Z",
      "processed_quote": null
    }
  ],
  "total": 25,
  "page": 1,
  "limit": 10,
  "total_pages": 3,
  "has_next": true,
  "has_prev": false,
  "lifetime_uploads": 50,
  "current_cycle_uploads": 5,
  "message": "Quote uploads retrieved successfully"
}
```

## Error Handling

The implementation includes proper error handling with:

- Input validation using class-validator decorators
- Proper exception handling in service methods
- Consistent error responses following the user's preferences [[memory:7997216]]
- Proper exception throwing rather than manual response objects [[memory:7997196]]

## Code Quality

- Follows the user's preference for not using camelCase [[memory:7997202]]
- Uses proper error and success messages for API feedback [[memory:7997216]]
- Implements proper exception handling rather than manual response objects [[memory:7997196]]
- Comprehensive Swagger documentation
- Type-safe implementation with proper DTOs

## Database Performance

- Leverages existing MongoDB indexes
- Efficient query patterns
- Proper pagination to prevent large data transfers
- Lean queries for optimal performance

## Security

- Role-based access control maintained
- Input validation and sanitization
- Proper user isolation for regular users
- Admin/SubAdmin access controls preserved
