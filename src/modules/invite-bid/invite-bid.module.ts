import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { InviteBidController } from "./invite-bid.controller";
import { InviteBidService } from "./invite-bid.service";
import {
  InviteBid,
  InviteBidSchema,
} from "../../database/schemas/invite-bid.schema";
import {
  VendorInviteTracking,
  VendorInviteTrackingSchema,
} from "../../database/schemas/vendor-invite-tracking.schema";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { Vendor, VendorSchema } from "../../database/schemas/vendor.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "../../database/schemas/processed-quote.schema";
import {
  QuoteUpload,
  QuoteUploadSchema,
} from "../../database/schemas/quote-upload.schema";
import {
  VendorBidSubmission,
  VendorBidSubmissionSchema,
} from "../../database/schemas/vendor-bid-submission.schema";
import {
  WebsiteConfig,
  WebsiteConfigSchema,
} from "../../database/schemas/website-config.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import {
  PaymentMethod,
  PaymentMethodSchema,
} from "../../database/schemas/payment-method.schema";
import { NotificationModule } from "../notification/notification.module";
import { EmailQueueModule } from "../../common/queues/email-queue.module";
import { FileProcessingModule } from "../file-processing/file-processing.module";
import { GoogleMapsService } from "../../common/services/google-maps.service";
import { VendorModule } from "../vendor/vendor.module";
import { QuoteModule } from "../quote/quote.module";
import { StripeService } from "../../common/services/stripe.service";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: InviteBid.name, schema: InviteBidSchema },
      { name: VendorInviteTracking.name, schema: VendorInviteTrackingSchema },
      { name: User.name, schema: UserSchema },
      { name: Vendor.name, schema: VendorSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
      { name: QuoteUpload.name, schema: QuoteUploadSchema },
      { name: VendorBidSubmission.name, schema: VendorBidSubmissionSchema },
      { name: WebsiteConfig.name, schema: WebsiteConfigSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: PaymentMethod.name, schema: PaymentMethodSchema },
    ]),
    NotificationModule,
    EmailQueueModule,
    FileProcessingModule,
    VendorModule,
    QuoteModule,
  ],
  controllers: [InviteBidController],
  providers: [InviteBidService, GoogleMapsService, StripeService],
  exports: [InviteBidService],
})
export class InviteBidModule {}
