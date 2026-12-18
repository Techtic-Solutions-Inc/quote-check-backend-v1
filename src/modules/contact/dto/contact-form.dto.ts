import {
  IsEmail,
  IsString,
  IsNotEmpty,
  IsOptional,
  MaxLength,
  MinLength,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";

export class ContactFormDto {
  @ApiProperty({
    description: "Full name of the person submitting the form",
    example: "John Doe",
    required: true,
  })
  @IsString({ message: "Name must be a string" })
  @IsNotEmpty({ message: "Name is required" })
  @MinLength(2, { message: "Name must be at least 2 characters long" })
  @MaxLength(100, { message: "Name cannot exceed 100 characters" })
  name: string;

  @ApiProperty({
    description: "Email address of the sender",
    example: "john.doe@example.com",
    required: true,
  })
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  @Transform(({ value }) => value.toLowerCase())
  email: string;

  @ApiPropertyOptional({
    description: "Subject line for the inquiry",
    example: "Website Inquiry",
    required: false,
  })
  @IsOptional()
  @IsString({ message: "Subject must be a string" })
  @MaxLength(200, { message: "Subject cannot exceed 200 characters" })
  subject?: string;

  @ApiProperty({
    description: "The body of the message or question",
    example: "I would like to know more about your services and pricing.",
    required: true,
  })
  @IsString({ message: "Message must be a string" })
  @IsNotEmpty({ message: "Message is required" })
  @MinLength(10, { message: "Message must be at least 10 characters long" })
  @MaxLength(2000, { message: "Message cannot exceed 2000 characters" })
  message: string;

  @ApiProperty({
    description: "IP address of the sender for security and spam prevention",
    example: "192.168.1.1",
    required: true,
  })
  @IsString({ message: "IP address must be a string" })
  @IsNotEmpty({ message: "IP address is required" })
  ip_address: string;
}

export class ContactFormResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Thank you for your message. We'll get back to you soon!",
  })
  message: string;

  @ApiProperty({
    description: "Submission timestamp",
    example: "2024-01-15T10:30:00.000Z",
  })
  timestamp: Date;
}

export class AdminReplyDto {
  @ApiProperty({
    description: "Admin reply message to the customer",
    example:
      "Thank you for your inquiry. We will review your request and get back to you within 24 hours.",
    required: true,
  })
  @IsString({ message: "Reply message must be a string" })
  @IsNotEmpty({ message: "Reply message is required" })
  @MinLength(10, {
    message: "Reply message must be at least 10 characters long",
  })
  @MaxLength(2000, { message: "Reply message cannot exceed 2000 characters" })
  admin_reply: string;
}

export class AdminReplyResponseDto {
  @ApiProperty({
    description: "Success message",
    example: "Reply sent successfully to customer",
  })
  message: string;

  @ApiProperty({
    description: "Timestamp of the reply",
    example: "2024-01-15T10:30:00.000Z",
  })
  replied_at: Date;
}

export class ContactFormAdminResponseDto {
  @ApiProperty({
    description: "Contact form ID",
    example: "507f1f77bcf86cd799439011",
  })
  _id: string;

  @ApiProperty({
    description: "Customer name",
    example: "John Doe",
  })
  name: string;

  @ApiProperty({
    description: "Customer email",
    example: "john.doe@example.com",
  })
  email: string;

  @ApiProperty({
    description: "Subject of the inquiry",
    example: "Website Inquiry",
    required: false,
  })
  subject?: string;

  @ApiProperty({
    description: "Customer message",
    example: "I would like to know more about your services.",
  })
  message: string;

  @ApiProperty({
    description: "IP address of the sender",
    example: "192.168.1.1",
  })
  ip_address: string;

  @ApiProperty({
    description: "Whether the form has been processed",
    example: true,
  })
  is_processed: boolean;

  @ApiProperty({
    description: "Processing timestamp",
    example: "2024-01-15T10:30:00.000Z",
    required: false,
  })
  processed_at?: Date;

  @ApiProperty({
    description: "Admin reply to customer",
    example: "Thank you for your inquiry. We will get back to you soon.",
    required: false,
  })
  admin_reply?: string;

  @ApiProperty({
    description: "Reply timestamp",
    example: "2024-01-15T10:30:00.000Z",
    required: false,
  })
  replied_at?: Date;

  @ApiProperty({
    description: "Admin who replied",
    example: "Admin User",
    required: false,
  })
  replied_by?: string;

  @ApiProperty({
    description: "Creation timestamp",
    example: "2024-01-15T10:30:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Last update timestamp",
    example: "2024-01-15T10:30:00.000Z",
  })
  updated_at: Date;
}
