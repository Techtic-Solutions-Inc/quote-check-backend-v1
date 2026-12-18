# Quote Uploads API Test Examples

## Fixed Validation Issues

The validation errors you encountered were due to query parameters coming in as strings from the URL, but the validation decorators expected numbers. This has been fixed by:

1. **Added Type Transformation**: Using `@Type(() => Number)` decorator
2. **Added ValidationPipe**: Using `@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))` on the controller method

## Test Examples

### 1. Basic Pagination (Should work now)

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?page=1&limit=10" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 2. Search with Pagination

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?search=electrical&page=2&limit=5" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 3. Filter by Service Type

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?service_type=electrical&page=1&limit=20" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 4. Period Filtering

```bash
# Current cycle uploads
curl -X GET "http://localhost:3000/api/quote/uploads?period=current_cycle" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

# This month's uploads
curl -X GET "http://localhost:3000/api/quote/uploads?period=this_month" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"

# Lifetime uploads
curl -X GET "http://localhost:3000/api/quote/uploads?period=lifetime" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 5. Date Range Filtering

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?date_from=2024-01-01T00:00:00.000Z&date_to=2024-12-31T23:59:59.999Z" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 6. Sorting

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?sort_by=file_name&sort_order=asc&page=1&limit=10" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 7. Combined Filters

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?search=electrical&service_type=electrical&location=New York&page=1&limit=10&sort_by=created_at&sort_order=desc" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

### 8. Admin Access (Admin/SubAdmin only)

```bash
curl -X GET "http://localhost:3000/api/quote/uploads?user_id=507f1f77bcf86cd799439011&page=1&limit=10" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN"
```

## Expected Response Format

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

## Validation Rules

- `page`: Must be a number ≥ 1
- `limit`: Must be a number between 1 and 100
- `user_id`: Must be a valid MongoDB ObjectId (admin/subadmin only)
- `period`: Must be one of: "lifetime", "current_cycle", "this_month", "this_year"
- `sort_by`: Must be one of: "created_at", "file_name", "file_size", "contractor_name", "service_type"
- `sort_order`: Must be "asc" or "desc"
- `date_from` and `date_to`: Must be valid ISO date strings

## Error Handling

The API now properly handles:

- String-to-number conversion for pagination parameters
- Input validation with proper error messages
- Type transformation for all numeric fields
- Whitelist validation to prevent unwanted parameters
