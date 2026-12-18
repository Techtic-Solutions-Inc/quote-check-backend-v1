import { RoleEnum } from "@/common/constants/roles.constant";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type QuoteUploadDocument = QuoteUpload & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "quote_uploads",
})
export class QuoteUpload extends Document {
  // User identification - can be either authenticated user or guest
  @Prop({ type: Types.ObjectId, required: false })
  uploader_id?: Types.ObjectId;

  @Prop({ type: String, enum: RoleEnum, required: true })
  uploader_role: RoleEnum;

  // File information
  @Prop({ required: true })
  file_name: string;

  @Prop({ required: true })
  file_url: string;

  @Prop({ required: true })
  file_size: number;

  @Prop({ required: true })
  mime_type: string;

  @Prop({ required: true })
  file_path: string;

  // Quote metadata
  @Prop({ required: false })
  contractor_name?: string;

  @Prop({ required: false })
  service_type?: string;

  @Prop({ required: false })
  location?: string;

  @Prop({ required: false })
  zip_code?: string;

  // AI service selection
  @Prop({
    type: String,
    enum: ["openai", "gemini"],
    default: "gemini",
    required: false,
  })
  ai_service?: "openai" | "gemini";

  // Soft delete
  @Prop()
  deleted_at?: Date;

  // Admin archive: hides the quote from the admin quotes list only.
  // The customer still sees the quote and its report.
  @Prop({ required: false })
  archived_at?: Date;

  @Prop({ type: Types.ObjectId, required: false })
  archived_by?: Types.ObjectId;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const QuoteUploadSchema = SchemaFactory.createForClass(QuoteUpload);

// Indexes for better query performance
QuoteUploadSchema.index({ user_id: 1, created_at: -1 });
QuoteUploadSchema.index({ guest_id: 1, created_at: -1 });
QuoteUploadSchema.index({ created_at: -1 });
