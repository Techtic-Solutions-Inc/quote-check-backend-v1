import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type ReportDocument = Report & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "reports",
})
export class Report extends Document {
  // Reference to the processed quote
  @Prop({ type: Types.ObjectId, ref: "ProcessedQuote", required: true })
  processed_quote_id: Types.ObjectId;

  // Reference to the quote upload
  @Prop({ type: Types.ObjectId, ref: "QuoteUpload", required: true })
  quote_upload_id: Types.ObjectId;

  // User who generated the report
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  generated_by: Types.ObjectId;

  // PDF file information
  @Prop({ type: String, required: true })
  file_name: string;

  @Prop({ type: String, required: true })
  file_url: string; // S3 URL or local path

  @Prop({ type: String, required: true })
  file_key: string; // S3 key or local filename

  @Prop({ type: Number })
  file_size?: number; // Size in bytes

  // Email information
  @Prop({ type: String, required: false })
  sent_to_email?: string;

  @Prop({ type: Boolean, default: true })
  email_sent: boolean;

  @Prop({ type: Date })
  email_sent_at?: Date;

  // Environment where generated
  @Prop({ type: String, enum: ["development", "production"], required: true })
  environment: string;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const ReportSchema = SchemaFactory.createForClass(Report);

// Indexes
ReportSchema.index({ processed_quote_id: 1 });
ReportSchema.index({ quote_upload_id: 1 });
ReportSchema.index({ generated_by: 1 });
ReportSchema.index({ created_at: -1 });

