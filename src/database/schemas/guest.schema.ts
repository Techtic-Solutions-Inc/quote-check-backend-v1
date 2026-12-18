import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type GuestDocument = Guest & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class Guest extends Document {
  @Prop({ required: true })
  guest_ip: string;

  @Prop({ required: true })
  user_agent: string;

  @Prop({ default: true })
  is_active: boolean;

  @Prop()
  last_activity_at?: Date;

  @Prop()
  first_visit_at?: Date;

  @Prop()
  total_visits?: number;

  @Prop({ default: 0 })
  quote_uploads_count: number;

  @Prop()
  last_quote_upload_at?: Date;

  @Prop()
  deleted_at?: Date;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const GuestSchema = SchemaFactory.createForClass(Guest);

// Indexes for efficient querying
GuestSchema.index({ guest_ip: 1, user_agent: 1 });
GuestSchema.index({ is_active: 1 });
GuestSchema.index({ last_activity_at: 1 });
GuestSchema.index({ created_at: 1 });
GuestSchema.index({ quote_uploads_count: 1 });

// Pre-save middleware to set first_visit_at and increment total_visits
GuestSchema.pre("save", function (next) {
  if (this.isNew) {
    this.first_visit_at = new Date();
    this.total_visits = 1;
  } else if (this.isModified("last_activity_at")) {
    this.total_visits = (this.total_visits || 0) + 1;
  }
  next();
});
