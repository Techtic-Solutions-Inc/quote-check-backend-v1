import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type FairnessScaleDocument = FairnessScale & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "fairness_scales",
})
export class FairnessScale extends Document {
  @Prop({ type: Number, required: true })
  min_percentage: number; // inclusive

  @Prop({ type: Number, required: true })
  max_percentage: number; // inclusive

  @Prop({ type: String, required: true })
  label: string; // e.g., "Excellent Deal"

  @Prop({ type: String, required: true })
  color_code: string; // e.g., "green", "#16a34a"

  @Prop({ type: Number, default: 0 })
  sort_order?: number;

  @Prop({ type: Boolean, default: true })
  is_active?: boolean;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const FairnessScaleSchema = SchemaFactory.createForClass(FairnessScale);

// For efficient lookups
FairnessScaleSchema.index({ is_active: 1, min_percentage: 1, max_percentage: 1 });

