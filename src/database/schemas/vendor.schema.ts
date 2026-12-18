import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import { VendorStatusEnum } from "../../common/constants/vendor-status.constant";
import { VendorLeadSourceEnum } from "../../common/constants/vendor-lead-source.constant";
import { VendorDocument } from "./vendor-document.schema";

export type VendorDocumentType = Vendor & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class Vendor extends Document {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  user_id: Types.ObjectId;

  @Prop({ required: true })
  business_name: string;

  @Prop({ required: false })
  business_license_number?: string;

  @Prop({ type: [String], required: true })
  service_categories: string[];

  /** Required when OTHER is among service_categories; describes the specific trade offered. */
  @Prop({ required: false })
  other_service_description?: string;

  @Prop({ type: [String], required: true })
  service_zip_codes: string[];

  @Prop({ required: false })
  address?: string;

  @Prop({ required: false })
  base_zip_code?: string;

  @Prop([
    {
      zip_code: { type: String, required: true },
    },
  ])
  service_area: Array<{ zip_code: string }>;

  @Prop({ type: [VendorDocument], default: [] })
  business_documents: VendorDocument[];

  @Prop({ default: 0 })
  rating: number;

  @Prop({
    type: String,
    enum: VendorStatusEnum,
    default: VendorStatusEnum.PENDING,
  })
  status: VendorStatusEnum;

  @Prop({ required: false })
  rejection_note?: string;

  /** Set only when the vendor registers via the public form (not admin invite). */
  @Prop({
    type: String,
    enum: Object.values(VendorLeadSourceEnum),
    required: false,
  })
  referred_by?: VendorLeadSourceEnum;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const VendorSchema = SchemaFactory.createForClass(Vendor);

// Indexes
VendorSchema.index({ user_id: 1 });
VendorSchema.index({ service_categories: 1 });
VendorSchema.index({ service_zip_codes: 1 });
VendorSchema.index({ base_zip_code: 1 });
VendorSchema.index({ address: 1 });
VendorSchema.index({ "service_area.zip_code": 1 });
VendorSchema.index({ status: 1 });
