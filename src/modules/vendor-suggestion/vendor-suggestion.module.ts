import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ConfigModule } from "@nestjs/config";
import { VendorSuggestionController } from "./vendor-suggestion.controller";
import { VendorSuggestionService } from "./vendor-suggestion.service";
import {
  VendorSuggestion,
  VendorSuggestionSchema,
} from "../../database/schemas/vendor-suggestion.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "../../database/schemas/processed-quote.schema";
import { User, UserSchema } from "../../database/schemas/user.schema";
import { Vendor, VendorSchema } from "../../database/schemas/vendor.schema";
import {
  Subscription,
  SubscriptionSchema,
} from "../../database/schemas/subscription.schema";
import { GoogleMapsService } from "../../common/services/google-maps.service";
import {
  QuoteUpload,
  QuoteUploadSchema,
} from "@/database/schemas/quote-upload.schema";

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: VendorSuggestion.name, schema: VendorSuggestionSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
      { name: QuoteUpload.name, schema: QuoteUploadSchema },
      { name: User.name, schema: UserSchema },
      { name: Vendor.name, schema: VendorSchema },
      { name: Subscription.name, schema: SubscriptionSchema },
    ]),
  ],
  controllers: [VendorSuggestionController],
  providers: [VendorSuggestionService, GoogleMapsService],
  exports: [VendorSuggestionService],
})
export class VendorSuggestionModule {}
