import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ConfigModule } from "@nestjs/config";
import { FileProcessingController } from "./file-processing.controller";
import {
  QuoteUpload,
  QuoteUploadSchema,
} from "@/database/schemas/quote-upload.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "@/database/schemas/processed-quote.schema";
import {
  FairnessScale,
  FairnessScaleSchema,
} from "@/database/schemas/fairness-scale.schema";
import {
  MarketPricingCache,
  MarketPricingCacheSchema,
} from "@/database/schemas/market-pricing-cache.schema";
import { User, UserSchema } from "@/database/schemas/user.schema";
import { Guest, GuestSchema } from "@/database/schemas/guest.schema";
import {
  InviteBid,
  InviteBidSchema,
} from "@/database/schemas/invite-bid.schema";
import {
  VendorBidSubmission,
  VendorBidSubmissionSchema,
} from "@/database/schemas/vendor-bid-submission.schema";
import { FileProcessingService } from "@/common/services/file-processing.service";
import { QuoteUploadService } from "@/common/services/quote-upload.service";
import { OcrService } from "@/common/services/ocr.service";
// import { OpenaiService } from "@/common/services/openai.service";
import { GeminiService } from "@/common/services/gemini.service";
import { UploadModule } from "@/modules/upload/upload.module";

@Module({
  imports: [
    UploadModule,
    ConfigModule,
    MongooseModule.forFeature([
      { name: QuoteUpload.name, schema: QuoteUploadSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
      { name: FairnessScale.name, schema: FairnessScaleSchema },
      { name: MarketPricingCache.name, schema: MarketPricingCacheSchema },
      { name: User.name, schema: UserSchema },
      { name: Guest.name, schema: GuestSchema },
      { name: InviteBid.name, schema: InviteBidSchema },
      { name: VendorBidSubmission.name, schema: VendorBidSubmissionSchema },
    ]),
  ],
  controllers: [FileProcessingController],
  providers: [
    FileProcessingService,
    QuoteUploadService,
    OcrService,
    // OpenaiService,
    GeminiService,
  ],
  exports: [FileProcessingService, OcrService, GeminiService],
})
export class FileProcessingModule {}
