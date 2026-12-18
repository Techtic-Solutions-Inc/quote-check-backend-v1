import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Disclaimer, DisclaimerDocument } from "../schemas/disclaimer.schema";

@Injectable()
export class DisclaimerSeederService {
  constructor(
    @InjectModel(Disclaimer.name)
    private disclaimerModel: Model<DisclaimerDocument>
  ) {}

  async seed(): Promise<void> {
    console.info("🌱 Seeding disclaimers...");

    const defaultDisclaimers = [
      {
        disclaimer_key: "customer-disclaimer",
        title: "Customer Disclaimer",
        content:
          "By using QuoteCheckIt's services, you acknowledge and agree to the following disclaimer:\n\n" +
          "1. **Quote Accuracy**: While we strive to provide accurate quote information, we cannot guarantee the accuracy, completeness, or reliability of quotes provided by vendors.\n\n" +
          "2. **Vendor Selection**: QuoteCheckIt acts as a platform connecting customers with vendors. We do not endorse or guarantee the quality of services provided by any vendor.\n\n" +
          "3. **Service Quality**: We are not responsible for the quality, timeliness, or completion of services provided by vendors. All transactions and agreements are between you and the vendor.\n\n" +
          "4. **Liability**: QuoteCheckIt shall not be liable for any damages, losses, or expenses arising from your use of our platform or services provided by vendors.\n\n" +
          "5. **Information Accuracy**: While we verify vendor credentials to the best of our ability, we cannot guarantee the accuracy of all vendor information.\n\n" +
          "6. **Third-Party Services**: Our platform may contain links to third-party websites or services. We are not responsible for the content or practices of these third parties.\n\n" +
          "By continuing to use our services, you agree to these terms and acknowledge that you have read and understood this disclaimer.",
        meta_title: "Customer Disclaimer - QuoteCheckIt",
        meta_description:
          "Read our customer disclaimer to understand the terms and limitations of using QuoteCheckIt's platform.",
        meta_keywords: "disclaimer, customer, terms, liability, quote accuracy",
        is_active: true,
        type: "customer",
      },
      {
        disclaimer_key: "vendor-disclaimer",
        title: "Vendor Disclaimer",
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
        meta_title: "Vendor Disclaimer - QuoteCheckIt",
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

      for (const disclaimer of defaultDisclaimers) {
        const existingDisclaimer = await this.disclaimerModel.findOne({
          disclaimer_key: disclaimer.disclaimer_key,
        });

        if (existingDisclaimer) {
          // Update existing disclaimer to ensure it has all required fields
          await this.disclaimerModel.updateOne(
            { disclaimer_key: disclaimer.disclaimer_key },
            {
              $set: {
                title: disclaimer.title,
                content: disclaimer.content,
                meta_title: disclaimer.meta_title,
                meta_description: disclaimer.meta_description,
                meta_keywords: disclaimer.meta_keywords,
                type: disclaimer.type,
                is_active: disclaimer.is_active,
              },
            }
          );
          skippedCount++;
        } else {
          // Insert new disclaimer
          await this.disclaimerModel.create(disclaimer);
          createdCount++;
        }
      }

      console.info(
        `✅ Disclaimers seeding complete: ${createdCount} created, ${skippedCount} already existed`
      );
    } catch (error) {
      console.error("❌ Error seeding disclaimers:", error);
      throw error;
    }
  }
}
