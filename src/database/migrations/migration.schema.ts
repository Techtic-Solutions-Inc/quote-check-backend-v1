import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type MigrationDocument = Migration & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class Migration extends Document {
  @Prop({ required: true, unique: true })
  name: string;

  @Prop({ required: true })
  version: string;

  @Prop({ required: true })
  description: string;

  @Prop({ required: true, default: false })
  executed: boolean;

  @Prop()
  executed_at?: Date;

  @Prop()
  execution_time_ms?: number;

  @Prop()
  error_message?: string;

  @Prop({ type: Object })
  metadata?: Record<string, any>;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const MigrationSchema = SchemaFactory.createForClass(Migration);

// Indexes
MigrationSchema.index({ name: 1 });
MigrationSchema.index({ version: 1 });
MigrationSchema.index({ executed: 1 });
MigrationSchema.index({ executed_at: 1 });
