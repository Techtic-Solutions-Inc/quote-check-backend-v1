import { Injectable, NotFoundException, BadRequestException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../../database/schemas/user.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanDocument } from "../../database/schemas/plan.schema";
import { RoleEnum, ROLE_IDS } from "../../common/constants/roles.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { UpdateCustomerDto } from "./dto/update-customer.dto";
import { UpdateCustomerProfileDto } from "./dto/update-customer-profile.dto";
import { CustomerListDto } from "./dto/customer-list.dto";
import { buildCreatedAtFilter } from "../../common/utils/date-filter.util";
import {
  CustomerResponseDto,
  CustomerListResponseDto,
  CustomerDetailResponseDto,
} from "./dto/customer-response.dto";
import {
  UpdateCustomerStatusDto,
  UpdateCustomerStatusResponseDto,
} from "./dto/update-customer-status.dto";
import { RestoreUserDto, RestoreUserResponseDto } from "./dto/restore-user.dto";
import { EmailService } from "../../common/services/email.service";
import { NotificationService } from "../notification/notification.service";

@Injectable()
export class CustomerService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Plan.name) private planModel: Model<PlanDocument>,
    private emailService: EmailService,
    private notificationService: NotificationService
  ) {}

  /**
   * Check and auto-reset subscription expired flag if more than 1 day has passed
   * @param subscription - Subscription document
   * @returns Updated subscription or null
   */
  private async checkAndResetExpiredFlag(
    subscription: SubscriptionDocument | null
  ): Promise<SubscriptionDocument | null> {
    if (!subscription || !subscription.subscription_expired_flag) {
      return subscription;
    }

    // Check if flag was set more than 1 day ago
    if (subscription.subscription_expired_flag_set_at) {
      const oneDayAgo = new Date();
      oneDayAgo.setDate(oneDayAgo.getDate() - 1);

      if (subscription.subscription_expired_flag_set_at < oneDayAgo) {
        // More than 1 day has passed, reset the flag
        subscription.subscription_expired_flag = false;
        subscription.subscription_expired_flag_set_at = undefined;
        await subscription.save();

        return subscription;
      }
    }

    return subscription;
  }

  /**
   * Get all customers with pagination, search, and filtering
   * @param queryParams - Query parameters for filtering and pagination
   * @returns Paginated list of customers
   */
  async getAllCustomers(
    queryParams: CustomerListDto
  ): Promise<CustomerListResponseDto> {
    try {
      const {
        page = 1,
        limit = 10,
        search,
        sort_by = "created_at",
        sort_order = "desc",
        status,
        is_email_verified,
        zip_code,
        subscription_plan_type,
        subscription_status,
      } = queryParams;

      // Build filter query for customers (role = USER)
      const filter: any = {
        role: RoleEnum.USER,
        role_id: new Types.ObjectId(ROLE_IDS.USER), // Convert string to ObjectIds
      };

      // Add search filter - search in email, first_name, last_name, phone_number
      if (search && search.trim()) {
        const searchRegex = { $regex: search.trim(), $options: "i" };
        filter.$or = [
          { email: searchRegex },
          { first_name: searchRegex },
          { last_name: searchRegex },
          { phone_number: searchRegex },
        ];
      }

      // Add additional filters
      if (status !== undefined) {
        filter.status = status;
      }

      if (is_email_verified !== undefined) {
        filter.is_email_verified = is_email_verified;
      }

      if (zip_code && zip_code.trim()) {
        filter.zip_code = { $regex: zip_code.trim(), $options: "i" };
      }

      const createdAtFilter = buildCreatedAtFilter(queryParams);
      if (createdAtFilter) {
        filter.created_at = createdAtFilter;
      }

      // Build sort object
      const sort: any = {};
      sort[sort_by] = sort_order === "asc" ? 1 : -1;

      // If subscription filters are applied, we need to get all customers first
      // to apply subscription filters, then paginate
      let customers, total;

      if (subscription_plan_type || subscription_status) {
        // Get all customers that match the base filter (without pagination)
        const allCustomers = await this.userModel
          .find(filter)
          .select("-password -email_verification_token -password_reset_token")
          .sort(sort)
          .exec();

        // Get all customer IDs for subscription lookup
        const allCustomerIds = allCustomers.map((customer) => customer._id);

        // Get subscriptions for all these customers
        const allSubscriptions = await this.subscriptionModel
          .find({ user_id: { $in: allCustomerIds } })
          .exec();

        // Get plans for subscription details
        const allPlanIds = allSubscriptions
          .map((sub) => sub.price_id)
          .filter(Boolean);
        const allPlans = await this.planModel
          .find({ price_id: { $in: allPlanIds } })
          .exec();

        // Create maps for quick lookup
        const subscriptionMap = new Map();
        const planMap = new Map();

        allSubscriptions.forEach((sub) => {
          subscriptionMap.set(sub.user_id.toString(), sub);
        });

        allPlans.forEach((plan) => {
          planMap.set(plan.price_id, plan);
        });

        // Apply subscription filters to all customers
        const filteredAllCustomers = allCustomers.filter((customer) => {
          const subscription = subscriptionMap.get(customer._id.toString());
          if (!subscription) return false;

          if (
            subscription_status &&
            subscription.status !== subscription_status
          ) {
            return false;
          }

          if (subscription_plan_type) {
            const plan = planMap.get(subscription.price_id);
            if (!plan || plan.type !== subscription_plan_type) {
              return false;
            }
          }

          return true;
        });

        // Apply pagination to filtered results
        const skip = (page - 1) * limit;
        customers = filteredAllCustomers.slice(skip, skip + limit);
        total = filteredAllCustomers.length;
      } else {
        // No subscription filters - use normal pagination
        const skip = (page - 1) * limit;
        customers = await this.userModel
          .find(filter)
          .select("-password -email_verification_token -password_reset_token")
          .sort(sort)
          .skip(skip)
          .limit(limit)
          .exec();

        total = await this.userModel.countDocuments(filter).exec();
      }

      // Get customer IDs for subscription lookup (for response data)
      const customerIds = customers.map((customer) => customer._id);

      // Get subscriptions for these customers
      let subscriptions = await this.subscriptionModel
        .find({ user_id: { $in: customerIds } })
        .exec();

      // Check and auto-reset expired flags if more than 1 day has passed
      for (let i = 0; i < subscriptions.length; i++) {
        const updated = await this.checkAndResetExpiredFlag(subscriptions[i]);
        if (updated) {
          subscriptions[i] = updated as any;
        }
      }

      // Get plans for subscription details
      const planIds = subscriptions.map((sub) => sub.price_id).filter(Boolean);
      const plans = await this.planModel
        .find({ price_id: { $in: planIds } })
        .exec();

      // Create a map for quick lookup
      const subscriptionMap = new Map();
      const planMap = new Map();

      subscriptions.forEach((sub) => {
        subscriptionMap.set(sub.user_id.toString(), sub);
      });

      plans.forEach((plan) => {
        planMap.set(plan.price_id, plan);
      });

      // Transform customers to response format
      const customerList: CustomerResponseDto[] = customers.map((customer) => {
        const customerIdStr = customer._id.toString();
        const subscription = subscriptionMap.get(customerIdStr);
        let subscriptionData = undefined;

        console.log(
          `Customer ${customerIdStr}: subscription found =`,
          !!subscription
        );

        if (subscription) {
          const plan = planMap.get(subscription.price_id);
          subscriptionData = {
            id: subscription._id.toString(),
            sub_id: subscription.sub_id,
            status: subscription.status,
            type: subscription.type,
            price: subscription.price,
            currency: subscription.currency,
            current_period_start: subscription.current_period_start,
            current_period_end: subscription.current_period_end,
            cancel_at_period_end: subscription.cancel_at_period_end,
            plan: plan
              ? {
                  id: plan._id.toString(),
                  name: plan.name,
                  type: plan.type,
                  description: plan.description,
                  billing_cycle: plan.recurring_interval,
                }
              : undefined,
          };
        }

        return {
          id: customer._id.toString(),
          email: customer.email,
          first_name: customer.first_name,
          last_name: customer.last_name,
          phone_number: customer.phone_number,
          country_code: customer.country_code,
          address: customer.address,
          role_id: customer.role_id.toString(),
          role: customer.role,
          deleted_at: customer.deleted_at,
          zip_code: customer.zip_code,
          profile_pic: customer.profile_pic,
          status: customer.status,
          suspension_reason: customer.suspension_reason,
          is_email_verified: customer.is_email_verified,
          last_login_at: customer.last_login_at,
          quote_uploads_count: customer.quote_uploads_count,
          last_quote_upload_at: customer.last_quote_upload_at,
          admin_quote_upload_limit: customer.admin_quote_upload_limit,
          created_at: customer.created_at,
          updated_at: customer.updated_at,
          subscription: subscriptionData,
        };
      });
      const total_pages = Math.ceil(total / limit);

      return {
        message: "Customers retrieved successfully",
        total,
        page,
        limit,
        total_pages,
        customers: customerList,
      };
    } catch (error) {
      // Handle specific error types
      if (error instanceof BadRequestException) {
        throw error;
      }

      // Handle database errors
      if (error.name === "CastError") {
        throw new BadRequestException("Invalid parameter format");
      }

      // Handle other errors
      throw new BadRequestException(
        "Failed to retrieve customers. Please try again."
      );
    }
  }

  /**
   * Get customer by ID
   * @param customerId - Customer ID
   * @returns Customer details
   */
  async getCustomerById(
    customerId: string
  ): Promise<CustomerDetailResponseDto> {
    try {
      // Validate customer ID format
      if (!customerId || customerId.trim() === "") {
        throw new BadRequestException("Customer ID is required");
      }

      const customer = await this.userModel
        .findOne({
          _id: new Types.ObjectId(customerId),
          role: RoleEnum.USER,
          role_id: new Types.ObjectId(ROLE_IDS.USER),
        })
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!customer) {
        throw new NotFoundException("Customer not found");
      }

      // Get subscription for this customer
      let subscription = await this.subscriptionModel
        .findOne({ user_id: customer._id })
        .exec();

      // Check and auto-reset expired flag if more than 1 day has passed
      if (subscription) {
        const updated = await this.checkAndResetExpiredFlag(subscription);
        if (updated) {
          subscription = updated as any;
        }
      }

      let subscriptionData = undefined;
      if (subscription) {
        // Get plan details
        const plan = await this.planModel
          .findOne({ price_id: subscription.price_id })
          .exec();

        subscriptionData = {
          id: subscription._id.toString(),
          sub_id: subscription.sub_id,
          status: subscription.status,
          type: subscription.type,
          price: subscription.price,
          currency: subscription.currency,
          current_period_start: subscription.current_period_start,
          current_period_end: subscription.current_period_end,
          cancel_at_period_end: subscription.cancel_at_period_end,
          subscription_expired_flag:
            subscription.subscription_expired_flag || false,
          plan: plan
            ? {
                id: plan._id.toString(),
                name: plan.name,
                type: plan.type,
                description: plan.description,
                billing_cycle: plan.recurring_interval,
              }
            : undefined,
        };
      }

      const customerResponse: CustomerResponseDto = {
        id: customer._id.toString(),
        email: customer.email,
        first_name: customer.first_name,
        last_name: customer.last_name,
        phone_number: customer.phone_number,
        country_code: customer.country_code,
        address: customer.address,
        city: customer.city,
        state: customer.state,
        country: customer.country,
        zip_code: customer.zip_code,
        profile_pic: customer.profile_pic,
        status: customer.status,
        suspension_reason: customer.suspension_reason,
        is_email_verified: customer.is_email_verified,
        last_login_at: customer.last_login_at,
        quote_uploads_count: customer.quote_uploads_count,
        last_quote_upload_at: customer.last_quote_upload_at,
        admin_quote_upload_limit: customer.admin_quote_upload_limit,
        created_at: customer.created_at,
        updated_at: customer.updated_at,
        subscription: subscriptionData,
      };

      return {
        message: "Customer retrieved successfully",
        customer: customerResponse,
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid customer ID format");
      }

      throw new BadRequestException(
        "Failed to retrieve customer. Please try again."
      );
    }
  }

  /**
   * Update customer profile
   * @param customerId - Customer ID
   * @param updateData - Update data
   * @returns Updated customer details
   */
  async updateCustomer(
    customerId: string,
    updateData: UpdateCustomerDto
  ): Promise<CustomerDetailResponseDto> {
    try {
      // Validate customer ID
      if (!customerId || customerId.trim() === "") {
        throw new BadRequestException("Customer ID is required");
      }

      // Validate update data
      if (!updateData || Object.keys(updateData).length === 0) {
        throw new BadRequestException("Update data is required");
      }

      // Check if customer exists
      const existingCustomer = await this.userModel
        .findOne({
          _id: new Types.ObjectId(customerId),
          role: RoleEnum.USER,
          role_id: new Types.ObjectId(ROLE_IDS.USER),
        })
        .exec();

      if (!existingCustomer) {
        throw new NotFoundException("Customer not found");
      }

      // Prepare update data with suspension reason validation
      const finalUpdateData: any = { ...updateData, updated_at: new Date() };

      // Handle suspension reason validation if status is being updated
      if (updateData.status !== undefined) {
        if (updateData.status === UserStatusEnum.SUSPENDED) {
          if (!updateData.suspension_reason) {
            throw new BadRequestException(
              "Suspension reason is required when status is SUSPENDED"
            );
          }
          finalUpdateData.suspension_reason = updateData.suspension_reason;
        }
        if (updateData.status === UserStatusEnum.DELETED) {
          finalUpdateData.deleted_at = new Date();
        } else {
          // Clear suspension reason if status is not SUSPENDED
          finalUpdateData.suspension_reason = null;
        }
      }

      // Update customer
      const updatedCustomer = await this.userModel
        .findByIdAndUpdate(new Types.ObjectId(customerId), finalUpdateData, {
          new: true,
          runValidators: true,
        })
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!updatedCustomer) {
        throw new BadRequestException("Failed to update customer");
      }

      const customerResponse: CustomerResponseDto = {
        id: updatedCustomer._id.toString(),
        email: updatedCustomer.email,
        first_name: updatedCustomer.first_name,
        last_name: updatedCustomer.last_name,
        phone_number: updatedCustomer.phone_number,
        country_code: updatedCustomer.country_code,
        address: updatedCustomer.address,
        zip_code: updatedCustomer.zip_code,
        profile_pic: updatedCustomer.profile_pic,
        status: updatedCustomer.status,
        suspension_reason: updatedCustomer.suspension_reason,
        is_email_verified: updatedCustomer.is_email_verified,
        last_login_at: updatedCustomer.last_login_at,
        quote_uploads_count: updatedCustomer.quote_uploads_count,
        last_quote_upload_at: updatedCustomer.last_quote_upload_at,
        created_at: updatedCustomer.created_at,
        updated_at: updatedCustomer.updated_at,
      };

      return {
        message: "Customer updated successfully",
        customer: customerResponse,
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid customer ID format");
      }

      if (error.name === "ValidationError") {
        throw new BadRequestException("Invalid update data provided");
      }

      throw new BadRequestException(
        "Failed to update customer. Please try again."
      );
    }
  }

  /**
   * Soft delete customer (mark as deleted)
   * @param customerId - Customer ID
   * @returns Success message
   */
  async deleteCustomer(customerId: string): Promise<{ message: string }> {
    try {
      // Validate customer ID
      if (!customerId || customerId.trim() === "") {
        throw new BadRequestException("Customer ID is required");
      }

      const customer = await this.userModel
        .findOne({
          _id: new Types.ObjectId(customerId),
          role: RoleEnum.USER,
          role_id: new Types.ObjectId(ROLE_IDS.USER),
        })
        .exec();

      if (!customer) {
        throw new NotFoundException("Customer not found");
      }

      // Soft delete by setting deleted_at timestamp
      await this.userModel
        .findByIdAndUpdate(new Types.ObjectId(customerId), {
          deleted_at: new Date(),
          status: UserStatusEnum.DELETED,
        })
        .exec();

      return {
        message: "Customer deleted successfully",
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid customer ID format");
      }

      throw new BadRequestException(
        "Failed to delete customer. Please try again."
      );
    }
  }

  /**
   * Bulk soft delete customers (mark as deleted)
   * @param customerIds - Array of Customer IDs
   * @returns Success message with count
   */
  async bulkDeleteCustomers(customerIds: string[]): Promise<{
    message: string;
    deleted_count: number;
    not_found_count: number;
  }> {
    try {
      // Validate input
      if (
        !customerIds ||
        !Array.isArray(customerIds) ||
        customerIds.length === 0
      ) {
        throw new BadRequestException(
          "Customer IDs array is required and cannot be empty"
        );
      }

      // Validate each customer ID
      const validObjectIds = [];
      for (const id of customerIds) {
        if (!id || id.trim() === "") {
          throw new BadRequestException("All customer IDs must be valid");
        }
        try {
          validObjectIds.push(new Types.ObjectId(id));
        } catch (error) {
          throw new BadRequestException(`Invalid customer ID format: ${id}`);
        }
      }

      // Find existing customers
      const existingCustomers = await this.userModel
        .find({
          _id: { $in: validObjectIds },
          role: RoleEnum.USER,
          role_id: new Types.ObjectId(ROLE_IDS.USER),
          deleted_at: { $exists: false },
        })
        .exec();

      const existingCustomerIds = existingCustomers.map((customer) =>
        customer._id.toString()
      );
      const notFoundCount = customerIds.length - existingCustomerIds.length;

      // Bulk soft delete existing customers
      let deletedCount = 0;
      if (existingCustomerIds.length > 0) {
        const result = await this.userModel
          .updateMany(
            {
              _id: {
                $in: existingCustomerIds.map((id) => new Types.ObjectId(id)),
              },
              role: RoleEnum.USER,
              role_id: new Types.ObjectId(ROLE_IDS.USER),
            },
            { deleted_at: new Date(), is_active: false }
          )
          .exec();

        deletedCount = result.modifiedCount;
      }

      return {
        message: `Bulk delete completed. ${deletedCount} customers deleted successfully.`,
        deleted_count: deletedCount,
        not_found_count: notFoundCount,
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new BadRequestException(
        "Failed to bulk delete customers. Please try again."
      );
    }
  }

  /**
   * Export customers as CSV with all available filters
   * @param queryParams - Query parameters for filtering (without pagination)
   * @returns CSV content as string
   */
  async exportCustomersAsCsv(queryParams: CustomerListDto): Promise<string> {
    try {
      const {
        search,
        sort_by = "created_at",
        sort_order = "desc",
        status,
        is_email_verified,
        zip_code,
      } = queryParams;

      // Build filter query for customers (role = USER) - same logic as getAllCustomers
      const filter: any = {
        role: RoleEnum.USER,
        role_id: new Types.ObjectId(ROLE_IDS.USER),
      };

      // Add search filter - search in email, first_name, last_name, phone_number
      if (search && search.trim()) {
        const searchRegex = { $regex: search.trim(), $options: "i" };
        filter.$or = [
          { email: searchRegex },
          { first_name: searchRegex },
          { last_name: searchRegex },
          { phone_number: searchRegex },
        ];
      }

      // Add additional filters
      if (status !== undefined) {
        filter.status = status;
      }

      if (is_email_verified !== undefined) {
        filter.is_email_verified = is_email_verified;
      }

      if (zip_code && zip_code.trim()) {
        filter.zip_code = { $regex: zip_code.trim(), $options: "i" };
      }

      const createdAtFilter = buildCreatedAtFilter(queryParams);
      if (createdAtFilter) {
        filter.created_at = createdAtFilter;
      }

      // Build sort object
      const sort: any = {};
      sort[sort_by] = sort_order === "asc" ? 1 : -1;

      // Execute query without pagination - get ALL matching records
      const customers = await this.userModel
        .find(filter)
        .select("-password -email_verification_token -password_reset_token")
        .sort(sort)
        .exec();

      // Transform customers to response format
      const customerList: CustomerResponseDto[] = customers.map((customer) => ({
        id: customer._id.toString(),
        email: customer.email,
        first_name: customer.first_name,
        last_name: customer.last_name,
        phone_number: customer.phone_number,
        country_code: customer.country_code,
        address: customer.address,
        role_id: customer.role_id.toString(),
        role: customer.role,
        deleted_at: customer.deleted_at,
        zip_code: customer.zip_code,
        profile_pic: customer.profile_pic,
        status: customer.status,
        suspension_reason: customer.suspension_reason,
        is_email_verified: customer.is_email_verified,
        last_login_at: customer.last_login_at,
        quote_uploads_count: customer.quote_uploads_count,
        last_quote_upload_at: customer.last_quote_upload_at,
        created_at: customer.created_at,
        updated_at: customer.updated_at,
      }));

      // Generate CSV content
      let csvContent = this.generateCsvHeaders();

      customerList.forEach((customer) => {
        csvContent += "\n" + this.generateCsvRow(customer);
      });

      return csvContent;
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid parameter format");
      }

      throw new BadRequestException(
        `Failed to export customers: ${error.message}`
      );
    }
  }

  /**
   * Generate CSV headers for customers
   * @returns CSV header row with BOM for Excel compatibility
   */
  private generateCsvHeaders(): string {
    const headers = [
      "ID",
      "Email",
      "First Name",
      "Last Name",
      "Phone Number",
      "Country Code",
      "Phone",
      "Address",
      "Zip Code",
      "Profile Picture",
      "Status",
      "Suspension Reason",
      "Is Email Verified",
      "Last Login At",
      "Quote Uploads Count",
      "Last Quote Upload At",
      "Created At",
      "Updated At",
    ];

    // Add BOM (Byte Order Mark) for better Excel compatibility
    return "\uFEFF" + headers.join(",");
  }

  /**
   * Generate CSV row for a customer
   * @param customer - Customer data
   * @returns CSV row string
   */
  private generateCsvRow(customer: CustomerResponseDto): string {
    const phone =
      customer.phone_number && customer.country_code
        ? `${customer.country_code}${customer.phone_number}`
        : "";

    return [
      this.escapeCsvField(customer.id),
      this.escapeCsvField(customer.email),
      this.escapeCsvField(customer.first_name),
      this.escapeCsvField(customer.last_name),
      this.escapeCsvField(customer.phone_number || ""),
      this.escapeCsvField(customer.country_code || ""),
      this.escapeCsvField(phone),
      this.escapeCsvField(customer.address || ""),
      this.escapeCsvField(customer.zip_code || ""),
      this.escapeCsvField(customer.profile_pic || ""),
      this.escapeCsvField(customer.status),
      this.escapeCsvField(customer.suspension_reason || ""),
      customer.is_email_verified ? "Yes" : "No",
      this.escapeCsvField(
        customer.last_login_at
          ? new Date(customer.last_login_at).toISOString()
          : ""
      ),
      customer.quote_uploads_count || 0,
      this.escapeCsvField(
        customer.last_quote_upload_at
          ? new Date(customer.last_quote_upload_at).toISOString()
          : ""
      ),
      this.escapeCsvField(new Date(customer.created_at).toISOString()),
      this.escapeCsvField(new Date(customer.updated_at).toISOString()),
    ].join(",");
  }

  /**
   * Escape CSV field value
   * @param value - Field value to escape
   * @returns Escaped CSV field
   */
  private escapeCsvField(value: any): string {
    if (value === null || value === undefined) {
      return "";
    }

    const stringValue = String(value);

    // If the value contains comma, newline, or quote, wrap it in quotes and escape quotes
    if (
      stringValue.includes(",") ||
      stringValue.includes("\n") ||
      stringValue.includes('"')
    ) {
      return `"${stringValue.replace(/"/g, '""')}"`;
    }

    return stringValue;
  }

  /**
   * Update customer status
   * @param customerId - Customer ID
   * @param statusData - Status update data
   * @returns Updated customer status
   */
  async updateCustomerStatus(
    customerId: string,
    statusData: UpdateCustomerStatusDto
  ): Promise<UpdateCustomerStatusResponseDto> {
    try {
      // Validate customer ID
      if (!customerId || customerId.trim() === "") {
        throw new BadRequestException("Customer ID is required");
      }

      // Check if customer exists
      const existingCustomer = await this.userModel
        .findOne({
          _id: new Types.ObjectId(customerId),
          role: RoleEnum.USER,
          role_id: new Types.ObjectId(ROLE_IDS.USER),
        })
        .exec();

      if (!existingCustomer) {
        throw new NotFoundException("Customer not found");
      }

      // Prepare update data
      const updateData: any = {
        status: statusData.status,
        updated_at: new Date(),
      };

      // Add suspension reason if status is SUSPENDED
      if (statusData.status === UserStatusEnum.SUSPENDED) {
        if (!statusData.suspension_reason) {
          throw new BadRequestException(
            "Suspension reason is required when status is SUSPENDED"
          );
        }
        updateData.suspension_reason = statusData.suspension_reason;
        // Clear deletion timestamp when status is not DELETED
        updateData.deleted_at = null;
      } else if (statusData.status === UserStatusEnum.DELETED) {
        // Set deletion timestamp if status is DELETED
        updateData.deleted_at = new Date();
        // Clear suspension reason when status is DELETED
        updateData.suspension_reason = null;
      } else {
        // Clear suspension reason and deletion timestamp if status is neither SUSPENDED nor DELETED
        updateData.suspension_reason = null;
        updateData.deleted_at = null;
      }

      // Update customer status
      const updatedCustomer = await this.userModel
        .findByIdAndUpdate(new Types.ObjectId(customerId), updateData, {
          new: true,
          runValidators: true,
        })
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!updatedCustomer) {
        throw new BadRequestException("Failed to update customer status");
      }

      // Send suspension email if customer was suspended
      if (
        statusData.status === UserStatusEnum.SUSPENDED &&
        statusData.suspension_reason
      ) {
        try {
          await this.emailService.sendAccountSuspensionEmail({
            email: updatedCustomer.email,
            firstName: updatedCustomer.first_name,
            lastName: updatedCustomer.last_name,
            suspensionReason: statusData.suspension_reason,
          });
        } catch (emailError) {
          // Log email error but don't fail the status update
          console.error("Failed to send suspension email:", emailError);
        }

        // Account suspension notification removed
      }

      // Account deletion notification removed

      // Send account restoration email if customer was reactivated from suspended status
      if (
        statusData.status === UserStatusEnum.ACTIVE &&
        existingCustomer.status === UserStatusEnum.SUSPENDED
      ) {
        try {
          await this.emailService.sendAccountRestorationEmail({
            email: updatedCustomer.email,
            firstName: updatedCustomer.first_name,
            lastName: updatedCustomer.last_name,
            restoredAt: new Date().toISOString(),
          });
        } catch (emailError) {
          // Log email error but don't fail the status update
          console.error(
            "Failed to send account restoration email:",
            emailError
          );
        }
      }

      // Generate dynamic success message based on status change
      let successMessage = "Customer status updated successfully";
      if (statusData.status === UserStatusEnum.SUSPENDED) {
        successMessage = "Customer account has been suspended successfully";
      } else if (statusData.status === UserStatusEnum.ACTIVE) {
        successMessage = "Customer account has been activated successfully";
      } else if (statusData.status === UserStatusEnum.DELETED) {
        successMessage = "Customer account has been deleted successfully";
      } else if (statusData.status === UserStatusEnum.INACTIVE) {
        successMessage = "Customer account has been deactivated successfully";
      }

      return {
        message: successMessage,
        customer: {
          id: updatedCustomer._id.toString(),
          email: updatedCustomer.email,
          first_name: updatedCustomer.first_name,
          last_name: updatedCustomer.last_name,
          status: updatedCustomer.status,
          suspension_reason: updatedCustomer.suspension_reason,
          updated_at: updatedCustomer.updated_at,
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid customer ID format");
      }

      if (error.name === "ValidationError") {
        throw new BadRequestException("Invalid status value provided");
      }

      throw new BadRequestException(
        "Failed to update customer status. Please try again."
      );
    }
  }

  /**
   * Update customer profile (self-update)
   * @param customerId - Customer ID
   * @param updateData - Update data
   * @returns Updated customer details
   */
  async updateCustomerProfile(
    customerId: string,
    updateData: UpdateCustomerProfileDto
  ): Promise<CustomerDetailResponseDto> {
    try {
      // Check if customer exists
      const existingCustomer = await this.userModel
        .findOne({
          _id: new Types.ObjectId(customerId),
          role: RoleEnum.USER,
          role_id: new Types.ObjectId(ROLE_IDS.USER),
        })
        .exec();

      if (!existingCustomer) {
        throw new NotFoundException("Customer not found");
      }

      // Check for email uniqueness if email is being updated
      if (updateData.email && updateData.email !== existingCustomer.email) {
        const emailExists = await this.userModel
          .findOne({
            email: updateData.email,
            _id: { $ne: new Types.ObjectId(customerId) },
          })
          .exec();

        if (emailExists) {
          throw new BadRequestException(
            "Email already exists. Please use a different email address."
          );
        }
      }

      // Prepare update data
      const finalUpdateData: any = { ...updateData, updated_at: new Date() };

      // Update customer
      const updatedCustomer = await this.userModel
        .findByIdAndUpdate(new Types.ObjectId(customerId), finalUpdateData, {
          new: true,
          runValidators: true,
        })
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!updatedCustomer) {
        throw new BadRequestException("Failed to update customer profile");
      }

      // Get subscription for this customer
      let subscription = await this.subscriptionModel
        .findOne({ user_id: updatedCustomer._id })
        .exec();

      // Check and auto-reset expired flag if more than 1 day has passed
      if (subscription) {
        const updated = await this.checkAndResetExpiredFlag(subscription);
        if (updated) {
          subscription = updated as any;
        }
      }

      let subscriptionData = undefined;
      if (subscription) {
        // Get plan details
        const plan = await this.planModel
          .findOne({ price_id: subscription.price_id })
          .exec();

        subscriptionData = {
          id: subscription._id.toString(),
          sub_id: subscription.sub_id,
          status: subscription.status,
          type: subscription.type,
          price: subscription.price,
          currency: subscription.currency,
          current_period_start: subscription.current_period_start,
          current_period_end: subscription.current_period_end,
          cancel_at_period_end: subscription.cancel_at_period_end,
          subscription_expired_flag:
            subscription.subscription_expired_flag || false,
          plan: plan
            ? {
                id: plan._id.toString(),
                name: plan.name,
                type: plan.type,
                description: plan.description,
                billing_cycle: plan.recurring_interval,
              }
            : undefined,
        };
      }

      const customerResponse: CustomerResponseDto = {
        id: updatedCustomer._id.toString(),
        email: updatedCustomer.email,
        first_name: updatedCustomer.first_name,
        last_name: updatedCustomer.last_name,
        phone_number: updatedCustomer.phone_number,
        country_code: updatedCustomer.country_code,
        address: updatedCustomer.address,
        city: updatedCustomer.city,
        state: updatedCustomer.state,
        country: updatedCustomer.country,
        zip_code: updatedCustomer.zip_code,
        profile_pic: updatedCustomer.profile_pic,
        status: updatedCustomer.status,
        suspension_reason: updatedCustomer.suspension_reason,
        is_email_verified: updatedCustomer.is_email_verified,
        last_login_at: updatedCustomer.last_login_at,
        quote_uploads_count: updatedCustomer.quote_uploads_count,
        last_quote_upload_at: updatedCustomer.last_quote_upload_at,
        created_at: updatedCustomer.created_at,
        updated_at: updatedCustomer.updated_at,
        subscription: subscriptionData,
      };

      return {
        message: "Customer profile updated successfully",
        customer: customerResponse,
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid customer ID format");
      }

      if (error.name === "ValidationError") {
        throw new BadRequestException("Invalid update data provided");
      }

      throw new BadRequestException(
        "Failed to update customer profile. Please try again."
      );
    }
  }

  /**
   * Restore a deleted user account
   * @param customerId - Customer ID
   * @returns Restored user data
   */
  async restoreUser(customerId: string): Promise<RestoreUserResponseDto> {
    try {
      // Validate customer ID
      if (!customerId || customerId.trim() === "") {
        throw new BadRequestException("Customer ID is required");
      }

      // Check if customer exists and is deleted
      const existingCustomer = await this.userModel
        .findOne({
          _id: new Types.ObjectId(customerId),
          role: RoleEnum.USER,
          role_id: new Types.ObjectId(ROLE_IDS.USER),
          status: UserStatusEnum.DELETED,
        })
        .exec();

      if (!existingCustomer) {
        throw new NotFoundException(
          "Deleted customer not found or customer is not deleted"
        );
      }

      // Prepare update data to restore the user
      const updateData: any = {
        status: UserStatusEnum.ACTIVE,
        deleted_at: null,
        suspension_reason: null,
        updated_at: new Date(),
      };

      // Update customer status to restore
      const restoredCustomer = await this.userModel
        .findByIdAndUpdate(new Types.ObjectId(customerId), updateData, {
          new: true,
          runValidators: true,
        })
        .select("-password -email_verification_token -password_reset_token")
        .exec();

      if (!restoredCustomer) {
        throw new BadRequestException("Failed to restore customer account");
      }

      // Send restoration confirmation email
      try {
        await this.emailService.sendAccountRestorationEmail({
          email: restoredCustomer.email,
          firstName: restoredCustomer.first_name,
          lastName: restoredCustomer.last_name,
          restoredAt: new Date().toLocaleString(),
        });
      } catch (emailError) {
        // Log email error but don't fail the restoration
        console.error("Failed to send restoration email:", emailError);
      }

      return {
        message: "User account restored successfully",
        user: {
          id: restoredCustomer._id.toString(),
          email: restoredCustomer.email,
          first_name: restoredCustomer.first_name,
          last_name: restoredCustomer.last_name,
          status: restoredCustomer.status,
          restored_at: new Date(),
        },
      };
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException
      ) {
        throw error;
      }

      if (error.name === "CastError") {
        throw new BadRequestException("Invalid customer ID format");
      }

      throw new BadRequestException(
        "Failed to restore customer account. Please try again."
      );
    }
  }
}
