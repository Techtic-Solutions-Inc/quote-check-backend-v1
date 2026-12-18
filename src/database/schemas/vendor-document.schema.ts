import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { DocumentTypeEnum } from "../../common/constants/document-types.constant";

// Document schema for storing uploaded documents
@Schema({ _id: false })
export class VendorDocument {
  @Prop({ required: true })
  document_type: DocumentTypeEnum;

  @Prop({ required: true })
  file_name: string;

  @Prop({ required: true })
  file_url: string;

  @Prop({ required: true })
  file_size: number;

  @Prop({ required: true })
  mime_type: string;

  @Prop({ default: Date.now })
  uploaded_at: Date;

  @Prop()
  description?: string;
}

export const VendorDocumentSchema =
  SchemaFactory.createForClass(VendorDocument);
