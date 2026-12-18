import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Faq, FaqDocument } from "../schemas/faq.schema";

@Injectable()
export class FaqSeederService {
  constructor(@InjectModel(Faq.name) private faqModel: Model<FaqDocument>) {}

  async seed(): Promise<void> {
    console.info("🌱 Seeding FAQs...");

    const defaultFaqs = [
      {
        question: "How do I get started with QuoteCheckIt?",
        answer:
          "Getting started is easy! Simply sign up for an account, complete your profile, and you can start requesting quotes from our network of verified vendors.",
        category: "Getting Started",
        sort_order: 1,
        is_active: true,
        created_by: "system",
      },
      {
        question: "What types of services can I get quotes for?",
        answer:
          "QuoteCheckIt covers a wide range of services including home improvement, business services, automotive, health & wellness, and many more. Our vendor network is constantly expanding to cover more service categories.",
        category: "Getting Started",
        sort_order: 2,
        is_active: true,
        created_by: "system",
      },
      {
        question: "How do I submit a quote request?",
        answer:
          "After logging in, click on 'Request a Quote' and fill out the form with details about your project. Be as specific as possible to get accurate quotes from vendors.",
        category: "Getting Started",
        sort_order: 3,
        is_active: true,
        created_by: "system",
      },
      {
        question: "How long does it take to receive quotes?",
        answer:
          "Most vendors respond within 24-48 hours. You'll receive notifications when new quotes are available, and you can track the status of your requests in your dashboard.",
        category: "Quotes",
        sort_order: 1,
        is_active: true,
        created_by: "system",
      },
      {
        question: "How do I compare quotes from different vendors?",
        answer:
          "You can view all your quotes in your dashboard, where you can compare prices, services offered, and vendor ratings. We also provide tools to help you make informed decisions.",
        category: "Quotes",
        sort_order: 2,
        is_active: true,
        created_by: "system",
      },
      {
        question: "What if I'm not satisfied with a vendor's work?",
        answer:
          "We have a dispute resolution process in place. If you're not satisfied with the work, you can contact our support team, and we'll help resolve the issue with the vendor.",
        category: "Support",
        sort_order: 1,
        is_active: true,
        created_by: "system",
      },
      {
        question: "How do I contact customer support?",
        answer:
          "You can reach our customer support team through the contact form on our website, email us directly, or use the live chat feature available in your dashboard.",
        category: "Support",
        sort_order: 2,
        is_active: true,
        created_by: "system",
      },
      {
        question: "Is my personal information secure?",
        answer:
          "Yes, we take data security very seriously. All your personal information is encrypted and stored securely. We never share your data with third parties without your consent.",
        category: "Security",
        sort_order: 1,
        is_active: true,
        created_by: "system",
      },
    ];

    try {
      let createdCount = 0;
      let skippedCount = 0;

      for (const faq of defaultFaqs) {
        const result = await this.faqModel.updateOne(
          { question: faq.question },
          {
            $setOnInsert: faq,
          },
          { upsert: true }
        );

        if (result.upsertedCount > 0) {
          createdCount++;
        } else {
          skippedCount++;
        }
      }

      console.info(
        `✅ FAQs seeding complete: ${createdCount} created, ${skippedCount} already existed`
      );
    } catch (error) {
      console.error("❌ Error seeding FAQs:", error);
      throw error;
    }
  }
}
