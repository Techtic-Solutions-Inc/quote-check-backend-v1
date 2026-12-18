import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { Vendor, VendorSchema } from "../../database/schemas/vendor.schema";
import { User, UserSchema } from "../../database/schemas/user.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanSchema } from "../../database/schemas/plan.schema";
import {
  SubscriptionHistory,
  SubscriptionHistorySchema,
} from "../../database/schemas/subscription-history.schema";
import { VendorService } from "./vendor.service";
import { VendorController } from "./vendor.controller";
import { SubscriptionService } from "../../common/services/subscription.service";
import { StripeService } from "../../common/services/stripe.service";
import { EmailQueueModule } from "../../common/queues/email-queue.module";
import { SubscriptionHistoryService } from "../admin/services/subscription-history.service";
import { PlanLimitService } from "../../common/services/plan-limit.service";
import {
  QuoteUpload,
  QuoteUploadSchema,
} from "../../database/schemas/quote-upload.schema";
import {
  VendorBidSubmission,
  VendorBidSubmissionSchema,
} from "../../database/schemas/vendor-bid-submission.schema";
import {
  VendorInviteTracking,
  VendorInviteTrackingSchema,
} from "../../database/schemas/vendor-invite-tracking.schema";
import {
  InviteBid,
  InviteBidSchema,
} from "../../database/schemas/invite-bid.schema";
import { NotificationModule } from "../notification/notification.module";
import { VerificationTokenUtil } from "../../common/utils/verification-token.util";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Vendor.name, schema: VendorSchema },
      { name: User.name, schema: UserSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: Plan.name, schema: PlanSchema },
      { name: SubscriptionHistory.name, schema: SubscriptionHistorySchema },
      { name: QuoteUpload.name, schema: QuoteUploadSchema },
      { name: VendorBidSubmission.name, schema: VendorBidSubmissionSchema },
      { name: VendorInviteTracking.name, schema: VendorInviteTrackingSchema },
      { name: InviteBid.name, schema: InviteBidSchema },
    ]),
    EmailQueueModule,
    NotificationModule,
  ],
  controllers: [VendorController],
  providers: [
    VendorService,
    SubscriptionService,
    StripeService,
    SubscriptionHistoryService,
    PlanLimitService,
    VerificationTokenUtil,
  ],
  exports: [VendorService],
})
export class VendorModule {}
