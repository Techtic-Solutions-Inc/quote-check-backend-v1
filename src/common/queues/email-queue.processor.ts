import { Processor, Process } from "@nestjs/bull";
import { Logger } from "@nestjs/common";
import { Job } from "bull";
import { MailerService } from "@nestjs-modules/mailer";
import { ConfigService } from "@nestjs/config";
import {
  EmailVerificationData,
  PasswordResetData,
  AdminNotificationData,
  AccountRestorationData,
  AccountSuspensionData,
  VendorApprovalData,
  VendorRejectionData,
  UpgradePaymentFailedData,
  RecurringPaymentFailedData,
  CustomerBidApprovalPaymentFailedData,
  VendorBidApprovalPaymentFailedData,
  PaymentSuccessData,
  PaymentSuccessAdminNotificationData,
  PaymentFailureAdminNotificationData,
} from "../services/email.service";

export interface EmailJobData {
  type:
    | "verification"
    | "password-reset"
    | "admin-notification"
    | "account-restoration"
    | "account-suspension"
    | "vendor-approval"
    | "vendor-rejection"
    | "upgrade-payment-failed"
    | "recurring-payment-failed"
    | "customer-bid-approval-payment-failed"
    | "vendor-bid-approval-payment-failed"
    | "payment-success"
    | "payment-success-admin"
    | "payment-failure-admin"
    | "generic";
  data: any;
  adminPreferences?: any;
}

@Processor("email-queue")
export class EmailQueueProcessor {
  private readonly logger = new Logger(EmailQueueProcessor.name);

  constructor(
    private readonly mailer_service: MailerService,
    private readonly config_service: ConfigService,
  ) {}

  @Process("send-email")
  async handleEmail(job: Job<EmailJobData>) {
    this.logger.log(`Processing email job ${job.id} of type ${job.data.type}`);

    try {
      const logo_url =
        this.config_service.get<string>("LOGO_URL") ||
        "https://quotecheckit.com/logo.png";
      const current_year = new Date().getFullYear();

      switch (job.data.type) {
        case "verification": {
          const data = job.data.data as EmailVerificationData;
          const isAdminVendorInvite = data.isAdminVendorInvite === true;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: isAdminVendorInvite
              ? "Set Your Password - QuoteCheckIt.com"
              : "Verify Your Email Address - QuoteCheckIt.com",
            template: "./email-verification",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              verificationUrl: data.verificationUrl,
              logoUrl: logo_url,
              currentYear: current_year,
              isAdminVendorInvite,
            },
          });
          break;
        }

        case "password-reset": {
          const data = job.data.data as PasswordResetData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Reset Your Password - QuoteCheckIt.com",
            template: "./password-reset",
            context: {
              resetUrl: data.resetUrl,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "admin-notification": {
          const data = job.data.data as AdminNotificationData;
          const template_map = {
            customer_registration: "./customer-registration-notification",
            vendor_registration: "./vendor-registration-notification",
            successful_payment: "./payment-success-admin-notification",
          };

          await this.mailer_service.sendMail({
            to: data.adminEmail,
            subject: `New ${data.notificationType.replace(/_/g, " ").replace(/\b\w/g, (l) => l.toUpperCase())} - QuoteCheckIt.com`,
            template:
              template_map[data.notificationType] ||
              "./customer-registration-notification",
            context: {
              adminName: data.adminName,
              customerName: data.customerName,
              customerEmail: data.customerEmail,
              vendorName: data.vendorName,
              vendorEmail: data.vendorEmail,
              businessName: data.businessName,
              businessLicenseNumber: data.businessLicenseNumber,
              serviceCategories: data.serviceCategories,
              referredBy: data.referredBy,
              registrationDate: data.registrationDate,
              ipAddress: data.ipAddress,
              status: data.status,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "account-restoration": {
          const data = job.data.data as AccountRestorationData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Account Restored - QuoteCheckIt.com",
            template: "./account-restoration",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              restoredAt: data.restoredAt,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "account-suspension": {
          const data = job.data.data as AccountSuspensionData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Account Suspended - QuoteCheckIt.com",
            template: "./account-suspension",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              suspensionReason: data.suspensionReason,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "vendor-approval": {
          const data = job.data.data as VendorApprovalData;
          const vendor_frontend_url =
            this.config_service.get<string>("VENDOR_FRONTEND_URL") ||
            this.config_service.get<string>("FRONTEND_URL") ||
            "http://23.239.4.160:4558";
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Vendor Account Approved - QuoteCheckIt.com",
            template: "./vendor-approval-notification",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              businessName: data.businessName,
              businessLicenseNumber: data.businessLicenseNumber,
              serviceCategories: data.serviceCategories,
              vendorDashboardUrl: `${vendor_frontend_url}/vendor/dashboard`,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "vendor-rejection": {
          const data = job.data.data as VendorRejectionData;
          const vendor_frontend_url =
            this.config_service.get<string>("VENDOR_FRONTEND_URL") ||
            this.config_service.get<string>("FRONTEND_URL") ||
            "http://23.239.4.160:4558";
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Vendor Account Application Update - QuoteCheckIt.com",
            template: "./vendor-rejection-notification",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              businessName: data.businessName,
              businessLicenseNumber: data.businessLicenseNumber,
              rejectionReason: data.rejectionReason,
              vendorDashboardUrl: `${vendor_frontend_url}/vendor/dashboard`,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "upgrade-payment-failed": {
          const data = job.data.data as UpgradePaymentFailedData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Upgrade Payment Failed - QuoteCheckIt.com",
            template: "./upgrade-payment-failed",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              paymentErrorMessage:
                data.payment_error_message || "Payment processing failed",
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "recurring-payment-failed": {
          const data = job.data.data as RecurringPaymentFailedData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Subscription Payment Failed - QuoteCheckIt.com",
            template: "./recurring-payment-failed",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              paymentErrorMessage:
                data.payment_error_message || "Payment processing failed",
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "customer-bid-approval-payment-failed": {
          const data = job.data.data as CustomerBidApprovalPaymentFailedData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Bid Approval Payment Failed - QuoteCheckIt.com",
            template: "./customer-bid-approval-payment-failed",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              paymentErrorMessage:
                data.payment_error_message || "Payment processing failed",
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "vendor-bid-approval-payment-failed": {
          const data = job.data.data as VendorBidApprovalPaymentFailedData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Bid Approval Payment Failed - QuoteCheckIt.com",
            template: "./vendor-bid-approval-payment-failed",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              paymentErrorMessage:
                data.payment_error_message || "Payment processing failed",
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "payment-success": {
          const data = job.data.data as PaymentSuccessData;
          await this.mailer_service.sendMail({
            to: data.email,
            subject: "Payment Successful - QuoteCheckIt.com",
            template: "./payment-success",
            context: {
              firstName: data.firstName,
              lastName: data.lastName,
              planName: data.planName,
              amount: data.amount,
              transactionId: data.transactionId,
              paymentDate: data.paymentDate,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "payment-success-admin": {
          const data = job.data.data as PaymentSuccessAdminNotificationData;
          const adminDashboardUrl =
            this.config_service.get<string>("ADMIN_DASHBOARD_URL") ||
            this.config_service.get<string>("FRONTEND_URL") + "/admin" ||
            "https://quotecheckit.com/admin";

          await this.mailer_service.sendMail({
            to: data.adminEmail,
            subject: "New Payment Received - QuoteCheckIt.com",
            template: "./payment-success-admin-notification",
            context: {
              adminName: data.adminName,
              customerName: data.customerName,
              customerEmail: data.customerEmail,
              planName: data.planName,
              amount: data.amount,
              transactionId: data.transactionId,
              paymentDate: data.paymentDate,
              paymentType: data.paymentType,
              adminDashboardUrl: adminDashboardUrl,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "payment-failure-admin": {
          const data = job.data.data as PaymentFailureAdminNotificationData;
          const adminDashboardUrl =
            this.config_service.get<string>("ADMIN_DASHBOARD_URL") ||
            this.config_service.get<string>("FRONTEND_URL") + "/admin" ||
            "https://quotecheckit.com/admin";

          await this.mailer_service.sendMail({
            to: data.adminEmail,
            subject: "Payment Failure Alert - QuoteCheckIt.com",
            template: "./payment-failure-admin-notification",
            context: {
              adminName: data.adminName,
              customerName: data.customerName,
              customerEmail: data.customerEmail,
              planName: data.planName,
              amount: data.amount,
              transactionId: data.transactionId,
              paymentDate: data.paymentDate,
              paymentType: data.paymentType,
              errorMessage: data.errorMessage,
              adminDashboardUrl: adminDashboardUrl,
              logoUrl: logo_url,
              currentYear: current_year,
            },
          });
          break;
        }

        case "generic": {
          const email_data = job.data.data;
          this.logger.log(
            `Sending generic email to ${email_data.to} using template ${email_data.template}`,
          );
          try {
            await this.mailer_service.sendMail({
              to: email_data.to,
              subject: email_data.subject,
              template: email_data.template,
              context: {
                ...email_data.context,
                logoUrl: logo_url,
                currentYear: current_year,
              },
            });
            this.logger.log(
              `Generic email sent successfully to ${email_data.to}`,
            );
          } catch (mailError) {
            this.logger.error(
              `Failed to send generic email to ${email_data.to}: ${mailError.message}`,
              mailError.stack,
            );
            throw mailError;
          }
          break;
        }

        default:
          this.logger.error(`Unknown email type: ${job.data.type}`);
          throw new Error(`Unknown email type: ${job.data.type}`);
      }

      this.logger.log(`Email job ${job.id} completed successfully`);
      return { success: true };
    } catch (error) {
      this.logger.error(
        `Failed to process email job ${job.id}:`,
        error.message,
      );
      throw error;
    }
  }
}
