import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import { RoleEnum, ROLE_IDS } from "../../common/constants/roles.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";

export type UserDocument = User & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class User extends Document {
  @Prop({ required: true, unique: true, lowercase: true })
  email: string;

  @Prop({ required: false }) // Optional for OAuth users
  password: string;

  @Prop({ required: true })
  first_name: string;

  @Prop({ required: true })
  last_name: string;

  @Prop({ type: String, enum: RoleEnum, required: true })
  role: RoleEnum;

  @Prop({ type: Types.ObjectId, required: true })
  role_id: Types.ObjectId;

  @Prop({ type: String, enum: UserStatusEnum, default: UserStatusEnum.ACTIVE })
  status: UserStatusEnum;

  @Prop({ required: false })
  suspension_reason?: string;

  @Prop({ default: false })
  is_email_verified: boolean;

  @Prop({ default: 0 })
  verification_reminder_count: number;

  @Prop({ type: Object })
  email_verification_token?: {
    token: string;
    created_at: Date;
  };

  @Prop({ type: Object })
  password_reset_token?: {
    token: string;
    created_at: Date;
  };

  @Prop()
  last_login_at?: Date;

  @Prop()
  deleted_at?: Date;

  @Prop()
  phone_number?: string;

  @Prop()
  country_code?: string;

  @Prop()
  address?: string;

  @Prop()
  city?: string;

  @Prop()
  state?: string;

  @Prop()
  country?: string;

  @Prop()
  zip_code?: string;

  @Prop()
  profile_pic?: string;

  @Prop()
  oauth_provider?: string; // 'google' or 'facebook' for OAuth users

  @Prop({ default: 0 })
  quote_uploads_count: number;

  @Prop()
  last_quote_upload_at?: Date;

  // Admin-set quote upload limit override (null means use plan limit)
  // If set, this value will be used instead of the plan's quote_uploads_count
  // Use -1 for unlimited, or any positive number for a specific limit
  @Prop({ required: false, type: Number })
  admin_quote_upload_limit?: number;

  // Vendor monthly usage tracking for quote submissions to leads
  @Prop({ default: 0 })
  vendor_quote_submissions_used?: number;

  // When the vendor last submitted a quote to a lead
  @Prop()
  last_vendor_quote_submission_at?: Date;

  @Prop()
  ip_address?: string;

  @Prop()
  user_agent?: string;

  @Prop({ default: 0 })
  failed_login_attempts: number;

  @Prop()
  stripe_customer_id?: string;

  @Prop()
  default_payment_method_id?: string; // Stripe payment method ID for quick reference

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

// Indexes
UserSchema.index({ role: 1 });
UserSchema.index({ role_id: 1 });
UserSchema.index({ status: 1 });
UserSchema.index({ quote_uploads_count: 1 });
UserSchema.index({
  "email_verification_token.token": 1,
  "email_verification_token.created_at": 1,
});
UserSchema.index({
  "password_reset_token.token": 1,
  "password_reset_token.created_at": 1,
});
UserSchema.index({ is_email_verified: 1 });
UserSchema.index({
  role: 1,
  is_email_verified: 1,
  status: 1,
  verification_reminder_count: 1,
});
