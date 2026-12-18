// Test script to verify search functionality
const mongoose = require("mongoose");

// Connect to MongoDB
mongoose.connect("mongodb://localhost:27017/quote-check", {
  useNewUrlParser: true,
  useUnifiedTopology: true,
});

// Define schemas
const userSchema = new mongoose.Schema(
  {
    email: String,
    first_name: String,
    last_name: String,
    phone_number: String,
    status: String,
    is_email_verified: Boolean,
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now },
  },
  { collection: "users" }
);

const quoteUploadSchema = new mongoose.Schema(
  {
    uploader_id: mongoose.Schema.Types.ObjectId,
    uploader_role: String,
    file_name: String,
    file_url: String,
    file_size: Number,
    mime_type: String,
    file_path: String,
    contractor_name: String,
    service_type: String,
    location: String,
    zip_code: String,
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now },
  },
  { collection: "quote_uploads" }
);

const processedQuoteSchema = new mongoose.Schema(
  {
    quote_upload_id: mongoose.Schema.Types.ObjectId,
    uploader_id: mongoose.Schema.Types.ObjectId,
    uploader_role: String,
    processing_status: String,
    vendor_info: {
      name: String,
      service_category: String,
      zip_code: String,
    },
    fairness_analysis: {
      fairness_score: Number,
      verdict_label: String,
      color_code: String,
    },
    created_at: { type: Date, default: Date.now },
    updated_at: { type: Date, default: Date.now },
  },
  { collection: "processed_quotes" }
);

const User = mongoose.model("User", userSchema);
const QuoteUpload = mongoose.model("QuoteUpload", quoteUploadSchema);
const ProcessedQuote = mongoose.model("ProcessedQuote", processedQuoteSchema);

async function testSearchAndProcessedQuote() {
  try {
    console.log("Testing search and processed quote functionality...");

    // Test 1: Check if we have users with the name "Sachin"
    const users = await User.find({
      $or: [
        { first_name: /sachin/i },
        { last_name: /sachin/i },
        { email: /sachin/i },
      ],
    }).lean();

    console.log(`Found ${users.length} users matching "Sachin"`);
    if (users.length > 0) {
      console.log("Sample user:", users[0]);
    }

    // Test 2: Check if we have quote uploads
    const uploads = await QuoteUpload.find().limit(5).lean();
    console.log(`Found ${uploads.length} quote uploads`);
    if (uploads.length > 0) {
      console.log("Sample upload:", uploads[0]);
    }

    // Test 3: Check if we have processed quotes
    const processedQuotes = await ProcessedQuote.find().limit(5).lean();
    console.log(`Found ${processedQuotes.length} processed quotes`);
    if (processedQuotes.length > 0) {
      console.log("Sample processed quote:", processedQuotes[0]);
    }

    // Test 4: Test the lookup relationship
    if (uploads.length > 0 && processedQuotes.length > 0) {
      const uploadId = uploads[0]._id;
      const processedQuote = await ProcessedQuote.findOne({
        quote_upload_id: uploadId,
      }).lean();

      console.log(`Lookup test - Upload ${uploadId}: ${!!processedQuote}`);
      if (processedQuote) {
        console.log("Processed quote found:", processedQuote);
      }
    }
  } catch (error) {
    console.error("Error:", error);
  } finally {
    mongoose.connection.close();
  }
}

testSearchAndProcessedQuote();
