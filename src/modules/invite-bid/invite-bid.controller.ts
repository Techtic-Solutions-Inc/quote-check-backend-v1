import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  UseGuards,
  HttpStatus,
  Query,
  Logger,
  Patch,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiBody,
} from "@nestjs/swagger";
import { InviteBidService } from "./invite-bid.service";
import { CreateInviteBidDto } from "./dto/create-invite-bid.dto";
import { VendorInviteBidListDto } from "./dto/vendor-invite-bid-list.dto";
import { VendorSubmittedBidsListDto } from "./dto/vendor-submitted-bids-list.dto";
import { SubmitVendorBidDto } from "./dto/submit-vendor-bid.dto";
import { EditVendorBidItemPricesDto } from "./dto/edit-vendor-bid-item-prices.dto";
import { ReuploadVendorBidDto } from "./dto/reupload-vendor-bid.dto";
import { ApproveBidDto } from "./dto/approve-bid.dto";
import { RejectBidDto } from "./dto/reject-bid.dto";
import { CancelInviteBidDto } from "./dto/cancel-invite-bid.dto";
import { CancelVendorInviteBidDto } from "./dto/cancel-vendor-invite-bid.dto";
import { CancelVendorSubmittedBidDto } from "./dto/cancel-vendor-submitted-bid.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { User } from "../../common/decorators/user.decorator";
import { ApiResponseDto } from "../../common/dto/api-response.dto";
import { UserDocument } from "@/database/schemas/user.schema";
import { CustomerInviteVendorListDto } from "./dto/customer-invite-vendor-list.dto";
import {
  AdminVendorSubmittedQuotesQueryDto,
  AdminVendorSubmittedQuotesListResponseDto,
  AdminVendorSubmittedQuoteDetailsQueryDto,
  AdminVendorSubmittedQuoteDetailsResponseDto,
  AdminApprovedVendorBidsQueryDto,
  AdminApprovedVendorBidsResponseDto,
} from "./dto/admin-vendor-submitted-quotes.dto";
import {
  PaymentHistoryQueryDto,
  PaymentHistoryResponseDto,
} from "./dto/payment-history.dto";
import {
  AdminUpdateInviteBidCategoryDto,
  AdminUpdateInviteBidCategoryResponseDto,
} from "./dto/admin-update-invite-bid-category.dto";
import { UsePipes, ValidationPipe } from "@nestjs/common";
import { JWTUserPayload } from "../../common/types/jwt.types";
import { SubmitVendorBidOldDto } from "./dto/submit-vendor-bid-old.dto";

@ApiTags("Invite Bids")
@Controller("invite-bids")
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class InviteBidController {
  private readonly logger = new Logger(InviteBidController.name);

  constructor(private readonly inviteBidService: InviteBidService) {}

  @Post()
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "Create a new invite bid",
    description: `
      Creates a new invite bid and notifies all vendors within the configured vendor invite radius (default 10 miles) of the quote upload's zip code
      matching the service category. All matching vendors will receive:
      - An in-app notification
      - An email notification
      
      **Requirements:**
      - Customer must be authenticated
      - Service category must match vendor service categories
      - Quote upload must have a valid zip code
      - Vendors must have latitude/longitude coordinates in their user profile
      
      **Note:** The zip code is automatically retrieved from the quote upload. Vendors are found within the configured radius (default 10 miles) of that zip code.
    `,
  })
  @ApiBody({
    type: CreateInviteBidDto,
    description:
      "Invite bid creation data. Both processed_quote_id and quote_upload_id are required. The zip code will be automatically retrieved from the quote upload.",
    examples: {
      example: {
        summary: "Create invite bid",
        description:
          "Create an invite bid with service category, processed quote ID, and quote upload ID. The zip code from the quote upload will be used to find vendors within the configured radius (default 10 miles). Report details will be automatically populated from the processed quote.",
        value: {
          service_category: "PLUMBING",
          processed_quote_id: "507f1f77bcf86cd799439011",
          quote_upload_id: "507f1f77bcf86cd799439009",
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Bid invitation sent to all vendors successfully",
    schema: {
      example: {
        success: true,
        status_code: 201,
        message: "Bid invitation sent to all vendors successfully",
        data: {
          id: "507f1f77bcf86cd799439015",
          customer_id: "507f1f77bcf86cd799439010",
          customer_name: "John Doe",
          customer_email: "john@example.com",
          service_category: "PLUMBING",
          zip_code: "90001",
          status: "active",
          total_vendors_invited: 5,
          created_at: "2025-01-15T10:30:00.000Z",
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid input or no vendors found",
  })
  async createInviteBid(
    @Body() createDto: CreateInviteBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `createInviteBid called by user ${user._id?.toString()} with processed_quote_id=${createDto.processed_quote_id} and quote_upload_id=${createDto.quote_upload_id}`
    );
    const inviteBid = await this.inviteBidService.createInviteBid(
      user._id.toString(),
      createDto
    );

    // Populate customer info for response
    const customerName = `${user.first_name} ${user.last_name}`;
    console.log(inviteBid);
    return {
      success: true,
      status_code: HttpStatus.OK,
      message:
        inviteBid.message || "Bid invitation sent to all vendors successfully",
      data: inviteBid.message
        ? null
        : {
            id: inviteBid._id.toString(),
            customer_id: inviteBid.customer_id.toString(),
            customer_name: customerName,
            customer_email: user.email,
            service_category: inviteBid.service_category,
            zip_code: inviteBid.zip_code,
            status: inviteBid.status,
            total_vendors_invited: inviteBid.total_vendors_invited,
            created_at: inviteBid.created_at,
          },
      timestamp: new Date().toISOString(),
    };
  }

  @Get("vendor/my-invites")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Get invite bids for the authenticated vendor",
    description: `
      Returns all invite bids that were sent to the authenticated vendor.
      Includes filtering by status, service category, and zip code.
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Invite bids retrieved successfully",
  })
  async getVendorInviteBids(
    @Query() query: VendorInviteBidListDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `getVendorInviteBids called by vendor user ${user._id?.toString()} with query=${JSON.stringify(
        query
      )}`
    );
    const result = await this.inviteBidService.getVendorInviteBids(
      user._id.toString(),
      query
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Invite bids retrieved successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("vendor/my-bids")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Get all submitted bids for the authenticated vendor",
    description: `
      Returns all bids that the authenticated vendor has submitted.
      Includes filtering by status, service category, and zip code.
      
      **Response includes:**
      - All submitted bids with invite bid details
      - Customer details (only for approved bids)
      - Quote file information
      - Bid status and timestamps
      - Statistics (total, pending, approved, rejected, closed)
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Submitted bids retrieved successfully",
  })
  async getVendorSubmittedBids(
    @Query() query: VendorSubmittedBidsListDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `getVendorSubmittedBids called by vendor user ${user._id?.toString()} with query=${JSON.stringify(
        query
      )}`
    );
    const result = await this.inviteBidService.getVendorSubmittedBids(
      user._id.toString(),
      query
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Submitted bids retrieved successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("vendor/:inviteBidId")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Get invite bid details by ID",
    description: `
      Returns detailed information about a specific invite bid.
      Automatically marks the invite as viewed when accessed.
    `,
  })
  @ApiParam({
    name: "inviteBidId",
    description: "Invite bid ID",
    example: "507f1f77bcf86cd799439015",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Invite bid retrieved successfully",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invite bid not found",
  })
  async getInviteBidById(
    @Param("inviteBidId") inviteBidId: string,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `getInviteBidById called by vendor user ${user._id?.toString()} for inviteBidId=${inviteBidId}`
    );
    const inviteBid = await this.inviteBidService.getInviteBidById(
      inviteBidId,
      user._id.toString()
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Invite bid retrieved successfully",
      data: inviteBid,
      timestamp: new Date().toISOString(),
    };
  }

  // COMMENTED OUT: Old flow with quote upload and analysis
  @Post("vendor/submit-bid/old")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Submit vendor quote for an invited lead",
    description: `
      Allows vendors to submit their quote file for an invited lead.
      The vendor must have been invited to the lead and must submit their own quote file.
  
      **Requirements:**
      - Vendor must be authenticated
      - Vendor must be invited to the specific invite bid
      - Quote upload must belong to the vendor
      - Invite bid must be active
  
      **What happens:**
      - Creates a vendor bid submission record
      - Marks vendor as responded in tracking
      - Sends notification to customer about new bid
      - Updates invite bid response count
    `,
  })
  @ApiBody({
    type: SubmitVendorBidOldDto,
    description: "Vendor bid submission data",
    examples: {
      example: {
        summary: "Submit vendor bid",
        description:
          "Submit a quote file as a bid for an invited lead with optional message to customer",
        value: {
          invite_bid_id: "507f1f77bcf86cd799439015",
          quote_upload_id: "507f1f77bcf86cd799439011",
          message_to_customer:
            "Thank you for the opportunity. I believe our quote offers excellent value and quality workmanship.",
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Vendor bid submitted successfully",
    schema: {
      example: {
        success: true,
        status_code: 201,
        message: "Vendor bid submitted successfully",
        data: {
          id: "507f1f77bcf86cd799439020",
          invite_bid_id: "507f1f77bcf86cd799439015",
          vendor_id: "507f1f77bcf86cd799439016",
          vendor_user_id: "507f1f77bcf86cd799439017",
          customer_id: "507f1f77bcf86cd799439010",
          quote_upload_id: "507f1f77bcf86cd799439011",
          processed_quote_id: "507f1f77bcf86cd799439012",
          message_to_customer:
            "Thank you for the opportunity. I believe our quote offers excellent value.",
          status: "pending",
          service_category: "PLUMBING",
          zip_code: "90001",
          created_at: "2025-01-15T10:30:00.000Z",
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid input or bid already submitted",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invite bid, quote upload, or vendor invite not found",
  })
  async submitVendorBid(
    @Body() submitDto: SubmitVendorBidOldDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `submitVendorBid (old) called by vendor user ${user._id?.toString()} with invite_bid_id=${submitDto.invite_bid_id} and quote_upload_id=${submitDto.quote_upload_id}`
    );
    const submission = await this.inviteBidService.submitVendorBid(
      user._id.toString(),
      submitDto
    );

    return {
      success: true,
      status_code: HttpStatus.CREATED,
      message: "Vendor bid submitted successfully",
      data: {
        id: submission._id.toString(),
        invite_bid_id: submission.invite_bid_id.toString(),
        vendor_id: submission.vendor_id.toString(),
        vendor_user_id: submission.vendor_user_id.toString(),
        customer_id: submission.customer_id.toString(),
        quote_upload_id: submission.quote_upload_id.toString(),
        processed_quote_id: submission.processed_quote_id?.toString(),
        message_to_customer: submission.message_to_customer,
        status: submission.status,
        service_category: submission.service_category,
        zip_code: submission.zip_code,
        created_at: submission.created_at,
        updated_at: submission.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Post("vendor/submit-bid")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Submit vendor bid with unit prices for each item",
    description: `
      Allows vendors to submit unit prices for each item in the invite bid.
      The vendor must have been invited to the lead and must provide prices for all items.
      Vendors can also submit amounts for tax/permit/fee items, and add extra tax or permit rows.
      
      **Requirements:**
      - Vendor must be authenticated
      - Vendor must be invited to the specific invite bid
      - Must provide unit prices for all items in the invite bid
      - Invite bid must be active
      
      **What happens:**
      - Creates a vendor bid submission record with item prices
      - Marks vendor as responded in tracking
      - Sends notification to customer about new bid
      - Updates invite bid response count
    `,
  })
  @ApiBody({
    type: SubmitVendorBidDto,
    description: "Vendor bid submission data with unit prices",
    examples: {
      example: {
        summary: "Submit vendor bid",
        description:
          "Submit unit prices for each item in the invite bid with optional message to customer",
        value: {
          invite_bid_id: "507f1f77bcf86cd799439015",
          quote_upload_id: "507f1f77bcf86cd799439011",
          item_prices: [
            { item_index: 0, unit_price: 150.5 },
            { item_index: 1, unit_price: 75.0 },
            { item_index: 2, unit_price: 200.0 },
          ],
          message_to_customer:
            "Thank you for the opportunity. I believe our quote offers excellent value and quality workmanship.",
          labor_item_prices: [
            { labor_item_index: 0, unit_price: 75.0 },
            { labor_item_index: 1, unit_price: 50.0 },
          ],
          fee_item_prices: [
            { fee_item_index: 0, amount: 100.0 },
            { fee_item_index: 1, amount: 50.0 },
          ],
          additional_fees_and_taxes_items: [
            {
              item_name: "Building Permit",
              fee_type: "permit",
              amount: 150.0,
              description: "City building permit",
            },
          ],
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: "Vendor bid submitted successfully",
    schema: {
      example: {
        success: true,
        status_code: 201,
        message: "Vendor bid submitted successfully",
        data: {
          id: "507f1f77bcf86cd799439020",
          invite_bid_id: "507f1f77bcf86cd799439015",
          vendor_id: "507f1f77bcf86cd799439016",
          vendor_user_id: "507f1f77bcf86cd799439017",
          customer_id: "507f1f77bcf86cd799439010",
          quote_upload_id: "507f1f77bcf86cd799439011",
          item_prices: [
            { item_index: 0, unit_price: 150.5 },
            { item_index: 1, unit_price: 75.0 },
          ],
          message_to_customer:
            "Thank you for the opportunity. I believe our quote offers excellent value.",
          labor_item_prices: [
            { labor_item_index: 0, unit_price: 75.0 },
            { labor_item_index: 1, unit_price: 50.0 },
          ],
          fee_item_prices: [
            { fee_item_index: 0, amount: 100.0 },
            { fee_item_index: 1, amount: 50.0 },
          ],
          additional_fees_and_taxes_items: [
            {
              item_name: "Building Permit",
              fee_type: "permit",
              amount: 150.0,
            },
          ],
          status: "pending",
          service_category: "PLUMBING",
          zip_code: "90001",
          created_at: "2025-01-15T10:30:00.000Z",
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid input or bid already submitted",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invite bid or vendor invite not found",
  })
  async submitVendorBidWithPrices(
    @Body() submitDto: SubmitVendorBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `submitVendorBidWithPrices called by vendor user ${user._id?.toString()} with invite_bid_id=${submitDto.invite_bid_id}`
    );
    const submission = await this.inviteBidService.submitVendorBidWithPrices(
      user._id.toString(),
      submitDto
    );

    return {
      success: true,
      status_code: HttpStatus.CREATED,
      message: "Vendor bid submitted successfully",
      data: {
        id: submission._id.toString(),
        invite_bid_id: submission.invite_bid_id.toString(),
        vendor_id: submission.vendor_id.toString(),
        vendor_user_id: submission.vendor_user_id.toString(),
        customer_id: submission.customer_id.toString(),
        quote_upload_id: submission.quote_upload_id?.toString(),
        item_prices: submission.item_prices || [],
        message_to_customer: submission.message_to_customer,
        labor_item_prices: submission.labor_item_prices || [],
        fee_item_prices: submission.fee_item_prices || [],
        additional_fees_and_taxes_items:
          submission.additional_fees_and_taxes_items || [],
        status: submission.status,
        service_category: submission.service_category,
        zip_code: submission.zip_code,
        created_at: submission.created_at,
        updated_at: submission.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Post("vendor/edit-bid-item-prices")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Edit vendor bid item unit prices",
    description: `
      Allows vendors to edit unit prices for items in their submitted bid.
      Vendors can also update tax/permit/fee amounts and add extra tax or permit rows.
      The vendor can only edit when the customer has not approved the bid yet.
      
      **Requirements:**
      - Vendor must be authenticated
      - Vendor must own the bid submission
      - Bid status must be PENDING (not approved, rejected, closed, or cancelled)
      - Must provide unit prices for all items in the invite bid
      
      **What happens:**
      - Updates the item_prices array in the vendor bid submission
      - Optionally updates the message to customer
      - Bid status remains unchanged
    `,
  })
  @ApiBody({
    type: EditVendorBidItemPricesDto,
    description: "Vendor bid item prices edit data",
    examples: {
      example: {
        summary: "Edit vendor bid item prices",
        description:
          "Edit unit prices for items in the submitted bid with optional message update",
        value: {
          vendor_bid_submission_id: "507f1f77bcf86cd799439020",
          item_prices: [
            { item_index: 0, unit_price: 145.0 },
            { item_index: 1, unit_price: 70.0 },
            { item_index: 2, unit_price: 195.0 },
          ],
          message_to_customer:
            "Updated prices - we can offer better rates for bulk orders.",
          labor_item_prices: [
            { labor_item_index: 0, unit_price: 70.0 },
            { labor_item_index: 1, unit_price: 45.0 },
          ],
          fee_item_prices: [
            { fee_item_index: 0, amount: 90.0 },
            { fee_item_index: 1, amount: 45.0 },
          ],
          additional_fees_and_taxes_items: [
            {
              item_name: "Building Permit",
              fee_type: "permit",
              amount: 125.0,
              description: "City building permit",
            },
          ],
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Vendor bid item prices updated successfully",
    schema: {
      example: {
        success: true,
        status_code: 200,
        message: "Vendor bid item prices updated successfully",
        data: {
          id: "507f1f77bcf86cd799439020",
          invite_bid_id: "507f1f77bcf86cd799439015",
          vendor_id: "507f1f77bcf86cd799439016",
          vendor_user_id: "507f1f77bcf86cd799439017",
          customer_id: "507f1f77bcf86cd799439010",
          item_prices: [
            { item_index: 0, unit_price: 145.0 },
            { item_index: 1, unit_price: 70.0 },
          ],
          message_to_customer:
            "Updated prices - we can offer better rates for bulk orders.",
          labor_item_prices: [
            { labor_item_index: 0, unit_price: 70.0 },
            { labor_item_index: 1, unit_price: 45.0 },
          ],
          fee_item_prices: [
            { fee_item_index: 0, amount: 90.0 },
            { fee_item_index: 1, amount: 45.0 },
          ],
          additional_fees_and_taxes_items: [
            {
              item_name: "Building Permit",
              fee_type: "permit",
              amount: 125.0,
            },
          ],
          status: "pending",
          service_category: "PLUMBING",
          zip_code: "90001",
          updated_at: "2025-01-15T11:30:00.000Z",
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid input, bid already approved, or cannot edit",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Vendor bid submission not found",
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Not authorized to edit this bid submission",
  })
  async editVendorBidItemPrices(
    @Body() editDto: EditVendorBidItemPricesDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `editVendorBidItemPrices called by vendor user ${user._id?.toString()} for vendor_bid_submission_id=${editDto.vendor_bid_submission_id}`
    );
    const submission = await this.inviteBidService.editVendorBidItemPrices(
      user._id.toString(),
      editDto
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Vendor bid item prices updated successfully",
      data: {
        id: submission._id.toString(),
        invite_bid_id: submission.invite_bid_id.toString(),
        vendor_id: submission.vendor_id.toString(),
        vendor_user_id: submission.vendor_user_id.toString(),
        customer_id: submission.customer_id.toString(),
        quote_upload_id: submission.quote_upload_id?.toString(),
        item_prices: submission.item_prices || [],
        message_to_customer: submission.message_to_customer,
        labor_item_prices: submission.labor_item_prices || [],
        fee_item_prices: submission.fee_item_prices || [],
        additional_fees_and_taxes_items:
          submission.additional_fees_and_taxes_items || [],
        status: submission.status,
        service_category: submission.service_category,
        zip_code: submission.zip_code,
        created_at: submission.created_at,
        updated_at: submission.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  // COMMENTED OUT: Old flow with quote upload and analysis
  @Post("vendor/reupload-bid")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Re-upload vendor quote when AI analysis fails",
    description: `
      Allows vendors to attach a new quote file to an existing bid submission when
      the previous AI processing failed. The invite bid must still be active and the
      prior processed quote must have a failed status.
  
      **Requirements:**
      - Vendor must own the submission
      - Submission must still be pending
      - Previous processed quote must have failed
      - Provide a new quote upload ID belonging to the vendor
    `,
  })
  @ApiBody({
    type: ReuploadVendorBidDto,
    description: "Vendor bid re-upload payload",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Vendor bid re-upload accepted and processing restarted",
  })
  async reuploadVendorBid(
    @Body() reuploadDto: ReuploadVendorBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `reuploadVendorBid called by vendor user ${user._id?.toString()} for vendor_bid_submission_id=${reuploadDto.vendor_bid_submission_id} with quote_upload_id=${reuploadDto.quote_upload_id}`
    );
    const submission = await this.inviteBidService.reuploadVendorBid(
      user._id.toString(),
      reuploadDto
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Vendor bid re-upload started successfully",
      data: {
        id: submission._id.toString(),
        invite_bid_id: submission.invite_bid_id.toString(),
        vendor_id: submission.vendor_id.toString(),
        vendor_user_id: submission.vendor_user_id.toString(),
        customer_id: submission.customer_id.toString(),
        quote_upload_id: submission.quote_upload_id.toString(),
        processed_quote_id: submission.processed_quote_id?.toString(),
        message_to_customer: submission.message_to_customer,
        status: submission.status,
        service_category: submission.service_category,
        zip_code: submission.zip_code,
        created_at: submission.created_at,
        updated_at: submission.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Get("customer/compare")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "Compare customer's invite bid with vendor submissions",
    description: `
      Returns a combined payload containing the customer's original invite quote
      and vendor submissions for that invite bid so the customer can
      compare them side-by-side.
      
      **Response includes:**
      - Invite bid metadata
      - Customer's uploaded quote + processed report
      - Vendor submissions with quote files and processed reports (filtered by vendor_id if provided)
      - Vendor bid statistics (pending, approved, rejected, closed)
      
      **Filtering:**
      - When vendor_id array is provided, only returns processed quotes shared by those specific vendors for the quote upload
      - When vendor_id is not provided, returns all vendor submissions for the invite bid
    `,
  })
  @ApiQuery({
    name: "quote_upload_id",
    required: false,
    description: "Quote upload ID tied to the invite bid",
  })
  @ApiQuery({
    name: "processed_quote_id",
    required: false,
    description: "Processed quote ID tied to the invite bid",
  })
  @ApiQuery({
    name: "vendor_id",
    required: false,
    description:
      "Array of vendor IDs to filter results. When provided, only returns processed quotes shared by these vendors for the quote upload",
    type: [String],
    isArray: true,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Invite bid comparison retrieved successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Unauthorized to view this invite bid",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invite bid not found",
  })
  async getInviteBidComparison(
    @Query() query: CustomerInviteVendorListDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `getInviteBidComparison called by customer user ${user._id?.toString()} with query=${JSON.stringify(
        query
      )}`
    );
    const result = await this.inviteBidService.getInviteBidComparison(
      user._id.toString(),
      query
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Invite bid comparison retrieved successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("customer/invite/vendors")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "List vendors invited to a customer's specific invite bid",
    description: `
      Returns the vendors invited to the specified invite bid with business
      information only (no personal contact details). Useful for customers to
      see who has been invited, viewed, or responded to their invite.
    `,
  })
  @ApiQuery({
    name: "quote_upload_id",
    required: false,
    description: "Quote upload ID tied to the invite bid",
  })
  @ApiQuery({
    name: "processed_quote_id",
    required: false,
    description: "Processed quote ID tied to the invite bid",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Invited vendors retrieved successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Unauthorized to view this invite bid",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invite bid not found",
  })
  async getCustomerInvitedVendors(
    @Query() query: CustomerInviteVendorListDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `getCustomerInvitedVendors called by customer user ${user._id?.toString()} with query=${JSON.stringify(
        query
      )}`
    );
    const result = await this.inviteBidService.getCustomerInvitedVendors(
      user._id.toString(),
      query
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Invited vendors retrieved successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("customer/bids")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "Get all vendor bids for customer (customer side)",
    description: `
      Returns all vendor bids submitted to the authenticated customer across all invite bids.
      
      **Response includes:**
      - All vendor bids with vendor information
      - Invite bid details for each bid
      - Bid status (pending, approved, rejected, closed)
      - Quote file information
      - Statistics (total, pending, approved, rejected, closed)
    `,
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Bids retrieved successfully",
  })
  async getCustomerBids(
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    const result = await this.inviteBidService.getCustomerBids(
      user._id.toString()
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Bids retrieved successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("customer/bids/:vendorBidSubmissionId")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary:
      "Get detailed information about a specific vendor bid (customer side)",
    description: `
      Returns detailed information about a specific vendor bid submission.
      Automatically marks the bid as viewed when accessed.
      
      **Response includes:**
      - Complete invite bid details
      - Full vendor information (business name, contact details)
      - Quote file details and processed quote data
      - Vendor message to customer
      - Bid status and view tracking
    `,
  })
  @ApiParam({
    name: "vendorBidSubmissionId",
    description: "Vendor bid submission ID",
    example: "507f1f77bcf86cd799439020",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Bid details retrieved successfully",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Bid submission not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Unauthorized to view this bid",
  })
  async getCustomerBidDetails(
    @Param("vendorBidSubmissionId") vendorBidSubmissionId: string,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    const result = await this.inviteBidService.getCustomerBidDetails(
      user._id.toString(),
      vendorBidSubmissionId
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Bid details retrieved successfully",
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Post("customer/approve-bid")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "Approve a vendor bid (customer side)",
    description: `
      Approves a vendor's submitted bid. When a bid is approved:
      - The approved bid status changes to "approved"
      - All other pending bids for the same invite are automatically closed
      - The invite bid status changes to "closed"
      - Vendor receives a notification
      
      **Note:** Only one bid can be approved per invite bid.
    `,
  })
  @ApiBody({
    type: ApproveBidDto,
    description: "Bid approval data",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Bid approved successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid request or bid already approved/rejected",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Bid submission not found",
  })
  async approveBid(
    @Body() approveDto: ApproveBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `approveBid called by customer user ${user._id?.toString()} for vendor_bid_submission_id=${approveDto.vendor_bid_submission_id}`
    );
    const bidSubmission = await this.inviteBidService.approveBid(
      user._id.toString(),
      approveDto
    );
    console.log(bidSubmission);
    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Bid approved successfully",
      data: {
        id: bidSubmission._id.toString(),
        invite_bid_id: bidSubmission.invite_bid_id.toString(),
        vendor_id: bidSubmission.vendor_id.toString(),
        status: bidSubmission.status,
        customer_viewed: bidSubmission.customer_viewed,
        customer_viewed_at: bidSubmission.customer_viewed_at,
        updated_at: bidSubmission.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Post("customer/reject-bid")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "Reject a vendor bid (customer side)",
    description: `
      Rejects a vendor's submitted bid. The bid status changes to "rejected"
      and the vendor receives a notification.
      
      **Note:** You cannot reject an already approved bid.
    `,
  })
  @ApiBody({
    type: RejectBidDto,
    description: "Bid rejection data",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Bid rejected successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid request or bid already approved/rejected",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Bid submission not found",
  })
  async rejectBid(
    @Body() rejectDto: RejectBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `rejectBid called by customer user ${user._id?.toString()} for vendor_bid_submission_id=${rejectDto.vendor_bid_submission_id}`
    );
    const bidSubmission = await this.inviteBidService.rejectBid(
      user._id.toString(),
      rejectDto
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Bid rejected successfully",
      data: {
        id: bidSubmission._id.toString(),
        invite_bid_id: bidSubmission.invite_bid_id.toString(),
        vendor_id: bidSubmission.vendor_id.toString(),
        status: bidSubmission.status,
        customer_viewed: bidSubmission.customer_viewed,
        customer_viewed_at: bidSubmission.customer_viewed_at,
        updated_at: bidSubmission.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Post("customer/cancel-invite-bid")
  @Roles(RoleEnum.USER)
  @ApiOperation({
    summary: "Cancel an invite bid (customer side)",
    description: `
      Cancels an invite bid. When cancelled:
      - The invite bid status changes to "cancelled"
      - All pending bids for this invite are automatically closed
      - Vendors who haven't submitted bids yet cannot submit anymore
      
      **Note:** Only the customer who created the invite bid can cancel it.
    `,
  })
  @ApiBody({
    type: CancelInviteBidDto,
    description: "Invite bid cancellation data",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Invite bid cancelled successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Invalid request or invite bid already cancelled",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invite bid not found",
  })
  async cancelInviteBid(
    @Body() cancelDto: CancelInviteBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `cancelInviteBid called by customer user ${user._id?.toString()} for invite_bid_id=${cancelDto.invite_bid_id}`
    );
    const inviteBid = await this.inviteBidService.cancelInviteBid(
      user._id.toString(),
      cancelDto
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Invite bid cancelled successfully",
      data: {
        id: inviteBid._id.toString(),
        customer_id: inviteBid.customer_id.toString(),
        service_category: inviteBid.service_category,
        zip_code: inviteBid.zip_code,
        status: inviteBid.status,
        updated_at: inviteBid.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Post("vendor/cancel-invite-bid")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Cancel an invite bid (vendor side)",
    description: `
      Allows vendors to cancel an invite bid they received.
      
      **Vendor can cancel the received invite bid in two scenarios:**
      1. **If vendor hasn't submitted a bid yet:**
         - Simply marks the invite tracking as cancelled
         - Invite will no longer appear in vendor's invite list
      
      2. **If vendor has already submitted a bid:**
         - Can only cancel if the submitted bid status is PENDING
         - Cannot cancel if customer has already approved or rejected the bid
         - Both the invite tracking AND the submitted bid will be marked as cancelled
         - The bid will no longer appear in customer's bid list
      
      **What happens:**
      - Vendor tracking will be marked as cancelled (cancelled_by_vendor = true)
      - If vendor submitted a bid, it will also be marked as cancelled
      - The invite will no longer appear in vendor's invite list
    `,
  })
  @ApiBody({
    type: CancelVendorInviteBidDto,
    description: "Invite bid cancellation data",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Invite bid cancelled successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Cannot cancel - bid has been approved or rejected",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Invite bid or vendor invite not found",
  })
  async cancelVendorInviteBid(
    @Body() cancelDto: CancelVendorInviteBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `cancelVendorInviteBid called by vendor user ${user._id?.toString()} for invite_bid_id=${cancelDto.invite_bid_id}`
    );
    await this.inviteBidService.cancelVendorInviteBid(
      user._id.toString(),
      cancelDto.invite_bid_id
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Invite bid cancelled successfully",
      data: {
        invite_bid_id: cancelDto.invite_bid_id,
        cancelled_at: new Date().toISOString(),
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Post("vendor/cancel-submitted-bid")
  @Roles(RoleEnum.VENDOR)
  @ApiOperation({
    summary: "Cancel a submitted bid (vendor side)",
    description: `
      Allows vendors to cancel a bid they have already submitted.
      
      **Rules:**
      - Can only cancel if bid status is PENDING
      - Cannot cancel if customer has already approved the bid
      - Cannot cancel if customer has already rejected the bid
      - Cannot cancel if bid is already cancelled
      
      **What happens:**
      - Bid status changes to "cancelled"
      - Vendor tracking is marked as cancelled
      - Bid will no longer appear in customer's bid list
    `,
  })
  @ApiBody({
    type: CancelVendorSubmittedBidDto,
    description: "Bid cancellation data",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Bid cancelled successfully",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description:
      "Cannot cancel - bid has been approved, rejected, or already cancelled",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Bid submission not found",
  })
  async cancelVendorSubmittedBid(
    @Body() cancelDto: CancelVendorSubmittedBidDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<any>> {
    this.logger.log(
      `cancelVendorSubmittedBid called by vendor user ${user._id?.toString()} for vendor_bid_submission_id=${cancelDto.vendor_bid_submission_id}`
    );
    const bidSubmission = await this.inviteBidService.cancelVendorSubmittedBid(
      user._id.toString(),
      cancelDto.vendor_bid_submission_id
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: "Bid cancelled successfully",
      data: {
        id: bidSubmission._id.toString(),
        invite_bid_id: bidSubmission.invite_bid_id.toString(),
        status: bidSubmission.status,
        updated_at: bidSubmission.updated_at,
      },
      timestamp: new Date().toISOString(),
    };
  }

  @Get("admin/approved-vendor-bids")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary:
      "Get approved vendor bid details for a customer quote upload (Admin/SubAdmin only)",
    description:
      "Retrieve all approved vendor bid submissions and quote details for a specific customer quote upload ID. Returns the quote upload, processed quote, and all approved vendor bids with their details.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Approved vendor bid details retrieved successfully",
    type: AdminApprovedVendorBidsResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Access denied. Admin privileges required.",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Customer quote upload not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to retrieve approved vendor bid details",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  @ApiQuery({
    name: "quote_upload_id",
    required: true,
    type: String,
    description: "Customer quote upload ID",
    example: "695cd1ff86fa1617463e6e58",
  })
  async getApprovedVendorBidsByQuoteUpload(
    @Query() query: AdminApprovedVendorBidsQueryDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<AdminApprovedVendorBidsResponseDto>> {
    const result =
      await this.inviteBidService.getApprovedVendorBidsByQuoteUpload(
        user._id.toString(),
        user.role,
        query
      );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("admin/payment-history")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary:
      "Get captured payment history for vendor and customer from Stripe (Admin/SubAdmin only)",
    description:
      "Retrieve captured payment history for a specific customer quote upload. Only returns payments that have been captured. Includes payment details from Stripe, payment status, and any payment issues/errors.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Payment history retrieved successfully",
    type: PaymentHistoryResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Access denied. Admin privileges required.",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Customer quote upload not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to retrieve payment history",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  @ApiQuery({
    name: "quote_upload_id",
    required: true,
    type: String,
    description: "Customer quote upload ID",
    example: "69577ad23352e6ce5935b8da",
  })
  async getPaymentHistory(
    @Query() query: PaymentHistoryQueryDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<PaymentHistoryResponseDto>> {
    const result = await this.inviteBidService.getPaymentHistory(
      user._id.toString(),
      user.role,
      query
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Patch("admin/:inviteBidId/category")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary: "Update invite bid / job service category (Admin/SubAdmin only)",
    description:
      "Allows administrators to review and correct the service category assigned to an invite bid. Optionally syncs the linked processed quote and quote upload.",
  })
  @ApiParam({
    name: "inviteBidId",
    description: "Invite bid ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Invite bid category updated successfully",
    type: AdminUpdateInviteBidCategoryResponseDto,
  })
  async adminUpdateInviteBidCategory(
    @Param("inviteBidId") inviteBidId: string,
    @Body() updateDto: AdminUpdateInviteBidCategoryDto,
    @User() user: UserDocument,
  ): Promise<ApiResponseDto<AdminUpdateInviteBidCategoryResponseDto>> {
    const result = await this.inviteBidService.adminUpdateInviteBidCategory(
      user.role,
      inviteBidId,
      updateDto,
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("admin/vendor-submitted-quotes")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary:
      "Get vendor submitted quotes for a customer quote upload (Admin/SubAdmin only)",
    description:
      "Retrieve all vendor submitted quotes (vendor bid submissions) for a specific customer quote upload ID. Includes pagination, search, and filtering capabilities.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Vendor submitted quotes retrieved successfully",
    type: AdminVendorSubmittedQuotesListResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Access denied. Admin privileges required.",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Customer quote upload not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to retrieve vendor submitted quotes",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  @ApiQuery({
    name: "quote_upload_id",
    required: true,
    type: String,
    description: "Customer quote upload ID",
    example: "507f1f77bcf86cd799439011",
  })
  @ApiQuery({
    name: "page",
    required: false,
    type: Number,
    description: "Page number (minimum: 1)",
    example: 1,
  })
  @ApiQuery({
    name: "limit",
    required: false,
    type: Number,
    description: "Items per page (1-100)",
    example: 10,
  })
  @ApiQuery({
    name: "search",
    required: false,
    type: String,
    description: "Search term for vendor business name or customer name",
    example: "ABC",
  })
  @ApiQuery({
    name: "status",
    required: false,
    type: String,
    description: "Filter by vendor bid status",
    enum: ["pending", "approved", "rejected", "closed"],
    example: "pending",
  })
  @ApiQuery({
    name: "service_category",
    required: false,
    type: String,
    description: "Filter by service category",
    example: "electrical",
  })
  @ApiQuery({
    name: "zip_code",
    required: false,
    type: String,
    description: "Filter by ZIP code",
    example: "10001",
  })
  @ApiQuery({
    name: "sort_by",
    required: false,
    type: String,
    description: "Sort field",
    enum: ["created_at", "status", "service_category"],
    example: "created_at",
  })
  @ApiQuery({
    name: "sort_order",
    required: false,
    type: String,
    description: "Sort order",
    enum: ["asc", "desc"],
    example: "desc",
  })
  @ApiQuery({
    name: "date_from",
    required: false,
    type: String,
    description: "Filter by date range - start date (ISO string)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @ApiQuery({
    name: "date_to",
    required: false,
    type: String,
    description: "Filter by date range - end date (ISO string)",
    example: "2024-12-31T23:59:59.999Z",
  })
  async getVendorSubmittedQuotesByCustomerQuote(
    @Query() query: AdminVendorSubmittedQuotesQueryDto,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<AdminVendorSubmittedQuotesListResponseDto>> {
    const result =
      await this.inviteBidService.getVendorSubmittedQuotesByCustomerQuote(
        user._id.toString(),
        user.role,
        query
      );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get("admin/vendor-submitted-quotes/:vendorBidSubmissionId")
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  @ApiOperation({
    summary: "Get vendor submitted quote details by ID (Admin/SubAdmin only)",
    description:
      "Retrieve detailed information about a specific vendor submitted quote (vendor bid submission) including vendor details, customer details, quote upload, and processed quote data.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: "Vendor submitted quote details retrieved successfully",
    type: AdminVendorSubmittedQuoteDetailsResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.FORBIDDEN,
    description: "Access denied. Admin privileges required.",
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: "Vendor submitted quote not found",
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: "Failed to retrieve vendor submitted quote details",
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: "User not authenticated",
  })
  @ApiParam({
    name: "vendorBidSubmissionId",
    description: "Vendor bid submission ID",
    example: "507f1f77bcf86cd799439011",
  })
  async getVendorSubmittedQuoteDetails(
    @Param("vendorBidSubmissionId") vendorBidSubmissionId: string,
    @User() user: UserDocument
  ): Promise<ApiResponseDto<AdminVendorSubmittedQuoteDetailsResponseDto>> {
    const result = await this.inviteBidService.getVendorSubmittedQuoteDetails(
      user._id.toString(),
      user.role,
      vendorBidSubmissionId
    );

    return {
      success: true,
      status_code: HttpStatus.OK,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }
}
