import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ConfigModule } from "@nestjs/config";
import { PdfReportController } from "./report.controller";
import { PdfGenerationService } from "../../common/services/pdf-generation.service";
import { Report, ReportSchema } from "../../database/schemas/report.schema";
import {
  ProcessedQuote,
  ProcessedQuoteSchema,
} from "../../database/schemas/processed-quote.schema";
import { User as UserSchema } from "../../database/schemas/user.schema";
import {
  FairnessScale,
  FairnessScaleSchema,
} from "../../database/schemas/fairness-scale.schema";
@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([
      { name: Report.name, schema: ReportSchema },
      { name: ProcessedQuote.name, schema: ProcessedQuoteSchema },
      { name: UserSchema.name, schema: UserSchema },
      { name: FairnessScale.name, schema: FairnessScaleSchema },
    ]),
  ],
  controllers: [PdfReportController],
  providers: [PdfGenerationService],
  exports: [PdfGenerationService],
})
export class PdfReportModule {}
