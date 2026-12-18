import { Injectable, Logger, HttpException, HttpStatus } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import * as fs from "fs";
import * as path from "path";
import * as handlebars from "handlebars";
import { Report, ReportDocument } from "../../database/schemas/report.schema";
import { MailerService } from "@nestjs-modules/mailer";
import { UserDocument } from "@/database/schemas/user.schema";
import {
  FairnessScale,
  FairnessScaleDocument,
} from "../../database/schemas/fairness-scale.schema";

@Injectable()
export class PdfGenerationService {
  private readonly logger = new Logger(PdfGenerationService.name);
  private readonly s3Client: S3Client;
  private readonly isProduction: boolean;
  private readonly uploadsDir: string;
  private readonly storageProvider: "s3" | "digitalocean";
  private readonly bucket: string;
  private readonly fileUrlBase: string;

  constructor(
    @InjectModel(Report.name)
    private reportModel: Model<ReportDocument>,
    @InjectModel(FairnessScale.name)
    private fairnessScaleModel: Model<FairnessScaleDocument>,
    private configService: ConfigService,
    private mailerService: MailerService,
  ) {
    this.isProduction = this.configService.get("NODE_ENV") === "production";
    this.uploadsDir = path.join(process.cwd(), "uploads", "reports");

    // Initialize storage client for production
    if (this.isProduction) {
      // Determine storage provider (default to 'digitalocean' for production)
      const configuredProvider = this.configService.get("STORAGE_PROVIDER") as
        | "s3"
        | "digitalocean"
        | undefined;
      this.storageProvider = configuredProvider || "digitalocean";

      this.logger.log(
        `Initializing storage provider: ${this.storageProvider} (configured: ${configuredProvider || "not set, using default"})`,
      );

      if (this.storageProvider === "digitalocean") {
        // Validate required DigitalOcean Spaces environment variables
        const doAccessKeyId = this.configService.get("DO_SPACES_ACCESS_KEY_ID");
        const doSecretAccessKey = this.configService.get(
          "DO_SPACES_SECRET_ACCESS_KEY",
        );
        const doBucket = this.configService.get("DO_SPACES_BUCKET");

        if (!doAccessKeyId || !doSecretAccessKey || !doBucket) {
          this.logger.error(
            "DigitalOcean Spaces configuration incomplete. Required: DO_SPACES_ACCESS_KEY_ID, DO_SPACES_SECRET_ACCESS_KEY, DO_SPACES_BUCKET",
          );
          throw new Error(
            "DigitalOcean Spaces configuration is incomplete. Please check environment variables.",
          );
        }

        // Initialize DigitalOcean Spaces client (S3-compatible)
        const doRegion = this.configService.get("DO_SPACES_REGION") || "nyc3";
        const doEndpoint =
          this.configService.get("DO_SPACES_ENDPOINT") ||
          `https://${doRegion}.digitaloceanspaces.com`;

        this.s3Client = new S3Client({
          region: doRegion,
          endpoint: doEndpoint,
          credentials: {
            accessKeyId: doAccessKeyId,
            secretAccessKey: doSecretAccessKey,
          },
          forcePathStyle: false, // DigitalOcean Spaces uses virtual-hosted-style URLs
        });

        this.bucket = doBucket;
        this.fileUrlBase = `${doEndpoint}/${this.bucket}`;

        this.logger.log(
          `DigitalOcean Spaces initialized: Region=${doRegion}, Bucket=${this.bucket}, Endpoint=${doEndpoint}`,
        );
      } else {
        // Validate required AWS S3 environment variables
        const awsAccessKeyId = this.configService.get("AWS_ACCESS_KEY_ID");
        const awsSecretAccessKey = this.configService.get(
          "AWS_SECRET_ACCESS_KEY",
        );
        const awsBucket = this.configService.get("AWS_S3_BUCKET");
        const awsRegion = this.configService.get("AWS_REGION");

        if (
          !awsAccessKeyId ||
          !awsSecretAccessKey ||
          !awsBucket ||
          !awsRegion
        ) {
          this.logger.error(
            "AWS S3 configuration incomplete. Required: AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET, AWS_REGION",
          );
          throw new Error(
            "AWS S3 configuration is incomplete. Please check environment variables.",
          );
        }

        // Initialize AWS S3 client (existing implementation)
        this.s3Client = new S3Client({
          region: awsRegion,
          credentials: {
            accessKeyId: awsAccessKeyId,
            secretAccessKey: awsSecretAccessKey,
          },
        });

        this.bucket = awsBucket;
        this.fileUrlBase = `https://${this.bucket}.s3.amazonaws.com`;

        this.logger.log(
          `AWS S3 initialized: Region=${awsRegion}, Bucket=${this.bucket}`,
        );
      }
    } else {
      // Ensure uploads directory exists in development
      if (!fs.existsSync(this.uploadsDir)) {
        fs.mkdirSync(this.uploadsDir, { recursive: true });
      }
    }

    // Register Handlebars helpers
    this.registerHandlebarsHelpers();
  }

  /**
   * Get hex color code for fairness score color code
   * Maps color codes to hex values for PDF generation
   */
  private getFairnessScoreFixedBgColor(colorCode: string): string {
    switch (colorCode.toLowerCase()) {
      case "green":
        return "#22C55E"; // green
      case "yellow":
        return "#EAB308"; // yellow
      case "blue":
        return "#3B82F6"; // blue
      case "orange":
        return "#F97316"; // orange
      case "red":
        return "#EF4444"; // red
      case "gray":
        return "#6B7280"; // gray
      default:
        return "#6B7280"; // Default to gray if color not recognized
    }
  }

  /**
   * Get text color (hex) for fairness score color code
   */
  private getFairnessScoreColor(colorCode: string): string {
    switch (colorCode.toLowerCase()) {
      case "green":
        return "#22C55E"; // green
      case "yellow":
        return "#EAB308"; // yellow
      case "blue":
        return "#3B82F6"; // blue
      case "orange":
        return "#F97316"; // orange
      case "red":
        return "#EF4444"; // red
      case "gray":
        return "#6B7280"; // gray
      default:
        return "#6B7280"; // Default to gray if color not recognized
    }
  }

  /**
   * Convert hex color to rgba with 10% opacity
   */
  private hexToRgba(hex: string, opacity: number = 0.1): string {
    // Remove # if present
    hex = hex.replace("#", "");

    // Parse hex to RGB
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    return `rgba(${r}, ${g}, ${b}, ${opacity})`;
  }

  /**
   * Get background color (rgba with 10% opacity) for fairness score color code
   */
  private getFairnessScoreBgColor(colorCode: string): string {
    const hexColor = this.getFairnessScoreColor(colorCode);
    return this.hexToRgba(hexColor, 0.1);
  }

  /**
   * Get hex color for fairness color code (shared mapping for all helpers)
   * This ensures consistency across getFairnessColor, getFairnessTextColor, and getFairnessScoreBgColor
   */
  private getFairnessHexColor(colorCode: string): string {
    if (!colorCode) return "#6B7280"; // Default gray
    switch (String(colorCode).toLowerCase()) {
      case "green":
        return "#22C55E";
      case "yellow":
        return "#EAB308";
      case "blue":
        return "#3B82F6";
      case "orange":
        return "#F97316";
      case "red":
        return "#EF4444";
      case "gray":
        return "#6B7280";
      default:
        return "#6B7280";
    }
  }

  /**
   * Register custom Handlebars helpers
   */
  private registerHandlebarsHelpers() {
    handlebars.registerHelper("toLowerCase", function (str) {
      return str ? str.toLowerCase() : "";
    });

    // Helper to safely convert any value to string (prevents [object Object])
    handlebars.registerHelper("safeString", function (value) {
      if (value === null || value === undefined) {
        return "";
      }

      // If it's already a string, return it
      if (typeof value === "string") {
        return value;
      }

      // If it's a number or boolean, convert to string
      if (typeof value === "number" || typeof value === "boolean") {
        return String(value);
      }

      // Handle arrays
      if (Array.isArray(value)) {
        return value.length > 0 ? String(value[0]) : "";
      }

      // Handle objects - try to extract a meaningful value
      if (typeof value === "object") {
        // Try MongoDB extended JSON format first
        if (value.$date) {
          try {
            const date = new Date(value.$date);
            return date.toLocaleDateString("en-US", {
              year: "numeric",
              month: "long",
              day: "numeric",
            });
          } catch (e) {
            return String(value.$date);
          }
        }
        if (value.$oid) {
          return String(value.$oid);
        }

        // Try common property names
        const possibleKeys = [
          "value",
          "text",
          "_text",
          "name",
          "label",
          "title",
          "description",
        ];
        for (const key of possibleKeys) {
          if (value[key] !== undefined && value[key] !== null) {
            const extracted = value[key];
            if (
              typeof extracted === "string" ||
              typeof extracted === "number" ||
              typeof extracted === "boolean"
            ) {
              return String(extracted);
            }
          }
        }

        // Try to get first non-object value
        const keys = Object.keys(value);
        for (const key of keys) {
          const val = value[key];
          if (val !== null && val !== undefined && typeof val !== "object") {
            return String(val);
          }
        }

        // Last resort: return empty string to avoid [object Object]
        return "";
      }

      // Fallback: convert to string
      return String(value);
    });

    // Helper to display value or default "-"
    // Simple helper that checks for null/undefined/empty/"null" and returns default
    // Data should already be cleaned before reaching template to prevent [object Object]
    handlebars.registerHelper(
      "defaultValue",
      function (value, defaultValue = "-") {
        if (
          value === undefined ||
          value === null ||
          value === "" ||
          value === "null"
        ) {
          return defaultValue;
        }
        return value;
      },
    );

    // Helper to format currency or show "-"
    handlebars.registerHelper("formatCurrency", function (value) {
      if (
        value === null ||
        value === undefined ||
        value === "" ||
        isNaN(value)
      ) {
        return "-";
      }
      const numValue = parseFloat(value);
      return numValue.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    });

    // Helper to format currency with $0.00 for zero/missing values (for taxes, fees, discounts)
    handlebars.registerHelper("formatCurrencyZero", function (value) {
      if (value === null || value === undefined || value === "") {
        return "0.00";
      }
      const numValue = parseFloat(value);
      if (isNaN(numValue)) {
        return "0.00";
      }
      return numValue.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    });

    // Helper to format discount as currency (positive value)
    handlebars.registerHelper("formatDiscount", function (value) {
      if (value === null || value === undefined || value === "") {
        return "0.00";
      }
      const numValue = parseFloat(value);
      if (isNaN(numValue)) {
        return "0.00";
      }
      // Always show discount as positive value
      const discountValue = Math.abs(numValue);
      return discountValue.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    });

    // Helper to format number or show "-"
    handlebars.registerHelper("formatNumber", function (value) {
      if (value === null || value === undefined || value === "") {
        return "-";
      }
      // If it's already a string (like "120 pcs", "8 hrs"), return as-is
      if (typeof value === "string") {
        return value;
      }
      // If it's a number, convert to string
      if (typeof value === "number") {
        return value.toString();
      }
      return String(value);
    });

    // Comparison helpers for conditionals
    handlebars.registerHelper("eq", function (a, b) {
      return a === b;
    });

    handlebars.registerHelper("ne", function (a, b) {
      return a !== b;
    });

    handlebars.registerHelper("gt", function (a, b) {
      return parseFloat(a) > parseFloat(b);
    });

    handlebars.registerHelper("lt", function (a, b) {
      return parseFloat(a) < parseFloat(b);
    });

    // Logical helper for safe conditionals
    handlebars.registerHelper("and", function (a, b) {
      return a && b;
    });

    // Helper to check if array has items
    handlebars.registerHelper("hasItems", function (array) {
      if (!array) return false;
      if (Array.isArray(array)) {
        return array.length > 0;
      }
      // Handle case where it might be an object with length property
      if (typeof array === "object" && array.length !== undefined) {
        return array.length > 0;
      }
      return false;
    });

    // JSON helper for debugging (temporary - can be removed after testing)
    handlebars.registerHelper("json", function (context) {
      if (context === null || context === undefined) {
        return "null";
      }
      try {
        return JSON.stringify(context, null, 2);
      } catch (e) {
        return `[Error stringifying: ${e.message}]`;
      }
    });

    // Helper to get hex color for fairness scale color code
    // Uses shared color mapping to ensure consistency with getFairnessTextColor and getFairnessScoreBgColor
    handlebars.registerHelper("getFairnessColor", (colorCode: string) => {
      return this.getFairnessHexColor(colorCode);
    });

    // Helper to get savings/losses label based on value
    handlebars.registerHelper("getSavingsLabel", (value: number) => {
      const potentialSavingsValue = value ?? 0;
      if (potentialSavingsValue === 0) {
        return "Estimated Savings";
      }
      const isPotentialSavingsPositive = potentialSavingsValue > 0;
      return !isPotentialSavingsPositive
        ? "Estimated Savings"
        : "Estimated Losses";
    });

    // Helper to get color for savings/losses (green for savings, red for losses)
    handlebars.registerHelper("getSavingsColor", (value: number) => {
      const potentialSavingsValue = value ?? 0;
      // Negative values = savings (green), zero = savings (green), positive values = losses (red)
      return potentialSavingsValue <= 0 ? "#22C55E" : "#EF4444"; // green for savings, red for losses
    });

    // Helper to format savings/losses as absolute value (no minus sign)
    handlebars.registerHelper("formatSavingsLosses", function (value) {
      if (value === null || value === undefined || value === "") {
        return "0.00";
      }
      const numValue = parseFloat(value);
      if (isNaN(numValue)) {
        return "0.00";
      }
      // Return absolute value (no minus sign)
      return Math.abs(numValue).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    });

    // Helper to format fairness score with two decimal places
    handlebars.registerHelper("formatFairnessScore", function (value) {
      if (value === null || value === undefined || value === "") {
        return "0.00";
      }
      const numValue = parseFloat(value);
      if (isNaN(numValue)) {
        return "0.00";
      }
      // Return with two decimal places
      return numValue.toFixed(2);
    });

    // Helper to get text color for fairness score color code
    // Uses shared color mapping to ensure consistency with getFairnessColor and getFairnessScoreBgColor
    handlebars.registerHelper("getFairnessTextColor", (colorCode: string) => {
      return this.getFairnessHexColor(colorCode);
    });

    // Helper to get background color (rgba with 10% opacity) for fairness score color code
    handlebars.registerHelper(
      "getFairnessBgColor",
      function (colorCode: string) {
        if (!colorCode) return "rgba(107, 114, 128, 0.1)"; // Default gray

        // Convert hex to rgba with 10% opacity
        const hexToRgba = (hex: string, opacity: number = 0.1): string => {
          hex = hex.replace("#", "");
          const r = parseInt(hex.substring(0, 2), 16);
          const g = parseInt(hex.substring(2, 4), 16);
          const b = parseInt(hex.substring(4, 6), 16);
          return `rgba(${r}, ${g}, ${b}, ${opacity})`;
        };

        switch (String(colorCode).toLowerCase()) {
          case "green":
            return hexToRgba("#22C55E", 0.1);
          case "yellow":
            return hexToRgba("#EAB308", 0.1);
          case "blue":
            return hexToRgba("#3B82F6", 0.1);
          case "orange":
            return hexToRgba("#F97316", 0.1);
          case "red":
            return hexToRgba("#EF4444", 0.1);
          case "gray":
            return hexToRgba("#6B7280", 0.1);
          default:
            return hexToRgba("#6B7280", 0.1);
        }
      },
    );

    // Helper to get lighter background color (rgba with higher opacity ~0.2-0.3) for score circle
    // Uses shared color mapping to ensure consistency with getFairnessColor and getFairnessTextColor
    handlebars.registerHelper(
      "getFairnessScoreBgColor",
      (colorCode: string) => {
        if (!colorCode) return "rgba(107, 114, 128, 0.2)"; // Default gray

        // Get hex color from shared mapping
        const hexColor = this.getFairnessHexColor(colorCode);

        // Convert hex to rgba with higher opacity for lighter background
        const hexToRgba = (hex: string, opacity: number = 0.2): string => {
          hex = hex.replace("#", "");
          const r = parseInt(hex.substring(0, 2), 16);
          const g = parseInt(hex.substring(2, 4), 16);
          const b = parseInt(hex.substring(4, 6), 16);
          return `rgba(${r}, ${g}, ${b}, ${opacity})`;
        };

        // Use same opacity for all colors except yellow (slightly higher for better visibility)
        const opacity =
          String(colorCode).toLowerCase() === "yellow" ? 0.3 : 0.2;
        return hexToRgba(hexColor, opacity);
      },
    );

    // Helper to check if all line items have unit_price > 0
    // Only checks when Material & Parts > 0 (materialValue > 0)
    handlebars.registerHelper(
      "hasAllUnitPrices",
      function (lineItems: any[], materialValue: any) {
        // Only check when Material & Parts > 0
        const material = parseFloat(materialValue) || 0;
        if (material <= 0) {
          return false;
        }

        if (!lineItems || !Array.isArray(lineItems) || lineItems.length === 0) {
          return false;
        }
        return lineItems.every((item: any) => {
          const unitPrice = parseFloat(item?.unit_price);
          return !isNaN(unitPrice) && unitPrice > 0;
        });
      },
    );

    // Helper to check if any line item has unit_price_assumed_from_total (unit price was derived from total, not from quote)
    handlebars.registerHelper(
      "hasAnyUnitPriceAssumedFromTotal",
      function (lineItems: any[]) {
        if (!lineItems || !Array.isArray(lineItems)) return false;
        return lineItems.some(
          (item: any) => item && item.unit_price_assumed_from_total === true,
        );
      },
    );

    // Helper to check if vague descriptions exist
    handlebars.registerHelper(
      "hasVagueDescriptions",
      function (transparencyIssues: any) {
        if (!transparencyIssues || !transparencyIssues.vague_descriptions) {
          return false;
        }
        return (
          Array.isArray(transparencyIssues.vague_descriptions) &&
          transparencyIssues.vague_descriptions.length > 0
        );
      },
    );

    // Helper to check if labor items exist and all have hourly_rate
    // Updated Logic:
    // - Checks if "Labor Item Analysis" section exists (if laborItems exist and have length > 0)
    // - If no labor items exist → unchecked (red X)
    // - If labor items exist → checks if all labor items have hourly_rate:
    //   - All have hourly_rate (not null, not undefined, and > 0) → checked (green checkmark)
    //   - Any labor item is missing hourly_rate → unchecked (red X)
    handlebars.registerHelper(
      "hasLaborItems",
      function (laborItems: any[], laborValue: any) {
        // Check if labor items exist and have length > 0
        if (
          !laborItems ||
          !Array.isArray(laborItems) ||
          laborItems.length === 0
        ) {
          return false; // No labor items exist → unchecked (red X)
        }

        // If labor items exist, check if all have hourly_rate
        // All must have hourly_rate (not null, not undefined, and > 0)
        for (const item of laborItems) {
          const hourlyRate = parseFloat(item?.hourly_rate);
          // Check if hourly_rate is missing, null, undefined, or <= 0
          if (
            item?.hourly_rate === null ||
            item?.hourly_rate === undefined ||
            isNaN(hourlyRate) ||
            hourlyRate <= 0
          ) {
            return false; // Any labor item is missing hourly_rate → unchecked (red X)
          }
        }

        // All labor items have hourly_rate → checked (green checkmark)
        return true;
      },
    );

    // Helper to calculate line item total
    // If unit_price exists → calculates unit_price × quantity
    // If unit_price missing → uses total_price field
    handlebars.registerHelper("calculateLineItemTotal", function (item: any) {
      if (!item) return 0;

      const unitPrice = parseFloat(item.unit_price);
      const quantity = parseFloat(item.quantity) || 1;
      const totalPrice = parseFloat(item.total_price);

      // If unit_price exists and is valid, calculate unit_price × quantity
      if (!isNaN(unitPrice) && unitPrice > 0) {
        return unitPrice * quantity;
      }

      // Otherwise, use total_price if available
      if (!isNaN(totalPrice) && totalPrice > 0) {
        return totalPrice;
      }

      return 0;
    });

    // Helper to calculate labor item total
    // If hourly_rate exists → calculates hours × hourly_rate
    // If hourly_rate missing → uses labor_total field
    handlebars.registerHelper("calculateLaborItemTotal", function (item: any) {
      if (!item) return 0;

      const hourlyRate = parseFloat(item.hourly_rate);
      const laborHours = parseFloat(item.labor_hours) || 1;
      const laborTotal =
        parseFloat(item.labor_total) || parseFloat(item.total_price) || 0;

      // If hourly_rate exists and is valid, calculate hours × hourly_rate
      if (!isNaN(hourlyRate) && hourlyRate > 0) {
        return hourlyRate * laborHours;
      }

      // Otherwise, use labor_total if available
      if (!isNaN(laborTotal) && laborTotal > 0) {
        return laborTotal;
      }

      return 0;
    });

    // Helper to get unit price
    // Returns the unit price or null if missing/invalid (does not calculate from total)
    handlebars.registerHelper("getUnitPrice", function (item: any) {
      if (!item) return null;

      const unitPrice = parseFloat(item.unit_price);
      // If unit_price exists and is valid, return it
      if (!isNaN(unitPrice) && unitPrice > 0) {
        return unitPrice;
      }

      // If unit_price is missing, return null (will display "-")
      return null;
    });

    // Helper to get hourly rate
    // Returns the hourly rate or null if missing/invalid (does not calculate from total)
    handlebars.registerHelper("getHourlyRate", function (item: any) {
      if (!item) return null;

      const hourlyRate = parseFloat(item.hourly_rate);
      // If hourly_rate exists and is valid, return it
      if (!isNaN(hourlyRate) && hourlyRate > 0) {
        return hourlyRate;
      }

      // If hourly_rate is missing, return null (will display "-")
      return null;
    });

    // Helper to get price verdict based on comparison with market range
    // Returns: { text: "Above Market" | "Below Market" | "Market Price", color: "red" | "green" | "blue" }
    // Derives price from total when missing (same as line items with assumed qty / labor with assumed hours)
    handlebars.registerHelper(
      "getPriceVerdict",
      function (item: any, isLabor: boolean = false) {
        if (!item) {
          return { text: "-", color: "gray" };
        }

        // Rows the analysis deliberately did not price ($0 informational rows,
        // allowances, rows that could not be benchmarked) keep their verdict.
        // "Included" is the earlier wording of "Informational" on older reports.
        const presetVerdict = String(item.verdict || "").trim();
        if (presetVerdict === "Informational" || presetVerdict === "Included") {
          return { text: "Informational", color: "gray" };
        }
        if (presetVerdict === "Unable to Benchmark") {
          return { text: presetVerdict, color: "gray" };
        }

        // Get the price to compare (unit_price or hourly_rate)
        let price: number | null = null;
        let marketRange: any = null;

        if (isLabor) {
          price = parseFloat(item.hourly_rate);
          marketRange = item.benchmark_price_per_hour;
          // Derive hourly_rate from labor_total / labor_hours when missing (same as assumed qty for line items)
          if ((!price || isNaN(price) || price <= 0) && marketRange) {
            const laborTotal = parseFloat(
              item.labor_total ?? item.total_price ?? 0,
            );
            const laborHours = parseFloat(item.labor_hours ?? 1);
            if (
              laborTotal > 0 &&
              laborHours > 0 &&
              Number.isFinite(laborTotal) &&
              Number.isFinite(laborHours)
            ) {
              price = laborTotal / laborHours;
            }
          }
        } else {
          price = parseFloat(item.unit_price);
          marketRange = item.benchmark_price_range;
          // Derive unit_price from total_price / quantity when missing (assumed qty case)
          if ((!price || isNaN(price) || price <= 0) && marketRange) {
            const totalPrice = parseFloat(item.total_price ?? 0);
            const quantity = parseFloat(item.quantity ?? 1);
            if (
              totalPrice > 0 &&
              quantity > 0 &&
              Number.isFinite(totalPrice) &&
              Number.isFinite(quantity)
            ) {
              price = totalPrice / quantity;
            }
          }
        }

        // If price still missing after derivation, return "-"
        if (!price || isNaN(price) || price <= 0 || !marketRange) {
          return { text: "-", color: "gray" };
        }

        const min = parseFloat(marketRange.min);
        const max = parseFloat(marketRange.max);

        if (isNaN(min) || isNaN(max) || min <= 0 || max <= 0) {
          return { text: "-", color: "gray" };
        }

        // Compare with market range
        if (price > max) {
          return { text: "Above Market", color: "red" };
        } else if (price < min) {
          return { text: "Below Market", color: "green" };
        } else {
          return { text: "Market Price", color: "blue" };
        }
      },
    );

    // Helper to check if warranty exists and is valid (not missing and >= 180 days)
    handlebars.registerHelper(
      "hasWarranty",
      function (
        termsAndConditions: any,
        transparencyIssues: any,
        lineItems: any[],
      ) {
        // If missing_warranty_info exists in transparency issues, uncheck warranty
        if (transparencyIssues?.missing_warranty_info) {
          const missingWarranty = transparencyIssues.missing_warranty_info;
          if (Array.isArray(missingWarranty) && missingWarranty.length > 0) {
            return false;
          }
        }

        // If warranty_duration_insufficient exists in transparency issues, uncheck warranty
        if (transparencyIssues?.warranty_duration_insufficient) {
          const insufficientWarranty =
            transparencyIssues.warranty_duration_insufficient;
          if (
            Array.isArray(insufficientWarranty) &&
            insufficientWarranty.length > 0
          ) {
            return false;
          }
        }

        // If neither transparency issue exists, check warranty (return true)
        return true;
      },
    );
  }

  /**
   * Notes as shown in the PDF list: a leading list marker copied from the quote
   * ("• Frame the opening", "- Haul away") is removed so the list does not show
   * "• •". "-" / "*" are only removed when followed by a space ("-5%" is kept).
   * Empty notes are dropped. Display only; the saved report is not changed.
   */
  private notesWithoutListMarkers(notes: any): string[] {
    if (!Array.isArray(notes)) return [];
    return notes
      .filter((note: any) => typeof note === "string")
      .map((note: string) =>
        note.replace(/^\s*(?:(?:[•·●▪◦‣■□►▸➢➤]|[-*–—](?=\s))\s*)+/, "").trim(),
      )
      .filter(Boolean);
  }

  /**
   * True when the quote has priced items but none could be compared with market
   * prices: estimated_market_value is then only the quoted price, so the PDF
   * shows N/A (same rule as the customer and admin reports). Reports saved
   * before these summary fields existed return false (shown as before).
   */
  private hasNoMarketComparison(summary: any): boolean {
    const compared = summary?.compared_market_total;
    const unbenchmarked = Number(
      summary?.unbenchmarked_value_at_quoted_price ?? 0,
    );
    return (
      typeof compared === "number" &&
      compared <= 0 &&
      Number.isFinite(unbenchmarked) &&
      unbenchmarked > 0
    );
  }

  /**
   * Generate PDF from processed quote data
   */
  async generatePdfFromQuote(
    processedQuote: any,
    user: any,
  ): Promise<{
    fileUrl: string;
    fileName: string;
    reportId: string;
  }> {
    try {
      // Prepare data for PDF template
      const templateData = await this.prepareTemplateData(processedQuote);

      this.logger.log("--- Template data prepared, generating HTML ---");

      // Generate HTML from template
      const htmlContent = await this.generateHtmlFromTemplate(templateData);

      this.logger.log(
        `HTML generated, length: ${htmlContent.length} characters`,
      );

      // Generate PDF from HTML
      const pdfBuffer = await this.generatePdfFromHtml(htmlContent);

      this.logger.log(`PDF buffer generated, size: ${pdfBuffer.length} bytes`);

      // Generate unique filename
      const fileName = `quote-report-${processedQuote._id}-${Date.now()}.pdf`;

      // Upload/store PDF
      const fileUrl = await this.storePdfFile(pdfBuffer, fileName);

      this.logger.log(`PDF stored at: ${fileUrl}`);

      // Save PDF report record (email will be updated after sending if provided)
      const report = new this.reportModel({
        processed_quote_id: new Types.ObjectId(processedQuote._id),
        quote_upload_id: new Types.ObjectId(processedQuote.quote_upload_id),
        generated_by: new Types.ObjectId(user._id),
        file_name: fileName,
        file_url: fileUrl,
        file_key: fileName,
        file_size: pdfBuffer.length,
        sent_to_email: null, // Will be updated if email is provided and sent
        email_sent: false,
        environment: this.isProduction ? "production" : "development",
      });

      await report.save();

      this.logger.log("==========================================");
      this.logger.log("=== PDF GENERATION COMPLETED SUCCESSFULLY ===");
      this.logger.log(
        `PDF report generated successfully for quote ${processedQuote._id}`,
      );
      this.logger.log(`Report ID: ${report._id}`);
      this.logger.log(`File URL: ${fileUrl}`);
      this.logger.log("==========================================");

      return {
        fileUrl,
        fileName,
        reportId: report._id.toString(),
      };
    } catch (error) {
      this.logger.error(`Error generating PDF: ${error.message}`, error.stack);
      throw new HttpException(
        `Failed to generate PDF report: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /**
   * Clean up contact info by removing null values but keeping valid data
   */
  private cleanContactInfo(contactInfo: string): string {
    if (!contactInfo) return "";

    this.logger.debug(`Original contact_info: ${contactInfo}`);

    // Parse phone and email from the contact string
    // Handle both comma-separated and newline-separated formats
    const phoneMatch = contactInfo.match(/Phone:\s*([^\n,]+)/i);
    const emailMatch = contactInfo.match(/Email:\s*([^\n,]+)/i);

    const phone = phoneMatch ? phoneMatch[1].trim() : null;
    const email =
      emailMatch && emailMatch[1].trim() !== "null"
        ? emailMatch[1].trim()
        : null;

    // Build clean contact string
    const parts = [];
    if (phone && phone !== "null") {
      parts.push(`Phone: ${phone}`);
    }
    if (email && email !== "null") {
      parts.push(`Email: ${email}`);
    }

    const result = parts.join(", ");
    this.logger.debug(`Cleaned contact_info: ${result}`);

    return result || "";
  }

  /**
   * Extract string value from object or primitive
   * Generic helper to safely extract string values from objects
   */
  private extractStringValue(value: any, fieldName?: string): string {
    if (!value) return "";

    // If it's already a string, return it
    if (typeof value === "string") {
      return value;
    }

    // If it's a number, convert to string
    if (typeof value === "number") {
      return String(value);
    }

    // If it's a boolean, convert to string
    if (typeof value === "boolean") {
      return String(value);
    }

    // If it's an object, try to extract the value
    if (typeof value === "object" && value !== null) {
      // Check if it's an array
      if (Array.isArray(value)) {
        return value.length > 0 ? String(value[0]) : "";
      }

      // Handle MongoDB extended JSON format objects first
      // e.g., { $date: "2025-12-04T11:14:01.278Z" } or { $oid: "..." }
      if (value.$date) {
        try {
          const date = new Date(value.$date);
          return date.toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          });
        } catch (e) {
          return String(value.$date);
        }
      }
      if (value.$oid) {
        return String(value.$oid);
      }
      if (value.$numberLong || value.$numberInt) {
        return String(value.$numberLong || value.$numberInt);
      }
      if (value.$numberDouble) {
        return String(value.$numberDouble);
      }

      // Try common property names (case-insensitive search)
      const possibleKeys = [
        "value",
        "text",
        "_text",
        "name",
        "label",
        "title",
        "description",
        fieldName, // Try the field name itself
        fieldName?.toLowerCase(),
        fieldName?.toUpperCase(),
      ];

      // Add field-specific keys
      if (fieldName) {
        const fieldLower = fieldName.toLowerCase();
        possibleKeys.push(
          fieldLower,
          fieldLower.replace(/_/g, ""),
          fieldLower.replace(/_/g, "-"),
        );
      }

      for (const key of possibleKeys) {
        if (key && value[key] !== undefined && value[key] !== null) {
          const extracted = this.extractStringValue(value[key]);
          if (extracted) {
            this.logger.debug(
              `Extracted ${fieldName || "value"} from key: ${key} = ${extracted}`,
            );
            return extracted;
          }
        }
      }

      // Try to get all keys and pick the first non-empty value
      const keys = Object.keys(value);
      this.logger.debug(`${fieldName || "Object"} keys: ${keys.join(", ")}`);

      if (keys.length > 0) {
        // Get the first non-object, non-null value
        for (const key of keys) {
          const val = value[key];
          if (val !== null && val !== undefined && typeof val !== "object") {
            this.logger.debug(`Using first value from key: ${key} = ${val}`);
            return String(val);
          }
        }

        // If all values are objects, try to recursively extract
        for (const key of keys) {
          const val = value[key];
          if (val && typeof val === "object") {
            const extracted = this.extractStringValue(val, fieldName);
            if (extracted) return extracted;
          }
        }
      }

      // Last resort: return empty to show "-" in PDF
      this.logger.warn(
        `Could not extract ${fieldName || "value"} from object: ${JSON.stringify(value)}`,
      );
      return "";
    }

    // Fallback for any other type - but avoid [object Object]
    // Only convert to string if it's a primitive type
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      typeof value === "bigint" ||
      typeof value === "symbol"
    ) {
      return String(value);
    }

    // If we can't safely convert, return empty string
    this.logger.warn(
      `Cannot safely convert ${fieldName || "value"} to string, type: ${typeof value}`,
    );
    return "";
  }

  /**
   * Extract license number from object or string
   */
  private extractLicenseNumber(licenseNumber: any): string {
    return this.extractStringValue(licenseNumber, "license_number");
  }

  /**
   * Get fairness scale from database based on score
   * @param score - The fairness score (0-100)
   * @returns The fairness scale object with color_code and label, or null if not found
   */
  private async getFairnessScaleFromDatabase(
    score: number,
  ): Promise<{ color_code: string; label: string } | null> {
    try {
      const fairnessScale = await this.fairnessScaleModel
        .findOne({
          is_active: true,
          min_percentage: { $lte: score },
          max_percentage: { $gte: score },
        })
        .sort({ sort_order: 1 })
        .lean()
        .exec();

      if (fairnessScale) {
        this.logger.log(
          `Fairness scale found for score ${score}: ${fairnessScale.label} (${fairnessScale.color_code})`,
        );
        return {
          color_code: fairnessScale.color_code,
          label: fairnessScale.label,
        };
      }

      // Fallback: return null if no matching scale found
      this.logger.warn(
        `No fairness scale found for score ${score}, using fallback`,
      );
      return null;
    } catch (error) {
      this.logger.error(
        `Error fetching fairness scale from database: ${error.message}`,
      );
      return null;
    }
  }

  /**
   * Prepare data for PDF template
   * Pass data directly as-is from database
   */
  private async prepareTemplateData(processedQuote: any) {
    let fairnessScore = processedQuote.fairness_analysis?.fairness_score || 0;

    const backendUrl =
      this.configService.get<string>("BACKEND_URL") || "http://localhost:5000";
    const logoUrl =
      this.configService.get<string>("LOGO_URL") ||
      `${backendUrl}/static/full_logo.svg`;

    // ALWAYS use static mapping that matches the "Proprietary Fairness Scale" shown in PDF template
    // This ensures the score circle color matches the legend exactly:
    // 90-100%: green, 70-89%: blue, 50-69%: yellow, 30-49%: orange, 0-29%: red
    // DO NOT use stored color_code from fairness_analysis or database as they may be outdated
    const colorCode =
      fairnessScore >= 90
        ? "green"
        : fairnessScore >= 70
          ? "blue"
          : fairnessScore >= 50
            ? "yellow"
            : fairnessScore >= 30
              ? "orange"
              : "red";

    this.logger.log(
      `Using static color code (matching template): ${colorCode} for score ${fairnessScore}`,
    );

    // Get hex color for score circle background
    const scoreCircleBgColor = this.getFairnessScoreFixedBgColor(colorCode);

    // Determine score class and verdict based on fairness score (kept for backward compatibility)
    let scoreClass = "score-poor";
    let overallVerdict =
      processedQuote.fairness_analysis?.verdict_label || "Needs Review";

    if (fairnessScore >= 80) {
      scoreClass = "score-excellent";
    } else if (fairnessScore >= 60) {
      scoreClass = "score-good";
    } else if (fairnessScore >= 40) {
      scoreClass = "score-fair";
    }

    // Clean up vendor info - extract string values from objects to prevent [object Object] display
    const vendorInfo = processedQuote.vendor_info || {};

    // Extract each field
    const extractedName = this.extractStringValue(vendorInfo.name, "name");
    const extractedDate = this.extractStringValue(vendorInfo.date, "date");
    const extractedServiceCategory = this.extractStringValue(
      vendorInfo.service_category,
      "service_category",
    );
    const extractedLocation = this.extractStringValue(
      vendorInfo.location,
      "location",
    );
    const extractedZipCode = this.extractStringValue(
      vendorInfo.zip_code,
      "zip_code",
    );
    const cleanedContactInfo = this.cleanContactInfo(vendorInfo.contact_info);
    const extractedLicenseNumber = this.extractLicenseNumber(
      vendorInfo.license_number,
    );

    const cleanedVendorInfo = {
      name: extractedName,
      date: extractedDate,
      service_category: extractedServiceCategory,
      location: extractedLocation,
      zip_code: extractedZipCode,
      contact_info: cleanedContactInfo,
      license_number: extractedLicenseNumber,
    };

    // Prepare final template data
    const templateData = {
      // Vendor info (cleaned)
      vendor_info: cleanedVendorInfo,

      // Direct pass-through of all data
      line_items: processedQuote.line_items || [],
      labor_items: processedQuote.labor_items || [],
      fees_and_taxes_items: processedQuote.fees_and_taxes_items || [],
      quote_totals: processedQuote.quote_totals || {},
      transparency_issues: processedQuote.transparency_issues || {},
      transparency_analysis: processedQuote.transparency_analysis || {},
      report_summary: processedQuote.report_summary || {},
      fairness_analysis: processedQuote.fairness_analysis || {},
      terms_and_conditions: processedQuote.terms_and_conditions || {},
      notes_and_conditions: processedQuote.notes_and_conditions || {
        notes: [],
        conditional_conditions: [],
      },

      // Computed values for display
      fairness_score: fairnessScore,
      score_class: scoreClass,
      score_circle_bg_color: scoreCircleBgColor,
      color_code: colorCode,
      overall_verdict: overallVerdict,
      fairness_summary:
        processedQuote.fairness_analysis?.price_comparison_summary || "",

      // Metadata
      generated_date: new Date().toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
      current_year: new Date().getFullYear(),
      logo_url: logoUrl,
    };

    // ========== FINAL TEMPLATE DATA LOGGING ==========
    this.logger.log("--- FINAL TEMPLATE DATA (SENT TO HANDLEBARS) ---");
    this.logger.log(`Template Data Structure:`);
    this.logger.log(
      `  vendor_info: ${JSON.stringify(templateData.vendor_info, null, 2)}`,
    );
    this.logger.log(`  fairness_score: ${templateData.fairness_score}`);
    this.logger.log(`  score_class: ${templateData.score_class}`);
    this.logger.log(`  overall_verdict: ${templateData.overall_verdict}`);
    this.logger.log(`  generated_date: ${templateData.generated_date}`);
    this.logger.log(
      `  quote_totals keys: ${Object.keys(templateData.quote_totals).join(", ")}`,
    );
    this.logger.log(`  line_items count: ${templateData.line_items.length}`);
    this.logger.log(`  labor_items count: ${templateData.labor_items.length}`);
    this.logger.log(
      `  labor_items type: ${Array.isArray(templateData.labor_items) ? "array" : typeof templateData.labor_items}`,
    );
    this.logger.log(
      `  fees_and_taxes_items count: ${templateData.fees_and_taxes_items.length}`,
    );

    // Log sample labor item if exists
    if (templateData.labor_items && templateData.labor_items.length > 0) {
      this.logger.log(
        `  Sample labor_item: ${JSON.stringify(templateData.labor_items[0], null, 2)}`,
      );
    } else {
      this.logger.log(`  WARNING: labor_items is empty or undefined`);
      this.logger.log(
        `  processedQuote.labor_items: ${JSON.stringify(processedQuote.labor_items)}`,
      );
    }

    // Log each vendor_info field type in final data
    this.logger.log("--- VENDOR_INFO FIELD TYPES IN FINAL DATA ---");
    Object.keys(templateData.vendor_info).forEach((key) => {
      const value = templateData.vendor_info[key];
      this.logger.log(
        `  vendor_info.${key}: Type=${typeof value}, Value="${value}"`,
      );
    });

    this.logger.log("==========================================");
    this.logger.log("=== PDF GENERATION - DATA LOGGING END ===");
    this.logger.log("==========================================");

    return templateData;
  }

  /**
   * Generate HTML from Handlebars template
   */
  private async generateHtmlFromTemplate(data: any): Promise<string> {
    try {
      const templatePath = path.join(
        process.cwd(),
        "src",
        "common",
        "templates",
        "pdf-quote-report.hbs",
      );

      // Data is already cleaned in prepareTemplateData, so we just need to:
      // 1. Ensure vendor_info exists and has all required fields
      // 2. Format contact_info for HTML display
      // 3. Create a safe copy for template rendering

      // Ensure vendor_info exists and is valid
      if (!data.vendor_info || typeof data.vendor_info !== "object") {
        data.vendor_info = {
          name: "",
          date: "",
          service_category: "",
          location: "",
          zip_code: "",
          contact_info: "",
          license_number: "",
          formatted_contact: "",
        };
      }

      // Format contact info for HTML display (handle both comma and newline separated)
      if (
        data.vendor_info.contact_info &&
        data.vendor_info.contact_info.trim() !== ""
      ) {
        const contactStr = data.vendor_info.contact_info;
        const phoneMatch = contactStr.match(/Phone:\s*([^\n,]+)/i);
        const emailMatch = contactStr.match(/Email:\s*([^\n,]+)/i);

        const phone = phoneMatch ? phoneMatch[1].trim() : null;
        const email =
          emailMatch && emailMatch[1].trim() !== "null"
            ? emailMatch[1].trim()
            : null;

        // Create formatted contact for HTML
        if (phone && email && email.toLowerCase() !== "null") {
          data.vendor_info.formatted_contact = `Phone: ${phone}<br/>Email: ${email}`;
        } else if (phone) {
          data.vendor_info.formatted_contact = `Phone: ${phone}`;
        } else {
          data.vendor_info.formatted_contact = contactStr.replace(
            /\n/g,
            "<br/>",
          );
        }
      } else {
        data.vendor_info.formatted_contact =
          data.vendor_info.formatted_contact || "";
      }

      // Extract values FIRST before creating new object (prevent any reference issues)
      const vendorName = String(data.vendor_info.name || "").trim();
      const vendorDate = String(data.vendor_info.date || "").trim();
      const vendorServiceCategory = String(
        data.vendor_info.service_category || "",
      ).trim();
      const vendorLocation = String(data.vendor_info.location || "").trim();
      const vendorZipCode = String(data.vendor_info.zip_code || "").trim();
      const vendorContactInfo = String(
        data.vendor_info.contact_info || "",
      ).trim();
      const vendorLicenseNumber = String(
        data.vendor_info.license_number || "",
      ).trim();
      const vendorFormattedContact = String(
        data.vendor_info.formatted_contact || "",
      ).trim();

      // Create fresh object with extracted values
      const vendorInfo = {
        name: vendorName,
        date: vendorDate,
        service_category: vendorServiceCategory,
        location: vendorLocation,
        zip_code: vendorZipCode,
        contact_info: vendorContactInfo,
        license_number: vendorLicenseNumber,
        formatted_contact: vendorFormattedContact,
      };

      // Create a deep copy to break any references
      const vendorInfoDeepCopy = JSON.parse(JSON.stringify(vendorInfo));

      // Create template data object
      const templateData = {
        vendor_info: vendorInfoDeepCopy,
        vendor_name: vendorInfoDeepCopy.name,
        line_items: data.line_items || [],
        labor_items: data.labor_items || [],
        fees_and_taxes_items: data.fees_and_taxes_items || [],
        quote_totals: data.quote_totals || {},
        transparency_issues: data.transparency_issues || {},
        transparency_analysis: data.transparency_analysis || {},
        report_summary: data.report_summary || {},
        // Priced items but none compared with the market → money tiles N/A.
        no_market_comparison: this.hasNoMarketComparison(data.report_summary),
        fairness_analysis: data.fairness_analysis || {},
        terms_and_conditions: data.terms_and_conditions || {},
        // Notes without the quote's own "•" / "-" markers (the list adds bullets).
        notes_and_conditions: {
          notes: this.notesWithoutListMarkers(data.notes_and_conditions?.notes),
          conditional_conditions:
            data.notes_and_conditions?.conditional_conditions ?? [],
        },
        fairness_score: data.fairness_score,
        score_class: data.score_class,
        score_circle_bg_color: data.score_circle_bg_color,
        color_code: data.color_code,
        overall_verdict: data.overall_verdict,
        fairness_summary: data.fairness_summary || "",
        generated_date: data.generated_date,
        current_year: data.current_year,
        logo_url: data.logo_url,
      };

      const templateContent = fs.readFileSync(templatePath, "utf-8");
      const template = handlebars.compile(templateContent);

      // Wrap template execution to catch any errors
      let htmlContent;
      try {
        htmlContent = template(templateData);
      } catch (templateError) {
        this.logger.error(
          `Template execution error: ${templateError.message}`,
          templateError.stack,
        );
        throw templateError;
      }

      // Check if HTML contains [object Object]
      if (htmlContent.includes("[object Object]")) {
        this.logger.error(
          "⚠️ WARNING: Generated HTML contains '[object Object]'!",
        );
        // Find where it appears
        const matches = htmlContent.match(/\[object Object\]/g);
        this.logger.error(
          `Found ${matches ? matches.length : 0} instances of [object Object] in HTML`,
        );

        // Try to find context around it
        const index = htmlContent.indexOf("[object Object]");
        if (index !== -1) {
          const context = htmlContent.substring(
            Math.max(0, index - 200),
            Math.min(htmlContent.length, index + 200),
          );
          this.logger.error(`Context around [object Object]: ${context}`);
        }
      }

      return htmlContent;
    } catch (error) {
      this.logger.error(
        `Error generating HTML from template: ${error.message}`,
      );
      throw error;
    }
  }

  /**
   * Resolve Chrome/Chromium path for Puppeteer (server must have Chrome + libs installed).
   */
  private resolveChromeExecutablePath(): string | undefined {
    const candidates = [
      process.env.PUPPETEER_EXECUTABLE_PATH,
      process.env.CHROME_BIN,
      "/usr/bin/google-chrome-stable",
      "/usr/bin/google-chrome",
      "/usr/bin/chromium-browser",
      "/usr/bin/chromium",
      "/snap/bin/google-chrome",
    ].filter(Boolean) as string[];

    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      } catch {
        // ignore invalid paths
      }
    }
    return undefined;
  }

  /**
   * Generate PDF from HTML using puppeteer
   * Note: Requires Google Chrome (or Chromium) and system libraries on the server.
   */
  private async generatePdfFromHtml(htmlContent: string): Promise<Buffer> {
    const puppeteer = require("puppeteer");
    const launchOptions: Record<string, unknown> = {
      headless: true,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-gpu",
        "--disable-software-rasterizer",
      ],
    };

    const executablePath = this.resolveChromeExecutablePath();
    if (executablePath) {
      launchOptions.executablePath = executablePath;
      this.logger.log(`PDF generation using Chrome at: ${executablePath}`);
    } else {
      this.logger.warn(
        "No system Chrome found; using Puppeteer bundled Chromium (install google-chrome-stable on the server if this fails)",
      );
    }

    let browser;
    try {
      browser = await puppeteer.launch(launchOptions);
      const page = await browser.newPage();
      await page.setContent(htmlContent, { waitUntil: "networkidle0" });

      const pdfBuffer = await page.pdf({
        format: "A4",
        printBackground: true,
        margin: {
          top: "20px",
          right: "20px",
          bottom: "20px",
          left: "20px",
        },
      });

      return Buffer.from(pdfBuffer);
    } catch (error) {
      const hint =
        "Install Google Chrome and dependencies on the server (see scripts/install-puppeteer-deps.sh). " +
        "Set PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome-stable if needed.";
      this.logger.error(`Error generating PDF from HTML: ${error.message}. ${hint}`);
      throw new Error(`${error.message}. ${hint}`);
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  }

  /**
   * Store PDF file in S3/DigitalOcean Spaces (production) or locally (development)
   */
  private async storePdfFile(
    pdfBuffer: Buffer,
    fileName: string,
  ): Promise<string> {
    if (this.isProduction) {
      return await this.uploadToS3(pdfBuffer, fileName);
    } else {
      return await this.saveLocally(pdfBuffer, fileName);
    }
  }

  /**
   * Upload PDF to S3 or DigitalOcean Spaces
   */
  private async uploadToS3(
    pdfBuffer: Buffer,
    fileName: string,
  ): Promise<string> {
    try {
      const key = `reports/${fileName}`;
      const providerName =
        this.storageProvider === "digitalocean"
          ? "DigitalOcean Spaces"
          : "AWS S3";

      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: pdfBuffer,
        ContentType: "application/pdf",
        ACL: "public-read",
      });

      await this.s3Client.send(command);

      const fileUrl = `${this.fileUrlBase}/${key}`;
      this.logger.log(`PDF uploaded to ${providerName}: ${fileUrl}`);

      return fileUrl;
    } catch (error) {
      const providerName =
        this.storageProvider === "digitalocean" ? "DigitalOcean Spaces" : "S3";
      this.logger.error(`Error uploading to ${providerName}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Save PDF locally (development)
   */
  private async saveLocally(
    pdfBuffer: Buffer,
    fileName: string,
  ): Promise<string> {
    try {
      const filePath = path.join(this.uploadsDir, fileName);
      fs.writeFileSync(filePath, pdfBuffer);

      const backendUrl =
        this.configService.get("BACKEND_URL") || "http://localhost:5000";
      const fileUrl = `${backendUrl}/uploads/reports/${fileName}`;

      this.logger.log(`PDF saved locally: ${filePath}`);
      return fileUrl;
    } catch (error) {
      this.logger.error(`Error saving PDF locally: ${error.message}`);
      throw error;
    }
  }

  /**
   * Send PDF report via email
   */
  async sendPdfReportEmail(
    user: UserDocument,
    processedQuote: any,
    reportUrl: string,
    reportId: string,
    recipientEmail: string,
  ): Promise<void> {
    try {
      let fairnessScore = processedQuote.fairness_analysis?.fairness_score || 0;

      // Check for laborValue and materialValue from quote_totals
      // If both are 0, set fairnessScore to 0
      const laborValue = processedQuote.quote_totals?.labor || 0;
      const materialValue = processedQuote.quote_totals?.material || 0;

      if (laborValue === 0 && materialValue === 0) {
        fairnessScore = 0;
      }

      const backendUrl =
        this.configService.get<string>("BACKEND_URL") ||
        "http://localhost:5000";
      const logoUrl =
        this.configService.get<string>("LOGO_URL") ||
        `${backendUrl}/static/full_logo.svg`;
      const frontendUrl = this.configService.get("FRONTEND_URL") || "#";
      const supportUrl =
        frontendUrl && frontendUrl !== "#" ? `${frontendUrl}/contact` : "#";

      // Determine score class and verdict
      let scoreClass = "score-very-overpriced";
      let overallVerdict = "Very Overpriced";

      if (fairnessScore >= 90) {
        scoreClass = "score-excellent";
        overallVerdict = "Excellent Deal";
      } else if (fairnessScore >= 70) {
        scoreClass = "score-fair-price";
        overallVerdict = "Fair Price";
      } else if (fairnessScore >= 50) {
        scoreClass = "score-slightly-overpriced";
        overallVerdict = "Slightly Overpriced";
      } else if (fairnessScore >= 30) {
        scoreClass = "score-overpriced";
        overallVerdict = "Overpriced";
      }

      await this.mailerService.sendMail({
        to: recipientEmail,
        subject: `Your Quote Analysis Report - ${processedQuote.vendor_info?.name || "Quote Analysis"}`,
        template: "pdf-report-notification",
        context: {
          user_name: `${user.first_name} ${user.last_name}`,
          vendor_name: processedQuote.vendor_info?.name || "N/A",
          service_category:
            processedQuote.vendor_info?.service_category || "N/A",
          quote_total: processedQuote.quote_totals?.grand_total || "0.00",
          fairness_score: fairnessScore,
          score_class: scoreClass,
          overall_verdict: overallVerdict,
          generated_date: new Date().toLocaleDateString("en-US", {
            year: "numeric",
            month: "long",
            day: "numeric",
          }),
          report_url: reportUrl,
          logoUrl,
          frontend_url: frontendUrl,
          support_email: supportUrl,
          current_year: new Date().getFullYear(),
        },
      });

      // Update report record with the actual email sent to
      await this.reportModel.findByIdAndUpdate(reportId, {
        email_sent: true,
        email_sent_at: new Date(),
        sent_to_email: recipientEmail,
      });

      this.logger.log(`PDF report email sent to ${recipientEmail}`);
    } catch (error) {
      this.logger.error(
        `Error sending PDF report email: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
