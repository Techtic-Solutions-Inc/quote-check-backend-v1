import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type FcmDeviceTokenDocument = FcmDeviceToken & Document;

@Schema({
  collection: "fcm_device_tokens",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class FcmDeviceToken {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  user_id: Types.ObjectId;

  @Prop({ type: String, required: true })
  device_token: string;

  @Prop({ type: String, required: false })
  device_type?: string;

  @Prop({ type: String, required: false })
  device_name?: string;

  @Prop({ type: Boolean, default: true })
  is_active: boolean;

  @Prop({ type: Date })
  last_used_at?: Date;

  @Prop({ type: Date })
  created_at: Date;

  @Prop({ type: Date })
  updated_at: Date;
}

export const FcmDeviceTokenSchema = SchemaFactory.createForClass(FcmDeviceToken);

// Create indexes for better query performance
FcmDeviceTokenSchema.index({ user_id: 1, is_active: 1 });
FcmDeviceTokenSchema.index({ device_token: 1 }, { unique: true });
FcmDeviceTokenSchema.index({ is_active: 1, last_used_at: -1 });

