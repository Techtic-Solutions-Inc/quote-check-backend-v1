import { Injectable } from "@nestjs/common";
import { MailerService } from "@nestjs-modules/mailer";
import { ConfigService } from "@nestjs/config";
import { EmailQueueService } from "../queues/email-queue.service";

export interface EmailVerificationData {
  email: string;
  firstName: string;
  lastName: string;
  verificationToken: string;
  verificationUrl: string;
  role?: string;
  /** When true, email shows "set your password" messaging (admin-invited vendor) */
  isAdminVendorInvite?: boolean;
}

export interface PasswordResetData {
  email: string;
  resetToken: string;
  resetUrl: string;
}

export interface AdminNotificationData {
  adminEmail: string;
  adminName: string;
  notificationType:
    | "customer_registration"
    | "vendor_registration"
    | "successful_payment"
    | "high_volume_quote_upload"
    | "ai_analysis_failure";
  customerName?: string;
  customerEmail?: string;
  vendorName?: string;
  vendorEmail?: string;
  businessName?: string;
  businessLicenseNumber?: string;
  serviceCategories?: string;
  /** Lead source when notificationType is vendor_registration */
  referredBy?: string;
  registrationDate?: string;
  ipAddress?: string;
  status?: string;
  uploadCount?: number;
  timePeriod?: string;
  errorMessage?: string;
  quoteId?: string;
}

export interface AccountRestorationData {
  email: string;
  firstName: string;
  lastName: string;
  restoredAt: string;
}

export interface AccountSuspensionData {
  email: string;
  firstName: string;
  lastName: string;
  suspensionReason: string;
}

export interface VendorApprovalData {
  email: string;
  firstName: string;
  lastName: string;
  businessName: string;
  businessLicenseNumber: string;
  serviceCategories: string;
}

export interface VendorRejectionData {
  email: string;
  firstName: string;
  lastName: string;
  businessName: string;
  businessLicenseNumber: string;
  rejectionReason: string;
}

export interface UpgradePaymentFailedData {
  email: string;
  firstName: string;
  lastName: string;
  payment_error_message?: string;
}

export interface RecurringPaymentFailedData {
  email: string;
  firstName: string;
  lastName: string;
  payment_error_message?: string;
}

export interface CustomerBidApprovalPaymentFailedData {
  email: string;
  firstName: string;
  lastName: string;
  payment_error_message?: string;
}

export interface VendorBidApprovalPaymentFailedData {
  email: string;
  firstName: string;
  lastName: string;
  payment_error_message?: string;
}

export interface PaymentSuccessData {
  email: string;
  firstName: string;
  lastName: string;
  planName: string;
  amount: string;
  transactionId: string;
  paymentDate: string;
}

export interface PaymentSuccessAdminNotificationData {
  adminEmail: string;
  adminName: string;
  customerName: string;
  customerEmail: string;
  planName: string;
  amount: string;
  transactionId: string;
  paymentDate: string;
  paymentType: string;
}

export interface PaymentFailureAdminNotificationData {
  adminEmail: string;
  adminName: string;
  customerName: string;
  customerEmail: string;
  planName: string;
  amount: string;
  transactionId: string;
  paymentDate: string;
  paymentType: string;
  errorMessage: string;
}

@Injectable()
export class EmailService {
  constructor(
    private mailerService: MailerService,
    private configService: ConfigService,
    private emailQueueService: EmailQueueService
  ) {}

  /**
   * Send email verification email to user (queued)
   * @param data Email verification data including token and user details
   */
  async sendVerificationEmail(data: EmailVerificationData): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "verification",
        data: data,
      });
      console.log(`Verification email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue verification email:", error);
    }
  }

  /**
   * Send password reset email (queued)
   * @param data Password reset data including token and reset URL
   */
  async sendPasswordResetEmail(data: PasswordResetData): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob(
        {
          type: "password-reset",
          data: data,
        },
        {
          priority: 10, // High priority for password resets
        }
      );
      console.log(`Password reset email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue password reset email:", error);
    }
  }

  /**
   * Send admin notification email based on notification type and preferences (queued)
   * @param data Admin notification data
   * @param adminPreferences Admin notification preferences
   */
  async sendAdminNotificationEmail(
    data: AdminNotificationData,
    adminPreferences: {
      send_email_enabled: boolean;
      customer_registration: boolean;
      vendor_registration: boolean;
      successful_payment: boolean;
      payment_failure: boolean;
      high_volume_quote_upload: boolean;
      ai_analysis_failure: boolean;
    }
  ): Promise<void> {
    try {
      // Check if email notifications are enabled (master toggle)
      if (!adminPreferences.send_email_enabled) {
        console.log(
          "Admin email notifications are disabled (master toggle off)"
        );
        return;
      }

      // Check specific notification type preference
      const isNotificationEnabled = this.isNotificationEnabled(
        data.notificationType,
        adminPreferences
      );
      if (!isNotificationEnabled) {
        console.log(
          `Admin ${data.notificationType} notifications are disabled`
        );
        return;
      }

      await this.emailQueueService.addEmailJob({
        type: "admin-notification",
        data: data,
        adminPreferences: adminPreferences,
      });
      console.log(
        `Admin notification email queued for ${data.adminEmail} (${data.notificationType})`
      );
    } catch (error) {
      console.error("Failed to queue admin notification email:", error);
    }
  }

  /**
   * Check if specific notification type is enabled
   * @param notificationType Type of notification
   * @param preferences Admin notification preferences
   * @returns boolean indicating if notification is enabled
   */
  private isNotificationEnabled(
    notificationType: string,
    preferences: {
      send_email_enabled: boolean;
      customer_registration: boolean;
      vendor_registration: boolean;
      successful_payment: boolean;
      payment_failure: boolean;
      high_volume_quote_upload: boolean;
      ai_analysis_failure: boolean;
    }
  ): boolean {
    if (!preferences.send_email_enabled) {
      return false;
    }

    switch (notificationType) {
      case "customer_registration":
        return preferences.customer_registration;
      case "vendor_registration":
        return preferences.vendor_registration;
      case "successful_payment":
        return preferences.successful_payment;
      case "payment_failure":
        return preferences.payment_failure;
      case "high_volume_quote_upload":
        return preferences.high_volume_quote_upload;
      case "ai_analysis_failure":
        return preferences.ai_analysis_failure;
      default:
        return false;
    }
  }

  /**
   * Send account restoration confirmation email (queued)
   * @param data Account restoration data including user details
   */
  async sendAccountRestorationEmail(
    data: AccountRestorationData
  ): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "account-restoration",
        data: data,
      });
      console.log(`Account restoration email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue account restoration email:", error);
    }
  }

  /**
   * Send account suspension notification email (queued)
   * @param data Account suspension data including user details and reason
   */
  async sendAccountSuspensionEmail(data: AccountSuspensionData): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "account-suspension",
        data: data,
      });
      console.log(`Account suspension email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue account suspension email:", error);
    }
  }

  /**
   * Send vendor approval notification email (queued)
   * @param data Vendor approval data including business details
   */
  async sendVendorApprovalEmail(data: VendorApprovalData): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "vendor-approval",
        data: data,
      });
      console.log(`Vendor approval email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue vendor approval email:", error);
    }
  }

  /**
   * Send vendor rejection notification email (queued)
   * @param data Vendor rejection data including business details and reason
   */
  async sendVendorRejectionEmail(data: VendorRejectionData): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "vendor-rejection",
        data: data,
      });
      console.log(`Vendor rejection email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue vendor rejection email:", error);
    }
  }

  /**
   * Send upgrade payment failed notification email (queued)
   * @param data Upgrade payment failed data including user details and error
   */
  async sendUpgradePaymentFailedEmail(
    data: UpgradePaymentFailedData
  ): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "upgrade-payment-failed",
        data: data,
      });
      console.log(`Upgrade payment failed email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue upgrade payment failed email:", error);
    }
  }

  /**
   * Send recurring payment failed notification email (queued)
   * @param data Recurring payment failed data including user details and error
   */
  async sendRecurringPaymentFailedEmail(
    data: RecurringPaymentFailedData
  ): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "recurring-payment-failed",
        data: data,
      });
      console.log(`Recurring payment failed email queued for ${data.email}`);
    } catch (error) {
      console.error("Failed to queue recurring payment failed email:", error);
    }
  }

  /**
   * Send customer bid approval payment failed notification email (queued)
   * @param data Customer bid approval payment failed data including user details and error
   */
  async sendCustomerBidApprovalPaymentFailedEmail(
    data: CustomerBidApprovalPaymentFailedData
  ): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "customer-bid-approval-payment-failed",
        data: data,
      });
      console.log(
        `Customer bid approval payment failed email queued for ${data.email}`
      );
    } catch (error) {
      console.error(
        "Failed to queue customer bid approval payment failed email:",
        error
      );
    }
  }

  /**
   * Send vendor bid approval payment failed notification email (queued)
   * @param data Vendor bid approval payment failed data including user details and error
   */
  async sendVendorBidApprovalPaymentFailedEmail(
    data: VendorBidApprovalPaymentFailedData
  ): Promise<void> {
    try {
      await this.emailQueueService.addEmailJob({
        type: "vendor-bid-approval-payment-failed",
        data: data,
      });
      console.log(
        `Vendor bid approval payment failed email queued for ${data.email}`
      );
    } catch (error) {
      console.error(
        "Failed to queue vendor bid approval payment failed email:",
        error
      );
    }
  }

  /**
   * Send payment success notification email to customer (queued)
   * @param data Payment success data including transaction details
   */
  async sendPaymentSuccessEmail(data: PaymentSuccessData): Promise<void> {
    try {
      // Use transaction ID as deduplication key to prevent duplicate emails
      const deduplicationKey = `payment_success_${data.transactionId}`;

      await this.emailQueueService.addEmailJob(
        {
          type: "payment-success",
          data: data,
        },
        undefined,
        deduplicationKey
      );
      console.log(
        `Payment success email queued for ${data.email} (transaction: ${data.transactionId})`
      );
    } catch (error) {
      console.error("Failed to queue payment success email:", error);
    }
  }

  /**
   * Send payment success notification email to admin (queued)
   * @param data Payment success admin notification data
   * @param adminPreferences Admin notification preferences
   */
  async sendPaymentSuccessAdminNotificationEmail(
    data: PaymentSuccessAdminNotificationData,
    adminPreferences: {
      send_email_enabled: boolean;
      successful_payment: boolean;
    }
  ): Promise<void> {
    try {
      // Check if email notifications are enabled (master toggle)
      if (!adminPreferences.send_email_enabled) {
        console.log(
          "Admin email notifications are disabled (master toggle off)"
        );
        return;
      }

      // Check specific notification type preference
      if (!adminPreferences.successful_payment) {
        console.log("Admin successful_payment notifications are disabled");
        return;
      }

      // Use transaction ID and admin email as deduplication key
      const deduplicationKey = `payment_success_admin_${data.transactionId}_${data.adminEmail}`;

      await this.emailQueueService.addEmailJob(
        {
          type: "payment-success-admin",
          data: data,
          adminPreferences: adminPreferences,
        },
        undefined,
        deduplicationKey
      );
      console.log(
        `Payment success admin notification email queued for ${data.adminEmail} (transaction: ${data.transactionId})`
      );
    } catch (error) {
      console.error(
        "Failed to queue payment success admin notification email:",
        error
      );
    }
  }

  /**
   * Send payment failure notification email to admin (queued)
   * @param data Payment failure admin notification data
   * @param adminPreferences Admin notification preferences
   */
  async sendPaymentFailureAdminNotificationEmail(
    data: PaymentFailureAdminNotificationData,
    adminPreferences: {
      send_email_enabled: boolean;
      payment_failure: boolean;
    }
  ): Promise<void> {
    try {
      // Check if email notifications are enabled (master toggle)
      if (!adminPreferences.send_email_enabled) {
        console.log(
          "Admin email notifications are disabled (master toggle off)"
        );
        return;
      }

      // Check specific notification type preference
      if (!adminPreferences.payment_failure) {
        console.log("Admin payment_failure notifications are disabled");
        return;
      }

      await this.emailQueueService.addEmailJob({
        type: "payment-failure-admin",
        data: data,
        adminPreferences: adminPreferences,
      });
      console.log(
        `Payment failure admin notification email queued for ${data.adminEmail}`
      );
    } catch (error) {
      console.error(
        "Failed to queue payment failure admin notification email:",
        error
      );
    }
  }

  /**
   * Generic method to send emails with custom templates (queued)
   * @param emailData Email configuration data
   */
  async sendMail(emailData: {
    to: string;
    subject: string;
    template: string;
    context: any;
  }): Promise<void> {
    try {
      const job = await this.emailQueueService.addEmailJob({
        type: "generic",
        data: emailData,
      });
      console.log(
        `Generic email queued for ${emailData.to}, job ID: ${job.id}`
      );
    } catch (error) {
      console.error("Failed to queue email:", error);
      throw error; // Re-throw to allow caller to handle
    }
  }
}
