import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type WebsiteConfigDocument = WebsiteConfig & Document;

@Schema({
  collection: "website_config",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class WebsiteConfig extends Document {
  @Prop({ required: true })
  site_name: string;

  @Prop({ required: false })
  logo_url?: string;

  @Prop({ required: false })
  favicon_url?: string;

  @Prop({
    type: Object,
    required: false,
  })
  social_media?: {
    facebook?: string;
    twitter?: string;
    linkedin?: string;
    instagram?: string;
    youtube?: string;
  };

  @Prop({
    type: Object,
    required: false,
  })
  contact_info?: {
    address?: string;
    phone_number?: string;
    state?: string;
    zip_code?: string;
    country?: string;
    email?: string;
  };

  @Prop({
    type: Object,
    required: false,
  })
  seo_settings?: {
    meta_title?: string;
    meta_description?: string;
    meta_keywords?: string;
  };

  @Prop({ type: Number, min: 1, max: 100, default: 10 })
  vendor_invite_radius_miles?: number;

  @Prop({ default: true })
  is_active: boolean;

  @Prop({ required: false })
  updated_by?: string;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const WebsiteConfigSchema = SchemaFactory.createForClass(WebsiteConfig);
