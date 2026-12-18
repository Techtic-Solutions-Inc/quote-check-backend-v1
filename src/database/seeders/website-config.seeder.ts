import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  WebsiteConfig,
  WebsiteConfigDocument,
} from "../schemas/website-config.schema";

@Injectable()
export class WebsiteConfigSeeder {
  constructor(
    @InjectModel(WebsiteConfig.name)
    private websiteConfigModel: Model<WebsiteConfigDocument>
  ) {}

  async seed(): Promise<void> {
    try {
      // Check if website config already exists
      const existingConfig = await this.websiteConfigModel.findOne();
      if (existingConfig) {
        console.log("Website configuration already exists, skipping seed");
        return;
      }

      const websiteConfigData = {
        site_name: "QuoteCheckIt",
        logo_url: "http://23.239.4.160:4646/full_logo.svg",
        favicon_url: "http://23.239.4.160:4646/logo.png",
        social_media: {
          facebook: "https://facebook.com/quotecheckit",
          twitter: "https://twitter.com/quotecheckit",
          linkedin: "https://linkedin.com/company/quotecheckit",
          instagram: "https://instagram.com/quotecheckit",
          youtube: "https://youtube.com/quotecheckit",
        },
        contact_info: {
          address: "123 Business Street, Suite 100",
          phone_number: "+1 (555) 123-4567",
          state: "California",
          zip_code: "90210",
          country: "United States",
          email: "info@quotecheckit.com",
        },
        seo_settings: {
          meta_title: "QuoteCheckIt - Professional Quote Management Platform",
          meta_description:
            "Streamline your quote management process with QuoteCheckIt. Professional, efficient, and reliable quote checking services.",
          meta_keywords:
            "quote management, quote checking, business quotes, professional services",
        },
        vendor_invite_radius_miles: 10,
        is_active: true,
        updated_by: "system",
      };

      const websiteConfig = new this.websiteConfigModel(websiteConfigData);
      await websiteConfig.save();

      console.log("✅ Website configuration seeded successfully");
    } catch (error) {
      console.error("❌ Error seeding website configuration:", error);
      throw error;
    }
  }
}
