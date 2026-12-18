import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type FaqDocument = Faq & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class Faq extends Document {
  @Prop({ required: true })
  question: string;

  @Prop({ required: true })
  answer: string;

  @Prop({ required: false })
  category?: string;

  @Prop({ default: 0 })
  sort_order: number;

  @Prop({ default: true })
  is_active: boolean;

  @Prop({ required: false })
  created_by?: string;

  @Prop({ required: false })
  updated_by?: string;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const FaqSchema = SchemaFactory.createForClass(Faq);

// Indexes
FaqSchema.index({ is_active: 1 });
FaqSchema.index({ category: 1 });
FaqSchema.index({ sort_order: 1 });
FaqSchema.index({ created_at: -1 });
