import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type CmsPageDocument = CmsPage & Document;

@Schema({
  collection: "cms_pages",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class CmsPage extends Document {
  @Prop({ required: true, unique: true })
  page_key: string;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  content: string;

  @Prop({ required: false })
  meta_title?: string;

  @Prop({ required: false })
  meta_description?: string;

  @Prop({ required: false })
  meta_keywords?: string;

  @Prop({ default: true })
  is_active: boolean;

  @Prop({ required: false, enum: ["customer", "vendor"], default: "customer" })
  type?: string;

  @Prop({ required: false })
  updated_by?: string;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const CmsPageSchema = SchemaFactory.createForClass(CmsPage);

// Indexes
CmsPageSchema.index({ page_key: 1 });
CmsPageSchema.index({ is_active: 1 });
CmsPageSchema.index({ type: 1 });
