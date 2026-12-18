import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type ContactFormDocument = ContactForm & Document;

@Schema({
  collection: "contact_forms",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class ContactForm extends Document {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true, lowercase: true })
  email: string;

  @Prop({ required: false })
  subject?: string;

  @Prop({ required: true })
  message: string;

  @Prop({ required: true })
  ip_address: string;

  @Prop({ default: false })
  is_processed: boolean;

  @Prop({ required: false })
  processed_at?: Date;

  @Prop({ required: false })
  admin_reply?: string;

  @Prop({ required: false })
  replied_at?: Date;

  @Prop({ required: false })
  replied_by?: string;

  @Prop()
  deleted_at?: Date;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const ContactFormSchema = SchemaFactory.createForClass(ContactForm);
