import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class VendorInviteResponseDto {
  @ApiProperty({ description: "Vendor ID" })
  vendor_id: string;

  @ApiProperty({ description: "Vendor user ID" })
  vendor_user_id: string;

  @ApiProperty({ description: "Vendor email" })
  vendor_email: string;

  @ApiProperty({ description: "Vendor name" })
  vendor_name: string;

  @ApiPropertyOptional({ description: "Business name" })
  business_name?: string;

  @ApiProperty({ description: "Whether notification was sent" })
  notification_sent: boolean;

  @ApiProperty({ description: "Whether email was sent" })
  email_sent: boolean;

  @ApiPropertyOptional({ description: "When notification was sent" })
  notification_sent_at?: Date;

  @ApiPropertyOptional({ description: "When email was sent" })
  email_sent_at?: Date;

  @ApiProperty({ description: "Whether vendor viewed the invite" })
  viewed: boolean;

  @ApiPropertyOptional({ description: "When vendor viewed the invite" })
  viewed_at?: Date;

  @ApiProperty({ description: "Whether vendor responded" })
  responded: boolean;

  @ApiPropertyOptional({ description: "When vendor responded" })
  responded_at?: Date;
}

export class InviteBidResponseDto {
  @ApiProperty({ description: "Invite bid ID" })
  id: string;

  @ApiProperty({ description: "Customer ID" })
  customer_id: string;

  @ApiProperty({ description: "Customer name" })
  customer_name: string;

  @ApiProperty({ description: "Customer email" })
  customer_email: string;

  @ApiProperty({ description: "Service category" })
  service_category: string;

  @ApiPropertyOptional({
    description:
      "Auto-derived keyword summary for Other jobs (from quote line items / service type). Not entered by the customer.",
    example: "pool, tile, grout, resurfacing",
  })
  other_service_description?: string | null;

  @ApiProperty({ description: "Zip code" })
  zip_code: string;

  @ApiProperty({
    description: "Status",
    enum: ["pending", "active", "closed", "cancelled"],
  })
  status: string;

  @ApiProperty({
    description: "Line items from processed quote (without price information)",
    type: "array",
    items: {
      type: "object",
      properties: {
        item_name: { type: "string" },
        description: { type: "string" },
        quantity: { type: "number" },
        classification_tag: {
          type: "string",
          enum: ["Material", "Labor", "Equipment", "Fee", "Other"],
        },
        model_number: { type: "string" },
        brand: { type: "string" },
        warranty_info: { type: "string" },
        notes: { type: "string" },
      },
    },
  })
  line_items: any[];

  @ApiPropertyOptional({
    description:
      "Tax, permit, and fee items from the processed quote so the vendor can view and update amounts",
    type: "array",
    items: {
      type: "object",
      properties: {
        fee_item_index: { type: "number" },
        item_name: { type: "string" },
        description: { type: "string" },
        fee_type: { type: "string" },
        amount: { type: "number" },
      },
    },
  })
  fees_and_taxes_items?: any[];

  @ApiProperty({
    description: "Vendor invites",
    type: [VendorInviteResponseDto],
  })
  vendor_invites: VendorInviteResponseDto[];

  @ApiProperty({ description: "Total vendors invited" })
  total_vendors_invited: number;

  @ApiProperty({ description: "Total vendors who viewed" })
  total_vendors_viewed: number;

  @ApiProperty({ description: "Total vendors who responded" })
  total_vendors_responded: number;

  @ApiPropertyOptional({ description: "Quote upload ID" })
  quote_upload_id?: string;

  @ApiProperty({ description: "Processed quote ID" })
  processed_quote_id: string;

  @ApiProperty({ description: "Created at" })
  created_at: Date;

  @ApiProperty({ description: "Updated at" })
  updated_at: Date;
}
