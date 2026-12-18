import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { CmsPage, CmsPageDocument } from "../schemas/cms-page.schema";

@Injectable()
export class CmsPagesSeederService {
  constructor(
    @InjectModel(CmsPage.name) private cmsPageModel: Model<CmsPageDocument>
  ) {}

  async seed(): Promise<void> {
    console.info("🌱 Seeding CMS pages...");

    const defaultPages = [
      {
        page_key: "about-us",
        title: "About Us",
        content:
          "Welcome to QuoteCheckIt! We are a leading platform that helps businesses get accurate quotes and manage their projects efficiently. Our mission is to connect businesses with reliable service providers and streamline the quoting process.",
        meta_title: "About Us - QuoteCheckIt",
        meta_description:
          "Learn more about QuoteCheckIt and our mission to connect businesses with reliable service providers.",
        meta_keywords: "about, company, mission, services",
        is_active: true,
        type: "customer",
      },
      {
        page_key: "privacy-policy",
        title: "Privacy Policy",
        content:
          "At QuoteCheckIt, we are committed to protecting your privacy and personal information. This privacy policy explains how we collect, use, and safeguard your data when you use our platform.",
        meta_title: "Privacy Policy - QuoteCheckIt",
        meta_description:
          "Read our privacy policy to understand how we protect and handle your personal information.",
        meta_keywords: "privacy, policy, data protection, security",
        is_active: true,
        type: "customer",
      },
      {
        page_key: "privacy-policy-vendor",
        title: "Privacy Policy - Vendor",
        content:
          "At QuoteCheckIt, we are committed to protecting your privacy and personal information as a vendor/service provider. This privacy policy explains how we collect, use, and safeguard your data when you use our platform as a vendor. As a vendor, we collect information including your business details, contact information, professional credentials, licensing information, insurance details, and service history. We use this information to match you with relevant projects, verify your credentials, process payments, and improve our services. We protect your sensitive business information and only share it with customers who are interested in your services. We comply with all applicable data protection laws and regulations to ensure your privacy is maintained.",
        meta_title: "Privacy Policy - Vendor - QuoteCheckIt",
        meta_description:
          "Read our privacy policy for vendors to understand how we protect and handle your personal and business information as a service provider.",
        meta_keywords:
          "privacy, policy, data protection, security, vendor, service provider",
        is_active: true,
        type: "vendor",
      },
      {
        page_key: "terms-of-service",
        title: "Terms of Service",
        content:
          "These terms of service govern your use of QuoteCheckIt platform. By using our services, you agree to be bound by these terms and conditions.",
        meta_title: "Terms of Service - QuoteCheckIt",
        meta_description:
          "Read our terms of service to understand the rules and guidelines for using our platform.",
        meta_keywords: "terms, service, conditions, agreement",
        is_active: true,
        type: "customer",
      },
      {
        page_key: "terms-of-service-vendor",
        title: "Terms of Service - Vendor",
        content:
          "These terms of service govern your use of QuoteCheckIt platform as a vendor/service provider. By registering as a vendor and using our services, you agree to be bound by these terms and conditions. As a vendor, you are responsible for providing accurate quotes, maintaining professional standards, and fulfilling your commitments to customers. You must comply with all applicable laws and regulations, maintain proper licensing and insurance, and provide quality services as described in your quotes.",
        meta_title: "Terms of Service - Vendor - QuoteCheckIt",
        meta_description:
          "Read our terms of service for vendors to understand the rules and guidelines for using our platform as a service provider.",
        meta_keywords:
          "terms, service, conditions, agreement, vendor, service provider",
        is_active: true,
        type: "vendor",
      },
      {
        page_key: "how-it-works",
        title: "How It Works",
        content:
          "QuoteCheckIt makes it easy to get accurate quotes for your projects. Here's how our platform works:\n\n1. **Submit Your Project**: Upload your project details, specifications, and any relevant documents through our secure platform.\n\n2. **Get Matched**: Our system matches you with qualified service providers in your area who specialize in your type of project.\n\n3. **Receive Quotes**: Get detailed, competitive quotes from multiple vendors within 24-48 hours.\n\n4. **Compare & Choose**: Review all quotes side-by-side, check vendor credentials, and make an informed decision.\n\n5. **Get Started**: Select your preferred vendor and begin your project with confidence.\n\nOur platform ensures transparency, competitive pricing, and connects you with verified professionals for all your service needs.",
        meta_title: "How It Works - QuoteCheckIt",
        meta_description:
          "Learn how QuoteCheckIt works to help you get accurate quotes and connect with reliable service providers for your projects.",
        meta_keywords:
          "how it works, quotes, service providers, project matching, competitive pricing",
        is_active: true,
        type: "customer",
      },
      {
        page_key: "disclaimer",
        title: "Disclaimer",
        content:
          "By using QuoteCheckIt's services, you acknowledge and agree to the following disclaimer:\n\n" +
          "1. **Quote Accuracy**: While we strive to provide accurate quote information, we cannot guarantee the accuracy, completeness, or reliability of quotes provided by vendors.\n\n" +
          "2. **Vendor Selection**: QuoteCheckIt acts as a platform connecting customers with vendors. We do not endorse or guarantee the quality of services provided by any vendor.\n\n" +
          "3. **Service Quality**: We are not responsible for the quality, timeliness, or completion of services provided by vendors. All transactions and agreements are between you and the vendor.\n\n" +
          "4. **Liability**: QuoteCheckIt shall not be liable for any damages, losses, or expenses arising from your use of our platform or services provided by vendors.\n\n" +
          "5. **Information Accuracy**: While we verify vendor credentials to the best of our ability, we cannot guarantee the accuracy of all vendor information.\n\n" +
          "6. **Third-Party Services**: Our platform may contain links to third-party websites or services. We are not responsible for the content or practices of these third parties.\n\n" +
          "By continuing to use our services, you agree to these terms and acknowledge that you have read and understood this disclaimer.",
        meta_title: "Disclaimer - QuoteCheckIt",
        meta_description:
          "Read our customer disclaimer to understand the terms and limitations of using QuoteCheckIt's platform.",
        meta_keywords: "disclaimer, customer, terms, liability, quote accuracy",
        is_active: true,
        type: "customer",
      },
      {
        page_key: "disclaimer-vendor",
        title: "Disclaimer - Vendor",
        content:
          "By registering as a vendor on QuoteCheckIt, you acknowledge and agree to the following disclaimer:\n\n" +
          "1. **Quote Submission**: You are responsible for providing accurate, detailed, and competitive quotes to customers. All quotes must reflect your actual pricing and service capabilities.\n\n" +
          "2. **Service Delivery**: You are solely responsible for the quality, timeliness, and completion of services you provide to customers. QuoteCheckIt is not liable for any issues arising from service delivery.\n\n" +
          "3. **Credentials**: You must maintain valid licenses, insurance, and certifications required for your services. You are responsible for keeping your vendor profile and credentials up to date.\n\n" +
          "4. **Customer Relationships**: All business relationships and transactions are directly between you and the customer. QuoteCheckIt is not a party to these agreements.\n\n" +
          "5. **Platform Usage**: You agree to use the platform in accordance with our terms of service and not engage in fraudulent, misleading, or unethical practices.\n\n" +
          "6. **Payment Processing**: While we facilitate payment processing, we are not responsible for payment disputes between you and customers.\n\n" +
          "7. **Liability**: QuoteCheckIt shall not be liable for any damages, losses, or expenses arising from your use of our platform or your business operations.\n\n" +
          "8. **Account Suspension**: We reserve the right to suspend or terminate vendor accounts that violate our terms of service or engage in fraudulent activities.\n\n" +
          "By continuing to use our platform as a vendor, you agree to these terms and acknowledge that you have read and understood this disclaimer.",
        meta_title: "Disclaimer - Vendor - QuoteCheckIt",
        meta_description:
          "Read our vendor disclaimer to understand the terms and responsibilities of using QuoteCheckIt's platform as a service provider.",
        meta_keywords:
          "disclaimer, vendor, terms, liability, service provider, quote submission",
        is_active: true,
        type: "vendor",
      },
    ];

    try {
      let createdCount = 0;
      let skippedCount = 0;

      for (const page of defaultPages) {
        const existingPage = await this.cmsPageModel.findOne({
          page_key: page.page_key,
        });

        if (existingPage) {
          // Update existing page to ensure it has the type field
          await this.cmsPageModel.updateOne(
            { page_key: page.page_key },
            { $set: { type: page.type } }
          );
          skippedCount++;
        } else {
          // Insert new page
          await this.cmsPageModel.create(page);
          createdCount++;
        }
      }

      console.info(
        `✅ CMS pages seeding complete: ${createdCount} created, ${skippedCount} already existed`
      );
    } catch (error) {
      console.error("❌ Error seeding CMS pages:", error);
      throw error;
    }
  }
}
