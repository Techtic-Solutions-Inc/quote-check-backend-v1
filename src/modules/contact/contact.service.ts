import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import {
  ContactForm,
  ContactFormDocument,
} from "../../database/schemas/contact-form.schema";
import {
  ContactFormDto,
  ContactFormResponseDto,
  AdminReplyDto,
  AdminReplyResponseDto,
} from "./dto/contact-form.dto";
import { EmailService } from "../../common/services/email.service";
import { ConfigService } from "@nestjs/config";

export interface ContactFormEmailData {
  name: string;
  email: string;
  subject?: string;
  message: string;
  timestamp: string;
  referenceId: string;
  ipAddress: string;
}

export interface ContactFormReplyEmailData {
  name: string;
  email: string;
  originalSubject?: string;
  originalMessage: string;
  adminReply: string;
  timestamp: string;
  referenceId: string;
}

@Injectable()
export class ContactFormService {
  private readonly logger = new Logger(ContactFormService.name);

  constructor(
    @InjectModel(ContactForm.name)
    private contactFormModel: Model<ContactFormDocument>,
    private emailService: EmailService,
    private configService: ConfigService
  ) {}

  /**
   * Submit a new contact form
   * @param contactFormDto Contact form data
   * @returns Promise<ContactFormResponseDto>
   */
  async submitContactForm(
    contactFormDto: ContactFormDto
  ): Promise<ContactFormResponseDto> {
    try {
      // Create contact form record
      const contactForm = new this.contactFormModel({
        name: contactFormDto.name,
        email: contactFormDto.email,
        subject: contactFormDto.subject || "Website Inquiry",
        message: contactFormDto.message,
        ip_address: contactFormDto.ip_address,
        is_processed: false,
      });

      const savedContactForm = await contactForm.save();
      this.logger.log(
        `Contact form submitted with ID: ${savedContactForm._id}`
      );

      // Generate reference ID for tracking
      const referenceId = `CF-${savedContactForm._id.toString().slice(-8).toUpperCase()}`;

      // Send confirmation email to user
      await this.sendConfirmationEmail({
        name: contactFormDto.name,
        email: contactFormDto.email,
        subject: contactFormDto.subject || "Website Inquiry",
        message: contactFormDto.message,
        timestamp: new Date().toLocaleString(),
        referenceId,
        ipAddress: contactFormDto.ip_address,
      });

      // Send notification email to admin team
      await this.sendAdminNotification({
        name: contactFormDto.name,
        email: contactFormDto.email,
        subject: contactFormDto.subject || "Website Inquiry",
        message: contactFormDto.message,
        timestamp: new Date().toLocaleString(),
        referenceId,
        ipAddress: contactFormDto.ip_address,
      });

      return {
        message: "Thank you for your message. We'll get back to you soon!",
        timestamp: new Date(),
      };
    } catch (error) {
      this.logger.error("Error submitting contact form:", error);
      throw new Error("Failed to submit contact form. Please try again.");
    }
  }

  /**
   * Send confirmation email to the user who submitted the form
   * @param data Contact form email data
   */
  private async sendConfirmationEmail(
    data: ContactFormEmailData
  ): Promise<void> {
    try {
      const logoUrl =
        this.configService.get<string>("LOGO_URL") ||
        `${this.configService.get<string>("BACKEND_URL") || "http://localhost:5000"}/static/full_logo.svg`;

      const websiteUrl =
        this.configService.get<string>("FRONTEND_URL") ||
        "https://quotecheck.com";
      const supportEmail =
        this.configService.get<string>("SUPPORT_EMAIL") ||
        "support@quotecheck.com";

      await this.emailService.sendMail({
        to: data.email,
        subject: "Thank You for Contacting QuoteCheckIt.com",
        template: "contact-form-confirmation",
        context: {
          name: data.name,
          subject: data.subject,
          timestamp: data.timestamp,
          referenceId: data.referenceId,
          currentYear: new Date().getFullYear(),
          logoUrl,
          websiteUrl,
          supportEmail,
        },
      });

      this.logger.log(`Confirmation email sent to: ${data.email}`);
    } catch (error) {
      this.logger.error("Error sending confirmation email:", error);
      // Don't throw error to avoid breaking the main flow
    }
  }

  /**
   * Send notification email to admin team
   * @param data Contact form email data
   */
  private async sendAdminNotification(
    data: ContactFormEmailData
  ): Promise<void> {
    try {
      const adminEmail =
        this.configService.get<string>("ADMIN_EMAIL") || "admin@quotecheck.com";
      const adminDashboardUrl =
        this.configService.get<string>("ADMIN_DASHBOARD_URL") ||
        "https://admin.quotecheck.com";
      const logoUrl =
        this.configService.get<string>("LOGO_URL") ||
        `${this.configService.get<string>("BACKEND_URL") || "http://localhost:5000"}/static/full_logo.svg`;

      await this.emailService.sendMail({
        to: adminEmail,
        subject: `New Contact Form Submission - ${data.referenceId}`,
        template: "contact-form-notification",
        context: {
          name: data.name,
          email: data.email,
          subject: data.subject,
          message: data.message,
          timestamp: data.timestamp,
          referenceId: data.referenceId,
          ipAddress: data.ipAddress,
          currentYear: new Date().getFullYear(),
          adminDashboardUrl,
          logoUrl,
        },
      });

      this.logger.log(
        `Admin notification sent for contact form: ${data.referenceId}`
      );
    } catch (error) {
      this.logger.error("Error sending admin notification:", error);
      // Don't throw error to avoid breaking the main flow
    }
  }

  /**
   * Get all contact form submissions (for admin use)
   * @param page Page number for pagination
   * @param limit Number of items per page
   * @param search Search term to filter by name, email, subject, or message
   * @returns Promise with paginated contact forms
   */
  async getContactForms(page: number = 1, limit: number = 10, search?: string) {
    const skip = (page - 1) * limit;

    // Build search query
    let searchQuery = {};
    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), "i"); // Case-insensitive search
      searchQuery = {
        $or: [
          { name: searchRegex },
          { email: searchRegex },
          { subject: searchRegex },
          { message: searchRegex },
        ],
      };
    }

    const [contactForms, total] = await Promise.all([
      this.contactFormModel
        .find(searchQuery)
        .sort({ created_at: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.contactFormModel.countDocuments(searchQuery).exec(),
    ]);

    return {
      contactForms,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
      search: search || null,
    };
  }

  /**
   * Mark contact form as processed
   * @param id Contact form ID
   */
  async markAsProcessed(id: string): Promise<void> {
    await this.contactFormModel.findByIdAndUpdate(new Types.ObjectId(id), {
      is_processed: true,
      processed_at: new Date(),
    });

    this.logger.log(`Contact form ${id} marked as processed`);
  }

  /**
   * Mark contact form as unprocessed
   * @param id Contact form ID
   */
  async markAsUnprocessed(id: string): Promise<void> {
    const contactForm = await this.contactFormModel.findById(
      new Types.ObjectId(id)
    );

    if (!contactForm) {
      throw new Error("Contact form not found");
    }

    await this.contactFormModel.findByIdAndUpdate(new Types.ObjectId(id), {
      is_processed: false,
      processed_at: null,
      admin_reply: null,
      replied_at: null,
      replied_by: null,
    });

    this.logger.log(`Contact form ${id} marked as unprocessed`);
  }

  /**
   * Get contact form by ID
   * @param id Contact form ID
   * @returns Contact form document
   */
  async getContactFormById(id: string): Promise<ContactFormDocument | null> {
    return this.contactFormModel.findById(new Types.ObjectId(id)).exec();
  }

  /**
   * Reply to a contact form submission
   * @param id Contact form ID
   * @param adminReplyDto Admin reply data
   * @param adminName Name of the admin replying
   * @returns Promise<AdminReplyResponseDto>
   */
  async replyToContactForm(
    id: string,
    adminReplyDto: AdminReplyDto,
    adminName: string
  ): Promise<AdminReplyResponseDto> {
    try {
      const contactForm = await this.contactFormModel.findById(
        new Types.ObjectId(id)
      );

      if (!contactForm) {
        throw new Error("Contact form not found");
      }

      // Update contact form with reply
      const updatedContactForm = await this.contactFormModel.findByIdAndUpdate(
        new Types.ObjectId(id),
        {
          admin_reply: adminReplyDto.admin_reply,
          replied_at: new Date(),
          replied_by: adminName,
          is_processed: true,
          processed_at: new Date(),
        },
        { new: true }
      );

      // Generate reference ID for tracking
      const referenceId = `CF-${contactForm._id.toString().slice(-8).toUpperCase()}`;

      // Send reply email to customer
      await this.sendReplyEmail({
        name: contactForm.name,
        email: contactForm.email,
        originalSubject: contactForm.subject,
        originalMessage: contactForm.message,
        adminReply: adminReplyDto.admin_reply,
        timestamp: new Date().toLocaleString(),
        referenceId,
      });

      this.logger.log(
        `Reply sent for contact form ${id} by admin: ${adminName}`
      );

      return {
        message: "Reply sent successfully to customer",
        replied_at: new Date(),
      };
    } catch (error) {
      this.logger.error("Error replying to contact form:", error);
      throw new Error("Failed to send reply. Please try again.");
    }
  }

  /**
   * Send reply email to the customer
   * @param data Contact form reply email data
   */
  private async sendReplyEmail(data: ContactFormReplyEmailData): Promise<void> {
    try {
      const logoUrl =
        this.configService.get<string>("LOGO_URL") ||
        `${this.configService.get<string>("BACKEND_URL") || "http://localhost:5000"}/static/full_logo.svg`;

      const websiteUrl =
        this.configService.get<string>("FRONTEND_URL") ||
        "https://quotecheck.com";
      const supportEmail =
        this.configService.get<string>("SUPPORT_EMAIL") ||
        "support@quotecheck.com";

      await this.emailService.sendMail({
        to: data.email,
        subject: `Re: ${data.originalSubject || "Your Inquiry"} - ${data.referenceId}`,
        template: "contact-form-reply",
        context: {
          name: data.name,
          originalSubject: data.originalSubject,
          originalMessage: data.originalMessage,
          adminReply: data.adminReply,
          timestamp: data.timestamp,
          referenceId: data.referenceId,
          currentYear: new Date().getFullYear(),
          logoUrl,
          websiteUrl,
          supportEmail,
        },
      });

      this.logger.log(`Reply email sent to: ${data.email}`);
    } catch (error) {
      this.logger.error("Error sending reply email:", error);
      // Don't throw error to avoid breaking the main flow
    }
  }
}
