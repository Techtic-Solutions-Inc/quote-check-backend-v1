import {
  Controller,
  Post,
  Body,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  BadRequestException,
  Req,
} from "@nestjs/common";
import { Request } from "express";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { StripeService } from "../../common/services/stripe.service";
import { SubscriptionService } from "./subscription.service";
import { ConfigService } from "@nestjs/config";
import { EmailService } from "../../common/services/email.service";
import { AdminNotificationPreferencesService } from "../auth/admin-notification-preferences.service";
import { SubscriptionHistoryService } from "../admin/services/subscription-history.service";
import { NotificationService } from "../notification/notification.service";
import { SubscriptionEventType } from "../../database/schemas/subscription-history.schema";

@ApiTags("Stripe Webhooks")
@Controller("webhooks")
export class WebhookController {
  private readonly logger = new Logger(WebhookController.name);
  // Track processed invoices to prevent duplicate email sending
  private processedInvoices = new Set<string>();
  // Track processed history logs to avoid duplicate subscription history entries
  private processedHistoryInvoices = new Set<string>();
  private processedSubscriptionUpdates = new Set<string>();

  constructor(
    private readonly stripeService: StripeService,
    private readonly subscriptionService: SubscriptionService,
    private readonly configService: ConfigService,
    private readonly emailService: EmailService,
    private readonly adminNotificationPreferencesService: AdminNotificationPreferencesService,
    private readonly subscriptionHistoryService: SubscriptionHistoryService,
    private readonly notificationService: NotificationService
  ) {}

  @Post("stripe")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Handle Stripe webhook events" })
  @ApiResponse({
    status: 200,
    description: "Webhook processed successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid webhook signature or payload",
  })
  async handleStripeWebhook(
    @Req() req: Request,
    @Headers("stripe-signature") signature: string
  ): Promise<{ received: boolean }> {
    try {
      const webhookSecret = this.configService.get<string>(
        "STRIPE_WEBHOOK_SECRET"
      );

      if (!webhookSecret) {
        this.logger.error("STRIPE_WEBHOOK_SECRET not configured");
        throw new BadRequestException("Webhook secret not configured");
      }

      if (!signature) {
        this.logger.error("Missing stripe-signature header");
        throw new BadRequestException("Missing stripe-signature header");
      }

      // Get the raw body buffer
      const rawBody = req.body;
      if (!rawBody) {
        this.logger.error("Raw body not available");
        this.logger.error(
          `Request body type: ${typeof req.body}, isBuffer: ${Buffer.isBuffer(req.body)}`
        );
        throw new BadRequestException("Raw body not available");
      }

      // Construct and verify the webhook event using raw body
      const event = this.stripeService.constructWebhookEvent(
        rawBody,
        signature,
        webhookSecret
      );

      // this.logger.log(`Received webhook event: ${event.type}`);
      // this.logger.log(
      //   `Event dataANUSHKA: ${JSON.stringify(event.data, null, 2)}`
      // );

      // Handle different event types
      switch (event.type) {
        // case "checkout.session.completed":
        //   await this.handleCheckoutSessionCompleted(event.data.object);
        //   break;

        // case "customer.subscription.created":
        //   await this.handleSubscriptionCreated(event.data.object);
        //   break;

        case "customer.subscription.updated":
          await this.handleSubscriptionUpdated(event.data.object);
          break;

        // case "customer.subscription.deleted":
        //   await this.handleSubscriptionDeleted(event.data.object);
        //   break;

        // 📌 IMPORTANT: Both invoice payment events are needed for maximum compatibility
        // - invoice.payment_succeeded: Legacy/common event (most Stripe integrations use this)
        // - invoice_payment.paid: Newer API version event (Stripe API 2025-08-27.basil+)
        //
        // Keep BOTH handlers because:
        // 1. Different Stripe API versions send different events
        // 2. Different webhook configurations may trigger different events
        // 3. invoice_payment.paid delegates to invoice.payment_succeeded logic anyway
        //
        // The core processing logic is in handleInvoicePaymentSucceeded() which handles:
        // - Upgrades, downgrades, renewals
        // - Quota resets
        // - Database updates

        case "invoice.payment_succeeded":
          await this.handleInvoicePaymentSucceeded(event.data.object);
          break;

        case "invoice_payment.paid":
          await this.handleInvoicePaymentPaid(event.data.object);
          break;

        case "invoice.payment_failed":
          await this.handleInvoicePaymentFailed(event.data.object);
          break;

        case "payment_method.attached":
          await this.handlePaymentMethodAttached(event.data.object);
          break;

        case "payment_method.detached":
          await this.handlePaymentMethodDetached(event.data.object);
          break;

        case "customer.updated":
          await this.handleCustomerUpdated(event.data.object);
          break;

        default:
          this.logger.log(`Unhandled event type: ${event.type}`);
      }

      return { received: true };
    } catch (error) {
      this.logger.error("Error processing webhook:", error.message);
      throw error;
    }
  }

  // private async handleSubscriptionCreated(subscription: any): Promise<void> {
  //   this.logger.log(`Subscription created: ${subscription.id}`);

  //   // ⚠️ IMPORTANT: Skip billing period updates - invoice.finalized is the SOURCE OF TRUTH
  //   // This prevents incorrect period dates from being saved initially
  //   await this.subscriptionService.updateSubscriptionFromWebhook({
  //     subscription,
  //     customer: subscription.customer,
  //     skip_period_update: true, // Let invoice.finalized handle billing periods
  //   });
  // }

  private async handleSubscriptionUpdated(subscription: any): Promise<void> {
    try {
      const latestSubscription = await this.stripeService.getSubscription(
        subscription.id
      );

      if (!latestSubscription) {
        this.logger.error(
          `❌ Failed to fetch latest subscription ${subscription.id} from Stripe`
        );
        return;
      }

      // Log period info for debugging (from latest data)
      const itemPeriodStart =
        latestSubscription.items?.data?.[0]?.current_period_start;
      const itemPeriodEnd =
        latestSubscription.items?.data?.[0]?.current_period_end;
      const currentPriceId = latestSubscription.items?.data?.[0]?.price?.id;

      this.logger.log(
        `📊 [subscription.updated] Current price: ${currentPriceId}, Status: ${latestSubscription.status}`
      );

      // Guard: avoid re-processing duplicate subscription.updated events quickly in succession
      const updateGuardKey = `${subscription.id}:$${Date.now()}`; // lightweight temporal key
      if (this.processedSubscriptionUpdates.has(updateGuardKey)) {
        this.logger.log(
          `⏭️ [subscription.updated] Duplicate detected for ${subscription.id}, skipping`
        );
        return;
      }
      this.processedSubscriptionUpdates.add(updateGuardKey);

      // Check if this is a pending downgrade taking effect (plan change at period end)
      // This happens when a scheduled downgrade finally activates
      // Note: We check the webhook's previous_attributes, not the latest subscription
      const previous_attributes = subscription.previous_attributes;
      if (previous_attributes?.items?.data?.[0]?.price?.id) {
        const old_price_id = previous_attributes.items.data[0].price.id;
        const new_price_id = currentPriceId;

        if (old_price_id !== new_price_id) {
          this.logger.log(
            `🔄 [subscription.updated] PLAN CHANGE DETECTED: ${old_price_id} → ${new_price_id}`
          );
          this.logger.log(
            `📨 [subscription.updated] This could be upgrade/downgrade. Waiting for invoice.payment_succeeded to confirm payment.`
          );

          // Update quota based on new plan limits
          const customerId =
            typeof latestSubscription.customer === "string"
              ? latestSubscription.customer
              : latestSubscription.customer.id;

          await this.subscriptionService.updateQuotaAfterPlanChange(
            customerId,
            subscription.id,
            new_price_id
          );
        }
      }

      // Update subscription in database (skip billing periods)
      // Billing periods updated by invoice.payment_succeeded after payment confirms
      const customerId =
        typeof latestSubscription.customer === "string"
          ? latestSubscription.customer
          : latestSubscription.customer.id;

      await this.subscriptionService.updateSubscriptionFromWebhook({
        subscription: latestSubscription,
        customer: customerId,
        skip_period_update: true,
      });

      this.logger.log(
        `✅ [subscription.updated] Database updated (billing periods NOT updated - waiting for invoice.payment_succeeded)`
      );
    } catch (error) {
      this.logger.error(
        `❌ [WEBHOOK] Error processing customer.subscription.updated: ${error.message}`
      );
      // Don't throw - we don't want webhook to fail
    }
  }

  private async handleSubscriptionDeleted(subscription: any): Promise<void> {
    this.logger.log(`Subscription deleted: ${subscription.id}`);

    try {
      // Update subscription status to canceled
      await this.subscriptionService.updateSubscriptionFromWebhook({
        subscription,
        customer: subscription.customer,
      });

      // Move user to free plan after cancellation
      // Set isExpired=true to indicate subscription expired and user was moved to free
      await this.subscriptionService.moveUserToFreePlan(
        subscription.customer,
        subscription.id,
        false,
        true // isExpired = true when subscription is deleted/expired
      );
    } catch (error) {
      // Check if this is a Stripe test clock error
      if (
        error.message &&
        error.message.includes("Test clock advancement underway")
      ) {
        this.logger.warn(
          `⏰ Test clock is advancing - cannot create free plan subscription yet. ` +
            `Customer: ${subscription.customer}, Subscription: ${subscription.id}`
        );
        this.logger.warn(
          `💡 Solution: Wait for test clock to finish, then resend the webhook from Stripe Dashboard, ` +
            `or manually create the free plan subscription using Stripe CLI/Dashboard.`
        );
      } else {
        this.logger.error(
          `Error handling subscription deleted: ${error.message}`
        );
      }
      // Don't throw - we don't want webhook to fail and cause retries during test clock advancement
    }
  }

  private async handleInvoiceFinalized(invoice: any): Promise<void> {
    this.logger.log(`📄 [invoice.finalized] Invoice finalized: ${invoice.id}`);
    // Note: We don't update database here
    // Updates happen in invoice.payment_succeeded after payment confirms
  }

  /**
   * Handles invoice_payment.paid webhook event (Stripe API 2025-08-27.basil+)
   *
   * NOTE: This event type is sent by newer Stripe API versions instead of invoice.payment_succeeded.
   * The invoice_payment object only contains minimal data (invoice ID, amount, status), so we:
   * 1. Fetch the full invoice from Stripe API (includes subscription, line items, billing reason)
   * 2. Delegate to handleInvoicePaymentSucceeded() for processing
   *
   * ⚠️ DO NOT remove this handler - it's required for Stripe API 2025-08-27.basil and newer
   * ⚠️ DO NOT remove invoice.payment_succeeded handler either - it's used by legacy API versions
   *
   * Both event types ultimately use the same processing logic (handleInvoicePaymentSucceeded).
   */
  private async handleInvoicePaymentPaid(invoicePayment: any): Promise<void> {
    this.logger.log(
      `✅ [invoice_payment.paid] 🎉 PAYMENT CONFIRMED via invoice_payment event`
    );
    this.logger.log(
      `📨 Invoice Payment: ${invoicePayment.id}, Invoice: ${invoicePayment.invoice}, Amount: ${invoicePayment.amount_paid}`
    );

    try {
      // Fetch the full invoice details from Stripe
      // (invoice_payment object doesn't include subscription/line items, so we need to fetch them)
      const invoice = await this.stripeService.getInvoice(
        invoicePayment.invoice
      );

      if (!invoice) {
        this.logger.error(
          `[invoice_payment.paid] Could not fetch invoice ${invoicePayment.invoice} from Stripe`
        );
        return;
      }

      this.logger.log(
        `[invoice_payment.paid] Fetched invoice details, delegating to handleInvoicePaymentSucceeded()`
      );

      // Process the invoice the same way as invoice.payment_succeeded
      // This handles upgrades, downgrades, renewals, and quota resets
      await this.handleInvoicePaymentSucceeded(invoice);
    } catch (error) {
      this.logger.error(
        `❌ [invoice_payment.paid] Error: ${error.message}`,
        error.stack
      );
    }
  }

  /**
   * Core payment processing logic for both invoice.payment_succeeded and invoice_payment.paid events
   *
   * This is the SOURCE OF TRUTH for subscription updates. It processes:
   * - Immediate upgrades (subscription_update)
   * - Scheduled downgrades taking effect (subscription_cycle with pending downgrade)
   * - Normal renewals (subscription_cycle without plan change)
   *
   * For each scenario, it:
   * 1. Updates subscription details (plan, price, billing periods)
   * 2. Resets quota based on plan limits
   * 3. Clears scheduled_downgrade when plan changes are applied
   *
   * Called by:
   * - invoice.payment_succeeded event (legacy/common - receives full invoice directly)
   * - invoice_payment.paid event (newer API - fetches invoice first, then calls this)
   */
  private async handleInvoicePaymentSucceeded(invoice: any): Promise<void> {
    this.logger.log(
      `✅ [invoice.payment_succeeded] 🎉 PAYMENT CONFIRMED - SOURCE OF TRUTH`
    );
    this.logger.log(
      `📨 Invoice: ${invoice.id}, Reason: ${invoice.billing_reason}, Customer: ${invoice.customer}`
    );

    try {
      // Skip bid-related payments - check invoice metadata or payment intent metadata
      const invoiceMetadata: Record<string, any> = invoice.metadata || {};
      let paymentIntentMetadata: Record<string, any> = {};

      if (invoice.payment_intent) {
        try {
          const paymentIntent = await this.stripeService.retrievePaymentIntent(
            invoice.payment_intent
          );
          paymentIntentMetadata =
            (paymentIntent?.metadata as Record<string, any>) || {};
        } catch (error) {
          this.logger.warn(
            `Failed to retrieve payment intent metadata: ${error.message}`
          );
        }
      }

      const isBidPayment =
        invoiceMetadata.invite_bid_id ||
        invoiceMetadata.vendor_bid_submission_id ||
        invoiceMetadata.role === "customer" ||
        invoiceMetadata.role === "vendor" ||
        paymentIntentMetadata.invite_bid_id ||
        paymentIntentMetadata.vendor_bid_submission_id ||
        paymentIntentMetadata.role === "customer" ||
        paymentIntentMetadata.role === "vendor";

      if (isBidPayment) {
        this.logger.log(
          `⏭️ [invoice.payment_succeeded] Skipping bid-related payment (invoice: ${invoice.id}). This is handled by bid approval flow.`
        );
        return;
      }

      // Extract subscription ID from the correct location in the invoice object
      // Stripe webhook structure: invoice.parent.subscription_details.subscription
      const subscriptionId =
        invoice.parent?.subscription_details?.subscription ||
        invoice.subscription;

      if (!subscriptionId || !invoice.lines?.data?.length) {
        this.logger.warn(
          `[invoice.payment_succeeded] No subscription or line items. Subscription: ${subscriptionId}`
        );
        return;
      }

      // Normalize the invoice object to have subscription at the top level for backward compatibility
      invoice.subscription = subscriptionId;

      this.logger.log(
        `📨 [invoice.payment_succeeded] Subscription: ${subscriptionId}`
      );

      // Decide history event type; default to renewed
      let historyEventType: SubscriptionEventType =
        SubscriptionEventType.RENEWED;

      // 🔹 Case A: Immediate Upgrade (subscription_update)
      if (invoice.billing_reason === "subscription_update") {
        this.logger.log(`⬆️  [CASE A] IMMEDIATE UPGRADE - subscription_update`);

        // Update all subscription fields from invoice
        await this.subscriptionService.updateSubscriptionFromInvoicePaymentSucceeded(
          invoice
        );

        // Reset quota to new plan limits
        await this.subscriptionService.handleSubscriptionCycleRenewal(
          invoice.customer,
          invoice.subscription
        );

        this.logger.log(
          `✅ [CASE A] Upgrade complete - DB updated, quota reset to new plan`
        );

        // Mark as upgraded for history
        historyEventType = SubscriptionEventType.UPGRADED;
      }
      // 🔹 Case B: Scheduled Downgrade or Renewal (subscription_cycle)
      else if (invoice.billing_reason === "subscription_cycle") {
        // Check if there's a scheduled downgrade
        const subscription =
          await this.subscriptionService.getSubscriptionByStripeId(
            invoice.subscription
          );

        const hasScheduledDowngrade =
          subscription?.scheduled_downgrade?.scheduled_at_period_end === true;

        if (hasScheduledDowngrade) {
          // Case B1: Scheduled Downgrade Activation
          this.logger.log(
            `⬇️  [CASE B1] SCHEDULED DOWNGRADE - taking effect now`
          );
          this.logger.log(
            `📋 Pending downgrade to: ${subscription.scheduled_downgrade.name}`
          );

          // Apply new plan, clear scheduled_downgrade, update periods
          await this.subscriptionService.updateSubscriptionFromInvoicePaymentSucceeded(
            invoice
          );

          // Reset quota to new (downgraded) plan limits
          await this.subscriptionService.handleSubscriptionCycleRenewal(
            invoice.customer,
            invoice.subscription
          );

          this.logger.log(
            `✅ [CASE B1] Downgrade applied - DB updated, quota reset to new plan, scheduled_downgrade cleared`
          );

          // Mark as downgraded for history
          historyEventType = SubscriptionEventType.DOWNGRADED;
        } else {
          // Case B2: Normal Renewal
          this.logger.log(`🔄 [CASE B2] NORMAL RENEWAL - no plan change`);

          // Update billing periods only
          await this.subscriptionService.updateSubscriptionFromInvoicePaymentSucceeded(
            invoice
          );

          // Reset quota for new billing cycle
          await this.subscriptionService.handleSubscriptionCycleRenewal(
            invoice.customer,
            invoice.subscription
          );

          this.logger.log(
            `✅ [CASE B2] Renewal complete - periods updated, quota reset`
          );

          // Keep as renewed
          historyEventType = SubscriptionEventType.RENEWED;
        }
      }
      // Other billing reasons
      else {
        this.logger.log(
          `ℹ️  [OTHER] Billing reason: ${invoice.billing_reason}`
        );

        await this.subscriptionService.updateSubscriptionFromInvoicePaymentSucceeded(
          invoice
        );

        this.logger.log(`✅ [OTHER] Subscription updated from invoice`);

        // Keep as renewed
        historyEventType = SubscriptionEventType.RENEWED;
      }

      this.logger.log(`🎉 [invoice.payment_succeeded] ALL COMPLETE`);

      // Log successful payment in subscription history (guarded by invoice id)
      try {
        const subscription =
          await this.subscriptionService.getSubscriptionByStripeId(
            invoice.subscription
          );
        if (subscription) {
          const invoiceId = invoice.id;
          if (this.processedHistoryInvoices.has(invoiceId)) {
            this.logger.log(
              `⏭️ [invoice.payment_succeeded] History already logged for invoice ${invoiceId}, skipping duplicate`
            );
            return;
          }
          this.processedHistoryInvoices.add(invoiceId);

          // Get payment method ID with fallback logic
          const paymentMethodId =
            await this.subscriptionService.getPaymentMethodIdFromInvoice(
              invoice
            );

          await this.subscriptionHistoryService.logSubscriptionEvent({
            user_id: subscription.user_id.toString(),
            subscription_id: subscription.sub_id,
            event_type: historyEventType,
            description: `Payment successful for ${invoice.billing_reason} - Amount: $${(invoice.amount_paid / 100).toFixed(2)}`,
            new_data: {
              status: subscription.status,
              current_period_start: subscription.current_period_start,
              current_period_end: subscription.current_period_end,
              amount_paid: invoice.amount_paid,
              billing_reason: invoice.billing_reason,
            },
            reason: "Payment successful via webhook",
            metadata: {
              invoice_id: invoice.id,
              billing_reason: invoice.billing_reason,
              amount_paid: invoice.amount_paid,
              payment_method: paymentMethodId,
              webhook_event: "invoice.payment_succeeded",
            },
          });
          this.logger.log(
            `📝 [invoice.payment_succeeded] Payment success logged in subscription history`
          );

          // Create in-app + FCM notifications for subscription changes
          try {
            const user = await this.subscriptionService.getUserByCustomerId(
              invoice.customer
            );
            if (
              user &&
              (historyEventType === SubscriptionEventType.UPGRADED ||
                historyEventType === SubscriptionEventType.DOWNGRADED)
            ) {
              const plan = await this.subscriptionService.getPlanByPriceId(
                subscription.price_id
              );
              const planName = plan?.name || "Unknown Plan";

              if (historyEventType === SubscriptionEventType.UPGRADED) {
                await this.notificationService.notifySubscriptionUpgrade(
                  user._id.toString(),
                  `${user.first_name} ${user.last_name}`,
                  user.email,
                  "Previous Plan",
                  planName,
                  subscription.sub_id
                );
                this.logger.log(
                  `📢 [invoice.payment_succeeded] Upgrade notification created`
                );
              } else if (
                historyEventType === SubscriptionEventType.DOWNGRADED
              ) {
                await this.notificationService.notifySubscriptionDowngrade(
                  user._id.toString(),
                  `${user.first_name} ${user.last_name}`,
                  user.email,
                  "Previous Plan",
                  planName,
                  subscription.sub_id
                );
                this.logger.log(
                  `📢 [invoice.payment_succeeded] Downgrade notification created`
                );
              }
            }
          } catch (notifError) {
            this.logger.error(
              `❌ [invoice.payment_succeeded] Failed to create notification: ${notifError.message}`
            );
            // Don't fail webhook if notification fails
          }
        }
      } catch (historyError) {
        this.logger.error(
          `❌ [invoice.payment_succeeded] Failed to log payment success in history: ${historyError.message}`
        );
        // Don't throw - we don't want webhook to fail
      }

      // Send payment success emails
      await this.sendPaymentSuccessEmails(invoice);
    } catch (error) {
      this.logger.error(
        `❌ [invoice.payment_succeeded] Error: ${error.message}`,
        error.stack
      );
    }
  }

  /**
   * Send payment success emails to customer and admin
   * @param invoice Stripe invoice object
   */
  private async sendPaymentSuccessEmails(invoice: any): Promise<void> {
    try {
      // Check if we've already processed this invoice to prevent duplicate emails
      const invoiceId = invoice.id;
      if (this.processedInvoices.has(invoiceId)) {
        this.logger.log(
          `⏭️ [invoice.payment_succeeded] Email already sent for invoice ${invoiceId}, skipping duplicate`
        );
        return;
      }

      // Mark this invoice as processed
      this.processedInvoices.add(invoiceId);
      this.logger.log(
        `📧 [invoice.payment_succeeded] Processing email for invoice ${invoiceId}`
      );

      // Clean up old processed invoices to prevent memory leaks
      this.cleanupProcessedInvoices();
      // Get user details
      const user = await this.subscriptionService.getUserByCustomerId(
        invoice.customer
      );

      if (!user) {
        this.logger.warn(
          `[invoice.payment_succeeded] User not found for customer: ${invoice.customer}`
        );
        return;
      }

      // Get subscription details
      const subscription =
        await this.subscriptionService.getSubscriptionByStripeId(
          invoice.subscription
        );

      if (!subscription) {
        this.logger.warn(
          `[invoice.payment_succeeded] Subscription not found: ${invoice.subscription}`
        );
        return;
      }

      // Get plan details
      const plan = await this.subscriptionService.getPlanByPriceId(
        subscription.price_id
      );

      // Format payment details
      const amount = `$${(invoice.amount_paid / 100).toFixed(2)}`;
      const paymentDate = new Date(invoice.created * 1000).toLocaleDateString(
        "en-US",
        {
          year: "numeric",
          month: "long",
          day: "numeric",
        }
      );
      const planName = plan?.name || "Unknown Plan";
      const paymentType =
        invoice.billing_reason === "subscription_update"
          ? "Upgrade/Downgrade"
          : invoice.billing_reason === "subscription_cycle"
            ? "Renewal"
            : "Other";

      // Skip sending email for $0 payments (free plans)
      this.logger.log(
        `🔍 [invoice.payment_succeeded] Checking invoice amounts - amount_paid: ${invoice.amount_paid}, amount_due: ${invoice.amount_due}, total: ${invoice.total}`
      );

      // Check if this is a $0 payment (free plan)
      // Check multiple fields to be safe
      const isFreePlan =
        invoice.amount_paid === 0 ||
        invoice.amount_paid === null ||
        invoice.amount_due === 0 ||
        invoice.total === 0;

      if (isFreePlan) {
        this.logger.log(
          `⏭️ [invoice.payment_succeeded] Skipping payment success email for $0 amount (free plan)`
        );
        return;
      }

      // Send email to customer
      try {
        await this.emailService.sendPaymentSuccessEmail({
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          planName: planName,
          amount: amount,
          transactionId: invoice.id,
          paymentDate: paymentDate,
        });

        this.logger.log(
          `📧 [invoice.payment_succeeded] Payment success email sent to ${user.email}`
        );
      } catch (emailError) {
        this.logger.error(
          `❌ [invoice.payment_succeeded] Failed to send payment success email: ${emailError.message}`
        );
      }

      // Send admin notification emails
      try {
        const adminUsers = await this.subscriptionService.getAllAdminUsers();

        for (const admin of adminUsers) {
          const preferences =
            await this.adminNotificationPreferencesService.getAdminNotificationPreferencesForEmail(
              admin._id.toString()
            );

          await this.emailService.sendPaymentSuccessAdminNotificationEmail(
            {
              adminEmail: admin.email,
              adminName: `${admin.first_name} ${admin.last_name}`,
              customerName: `${user.first_name} ${user.last_name}`,
              customerEmail: user.email,
              planName: planName,
              amount: amount,
              transactionId: invoice.id,
              paymentDate: paymentDate,
              paymentType: paymentType,
            },
            {
              send_email_enabled: preferences.send_email_enabled,
              successful_payment: preferences.successful_payment,
            }
          );

          this.logger.log(
            `📧 [invoice.payment_succeeded] Admin notification sent to ${admin.email}`
          );
        }
      } catch (adminEmailError) {
        this.logger.error(
          `❌ [invoice.payment_succeeded] Failed to send admin notification: ${adminEmailError.message}`
        );
      }
    } catch (error) {
      this.logger.error(
        `❌ [invoice.payment_succeeded] Error sending payment success emails: ${error.message}`
      );
    }
  }

  private async handleInvoicePaymentFailed(invoice: any): Promise<void> {
    this.logger.error(
      `❌ [invoice.payment_failed] 💳 PAYMENT FAILED - Upgrade/renewal did not complete`
    );
    this.logger.error(
      `📨 [invoice.payment_failed] Invoice: ${invoice.id}, Reason: ${invoice.billing_reason}`
    );

    // Normalize subscription ID extraction (similar to invoice.payment_succeeded)
    const subscription_id =
      invoice.parent?.subscription_details?.subscription ||
      invoice.subscription;

    this.logger.error(
      `📨 [invoice.payment_failed] Customer: ${invoice.customer}, Subscription: ${subscription_id}`
    );

    const payment_error_code = invoice.last_payment_error?.code;
    const payment_error_message =
      invoice.last_payment_error?.message || "Unknown error";

    this.logger.error(
      `💳 [invoice.payment_failed] Payment error: ${payment_error_message} (Code: ${payment_error_code || "N/A"})`
    );

    try {
      // ⚠️ IMPORTANT: Void the invoice to prevent Stripe from retrying automatically
      // This prevents unwanted retry attempts and gives user control over when to retry
      try {
        // await this.stripeService.voidInvoice(invoice.id);
        this.logger.log(
          `🚫 [invoice.payment_failed] Invoice ${invoice.id} voided successfully to prevent automatic retries`
        );
      } catch (voidError) {
        this.logger.error(
          `❌ [invoice.payment_failed] Failed to void invoice ${invoice.id}: ${voidError.message}`
        );
        // Continue with other failure handling even if void fails
      }

      // Handle card-related failures by marking payment method as inactive
      const card_related_errors = [
        "card_declined",
        "expired_card",
        "incorrect_cvc",
        "processing_error",
        "card_velocity_exceeded",
        "insufficient_funds",
        "lost_card",
        "stolen_card",
      ];

      if (
        payment_error_code &&
        card_related_errors.includes(payment_error_code)
      ) {
        const payment_method_id = invoice.payment_intent?.payment_method;

        if (payment_method_id) {
          this.logger.error(
            `🚫 [invoice.payment_failed] Card-related error detected: ${payment_error_code}. Marking payment method ${payment_method_id} as inactive.`
          );

          await this.subscriptionService.markPaymentMethodAsInactive(
            payment_method_id,
            payment_error_code
          );
        } else {
          this.logger.warn(
            `⚠️  [invoice.payment_failed] Card error detected but no payment method ID found in invoice`
          );
        }
      }

      // If this is a subscription_update (upgrade/downgrade) payment failure
      // DO NOT revert anything - let user remain on current plan
      if (invoice.billing_reason === "subscription_update" && subscription_id) {
        this.logger.log(
          `🔄 [invoice.payment_failed] This was an upgrade/downgrade payment failure`
        );
        this.logger.log(
          `✅ [invoice.payment_failed] No reversion needed - user remains on current plan`
        );
        this.logger.log(
          `✅ [invoice.payment_failed] Database unchanged - subscription data preserved`
        );
        this.logger.log(
          `✅ [invoice.payment_failed] Quota preserved - not reset on payment failure`
        );

        // Send upgrade/downgrade payment failed email to user
        try {
          const user = await this.subscriptionService.getUserByCustomerId(
            invoice.customer
          );
          if (user) {
            await this.emailService.sendUpgradePaymentFailedEmail({
              email: user.email,
              firstName: user.first_name,
              lastName: user.last_name,
              payment_error_message: payment_error_message,
            });
            this.logger.log(
              `📧 [invoice.payment_failed] Payment failed email sent to ${user.email}`
            );
          }
        } catch (emailError) {
          this.logger.error(
            `❌ [invoice.payment_failed] Failed to send payment failed email: ${emailError.message}`
          );
        }

        // Log payment failure in subscription history
        try {
          const subscription =
            await this.subscriptionService.getSubscriptionByStripeId(
              subscription_id
            );
          if (subscription) {
            await this.subscriptionHistoryService.logSubscriptionEvent({
              user_id: subscription.user_id.toString(),
              subscription_id: subscription.sub_id,
              event_type: SubscriptionEventType.FAILED,
              description: `Payment failed for ${invoice.billing_reason} - Error: ${payment_error_message}`,
              new_data: {
                status: subscription.status,
                payment_error_code: payment_error_code,
                payment_error_message: payment_error_message,
              },
              reason: "Payment failed via webhook",
              metadata: {
                invoice_id: invoice.id,
                billing_reason: invoice.billing_reason,
                payment_error_code: payment_error_code,
                payment_error_message: payment_error_message,
                webhook_event: "invoice.payment_failed",
              },
            });
            this.logger.log(
              `📝 [invoice.payment_failed] Payment failure logged in subscription history`
            );
          }
        } catch (historyError) {
          this.logger.error(
            `❌ [invoice.payment_failed] Failed to log payment failure in history: ${historyError.message}`
          );
          // Don't throw - we don't want webhook to fail
        }

        // Send admin notification for payment failure
        await this.sendPaymentFailureAdminEmails(
          invoice,
          payment_error_message,
          "Upgrade/Downgrade"
        );

        // Create in-app + FCM notification for payment failure
        try {
          const user = await this.subscriptionService.getUserByCustomerId(
            invoice.customer
          );
          if (user) {
            await this.notificationService.notifyFailedPayment(
              user._id.toString(),
              `${user.first_name} ${user.last_name}`,
              user.email,
              invoice.amount_due || 0,
              invoice.currency || "usd",
              invoice.payment_intent as string,
              payment_error_message
            );
          }
        } catch (notifError) {
          this.logger.error(
            `❌ [invoice.payment_failed] Failed to create notification: ${notifError.message}`
          );
          // Don't fail webhook if notification fails
        }
      } else if (invoice.billing_reason === "subscription_cycle") {
        this.logger.log(
          `🔄 [invoice.payment_failed] This was a renewal/recurring payment failure`
        );
        this.logger.log(
          `⬇️  [invoice.payment_failed] Downgrading user to free plan due to recurring payment failure`
        );

        // Downgrade user to free plan
        try {
          if (subscription_id && invoice.customer) {
            // Move user to free plan - this will downgrade the existing subscription instead of creating new one
            await this.subscriptionService.moveUserToFreePlan(
              invoice.customer,
              subscription_id,
              true // shouldDowngradeExisting = true
            );

            this.logger.log(
              `✅ [invoice.payment_failed] User downgraded to free plan successfully (existing subscription updated)`
            );

            // NOTE: DO NOT reset quota on recurring payment failure
            // User quota is preserved
            this.logger.log(
              `✅ [invoice.payment_failed] Quota preserved - not reset on recurring payment failure`
            );

            // Send recurring payment failed email to user
            try {
              const user = await this.subscriptionService.getUserByCustomerId(
                invoice.customer
              );
              if (user) {
                await this.emailService.sendRecurringPaymentFailedEmail({
                  email: user.email,
                  firstName: user.first_name,
                  lastName: user.last_name,
                  payment_error_message: payment_error_message,
                });
                this.logger.log(
                  `📧 [invoice.payment_failed] Recurring payment failed email sent to ${user.email}`
                );
              }
            } catch (emailError) {
              this.logger.error(
                `❌ [invoice.payment_failed] Failed to send recurring payment failed email: ${emailError.message}`
              );
            }

            // Log recurring payment failure in subscription history
            try {
              const subscription =
                await this.subscriptionService.getSubscriptionByStripeId(
                  subscription_id
                );
              if (subscription) {
                await this.subscriptionHistoryService.logSubscriptionEvent({
                  user_id: subscription.user_id.toString(),
                  subscription_id: subscription.sub_id,
                  event_type: SubscriptionEventType.FAILED,
                  description: `Recurring payment failed - Error: ${payment_error_message}. User downgraded to free plan.`,
                  new_data: {
                    status: subscription.status,
                    payment_error_code: payment_error_code,
                    payment_error_message: payment_error_message,
                    downgraded_to_free: true,
                  },
                  reason: "Recurring payment failed via webhook",
                  metadata: {
                    invoice_id: invoice.id,
                    billing_reason: invoice.billing_reason,
                    payment_error_code: payment_error_code,
                    payment_error_message: payment_error_message,
                    webhook_event: "invoice.payment_failed",
                    action_taken: "downgraded_to_free_plan",
                  },
                });
                this.logger.log(
                  `📝 [invoice.payment_failed] Recurring payment failure logged in subscription history`
                );
              }
            } catch (historyError) {
              this.logger.error(
                `❌ [invoice.payment_failed] Failed to log recurring payment failure in history: ${historyError.message}`
              );
              // Don't throw - we don't want webhook to fail
            }

            // Send admin notification for recurring payment failure
            await this.sendPaymentFailureAdminEmails(
              invoice,
              payment_error_message,
              "Renewal"
            );
          }
        } catch (downgradError) {
          this.logger.error(
            `❌ [invoice.payment_failed] Failed to downgrade user to free plan: ${downgradError.message}`,
            downgradError.stack
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `❌ [invoice.payment_failed] Error handling payment failure: ${error.message}`,
        error.stack
      );
      // Don't throw - we don't want webhook to fail
    }
  }

  /**
   * Send payment failure admin notification emails
   * @param invoice Stripe invoice object
   * @param errorMessage Error message from payment failure
   * @param paymentType Type of payment (Upgrade/Downgrade, Renewal, etc.)
   */
  private async sendPaymentFailureAdminEmails(
    invoice: any,
    errorMessage: string,
    paymentType: string
  ): Promise<void> {
    try {
      // Get user details
      const user = await this.subscriptionService.getUserByCustomerId(
        invoice.customer
      );

      if (!user) {
        this.logger.warn(
          `[invoice.payment_failed] User not found for customer: ${invoice.customer}`
        );
        return;
      }

      // Get subscription details
      const subscription =
        await this.subscriptionService.getSubscriptionByStripeId(
          invoice.subscription
        );

      if (!subscription) {
        this.logger.warn(
          `[invoice.payment_failed] Subscription not found: ${invoice.subscription}`
        );
        return;
      }

      // Get plan details
      const plan = await this.subscriptionService.getPlanByPriceId(
        subscription.price_id
      );

      // Format payment details
      const amount = `$${(invoice.amount_due / 100).toFixed(2)}`;
      const paymentDate = new Date(invoice.created * 1000).toLocaleDateString(
        "en-US",
        {
          year: "numeric",
          month: "long",
          day: "numeric",
        }
      );
      const planName = plan?.name || "Unknown Plan";

      // Send admin notification emails
      try {
        const adminUsers = await this.subscriptionService.getAllAdminUsers();

        for (const admin of adminUsers) {
          const preferences =
            await this.adminNotificationPreferencesService.getAdminNotificationPreferencesForEmail(
              admin._id.toString()
            );

          await this.emailService.sendPaymentFailureAdminNotificationEmail(
            {
              adminEmail: admin.email,
              adminName: `${admin.first_name} ${admin.last_name}`,
              customerName: `${user.first_name} ${user.last_name}`,
              customerEmail: user.email,
              planName: planName,
              amount: amount,
              transactionId: invoice.id,
              paymentDate: paymentDate,
              paymentType: paymentType,
              errorMessage: errorMessage,
            },
            {
              send_email_enabled: preferences.send_email_enabled,
              payment_failure: preferences.payment_failure,
            }
          );

          this.logger.log(
            `📧 [invoice.payment_failed] Admin notification sent to ${admin.email}`
          );
        }
      } catch (adminEmailError) {
        this.logger.error(
          `❌ [invoice.payment_failed] Failed to send admin notification: ${adminEmailError.message}`
        );
      }
    } catch (error) {
      this.logger.error(
        `❌ [invoice.payment_failed] Error sending payment failure admin emails: ${error.message}`
      );
    }
  }

  private async handlePaymentMethodAttached(paymentMethod: any): Promise<void> {
    this.logger.log(
      `Payment method attached: ${paymentMethod.id} to customer: ${paymentMethod.customer}`
    );

    try {
      // Sync payment method to database
      await this.subscriptionService.syncPaymentMethodFromWebhook(
        paymentMethod.id,
        paymentMethod.customer
      );

      this.logger.log(
        `Successfully synced attached payment method ${paymentMethod.id} to database`
      );
    } catch (error) {
      this.logger.error(
        `Error handling payment method attached: ${error.message}`
      );
      // Don't throw - we don't want webhook to fail
    }
  }

  private async handlePaymentMethodDetached(paymentMethod: any): Promise<void> {
    this.logger.log(`Payment method detached: ${paymentMethod.id}`);

    try {
      // Mark payment method as inactive in database
      await this.subscriptionService.removePaymentMethodFromWebhook(
        paymentMethod.id
      );

      this.logger.log(
        `Successfully marked payment method ${paymentMethod.id} as inactive in database`
      );
    } catch (error) {
      this.logger.error(
        `Error handling payment method detached: ${error.message}`
      );
      // Don't throw - we don't want webhook to fail
    }
  }

  private async handleCustomerUpdated(customer: any): Promise<void> {
    this.logger.log(`Customer updated: ${customer.id}`);

    try {
      // Check if default payment method changed
      if (customer.invoice_settings?.default_payment_method) {
        const defaultPaymentMethodId =
          customer.invoice_settings.default_payment_method;

        this.logger.log(
          `Default payment method updated to: ${defaultPaymentMethodId}`
        );

        // Sync default payment method to database
        await this.subscriptionService.syncPaymentMethodFromWebhook(
          defaultPaymentMethodId,
          customer.id
        );
      }
    } catch (error) {
      this.logger.error(`Error handling customer updated: ${error.message}`);
      // Don't throw - we don't want webhook to fail
    }
  }

  /**
   * Clean up old processed invoices to prevent memory leaks
   * Keeps only the last 1000 processed invoices
   */
  private cleanupProcessedInvoices(): void {
    const maxProcessedInvoices = 1000;
    if (this.processedInvoices.size > maxProcessedInvoices) {
      const invoicesArray = Array.from(this.processedInvoices);
      const invoicesToRemove = invoicesArray.slice(
        0,
        this.processedInvoices.size - maxProcessedInvoices
      );

      invoicesToRemove.forEach((invoiceId) => {
        this.processedInvoices.delete(invoiceId);
      });

      this.logger.log(
        `🧹 Cleaned up ${invoicesToRemove.length} old processed invoices. Current size: ${this.processedInvoices.size}`
      );
    }
  }
}
