# Category-wise FAQ API Example

## Overview

The FAQ API now supports category-wise listing when the `is_category_wise=true` parameter is used. This allows you to get FAQs grouped by their categories instead of a flat list.

## API Endpoint

```
GET /faq/public?is_category_wise=true
```

## Response Format

### Regular FAQ Listing (Default)

```json
{
  "faqs": [
    {
      "_id": "64a1b2c3d4e5f6789012345",
      "question": "How do I create an account?",
      "answer": "Click on the 'Sign Up' button...",
      "category": "Getting Started",
      "sort_order": 1,
      "is_active": true,
      "created_at": "2023-07-01T10:00:00.000Z",
      "updated_at": "2023-07-01T10:00:00.000Z"
    }
  ],
  "total": 10,
  "page": 1,
  "limit": 10,
  "total_pages": 1,
  "has_next": false,
  "has_prev": false
}
```

### Category-wise FAQ Listing

```json
{
  "categories": [
    {
      "category": "Getting Started",
      "faqs": [
        {
          "_id": "64a1b2c3d4e5f6789012345",
          "question": "How do I create an account?",
          "answer": "Click on the 'Sign Up' button...",
          "category": "Getting Started",
          "sort_order": 1,
          "is_active": true,
          "created_at": "2023-07-01T10:00:00.000Z",
          "updated_at": "2023-07-01T10:00:00.000Z"
        },
        {
          "_id": "64a1b2c3d4e5f6789012346",
          "question": "How do I verify my email?",
          "answer": "Check your email inbox...",
          "category": "Getting Started",
          "sort_order": 2,
          "is_active": true,
          "created_at": "2023-07-01T10:00:00.000Z",
          "updated_at": "2023-07-01T10:00:00.000Z"
        }
      ],
      "total": 2
    },
    {
      "category": "Quotes",
      "faqs": [
        {
          "_id": "64a1b2c3d4e5f6789012347",
          "question": "How do I request a quote?",
          "answer": "Navigate to the quotes section...",
          "category": "Quotes",
          "sort_order": 1,
          "is_active": true,
          "created_at": "2023-07-01T10:00:00.000Z",
          "updated_at": "2023-07-01T10:00:00.000Z"
        }
      ],
      "total": 1
    },
    {
      "category": "General",
      "faqs": [
        {
          "_id": "64a1b2c3d4e5f6789012348",
          "question": "What is your support email?",
          "answer": "You can reach us at support@example.com",
          "category": null,
          "sort_order": 1,
          "is_active": true,
          "created_at": "2023-07-01T10:00:00.000Z",
          "updated_at": "2023-07-01T10:00:00.000Z"
        }
      ],
      "total": 1
    }
  ],
  "total_categories": 3,
  "total_faqs": 4
}
```

## Usage Examples

### JavaScript/TypeScript

```javascript
// Get FAQs grouped by category
const response = await fetch("/faq/public?is_category_wise=true");
const data = await response.json();

// Display categories
data.categories.forEach((category) => {
  console.log(`Category: ${category.category}`);
  console.log(`Total FAQs: ${category.total}`);

  category.faqs.forEach((faq) => {
    console.log(`- ${faq.question}`);
  });
});

// Get total statistics
console.log(`Total Categories: ${data.total_categories}`);
console.log(`Total FAQs: ${data.total_faqs}`);
```

### cURL Examples

```bash
# Get FAQs grouped by category
curl -X GET "http://localhost:3000/faq/public?is_category_wise=true"

# Get regular FAQ listing (default behavior)
curl -X GET "http://localhost:3000/faq/public"

# Get FAQs with pagination (regular listing)
curl -X GET "http://localhost:3000/faq/public?page=1&limit=5"

# Get FAQs by specific category (regular listing)
curl -X GET "http://localhost:3000/faq/public?category=Getting Started"
```

## Frontend Integration

### React Component Example

```jsx
import React, { useState, useEffect } from "react";

const CategoryWiseFAQ = () => {
  const [faqData, setFaqData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchFAQs = async () => {
      try {
        const response = await fetch("/faq/public?is_category_wise=true");
        const data = await response.json();
        setFaqData(data);
      } catch (error) {
        console.error("Error fetching FAQs:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchFAQs();
  }, []);

  if (loading) return <div>Loading FAQs...</div>;
  if (!faqData) return <div>No FAQs available</div>;

  return (
    <div>
      <h2>Frequently Asked Questions</h2>
      <p>
        Total Categories: {faqData.total_categories} | Total FAQs:{" "}
        {faqData.total_faqs}
      </p>

      {faqData.categories.map((category, index) => (
        <div key={index} className="category-section">
          <h3>
            {category.category} ({category.total})
          </h3>
          {category.faqs.map((faq, faqIndex) => (
            <div key={faqIndex} className="faq-item">
              <h4>{faq.question}</h4>
              <p>{faq.answer}</p>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

export default CategoryWiseFAQ;
```

## Benefits

1. **Better Organization**: FAQs are grouped by category for easier navigation
2. **Frontend Flexibility**: Frontend can display FAQs in accordion-style or tabbed interface
3. **Statistics**: Provides total counts for categories and FAQs
4. **Backward Compatibility**: Default behavior remains unchanged
5. **Performance**: Single API call returns all organized data

## Notes

- FAQs without a category are grouped under "General"
- Categories are sorted alphabetically
- FAQs within each category maintain their sort_order
- Only active FAQs are returned
- The API maintains backward compatibility with existing implementations
