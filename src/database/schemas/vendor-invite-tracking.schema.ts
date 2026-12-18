import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type VendorInviteTrackingDocument = VendorInviteTracking & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "vendor_invite_tracking",
})
export class VendorInviteTracking extends Document {
  // Reference to the invite bid
  @Prop({ type: Types.ObjectId, ref: "InviteBid", required: true })
  invite_bid_id: Types.ObjectId;

  // Vendor information
  @Prop({ type: Types.ObjectId, ref: "Vendor", required: true })
  vendor_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  vendor_user_id: Types.ObjectId;

  // Engagement tracking
  @Prop({ type: Boolean, default: false })
  viewed: boolean;

  @Prop({ type: Date })
  viewed_at?: Date;

  @Prop({ type: Boolean, default: false })
  responded: boolean;

  @Prop({ type: Date })
  responded_at?: Date;

  // Track if vendor cancelled the invite
  @Prop({ type: Boolean, default: false })
  cancelled_by_vendor: boolean;

  @Prop({ type: Date })
  cancelled_at?: Date;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const VendorInviteTrackingSchema =
  SchemaFactory.createForClass(VendorInviteTracking);

// Indexes for efficient querying
VendorInviteTrackingSchema.index({ invite_bid_id: 1 });
VendorInviteTrackingSchema.index({ vendor_id: 1 });
VendorInviteTrackingSchema.index({ vendor_user_id: 1 });
VendorInviteTrackingSchema.index(
  { invite_bid_id: 1, vendor_user_id: 1 },
  { unique: true }
);
VendorInviteTrackingSchema.index({ created_at: -1 });
