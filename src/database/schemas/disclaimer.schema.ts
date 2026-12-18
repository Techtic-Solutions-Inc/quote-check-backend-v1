import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type DisclaimerDocument = Disclaimer & Document;

@Schema({
  collection: "disclaimers",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class Disclaimer extends Document {
  @Prop({ required: true, unique: true })
  disclaimer_key: string;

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

  @Prop({ required: true, enum: ["customer", "vendor"] })
  type: string;

  @Prop({ required: false })
  updated_by?: string;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const DisclaimerSchema = SchemaFactory.createForClass(Disclaimer);

// Indexes
DisclaimerSchema.index({ disclaimer_key: 1 });
DisclaimerSchema.index({ is_active: 1 });
DisclaimerSchema.index({ type: 1 });
