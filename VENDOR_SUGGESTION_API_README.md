# Vendor Suggestion API Documentation

## Overview

The Vendor Suggestion API helps customers find alternative vendors when their quote has a low fairness score. The system intelligently suggests nearby verified vendors from the database or, if unavailable, fetches recommendations from Google Maps API.

## Features

- **Automatic Fairness Check**: Only triggers when quote fairness score is below the configured threshold
- **Subscription-Based Limits**: 
  - Trial customers: 1 vendor suggestion
  - Paid customers: Up to 3 vendor suggestions
- **Multi-Source Vendor Discovery**:
  1. First searches verified vendors in the database
  2. Falls back to Google Maps API if database results are insufficient
- **Smart Caching**: Stores suggestions to avoid redundant API calls
- **Distance Calculation**: Shows nearest vendors based on ZIP code proximity

## Environment Variables

Add these to your `.env` file:

```bash
# Google Maps API Configuration
GOOGLE_MAPS_API_KEY=your-google-maps-api-key-here

# Minimum fairness score threshold (below this triggers vendor suggestions)
MIN_FAIRNESS_SCORE=50
```

### Getting a Google Maps API Key

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the following APIs:
   - Places API
   - Geocoding API
4. Create credentials (API Key)
5. Restrict the API key to only these APIs for security
6. Add billing information (required for production use)

## API Endpoints

### 1. Get Vendor Suggestions

**GET** `/api/vendor-suggestions/:processedQuoteId`

Retrieves vendor suggestions for a processed quote with low fairness score.

**Authentication**: Required (JWT Bearer Token)

**Authorization**: Customer (USER role) only

**Parameters**:
- `processedQuoteId` (path parameter): MongoDB ObjectId of the processed quote

**Business Logic**:
1. Validates the quote exists and is in 'completed' status
2. Checks if fairness score is below `MIN_FAIRNESS_SCORE`
3. Determines customer's subscription type (trial vs paid)
4. Returns existing suggestions if already generated
5. Otherwise, searches for new vendors:
   - Searches database for verified vendors matching service category and ZIP code
   - If insufficient results, queries Google Maps API
   - Stores suggestions in database for future use

**Success Response** (200 OK):

```json
{
  "success": true,
  "status_code": 200,
  "message": "Vendor suggestions retrieved successfully",
  "data": {
    "suggestions": [
        {
          "id": "507f1f77bcf86cd799439012",
          "quote_id": "507f1f77bcf86cd799439009",
          "processed_quote_id": "507f1f77bcf86cd799439011",
          "customer_id": "507f1f77bcf86cd799439010",
          "vendor_id": "507f1f77bcf86cd799439013",
          "source": "database",
          "service_category": "PLUMBING",
          "customer_zip_code": "90001",
        "vendor_details": {
          "business_name": "ABC Plumbing Services",
          "location": {
            "address": "123 Main St, Los Angeles, CA 90001",
            "city": "Los Angeles",
            "state": "CA",
            "zip_code": "90001",
            "latitude": 34.0522,
            "longitude": -118.2437,
            "distance": 2.5
          },
          "contact_info": {
            "phone": "+1 (555) 123-4567",
            "email": "contact@abcplumbing.com",
            "website": "https://www.abcplumbing.com"
          },
          "service_categories": ["PLUMBING", "HVAC"],
          "rating": 4.5,
          "total_reviews": 128,
          "business_license_number": "LIC-123456"
        },
        "is_contacted": false,
        "quote_fairness_score": 45,
        "customer_subscription_type": "customer_trial",
        "created_at": "2025-01-15T10:30:00.000Z",
        "updated_at": "2025-01-15T10:30:00.000Z"
      }
    ],
    "total": 1,
    "service_category": "PLUMBING",
    "customer_zip_code": "90001",
    "fairness_score": 45,
    "min_fairness_threshold": 50,
    "source_type": "existing",
    "message": "Returning previously found vendor suggestions"
  },
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**Error Responses**:

**400 Bad Request** - Quote not completed or invalid ID:
```json
{
  "success": false,
  "status_code": 400,
  "message": "Quote processing is not completed yet. Please wait for processing to complete.",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

**200 OK** - Fairness score above threshold (no suggestions needed):
```json
{
  "statusCode": 200,
  "message": "Quote fairness score (75) is above the minimum threshold (50). Vendor suggestions are not needed.",
  "data": {
    "fairness_score": 75,
    "min_fairness_threshold": 50,
    "suggestions_needed": false
  }
}
```

**404 Not Found** - Quote or customer not found:
```json
{
  "success": false,
  "status_code": 404,
  "message": "Processed quote with ID 507f1f77bcf86cd799439011 not found",
  "timestamp": "2025-01-15T10:30:00.000Z"
}
```

### 2. Refetch Vendor Suggestions

**POST** `/api/vendor-suggestions/:processedQuoteId/refetch`

Deletes existing suggestions and generates fresh vendor recommendations.

**Authentication**: Required (JWT Bearer Token)

**Authorization**: Customer (USER role) only

**Parameters**:
- `processedQuoteId` (path parameter): MongoDB ObjectId of the processed quote

**Use Cases**:
- Customer wants fresh recommendations
- Previous suggestions were not satisfactory
- Customer's location changed
- Database has new verified vendors

**Business Logic**:
1. Deletes all existing suggestions for the quote
2. Performs fresh vendor search (database + Google Maps)
3. Returns newly generated suggestions
4. Same subscription-based limits apply

**Success Response** (200 OK):

```json
{
  "success": true,
  "status_code": 200,
  "message": "Vendor suggestions refetched successfully",
  "data": {
    "suggestions": [
      {
        "id": "507f1f77bcf86cd799439014",
        "quote_id": "507f1f77bcf86cd799439009",
        "processed_quote_id": "507f1f77bcf86cd799439011",
        "customer_id": "507f1f77bcf86cd799439010",
        "source": "google_maps",
        "service_category": "PLUMBING",
        "customer_zip_code": "90001",
        "vendor_details": {
          "business_name": "XYZ Plumbing & Repair",
          "location": {
            "address": "456 Oak Ave, Los Angeles, CA 90002",
            "zip_code": "90002",
            "latitude": 34.0599,
            "longitude": -118.2511,
            "distance": 3.2
          },
          "contact_info": {
            "phone": "+1 (555) 987-6543",
            "website": "https://www.xyzplumbing.com"
          },
          "service_categories": ["PLUMBING"],
          "rating": 4.7,
          "total_reviews": 215,
          "google_place_id": "ChIJN1t_tDeuEmsRUsoyG83frY4"
        },
        "is_contacted": false,
        "quote_fairness_score": 45,
        "customer_subscription_type": "customer_monthly",
        "created_at": "2025-01-15T11:00:00.000Z",
        "updated_at": "2025-01-15T11:00:00.000Z"
      }
    ],
    "total": 3,
    "service_category": "PLUMBING",
    "customer_zip_code": "90001",
    "fairness_score": 45,
    "min_fairness_threshold": 50,
    "source_type": "new",
    "message": "Found 3 vendor(s) for PLUMBING near 90001"
  },
  "timestamp": "2025-01-15T11:00:00.000Z"
}
```

**Error Responses**: Same as the GET endpoint

## Data Models

### VendorSuggestion Schema

```typescript
{
  _id: ObjectId,                      // Unique suggestion ID
  quote_id: ObjectId,                 // Reference to original quote upload
  processed_quote_id: ObjectId,       // Reference to processed quote
  customer_id: ObjectId,              // Reference to customer
  vendor_id?: ObjectId,               // Reference to vendor (if from database)
  source: "database" | "google_maps", // Source of suggestion
  service_category: string,           // Service category (e.g., "PLUMBING")
  customer_zip_code: string,          // Customer's ZIP code
  vendor_details: {
    business_name: string,
    location: {
      address: string,
      city?: string,
      state?: string,
      zip_code: string,
      latitude?: number,
      longitude?: number,
      distance?: number             // Distance in miles
    },
    contact_info?: {
      phone?: string,
      email?: string,
      website?: string
    },
    service_categories: string[],
    rating?: number,                // 0-5 rating
    total_reviews?: number,
    google_place_id?: string,       // For Google Maps vendors
    business_license_number?: string // For database vendors
  },
  is_contacted: boolean,
  quote_fairness_score?: number,
  customer_subscription_type?: string,
  created_at: Date,
  updated_at: Date
}
```

## Usage Examples

### Frontend Integration

#### 1. Check if suggestions are needed

```typescript
// After processing a quote, check fairness score
const processedQuote = await getProcessedQuote(processedQuoteId);
const fairnessScore = processedQuote.fairness_analysis?.fairness_score || 0;
const minThreshold = 50; // or get from config

if (fairnessScore < minThreshold) {
  // Show "Find Better Vendors" button
  showVendorSuggestionButton(processedQuoteId);
}
```

#### 2. Fetch vendor suggestions

```typescript
const fetchVendorSuggestions = async (processedQuoteId: string) => {
  try {
    const response = await fetch(
      `/api/vendor-suggestions/${processedQuoteId}`,
      {
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const result = await response.json();

    if (result.success) {
      displayVendorSuggestions(result.data.suggestions);
    } else {
      // Handle error or no suggestions needed
      console.log(result.message);
    }
  } catch (error) {
    console.error('Error fetching vendor suggestions:', error);
  }
};
```

#### 3. Refetch suggestions

```typescript
const refetchVendorSuggestions = async (processedQuoteId: string) => {
  try {
    const response = await fetch(
      `/api/vendor-suggestions/${processedQuoteId}/refetch`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const result = await response.json();

    if (result.success) {
      displayVendorSuggestions(result.data.suggestions);
      showNotification('Fresh vendor suggestions loaded!');
    }
  } catch (error) {
    console.error('Error refetching vendor suggestions:', error);
  }
};
```

#### 4. Display vendor suggestions

```typescript
const displayVendorSuggestions = (suggestions: any[]) => {
  suggestions.forEach((suggestion) => {
    const vendor = suggestion.vendor_details;
    
    console.log(`
      Business: ${vendor.business_name}
      Distance: ${vendor.location.distance} miles
      Rating: ${vendor.rating}/5 (${vendor.total_reviews} reviews)
      Phone: ${vendor.contact_info?.phone || 'N/A'}
      Source: ${suggestion.source === 'database' ? 'Verified Vendor' : 'Google Maps'}
    `);
  });
};
```

## Service Categories

The system supports the following service categories:

- `PLUMBING` - Plumbing services
- `ELECTRICAL` - Electrical services
- `HVAC` - Heating, ventilation, and air conditioning
- `ROOFING` - Roofing and gutter services
- `CARPENTRY` - Carpentry and woodwork
- `PAINTING` - Painting services
- `FLOORING` - Flooring installation
- `MASONRY` - Masonry and brickwork
- `CONCRETE` - Concrete work
- `DRYWALL` - Drywall installation and repair
- `FACTORY_RENOVATION` - Industrial/factory renovations
- `LANDSCAPING` - Landscaping services
- `TREE_SERVICES` - Tree removal and trimming
- `LAWN_CARE` - Lawn maintenance
- `POOL_MAINTENANCE` - Pool cleaning and maintenance
- `FENCE_INSTALLATION` - Fence installation
- `DECK_CONSTRUCTION` - Deck building
- `CLEANING` - Cleaning services
- `PEST_CONTROL` - Pest control and extermination
- `SECURITY_SYSTEMS` - Security system installation
- `APPLIANCE_REPAIR` - Appliance repair services
- `HANDYMAN` - General handyman services
- `MOVING_SERVICES` - Moving and relocation services
- `OTHER` - Other services

## Database Collections

### vendor_suggestions

Stores all vendor suggestions with the following indexes:
- `quote_id` (ascending)
- `customer_id` (ascending)
- `vendor_id` (ascending)
- `source` (ascending)
- `service_category` (ascending)
- `customer_zip_code` (ascending)
- `created_at` (descending)

## Best Practices

1. **Check Fairness Score First**: Only call the suggestion API if the fairness score is below the threshold
2. **Cache Frontend Results**: Store suggestions in local state to avoid unnecessary API calls
3. **Show Source Badges**: Clearly indicate whether a vendor is from your database (verified) or Google Maps
4. **Display Distance**: Always show distance to help customers choose nearby vendors
5. **Handle No Results**: Gracefully handle cases where no vendors are found
6. **Subscription Awareness**: Inform trial users they can upgrade for more suggestions

## Error Handling

The API uses standard HTTP status codes and returns consistent error responses:

- `200 OK`: Success (but may include messages like "suggestions not needed")
- `400 Bad Request`: Invalid input or quote not ready
- `401 Unauthorized`: Missing or invalid JWT token
- `403 Forbidden`: User doesn't have permission (not a customer)
- `404 Not Found`: Quote or customer not found
- `500 Internal Server Error`: Server error (check logs)

## Performance Considerations

1. **Google Maps API Costs**: Each place search and details call costs money. The system minimizes calls by:
   - Checking database first
   - Caching results in the database
   - Only fetching additional vendors if needed

2. **Rate Limits**: Google Maps API has rate limits. Consider:
   - Implementing request throttling
   - Using Redis for caching
   - Monitoring API usage

3. **Database Queries**: Optimize by:
   - Using indexed fields for queries
   - Limiting result sets
   - Using lean queries when possible

## Security

1. **Authentication**: All endpoints require valid JWT tokens
2. **Authorization**: Only customers (USER role) can access suggestions
3. **Data Privacy**: Vendor suggestions are tied to specific customers
4. **API Key Security**: Store Google Maps API key securely in environment variables
5. **Input Validation**: All inputs are validated using class-validator

## Troubleshooting

### Google Maps API not working

**Issue**: "Google Maps API key not configured"

**Solution**: 
- Ensure `GOOGLE_MAPS_API_KEY` is set in `.env`
- Verify the API key has Places API and Geocoding API enabled
- Check billing is enabled on Google Cloud

### No vendors found

**Issue**: Empty suggestions array

**Possible causes**:
- No verified vendors in database for that service category
- No vendors serve that ZIP code
- Google Maps API returned no results
- Service category mismatch

**Solution**:
- Add more verified vendors to the database
- Expand search radius in Google Maps service
- Check if service category is correctly detected in the quote

### Wrong subscription limit

**Issue**: Trial customer getting 3 vendors instead of 1

**Solution**:
- Check subscription type in database
- Verify `subscription.type === 'customer_trial'` logic
- Ensure subscription is properly created during registration

## Support

For issues or questions about the Vendor Suggestion API:
- Check the API documentation at `/api/docs`
- Review server logs for detailed error messages
- Contact the development team

## Future Enhancements

Potential improvements for future versions:
- [ ] Vendor rating and review system
- [ ] Customer feedback on suggested vendors
- [ ] Machine learning for better vendor matching
- [ ] Real-time availability checking
- [ ] Direct booking/quote request to suggested vendors
- [ ] Vendor response tracking
- [ ] A/B testing for suggestion algorithms

