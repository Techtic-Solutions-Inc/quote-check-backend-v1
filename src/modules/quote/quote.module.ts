import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";

import {
  QuoteUpload,
  QuoteUploadSchema,
} from "../../database/schemas/quote-upload.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "../../database/schemas/processed-quote.schema";
import {
  InviteBid,
  InviteBidSchema,
} from "../../database/schemas/invite-bid.schema";
import {
  VendorInviteTracking,
  VendorInviteTrackingSchema,
} from "../../database/schemas/vendor-invite-tracking.schema";
import {
  VendorBidSubmission,
  VendorBidSubmissionSchema,
} from "../../database/schemas/vendor-bid-submission.schema";

import { User, UserSchema } from "../../database/schemas/user.schema";
import { Guest, GuestSchema } from "../../database/schemas/guest.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanSchema } from "../../database/schemas/plan.schema";

import { QuoteController } from "./quote.controller";
import { QuoteService } from "./quote.service";
import { QuoteUploadService } from "../../common/services/quote-upload.service";
import { PlanLimitService } from "../../common/services/plan-limit.service";
import { UploadModule } from "../upload/upload.module";

@Module({
  imports: [
    UploadModule,
    MongooseModule.forFeature([
      { name: QuoteUpload.name, schema: QuoteUploadSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
      { name: InviteBid.name, schema: InviteBidSchema },
      { name: VendorInviteTracking.name, schema: VendorInviteTrackingSchema },
      { name: VendorBidSubmission.name, schema: VendorBidSubmissionSchema },
      { name: User.name, schema: UserSchema },
      { name: Guest.name, schema: GuestSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: Plan.name, schema: PlanSchema },
    ]),
  ],
  controllers: [QuoteController],
  providers: [QuoteService, QuoteUploadService, PlanLimitService],
  exports: [QuoteService, QuoteUploadService, PlanLimitService],
})
export class QuoteModule {}
