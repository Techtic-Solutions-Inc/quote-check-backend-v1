import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import Stripe from "stripe";
import { ConfigService } from "@nestjs/config";
import { User, UserDocument } from "../schemas/user.schema";
import { Plan, PlanDocument } from "../schemas/plan.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../schemas/subscription.schema";
import {
  PaymentMethod,
  PaymentMethodDocument,
} from "../schemas/payment-method.schema";
import {
  SubscriptionHistory,
  SubscriptionHistoryDocument,
} from "../schemas/subscription-history.schema";
import { RoleEnum } from "../../common/constants/roles.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { PlanStatusEnum } from "../../common/constants/plan-status.constant";
import { StripeService } from "../../common/services/stripe.service";

export type CustomerStripeLiveMigrationOptions = {
  /** When false, only logs intended actions (default). */
  execute: boolean;
  /**
   * When true and STRIPE_TEST_SECRET_KEY is set, cancel the customer's old
   * test-mode Stripe subscription after a successful live migration.
   * Never cancels anything in the live account.
   */
  cancel_test_subscriptions: boolean;
  /** Optional: migrate only this customer email (case-insensitive). */
  email?: string;
};

type MigrationCounters = {
  customers_total: number;
  migrated: number;
  already_live: number;
  skipped_existing_live_sub: number;
  skipped_errors: number;
  dry_run_would_migrate: number;
  test_subs_canceled: number;
  history_deleted: number;
  dry_run_history_would_delete: number;
};

@Injectable()
export class CustomerStripeLiveMigrationService {
  private readonly logger = new Logger(CustomerStripeLiveMigrationService.name);

  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Plan.name)
    private readonly planModel: Model<PlanDocument>,
    @InjectModel(Subscription.name)
    private readonly subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(PaymentMethod.name)
    private readonly paymentMethodModel: Model<PaymentMethodDocument>,
    @InjectModel(SubscriptionHistory.name)
    private readonly subscriptionHistoryModel: Model<SubscriptionHistoryDocument>,
    private readonly stripeService: StripeService,
    private readonly configService: ConfigService
  ) {}

  async migrate(
    options: CustomerStripeLiveMigrationOptions
  ): Promise<MigrationCounters> {
    const execute = options.execute === true;
    const cancel_test_subscriptions =
      options.cancel_test_subscriptions === true;
    const email_filter = options.email?.trim().toLowerCase() || "";

    this.logger.log("===========================================");
    this.logger.log("Customer Stripe test → live migration");
    this.logger.log(
      `Mode: ${execute ? "EXECUTE (writes enabled)" : "DRY-RUN (no writes)"}`
    );
    this.logger.log(
      `Cancel test subscriptions: ${cancel_test_subscriptions ? "yes" : "no"}`
    );
    this.logger.log(`Email filter: ${email_filter || "(all customers)"}`);
    this.logger.log("===========================================");

    this.assert_live_stripe_key();

    const live_stripe = this.stripeService.getStripe();
    const test_stripe = this.build_optional_test_stripe();

    if (cancel_test_subscriptions && !test_stripe) {
      throw new Error(
        "cancel_test_subscriptions requires STRIPE_TEST_SECRET_KEY (sk_test_...) in the environment"
      );
    }

    const customer_free_plan = await this.load_and_validate_customer_free_plan();

    const customer_query: Record<string, unknown> = {
      role: RoleEnum.USER,
      status: { $ne: UserStatusEnum.DELETED },
    };

    if (email_filter) {
      customer_query.email = new RegExp(
        `^${email_filter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        "i"
      );
    }

    const customers = await this.userModel.find(customer_query).exec();

    if (email_filter && customers.length === 0) {
      throw new Error(
        `No non-deleted customer found with email "${email_filter}". ` +
          "Check the email and that the user role is USER (customer)."
      );
    }

    this.logger.log(
      `Found ${customers.length} customer(s) to review` +
        (email_filter ? ` for ${email_filter}` : "")
    );

    const counters: MigrationCounters = {
      customers_total: customers.length,
      migrated: 0,
      already_live: 0,
      skipped_existing_live_sub: 0,
      skipped_errors: 0,
      dry_run_would_migrate: 0,
      test_subs_canceled: 0,
      history_deleted: 0,
      dry_run_history_would_delete: 0,
    };

    for (const customer of customers) {
      try {
        await this.migrate_one_customer({
          customer,
          customer_free_plan,
          live_stripe,
          test_stripe,
          execute,
          cancel_test_subscriptions,
          counters,
        });
      } catch (error) {
        counters.skipped_errors++;
        this.logger.error(
          `❌ Failed migrating customer ${customer.email} (${customer._id}): ${error.message}`
        );
      }
    }

    this.logger.log("===========================================");
    this.logger.log("Migration summary");
    this.logger.log(
      `  Customers reviewed:            ${counters.customers_total}`
    );
    this.logger.log(`  Already on live:               ${counters.already_live}`);
    this.logger.log(
      `  Skipped (existing live sub):   ${counters.skipped_existing_live_sub}`
    );
    this.logger.log(`  Migrated:                      ${counters.migrated}`);
    this.logger.log(
      `  Would migrate (dry-run):       ${counters.dry_run_would_migrate}`
    );
    this.logger.log(`  Errors:                        ${counters.skipped_errors}`);
    this.logger.log(
      `  Test subs canceled:           ${counters.test_subs_canceled}`
    );
    this.logger.log(
      `  History deleted:              ${counters.history_deleted}`
    );
    this.logger.log(
      `  History would delete (dry-run): ${counters.dry_run_history_would_delete}`
    );
    this.logger.log("===========================================");

    return counters;
  }

  private assert_live_stripe_key(): void {
    const key = this.configService.get<string>("STRIPE_SECRET_KEY") || "";
    if (!key.startsWith("sk_live_")) {
      throw new Error(
        "Refusing to run: STRIPE_SECRET_KEY must be a live key (sk_live_...). " +
          "Set your live secret key before migrating. This protects the live Stripe account " +
          "from accidental test-mode runs."
      );
    }
    this.logger.log("✓ STRIPE_SECRET_KEY is a live key");
  }

  private build_optional_test_stripe(): Stripe | null {
    const test_key =
      this.configService.get<string>("STRIPE_TEST_SECRET_KEY") || "";
    if (!test_key) {
      this.logger.log(
        "ℹ STRIPE_TEST_SECRET_KEY not set — will not cancel/read test-mode subscriptions"
      );
      return null;
    }
    if (!test_key.startsWith("sk_test_")) {
      throw new Error(
        "STRIPE_TEST_SECRET_KEY must start with sk_test_ (test/staging account only)"
      );
    }
    this.logger.log("✓ STRIPE_TEST_SECRET_KEY configured for optional test cleanup");
    return new Stripe(test_key);
  }

  private async load_and_validate_customer_free_plan(): Promise<PlanDocument> {
    const plan = await this.planModel
      .findOne({
        type: "customer",
        unit_amount: 0,
        status: PlanStatusEnum.ACTIVE,
      })
      .exec();

    if (!plan) {
      throw new Error(
        'No active Customer Free Plan found in DB (type="customer", unit_amount=0). ' +
          "Run the free plan seeder against the live Stripe account first: npm run seed:free-plans"
      );
    }

    if (!plan.price_id || !plan.product_id) {
      throw new Error(
        `Customer Free Plan ${plan._id} is missing product_id/price_id. Run npm run seed:free-plans first.`
      );
    }

    try {
      const price = await this.stripeService.getPrice(plan.price_id);
      const product = await this.stripeService.getProduct(plan.product_id);

      if (price.unit_amount !== 0) {
        throw new Error(
          `Customer Free Plan price ${plan.price_id} is not $0 (unit_amount=${price.unit_amount})`
        );
      }

      this.logger.log(
        `✓ Customer Free Plan ready: "${plan.name}" product=${product.id} price=${price.id}`
      );
      return plan;
    } catch (error) {
      throw new Error(
        `Customer Free Plan Stripe IDs are invalid in the live account ` +
          `(product=${plan.product_id}, price=${plan.price_id}): ${error.message}. ` +
          "Run npm run seed:free-plans with STRIPE_SECRET_KEY=sk_live_... first."
      );
    }
  }

  private async migrate_one_customer(params: {
    customer: UserDocument;
    customer_free_plan: PlanDocument;
    live_stripe: Stripe;
    test_stripe: Stripe | null;
    execute: boolean;
    cancel_test_subscriptions: boolean;
    counters: MigrationCounters;
  }): Promise<void> {
    const {
      customer,
      customer_free_plan,
      live_stripe,
      test_stripe,
      execute,
      cancel_test_subscriptions,
      counters,
    } = params;

    this.logger.log("-------------------------------------------");
    this.logger.log(`Processing customer: ${customer.email} (${customer._id})`);

    const existing_db_subs = await this.subscriptionModel
      .find({ user_id: customer._id })
      .sort({ updated_at: -1 })
      .exec();

    const active_db_sub = existing_db_subs.find((s) =>
      ["active", "trialing"].includes(s.status)
    );
    const primary_db_sub = active_db_sub || existing_db_subs[0] || null;

    const previous_customer_id = customer.stripe_customer_id || null;
    const previous_sub_id = primary_db_sub?.sub_id || null;

    // If Stripe customer already exists and is valid in LIVE, do not recreate.
    const live_customer_from_db = previous_customer_id
      ? await this.safe_retrieve_live_customer(live_stripe, previous_customer_id)
      : null;

    let live_customer: Stripe.Customer | null = live_customer_from_db;

    if (!live_customer) {
      // Prefer an existing live customer with the same email (do not create duplicates).
      live_customer = await this.find_live_customer_by_email(
        live_stripe,
        customer.email
      );
    }

    if (live_customer_from_db) {
      const live_subs = await live_stripe.subscriptions.list({
        customer: live_customer_from_db.id,
        status: "all",
        limit: 20,
      });
      const active_live_sub = live_subs.data.find((s) =>
        ["active", "trialing"].includes(s.status)
      );

      if (active_live_sub) {
        // Already fully on live — only sync DB if needed; never create another sub.
        this.logger.log(
          `✓ Already on live Stripe (customer=${live_customer_from_db.id}, sub=${active_live_sub.id})`
        );
        if (execute) {
          await this.sync_db_to_live_subscription({
            customer,
            live_customer: live_customer_from_db,
            live_subscription: active_live_sub,
            customer_free_plan,
            primary_db_sub,
            force_customer_free_plan: false,
          });
          counters.history_deleted +=
            await this.delete_customer_test_subscription_history(customer._id);
        }
        counters.already_live++;
        return;
      }
    }

    // Stripe customer has an active live subscription on a reused email — do not overwrite.
    if (live_customer) {
      const live_subs = await live_stripe.subscriptions.list({
        customer: live_customer.id,
        status: "all",
        limit: 20,
      });
      const active_live_sub = live_subs.data.find((s) =>
        ["active", "trialing"].includes(s.status)
      );

      if (active_live_sub) {
        const active_price_id =
          active_live_sub.items.data[0]?.price?.id || null;
        const is_customer_free_plan =
          active_price_id === customer_free_plan.price_id;

        this.logger.warn(
          `⚠️ Live customer ${live_customer.id} already has active subscription ${active_live_sub.id} ` +
            `(price=${active_price_id}). Will NOT create another subscription or change live billing. Syncing DB only.`
        );

        if (execute) {
          await this.sync_db_to_live_subscription({
            customer,
            live_customer,
            live_subscription: active_live_sub,
            customer_free_plan,
            primary_db_sub,
            // Complete a partial free-plan migration if that is already what live has.
            force_customer_free_plan: is_customer_free_plan,
          });
          counters.history_deleted +=
            await this.delete_customer_test_subscription_history(customer._id);
        }

        if (is_customer_free_plan) {
          counters.migrated++;
          this.logger.log(
            `✅ Synced existing live Customer Free Plan subscription for ${customer.email}`
          );
        } else {
          counters.skipped_existing_live_sub++;
        }
        return;
      }
    }

    if (!execute) {
      const history_count = await this.count_customer_subscription_history(
        customer._id
      );
      this.logger.log(
        `DRY-RUN: would create/reuse live customer and subscribe to Customer Free Plan ` +
          `(price=${customer_free_plan.price_id}) starting now`
      );
      this.logger.log(
        `DRY-RUN: previous test refs customer=${previous_customer_id || "none"} sub=${previous_sub_id || "none"}`
      );
      this.logger.log(
        `DRY-RUN: would delete ${history_count} test subscription_history record(s) for this customer`
      );
      counters.dry_run_would_migrate++;
      counters.dry_run_history_would_delete += history_count;
      return;
    }

    // Create live Stripe customer if needed
    if (!live_customer) {
      live_customer = await live_stripe.customers.create({
        email: customer.email,
        name: customer.email,
        metadata: {
          user_id: customer._id.toString(),
          role: RoleEnum.USER,
          migrated_from_test: "true",
          previous_test_customer_id: previous_customer_id || "",
          migrated_at: new Date().toISOString(),
        },
      });
      this.logger.log(`✓ Created live Stripe customer: ${live_customer.id}`);
    } else {
      // Attach migration metadata without wiping existing live metadata
      await live_stripe.customers.update(live_customer.id, {
        metadata: {
          ...live_customer.metadata,
          user_id: customer._id.toString(),
          role: RoleEnum.USER,
          migrated_from_test: "true",
          previous_test_customer_id:
            previous_customer_id ||
            live_customer.metadata?.previous_test_customer_id ||
            "",
          migrated_at: new Date().toISOString(),
        },
      });
      this.logger.log(
        `✓ Reusing existing live Stripe customer: ${live_customer.id}`
      );
    }

    // Create live free subscription — period starts at creation time (now)
    const live_subscription = await live_stripe.subscriptions.create({
      customer: live_customer.id,
      items: [{ price: customer_free_plan.price_id, quantity: 1 }],
      metadata: {
        user_id: customer._id.toString(),
        role: RoleEnum.USER,
        plan_type: "free",
        migrated_from_test: "true",
        previous_test_subscription_id: previous_sub_id || "",
      },
    });

    const created_period = this.extract_billing_period(live_subscription);
    this.logger.log(
      `✓ Created live free subscription: ${live_subscription.id} ` +
        `(period ${created_period.current_period_start || "n/a"} → ` +
        `${created_period.current_period_end || "n/a"})`
    );

    await this.sync_db_to_live_subscription({
      customer,
      live_customer,
      live_subscription,
      customer_free_plan,
      primary_db_sub,
    });

    const deleted_history = await this.delete_customer_test_subscription_history(
      customer._id
    );
    counters.history_deleted += deleted_history;

    // Soft-deactivate payment methods that pointed at the old (test) customer.
    // Card tokens cannot be moved from test → live.
    if (previous_customer_id && previous_customer_id !== live_customer.id) {
      await this.paymentMethodModel.updateMany(
        {
          user_id: customer._id,
          stripe_customer_id: previous_customer_id,
          is_active: true,
        },
        {
          $set: {
            is_active: false,
            deleted_at: new Date(),
            is_default: false,
          },
        }
      );
      await this.userModel.updateOne(
        { _id: customer._id },
        { $unset: { default_payment_method_id: 1 } }
      );
    }

    // Optional: cancel old test-mode subscription only (never touches live)
    if (
      cancel_test_subscriptions &&
      test_stripe &&
      previous_sub_id &&
      previous_sub_id !== live_subscription.id
    ) {
      try {
        await test_stripe.subscriptions.cancel(previous_sub_id);
        this.logger.log(
          `✓ Canceled previous TEST subscription ${previous_sub_id}`
        );
        counters.test_subs_canceled++;
      } catch (error) {
        this.logger.warn(
          `⚠️ Could not cancel TEST subscription ${previous_sub_id}: ${error.message}`
        );
      }
    }

    counters.migrated++;
    this.logger.log(
      `✅ Migrated customer ${customer.email} to live Customer Free Plan`
    );
  }

  private async sync_db_to_live_subscription(params: {
    customer: UserDocument;
    live_customer: Stripe.Customer;
    live_subscription: Stripe.Subscription;
    customer_free_plan: PlanDocument;
    primary_db_sub: SubscriptionDocument | null;
    /**
     * When true, force Customer Free Plan fields.
     * When false (already-live sync), preserve the live subscription's actual price.
     */
    force_customer_free_plan?: boolean;
  }): Promise<void> {
    const {
      customer,
      live_customer,
      live_subscription,
      customer_free_plan,
      primary_db_sub,
      force_customer_free_plan = true,
    } = params;

    const live_price = live_subscription.items.data[0]?.price;
    const live_price_id = live_price?.id || customer_free_plan.price_id;
    const live_unit_amount =
      typeof live_price?.unit_amount === "number"
        ? live_price.unit_amount
        : customer_free_plan.unit_amount;

    const price_id = force_customer_free_plan
      ? customer_free_plan.price_id
      : live_price_id;
    const price = force_customer_free_plan ? 0 : live_unit_amount;

    const billing_period = this.extract_billing_period(live_subscription);
    const start_date = this.unix_to_iso(
      (live_subscription as any).start_date ??
        (live_subscription as any).created ??
        null
    );

    const subscription_payload = {
      sub_id: live_subscription.id,
      collection_method:
        live_subscription.collection_method || "charge_automatically",
      currency: live_subscription.currency || "usd",
      current_period_end: billing_period.current_period_end,
      current_period_start: billing_period.current_period_start,
      customer_id: live_customer.id,
      price_id,
      latest_invoice:
        typeof live_subscription.latest_invoice === "string"
          ? live_subscription.latest_invoice
          : live_subscription.latest_invoice?.id || null,
      status: live_subscription.status,
      start_date: start_date || billing_period.current_period_start,
      user_id: customer._id,
      type: "customer",
      price,
      cancel_at_period_end: live_subscription.cancel_at_period_end,
      subscription_item_id: live_subscription.items.data[0]?.id || null,
      scheduled_downgrade: null,
      subscription_expired_flag: false,
    };

    await this.userModel.updateOne(
      { _id: customer._id },
      { $set: { stripe_customer_id: live_customer.id } }
    );

    if (primary_db_sub) {
      // Update in place to avoid unique-index conflicts on sub_id
      await this.subscriptionModel.updateOne(
        { _id: primary_db_sub._id },
        { $set: subscription_payload }
      );

      // Mark any other subscription docs for this user as canceled (DB only)
      await this.subscriptionModel.updateMany(
        {
          user_id: customer._id,
          _id: { $ne: primary_db_sub._id },
          status: { $in: ["active", "trialing"] },
        },
        { $set: { status: "canceled", cancel_at_period_end: false } }
      );
    } else {
      await this.subscriptionModel.create(subscription_payload);
    }
  }

  /**
   * Stripe moved current_period_* onto subscription items in newer API versions.
   * Read from item first, then top-level, then fall back to "now + 1 month".
   */
  private extract_billing_period(subscription: Stripe.Subscription): {
    current_period_start: string;
    current_period_end: string;
  } {
    const stripe_sub = subscription as any;
    const item = subscription.items?.data?.[0] as any;

    const start_unix =
      item?.current_period_start ??
      stripe_sub.current_period_start ??
      stripe_sub.start_date ??
      stripe_sub.created ??
      null;
    const end_unix =
      item?.current_period_end ?? stripe_sub.current_period_end ?? null;

    const start_iso = this.unix_to_iso(start_unix) || new Date().toISOString();
    let end_iso = this.unix_to_iso(end_unix);

    if (!end_iso) {
      const end = new Date(start_iso);
      end.setUTCMonth(end.getUTCMonth() + 1);
      end_iso = end.toISOString();
      this.logger.warn(
        `⚠️ Missing period end on subscription ${subscription.id}; defaulting to +1 month from start`
      );
    }

    return {
      current_period_start: start_iso,
      current_period_end: end_iso,
    };
  }

  private unix_to_iso(unix_seconds: unknown): string | null {
    if (typeof unix_seconds !== "number" || !Number.isFinite(unix_seconds)) {
      return null;
    }
    const date = new Date(unix_seconds * 1000);
    if (Number.isNaN(date.getTime())) {
      return null;
    }
    return date.toISOString();
  }

  private async count_customer_subscription_history(
    customer_id: UserDocument["_id"]
  ): Promise<number> {
    return this.subscriptionHistoryModel.countDocuments({
      user_id: customer_id,
    });
  }

  /**
   * Test-mode subscription_history is not useful after moving a customer to live.
   * Only deletes this customer's rows; vendors and other live users are untouched.
   */
  private async delete_customer_test_subscription_history(
    customer_id: UserDocument["_id"]
  ): Promise<number> {
    const result = await this.subscriptionHistoryModel.deleteMany({
      user_id: customer_id,
    });
    const deleted = result.deletedCount || 0;
    this.logger.log(
      `✓ Removed ${deleted} test subscription_history record(s) for customer ${customer_id}`
    );
    return deleted;
  }

  private async safe_retrieve_live_customer(
    live_stripe: Stripe,
    customer_id: string
  ): Promise<Stripe.Customer | null> {
    try {
      const stripe_customer = await live_stripe.customers.retrieve(customer_id);
      if ((stripe_customer as Stripe.DeletedCustomer).deleted) {
        return null;
      }
      return stripe_customer as Stripe.Customer;
    } catch {
      // Typical when DB still holds a test-mode cus_ ID
      return null;
    }
  }

  private async find_live_customer_by_email(
    live_stripe: Stripe,
    email: string
  ): Promise<Stripe.Customer | null> {
    const result = await live_stripe.customers.list({ email, limit: 1 });
    return result.data[0] || null;
  }
}
