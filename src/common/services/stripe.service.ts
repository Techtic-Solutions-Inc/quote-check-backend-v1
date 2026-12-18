import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import Stripe from "stripe";

@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);
  private readonly stripe: Stripe;

  constructor(private readonly configService: ConfigService) {
    const stripeSecretKey = this.configService.get<string>("STRIPE_SECRET_KEY");

    if (!stripeSecretKey) {
      this.logger.warn("STRIPE_SECRET_KEY not found in environment variables");
      throw new Error("Stripe secret key is required");
    }

    this.stripe = new Stripe(stripeSecretKey);

    this.logger.log("Stripe service initialized successfully");
  }

  getStripe(): Stripe {
    return this.stripe;
  }

  async findCustomerByEmail(email: string): Promise<Stripe.Customer | null> {
    try {
      const customers = await this.stripe.customers.list({ email, limit: 1 });
      return customers.data.length > 0 ? customers.data[0] : null;
    } catch (error) {
      this.logger.error("Failed to find Stripe customer:", error.message);
      throw error;
    }
  }

  async createCustomer(customerData: {
    email: string;
    name?: string;
    metadata?: Record<string, string>;
  }): Promise<Stripe.Customer> {
    try {
      const existing = await this.findCustomerByEmail(customerData.email);
      if (existing) {
        return existing;
      }
      const customer = await this.stripe.customers.create({
        email: customerData.email,
        name: customerData.name,
        metadata: customerData.metadata,
      });
      this.logger.log(`Created Stripe customer: ${customer.id}`);
      return customer;
    } catch (error) {
      this.logger.error("Failed to create Stripe customer:", error.message);
      throw error;
    }
  }

  async createSubscription(params: {
    customer_id: string;
    price_id: string;
    trial_period_days?: number;
  }): Promise<Stripe.Subscription> {
    try {
      const subscription = await this.stripe.subscriptions.create({
        customer: params.customer_id,
        items: [{ price: params.price_id, quantity: 1 }],
        trial_period_days: params.trial_period_days,
      });
      this.logger.log(`Created Stripe subscription: ${subscription.id}`);
      return subscription;
    } catch (error) {
      this.logger.error("Failed to create Stripe subscription:", error.message);
      throw error;
    }
  }

  async createProduct(productData: {
    name: string;
    description?: string;
    metadata?: Record<string, string>;
  }): Promise<Stripe.Product> {
    try {
      const product = await this.stripe.products.create({
        name: productData.name,
        description: productData.description,
        metadata: productData.metadata,
      });

      this.logger.log(`Created Stripe product: ${product.id}`);
      return product;
    } catch (error) {
      this.logger.error("Failed to create Stripe product:", error.message);
      throw error;
    }
  }

  async updateProduct(
    productId: string,
    updateData: {
      name?: string;
      description?: string;
      metadata?: Record<string, string>;
    }
  ): Promise<Stripe.Product> {
    try {
      const product = await this.stripe.products.update(productId, updateData);
      this.logger.log(`Updated Stripe product: ${productId}`);
      return product;
    } catch (error) {
      this.logger.error("Failed to update Stripe product:", error.message);
      throw error;
    }
  }

  async archiveProduct(productId: string): Promise<Stripe.Product> {
    try {
      const product = await this.stripe.products.update(productId, {
        active: false,
      });
      this.logger.log(`Archived Stripe product: ${productId}`);
      return product;
    } catch (error) {
      this.logger.error("Failed to archive Stripe product:", error.message);
      throw error;
    }
  }

  async createPrice(priceData: {
    product: string;
    unit_amount: number;
    currency: string;
    recurring: {
      interval: "day" | "week" | "month" | "year";
    };
    metadata?: Record<string, string>;
  }): Promise<Stripe.Price> {
    try {
      const price = await this.stripe.prices.create(priceData);
      this.logger.log(`Created Stripe price: ${price.id}`);
      return price;
    } catch (error) {
      this.logger.error("Failed to create Stripe price:", error.message);
      throw error;
    }
  }

  async updatePrice(
    priceId: string,
    updateData: {
      active?: boolean;
      metadata?: Record<string, string>;
    }
  ): Promise<Stripe.Price> {
    try {
      const price = await this.stripe.prices.update(priceId, updateData);
      this.logger.log(`Updated Stripe price: ${priceId}`);
      return price;
    } catch (error) {
      this.logger.error("Failed to update Stripe price:", error.message);
      throw error;
    }
  }

  async archivePrice(priceId: string): Promise<Stripe.Price> {
    try {
      const price = await this.stripe.prices.update(priceId, {
        active: false,
      });
      this.logger.log(`Archived Stripe price: ${priceId}`);
      return price;
    } catch (error) {
      this.logger.error("Failed to archive Stripe price:", error.message);
      throw error;
    }
  }

  async getProduct(productId: string): Promise<Stripe.Product> {
    try {
      const product = await this.stripe.products.retrieve(productId);
      return product;
    } catch (error) {
      this.logger.error("Failed to retrieve Stripe product:", error.message);
      throw error;
    }
  }

  async getPrice(priceId: string): Promise<Stripe.Price> {
    try {
      const price = await this.stripe.prices.retrieve(priceId);
      return price;
    } catch (error) {
      this.logger.error("Failed to retrieve Stripe price:", error.message);
      throw error;
    }
  }

  async getSubscription(subscriptionId: string): Promise<Stripe.Subscription> {
    try {
      const subscription =
        await this.stripe.subscriptions.retrieve(subscriptionId);
      return subscription;
    } catch (error) {
      this.logger.error(
        "Failed to retrieve Stripe subscription:",
        error.message
      );
      throw error;
    }
  }

  async getInvoice(invoiceId: string): Promise<Stripe.Invoice> {
    try {
      const invoice = await this.stripe.invoices.retrieve(invoiceId);
      return invoice;
    } catch (error) {
      this.logger.error("Failed to retrieve Stripe invoice:", error.message);
      throw error;
    }
  }

  async getInvoiceByPaymentIntent(
    paymentIntentId: string
  ): Promise<Stripe.Invoice | null> {
    try {
      // First, try to get payment intent to check if it has invoice reference
      const paymentIntent = await this.retrievePaymentIntent(paymentIntentId);
      if (paymentIntent && (paymentIntent as any).invoice) {
        return await this.getInvoice((paymentIntent as any).invoice);
      }

      // If payment intent doesn't have invoice reference, search invoices by payment_intent
      // Note: Stripe doesn't support direct filter for payment_intent, so we search by customer
      if (paymentIntent && paymentIntent.customer) {
        const customerId =
          typeof paymentIntent.customer === "string"
            ? paymentIntent.customer
            : (paymentIntent.customer as any).id;

        if (customerId) {
          const invoices = await this.stripe.invoices.list({
            customer: customerId,
            limit: 100, // Get more invoices to find the matching one
          });

          // Find invoice with matching payment_intent (check both payment_intent and charge)
          for (const invoice of invoices.data) {
            const invoiceAny = invoice as any;
            if (
              invoiceAny.payment_intent === paymentIntentId ||
              (invoiceAny.charge &&
                typeof invoiceAny.charge === "string" &&
                invoiceAny.charge === paymentIntentId)
            ) {
              return invoice;
            }
          }
        }
      }

      return null;
    } catch (error) {
      this.logger.error(
        `Failed to get invoice for payment intent ${paymentIntentId}: ${error.message}`
      );
      return null;
    }
  }

  async getChargesByPaymentIntent(
    paymentIntentId: string
  ): Promise<Stripe.Charge[]> {
    try {
      const charges = await this.stripe.charges.list({
        payment_intent: paymentIntentId,
        limit: 10,
      });
      return charges.data;
    } catch (error) {
      this.logger.error(
        `Failed to get charges for payment intent ${paymentIntentId}: ${error.message}`
      );
      return [];
    }
  }

  async voidInvoice(invoiceId: string): Promise<Stripe.Invoice> {
    try {
      const invoice = await this.stripe.invoices.voidInvoice(invoiceId);
      this.logger.log(`Successfully voided invoice: ${invoiceId}`);
      return invoice;
    } catch (error) {
      this.logger.error(
        `Failed to void Stripe invoice ${invoiceId}: ${error.message}`
      );
      throw error;
    }
  }

  async updateSubscription(
    subscriptionId: string,
    params: {
      price_id?: string;
      proration_behavior?: "create_prorations" | "none" | "always_invoice";
      payment_behavior?:
        | "allow_incomplete"
        | "error_if_incomplete"
        | "default_incomplete";
      metadata?: Record<string, string>;
    }
  ): Promise<Stripe.Subscription> {
    try {
      const updateParams: Stripe.SubscriptionUpdateParams = {};

      if (params.price_id) {
        // Get the current subscription to find the subscription item
        const currentSub =
          await this.stripe.subscriptions.retrieve(subscriptionId);
        const subscriptionItemId = currentSub.items.data[0]?.id;

        if (!subscriptionItemId) {
          throw new Error("No subscription item found");
        }

        updateParams.items = [
          {
            id: subscriptionItemId,
            price: params.price_id,
          },
        ];
      }

      if (params.proration_behavior) {
        updateParams.proration_behavior = params.proration_behavior;
      }

      if (params.payment_behavior) {
        updateParams.payment_behavior = params.payment_behavior;
      }

      if (params.metadata) {
        updateParams.metadata = params.metadata;
      }
      console.log("updateParams", updateParams);
      const subscription = await this.stripe.subscriptions.update(
        subscriptionId,
        updateParams
      );

      this.logger.log(`Updated Stripe subscription: ${subscriptionId}`);
      return subscription;
    } catch (error) {
      this.logger.error("Failed to update Stripe subscription:", error.message);
      throw error;
    }
  }

  async upgradeSubscription(
    subscriptionId: string,
    newPriceId: string,
    defaultPaymentMethodId: string
  ): Promise<Stripe.Subscription> {
    try {
      const currentSub =
        await this.stripe.subscriptions.retrieve(subscriptionId);
      const subscriptionItemId = currentSub.items.data[0]?.id;

      if (!subscriptionItemId) {
        throw new Error("No subscription item found");
      }

      // Check for pending downgrade
      const currentPriceId = currentSub.items.data[0]?.price.id;
      const pendingUpdate =
        currentPriceId !== currentSub.items.data[0]?.plan?.id;

      if (pendingUpdate) {
        this.logger.log(
          `⚠️ Pending downgrade detected on subscription ${subscriptionId}. Canceling pending downgrade.`
        );
      }
      console.log("defaultPaymentMethodId", defaultPaymentMethodId);
      // Upgrade subscription
      const subscription = await this.stripe.subscriptions.update(
        subscriptionId,
        {
          cancel_at_period_end: false,
          items: [{ id: subscriptionItemId, price: newPriceId }],
          proration_behavior: "none", // no prorations, full charge
          billing_cycle_anchor: "now", // start new period immediately
          default_payment_method: defaultPaymentMethodId, // charge automatically
          payment_behavior: "error_if_incomplete",
        }
      );

      this.logger.log(
        `✅ Subscription ${subscriptionId} upgraded immediately to price: ${newPriceId}`
      );

      return subscription;
    } catch (error: any) {
      this.logger.error(
        "Failed to upgrade Stripe subscription:",
        error.message
      );
      throw error;
    }
  }

  async downgradeSubscription(
    subscriptionId: string,
    newPriceId: string,
    defaultPaymentMethodId?: string
  ): Promise<Stripe.Subscription> {
    try {
      const currentSub =
        await this.stripe.subscriptions.retrieve(subscriptionId);
      const subscriptionItemId = currentSub.items.data[0]?.id;

      if (!subscriptionItemId) {
        throw new Error("No subscription item found");
      }

      // Get current and new price details to check for interval changes
      const currentPrice = await this.stripe.prices.retrieve(
        currentSub.items.data[0]?.price.id
      );
      const newPrice = await this.stripe.prices.retrieve(newPriceId);

      const is_free_plan =
        newPrice.unit_amount === 0 || newPrice.unit_amount === null;

      // Check if interval is changing (month ↔ year)
      const currentInterval = currentPrice.recurring?.interval;
      const newInterval = newPrice.recurring?.interval;
      const intervalChanging = currentInterval !== newInterval;

      this.logger.log(
        `Downgrade: Current interval: ${currentInterval}, New interval: ${newInterval}, Interval changing: ${intervalChanging}`
      );

      // IMPORTANT: Downgrades should be scheduled for the END of the current billing period
      // This allows users to continue using their current plan until period ends
      // and gives them the option to upgrade before the downgrade takes effect
      this.logger.log(
        `Scheduling downgrade for END of billing period (not immediate) - Current: ${currentSub.items.data[0]?.price.id}, New: ${newPriceId}`
      );

      // Prepare update parameters
      const updateParams: Stripe.SubscriptionUpdateParams = {
        items: [
          {
            id: subscriptionItemId,
            price: newPriceId,
          },
        ],
        proration_behavior: "none", // No proration for downgrades - they pay full current period
        ...(defaultPaymentMethodId && {
          default_payment_method: defaultPaymentMethodId,
        }),
      };

      // Handle billing cycle anchor based on interval change
      if (intervalChanging) {
        // When interval changes, we need to use the current period end timestamp
        // instead of "unchanged" because Stripe doesn't allow "unchanged" with interval changes
        const currentPeriodEnd = (currentSub as any).current_period_end;
        updateParams.billing_cycle_anchor = currentPeriodEnd;

        this.logger.log(
          `Interval change detected: Using current period end (${currentPeriodEnd}) as billing cycle anchor`
        );
      } else {
        // Same interval, can use "unchanged"
        updateParams.billing_cycle_anchor = "unchanged";

        this.logger.log(
          `Same interval: Using "unchanged" billing cycle anchor`
        );
      }

      const subscription = await this.stripe.subscriptions.update(
        subscriptionId,
        updateParams
      );

      // Get period end from subscription items (new Stripe API location)
      const period_end =
        currentSub.items.data[0]?.current_period_end ||
        (currentSub as any).current_period_end;
      const period_end_date = period_end
        ? new Date(period_end * 1000).toISOString()
        : "next billing cycle";

      this.logger.log(
        `✅ Downgrade scheduled for period end: ${subscriptionId} will change to ${is_free_plan ? "FREE" : "PAID"} plan ${newPriceId} at ${period_end_date}`
      );

      return subscription;
    } catch (error) {
      this.logger.error(
        "Failed to downgrade Stripe subscription:",
        error.message
      );
      throw error;
    }
  }

  async cancelScheduledDowngrade(
    subscriptionId: string,
    subscriptionItemId: string,
    originalPriceId: string
  ): Promise<Stripe.Subscription> {
    try {
      this.logger.log(
        `Canceling scheduled downgrade for subscription ${subscriptionId}, reverting to ${originalPriceId}`
      );

      // Retrieve current subscription to check interval differences
      const currentSub =
        await this.stripe.subscriptions.retrieve(subscriptionId);

      const currentPriceId = currentSub.items.data[0]?.price?.id;
      let intervalChanging = false;

      if (currentPriceId) {
        const [currentPrice, originalPrice] = await Promise.all([
          this.stripe.prices.retrieve(currentPriceId),
          this.stripe.prices.retrieve(originalPriceId),
        ]);
        const currentInterval = currentPrice.recurring?.interval;
        const originalInterval = originalPrice.recurring?.interval;
        intervalChanging = currentInterval !== originalInterval;
        this.logger.log(
          `Cancel downgrade: current interval=${currentInterval}, original interval=${originalInterval}, intervalChanging=${intervalChanging}`
        );
      }

      // Build update params
      const updateParams: Stripe.SubscriptionUpdateParams = {
        items: [
          {
            id: subscriptionItemId,
            price: originalPriceId,
          },
        ],
        proration_behavior: "none",
      };

      // If interval changes (e.g., monthly -> yearly), Stripe rejects "unchanged"
      if (intervalChanging) {
        const currentPeriodEnd = (currentSub as any).current_period_end;
        updateParams.billing_cycle_anchor = currentPeriodEnd;
        this.logger.log(
          `Interval change detected while canceling downgrade: using current period end (${currentPeriodEnd}) as billing_cycle_anchor`
        );
      } else {
        updateParams.billing_cycle_anchor = "unchanged";
      }

      // Revert to original plan - this cancels the pending downgrade
      const subscription = await this.stripe.subscriptions.update(
        subscriptionId,
        updateParams
      );

      this.logger.log(
        `✅ Canceled scheduled downgrade for subscription ${subscriptionId}`
      );

      return subscription;
    } catch (error) {
      this.logger.error(
        `Failed to cancel scheduled downgrade: ${error.message}`
      );
      throw error;
    }
  }

  async cancelSubscriptionAtPeriodEnd(
    subscriptionId: string
  ): Promise<Stripe.Subscription> {
    try {
      const subscription = await this.stripe.subscriptions.update(
        subscriptionId,
        {
          cancel_at_period_end: true,
        }
      );

      this.logger.log(
        `Set Stripe subscription to cancel at period end: ${subscriptionId}`
      );
      return subscription;
    } catch (error) {
      this.logger.error(
        "Failed to cancel Stripe subscription at period end:",
        error.message
      );
      throw error;
    }
  }

  async updateSubscriptionPrice(
    subscriptionId: string,
    subscriptionItemId: string,
    newPriceId: string
  ): Promise<Stripe.Subscription> {
    try {
      this.logger.log(
        `Updating subscription ${subscriptionId} to price ${newPriceId}`
      );

      const subscription = await this.stripe.subscriptions.update(
        subscriptionId,
        {
          items: [
            {
              id: subscriptionItemId,
              price: newPriceId,
            },
          ],
          proration_behavior: "none",
        }
      );

      this.logger.log(
        `✅ Updated Stripe subscription ${subscriptionId} to price ${newPriceId}`
      );

      return subscription;
    } catch (error) {
      this.logger.error(
        `Failed to update Stripe subscription price: ${error.message}`
      );
      throw error;
    }
  }

  async cancelSubscriptionImmediately(
    subscriptionId: string
  ): Promise<Stripe.Subscription> {
    try {
      const subscription =
        await this.stripe.subscriptions.cancel(subscriptionId);

      this.logger.log(
        `Cancelled Stripe subscription immediately: ${subscriptionId}`
      );
      return subscription;
    } catch (error) {
      this.logger.error(
        "Failed to cancel Stripe subscription immediately:",
        error.message
      );
      throw error;
    }
  }

  async reactivateSubscription(
    subscriptionId: string
  ): Promise<Stripe.Subscription> {
    try {
      const subscription = await this.stripe.subscriptions.update(
        subscriptionId,
        {
          cancel_at_period_end: false,
        }
      );

      this.logger.log(`Reactivated Stripe subscription: ${subscriptionId}`);
      return subscription;
    } catch (error) {
      this.logger.error(
        "Failed to reactivate Stripe subscription:",
        error.message
      );
      throw error;
    }
  }

  constructWebhookEvent(
    payload: string | Buffer,
    signature: string,
    webhookSecret: string
  ): Stripe.Event {
    try {
      const event = this.stripe.webhooks.constructEvent(
        payload,
        signature,
        webhookSecret
      );
      return event;
    } catch (error) {
      this.logger.error("Failed to construct webhook event:", error.message);
      throw error;
    }
  }

  // ==================== Payment Methods ====================

  async listPaymentMethods(
    customerId: string,
    type: string = "card"
  ): Promise<Stripe.PaymentMethod[]> {
    try {
      const paymentMethods = await this.stripe.paymentMethods.list({
        customer: customerId,
        type: type as any,
      });
      this.logger.log(
        `Retrieved ${paymentMethods.data.length} payment methods for customer: ${customerId}`
      );
      return paymentMethods.data;
    } catch (error) {
      this.logger.error("Failed to list payment methods:", error.message);
      throw error;
    }
  }

  async getPaymentMethod(
    paymentMethodId: string
  ): Promise<Stripe.PaymentMethod> {
    try {
      const paymentMethod =
        await this.stripe.paymentMethods.retrieve(paymentMethodId);
      return paymentMethod;
    } catch (error) {
      this.logger.error("Failed to retrieve payment method:", error.message);
      throw error;
    }
  }

  async attachPaymentMethod(
    paymentMethodId: string,
    customerId: string
  ): Promise<Stripe.PaymentMethod> {
    try {
      const paymentMethod = await this.stripe.paymentMethods.attach(
        paymentMethodId,
        {
          customer: customerId,
        }
      );
      this.logger.log(
        `Attached payment method ${paymentMethodId} to customer ${customerId}`
      );
      return paymentMethod;
    } catch (error) {
      this.logger.error("Failed to attach payment method:", error.message);
      throw error;
    }
  }

  async detachPaymentMethod(
    paymentMethodId: string
  ): Promise<Stripe.PaymentMethod> {
    try {
      const paymentMethod =
        await this.stripe.paymentMethods.detach(paymentMethodId);
      this.logger.log(`Detached payment method ${paymentMethodId}`);
      return paymentMethod;
    } catch (error) {
      this.logger.error("Failed to detach payment method:", error.message);
      throw error;
    }
  }

  async setDefaultPaymentMethod(
    customerId: string,
    paymentMethodId: string
  ): Promise<Stripe.Customer> {
    try {
      const customer = await this.stripe.customers.update(customerId, {
        invoice_settings: {
          default_payment_method: paymentMethodId,
        },
      });
      this.logger.log(
        `Set default payment method ${paymentMethodId} for customer ${customerId}`
      );
      return customer;
    } catch (error) {
      this.logger.error("Failed to set default payment method:", error.message);
      throw error;
    }
  }

  async createSetupIntent(customerId: string): Promise<Stripe.SetupIntent> {
    try {
      const setupIntent = await this.stripe.setupIntents.create({
        customer: customerId,
        payment_method_types: ["card"],
        usage: "off_session",
      });
      this.logger.log(
        `Created setup intent ${setupIntent.id} for customer ${customerId}`
      );
      return setupIntent;
    } catch (error) {
      this.logger.error("Failed to create setup intent:", error.message);
      throw error;
    }
  }

  async getCustomer(customerId: string): Promise<Stripe.Customer> {
    try {
      const customer = await this.stripe.customers.retrieve(customerId);
      return customer as Stripe.Customer;
    } catch (error) {
      this.logger.error("Failed to retrieve customer:", error.message);
      throw error;
    }
  }

  async closeInvoice(invoiceId: string): Promise<Stripe.Invoice> {
    try {
      const invoice = await this.stripe.invoices.voidInvoice(invoiceId);
      this.logger.log(`✅ Invoice ${invoiceId} voided successfully`);
      return invoice;
    } catch (error) {
      this.logger.error(`Failed to void invoice ${invoiceId}:`, error.message);
      throw error;
    }
  }

  async getLatestInvoiceForSubscription(
    subscriptionId: string
  ): Promise<Stripe.Invoice | null> {
    try {
      const invoices = await this.stripe.invoices.list({
        subscription: subscriptionId,
        limit: 1,
        status: "open", // Get the latest open/unpaid invoice
      });

      if (invoices.data.length > 0) {
        return invoices.data[0];
      }

      // If no open invoice, get the latest invoice regardless of status
      const allInvoices = await this.stripe.invoices.list({
        subscription: subscriptionId,
        limit: 1,
      });

      return allInvoices.data.length > 0 ? allInvoices.data[0] : null;
    } catch (error) {
      this.logger.error(
        `Failed to get latest invoice for subscription ${subscriptionId}:`,
        error.message
      );
      return null;
    }
  }

  async createManualCapturePaymentIntent(params: {
    amount_cents: number;
    currency?: string;
    customer_id: string;
    payment_method_id: string;
    description?: string;
    metadata?: Record<string, string>;
  }): Promise<Stripe.PaymentIntent> {
    const currency = params.currency || "usd";
    try {
      const intent = await this.stripe.paymentIntents.create({
        amount: params.amount_cents,
        currency,
        customer: params.customer_id,
        payment_method: params.payment_method_id,
        capture_method: "manual",
        confirm: true,
        off_session: true,
        description: params.description,
        metadata: params.metadata,
      });

      this.logger.log(
        `Created manual-capture PaymentIntent ${intent.id} for customer ${params.customer_id} amount=${params.amount_cents} ${currency}`
      );
      return intent;
    } catch (error) {
      this.logger.error(
        `Failed to create manual-capture PaymentIntent for customer ${params.customer_id}: ${error.message}`
      );
      throw error;
    }
  }

  async capturePaymentIntent(
    paymentIntentId: string
  ): Promise<Stripe.PaymentIntent> {
    try {
      const intent = await this.stripe.paymentIntents.capture(paymentIntentId);
      this.logger.log(`Captured PaymentIntent ${paymentIntentId}`);
      return intent;
    } catch (error) {
      this.logger.error(
        `Failed to capture PaymentIntent ${paymentIntentId}: ${error.message}`
      );
      throw error;
    }
  }

  async cancelPaymentIntent(
    paymentIntentId: string,
    reason?: Stripe.PaymentIntentCancelParams.CancellationReason
  ): Promise<Stripe.PaymentIntent> {
    try {
      const intent = await this.stripe.paymentIntents.cancel(paymentIntentId, {
        cancellation_reason: reason,
      });
      this.logger.log(`Cancelled PaymentIntent ${paymentIntentId}`);
      return intent;
    } catch (error) {
      this.logger.error(
        `Failed to cancel PaymentIntent ${paymentIntentId}: ${error.message}`
      );
      throw error;
    }
  }

  async refundPaymentIntent(
    paymentIntentId: string,
    reason?: Stripe.RefundCreateParams.Reason
  ): Promise<Stripe.Refund> {
    try {
      const refund = await this.stripe.refunds.create({
        payment_intent: paymentIntentId,
        reason,
      });
      this.logger.log(`Refund created for PaymentIntent ${paymentIntentId}`);
      return refund;
    } catch (error) {
      this.logger.error(
        `Failed to refund PaymentIntent ${paymentIntentId}: ${error.message}`
      );
      throw error;
    }
  }

  async retrievePaymentIntent(
    paymentIntentId: string
  ): Promise<Stripe.PaymentIntent | null> {
    try {
      const intent = await this.stripe.paymentIntents.retrieve(
        paymentIntentId,
        {
          expand: ["charges"],
        }
      );
      this.logger.log(`Retrieved PaymentIntent ${paymentIntentId}`);
      return intent;
    } catch (error) {
      this.logger.error(
        `Failed to retrieve PaymentIntent ${paymentIntentId}: ${error.message}`
      );
      return null;
    }
  }
}
