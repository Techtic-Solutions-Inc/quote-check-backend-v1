const axios = require("axios");

async function testExportEndpoint() {
  try {
    console.log("Testing subscription history export endpoint...");

    // Replace with your actual base URL and admin token
    const baseURL = "http://localhost:3000";
    const adminToken = "your-admin-jwt-token-here"; // You'll need to get this from login

    const response = await axios.get(
      `${baseURL}/api/admin/subscriptions/export/history`,
      {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          Accept: "text/csv",
        },
        params: {
          // You can add filters here if needed
          sort_by: "event_timestamp",
          sort_order: "desc",
        },
        responseType: "text",
      }
    );

    console.log("Export successful!");
    console.log("Content-Type:", response.headers["content-type"]);
    console.log(
      "Content-Disposition:",
      response.headers["content-disposition"]
    );
    console.log("CSV Preview (first 500 characters):");
    console.log(response.data.substring(0, 500));
  } catch (error) {
    console.error("Export failed:", error.response?.data || error.message);
  }
}

// Uncomment the line below to run the test
// testExportEndpoint();

console.log("Test script created. To run:");
console.log("1. Start your server: npm run start:dev");
console.log("2. Get an admin JWT token from login");
console.log("3. Update the adminToken variable in this script");
console.log("4. Uncomment the testExportEndpoint() call");
console.log("5. Run: node test-export.js");
