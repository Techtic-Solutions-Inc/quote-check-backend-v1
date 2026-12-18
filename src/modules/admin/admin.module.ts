import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import {
  SubscriptionHistory,
  SubscriptionHistorySchema,
} from "../../database/schemas/subscription-history.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { User, UserSchema } from "../../database/schemas/user.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "../../database/schemas/processed-quote.schema";
import {
  QuoteUpload,
  QuoteUploadSchema,
} from "../../database/schemas/quote-upload.schema";
import { SubscriptionHistoryService } from "./services/subscription-history.service";
import { FailedQuotesService } from "./services/failed-quotes.service";
import { AdminSubscriptionController } from "./controllers/admin-subscription.controller";
import { FailedQuotesController } from "./controllers/failed-quotes.controller";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SubscriptionHistory.name, schema: SubscriptionHistorySchema },
      { name: Subscription.name, schema: SubscriptionSchema },
      { name: User.name, schema: UserSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
      { name: QuoteUpload.name, schema: QuoteUploadSchema },
    ]),
  ],
  controllers: [AdminSubscriptionController, FailedQuotesController],
  providers: [SubscriptionHistoryService, FailedQuotesService],
  exports: [SubscriptionHistoryService, FailedQuotesService],
})
export class AdminModule {}
