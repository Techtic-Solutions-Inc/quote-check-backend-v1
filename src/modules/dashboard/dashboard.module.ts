import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { DashboardController } from "./dashboard.controller";
import { DashboardService } from "./dashboard.service";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { Vendor, VendorSchema } from "../../database/schemas/vendor.schema";
import {
  QuoteUpload,
  QuoteUploadSchema,
} from "../../database/schemas/quote-upload.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "../../database/schemas/processed-quote.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Vendor.name, schema: VendorSchema },
      { name: QuoteUpload.name, schema: QuoteUploadSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
    ]),
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
