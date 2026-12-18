import {
  Injectable,
  ConflictException,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { RoleEnum, ROLE_IDS } from "../../common/constants/roles.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { PasswordUtil } from "../../common/utils/password.util";
import { EmailService } from "../../common/services/email.service";
import { VerificationTokenUtil } from "../../common/utils/verification-token.util";
import { CreateSubAdminDto } from "./dto/create-sub-admin.dto";
import { UpdateSubAdminDto } from "./dto/update-sub-admin.dto";
import { ChangeSubAdminPasswordDto } from "./dto/change-sub-admin-password.dto";
import { SubAdminResponseDto } from "./dto/sub-admin-response.dto";
import { SubAdminListResponseDto } from "./dto/sub-admin-list-response.dto";
import {
  UpdateSubAdminStatusDto,
  UpdateSubAdminStatusResponseDto,
} from "./dto/update-sub-admin-status.dto";

@Injectable()
export class SubAdminService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private emailService: EmailService,
    private verificationTokenUtil: VerificationTokenUtil
  ) {}

  /**
   * Create a new sub admin and send login credentials via email
   */
  async createSubAdmin(
    createSubAdminDto: CreateSubAdminDto
  ): Promise<SubAdminResponseDto> {
    const {
      email,
      first_name,
      last_name,
      phone_number,
      country_code,
      address,
    } = createSubAdminDto;

    // Auto-generate a secure password
    const password = this.generateSecurePassword();

    // Check if email already exists in any user
    const existingUser = await this.userModel.findOne({
      email: email.toLowerCase(),
    });

    if (existingUser) {
      throw new ConflictException("Email address is already registered");
    }

    // Hash password
    const hashedPassword = await PasswordUtil.hashPassword(password);

    // Create sub admin
    const subAdmin = new this.userModel({
      email: email.toLowerCase(),
      password: hashedPassword,
      first_name,
      last_name,
      role: RoleEnum.SUB_ADMIN,
      role_id: new Types.ObjectId(ROLE_IDS.SUB_ADMIN),
      status: UserStatusEnum.ACTIVE,
      is_email_verified: true, // Sub admins are auto-verified
      phone_number,
      country_code,
      address,
    });

    const savedSubAdmin = await subAdmin.save();

    // Send login credentials email
    try {
      await this.sendSubAdminCredentialsEmail({
        email: savedSubAdmin.email,
        first_name: savedSubAdmin.first_name,
        last_name: savedSubAdmin.last_name,
        password: password, // Send plain password for initial login
      });
    } catch (error) {
      console.error("Failed to send sub admin credentials email:", error);
      // Don't throw error here as the user is already created
    }

    return {
      id: savedSubAdmin._id.toString(),
      email: savedSubAdmin.email,
      first_name: savedSubAdmin.first_name,
      last_name: savedSubAdmin.last_name,
      role: savedSubAdmin.role,
      role_id: savedSubAdmin.role_id.toString(),
      status: savedSubAdmin.status,
      is_email_verified: savedSubAdmin.is_email_verified,
      phone_number: savedSubAdmin.phone_number,
      country_code: savedSubAdmin.country_code,
      address: savedSubAdmin.address,
      last_login_at: savedSubAdmin.last_login_at,
      created_at: savedSubAdmin.created_at,
      updated_at: savedSubAdmin.updated_at,
    };
  }

  /**
   * Get all sub admins with pagination
   */
  async getAllSubAdmins(
    page: number = 1,
    limit: number = 10,
    search?: string,
    status?: string
  ): Promise<SubAdminListResponseDto> {
    const skip = (page - 1) * limit;
    const query: any = { role: RoleEnum.SUB_ADMIN };

    // Add status filter if provided
    if (status) {
      query.status = status;
    }

    // Add search functionality
    if (search) {
      query.$or = [
        { first_name: { $regex: search, $options: "i" } },
        { last_name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const [subAdmins, total] = await Promise.all([
      this.userModel
        .find(query)
        .select("-password")
        .sort({ created_at: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments(query),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      sub_admins: subAdmins.map((subAdmin) => ({
        id: subAdmin._id.toString(),
        email: subAdmin.email,
        first_name: subAdmin.first_name,
        last_name: subAdmin.last_name,
        role: subAdmin.role,
        role_id: subAdmin.role_id.toString(),
        status: subAdmin.status,
        is_email_verified: subAdmin.is_email_verified,
        phone_number: subAdmin.phone_number,
        address: subAdmin.address,
        last_login_at: subAdmin.last_login_at,
        created_at: subAdmin.created_at,
        updated_at: subAdmin.updated_at,
      })),
      total,
      page,
      limit,
      total_pages: totalPages,
    };
  }

  /**
   * Get sub admin by ID
   */
  async getSubAdminById(subAdminId: string): Promise<SubAdminResponseDto> {
    const subAdmin = await this.userModel
      .findOne({
        _id: new Types.ObjectId(subAdminId),
        role: RoleEnum.SUB_ADMIN,
      })
      .select("-password")
      .exec();

    if (!subAdmin) {
      throw new NotFoundException("Sub admin not found");
    }

    return {
      id: subAdmin._id.toString(),
      email: subAdmin.email,
      first_name: subAdmin.first_name,
      last_name: subAdmin.last_name,
      role: subAdmin.role,
      role_id: subAdmin.role_id.toString(),
      status: subAdmin.status,
      is_email_verified: subAdmin.is_email_verified,
      phone_number: subAdmin.phone_number,
      country_code: subAdmin.country_code,
      address: subAdmin.address,
      last_login_at: subAdmin.last_login_at,
      created_at: subAdmin.created_at,
      updated_at: subAdmin.updated_at,
    };
  }

  /**
   * Get sub admins by status with pagination
   */
  async getSubAdminsByStatus(
    status: string,
    page: number = 1,
    limit: number = 10,
    search?: string
  ): Promise<SubAdminListResponseDto> {
    // Validate status
    const validStatuses = Object.values(UserStatusEnum);
    if (!validStatuses.includes(status as UserStatusEnum)) {
      throw new BadRequestException(
        `Invalid status. Valid statuses are: ${validStatuses.join(", ")}`
      );
    }

    const skip = (page - 1) * limit;
    const query: any = {
      role: RoleEnum.SUB_ADMIN,
      status: status,
    };

    // Add search functionality
    if (search) {
      query.$or = [
        { first_name: { $regex: search, $options: "i" } },
        { last_name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
      ];
    }

    const [subAdmins, total] = await Promise.all([
      this.userModel
        .find(query)
        .select("-password")
        .sort({ created_at: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      this.userModel.countDocuments(query),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      sub_admins: subAdmins.map((subAdmin) => ({
        id: subAdmin._id.toString(),
        email: subAdmin.email,
        first_name: subAdmin.first_name,
        last_name: subAdmin.last_name,
        role: subAdmin.role,
        role_id: subAdmin.role_id.toString(),
        status: subAdmin.status,
        is_email_verified: subAdmin.is_email_verified,
        phone_number: subAdmin.phone_number,
        country_code: subAdmin.country_code,
        address: subAdmin.address,
        last_login_at: subAdmin.last_login_at,
        created_at: subAdmin.created_at,
        updated_at: subAdmin.updated_at,
      })),
      total,
      page,
      limit,
      total_pages: totalPages,
    };
  }

  /**
   * Update sub admin
   */
  async updateSubAdmin(
    subAdminId: string,
    updateSubAdminDto: UpdateSubAdminDto
  ): Promise<SubAdminResponseDto> {
    const subAdmin = await this.userModel.findOne({
      _id: new Types.ObjectId(subAdminId),
      role: RoleEnum.SUB_ADMIN,
    });

    if (!subAdmin) {
      throw new NotFoundException("Sub admin not found");
    }

    // Check if email is being updated and if it already exists in any user
    let emailChanged = false;
    if (
      updateSubAdminDto.email &&
      updateSubAdminDto.email.toLowerCase() !== subAdmin.email.toLowerCase()
    ) {
      const existingUser = await this.userModel.findOne({
        email: updateSubAdminDto.email.toLowerCase(),
        _id: { $ne: new Types.ObjectId(subAdminId) },
      });

      if (existingUser) {
        throw new ConflictException("Email address is already registered");
      }

      emailChanged = true;
    }

    // Prepare update data
    const updateData: any = {
      ...updateSubAdminDto,
      ...(updateSubAdminDto.email && {
        email: updateSubAdminDto.email.toLowerCase(),
      }),
    };

    // If email is changed, generate verification token and mark as unverified
    if (emailChanged) {
      const verificationToken = this.verificationTokenUtil.generateToken();
      updateData.email_verification_token = {
        token: verificationToken,
        created_at: new Date(),
      };
      updateData.is_email_verified = false;
    }

    // Update sub admin
    const updatedSubAdmin = await this.userModel
      .findByIdAndUpdate(subAdminId, updateData, { new: true })
      .select("-password")
      .exec();

    // Send verification email if email was changed
    if (emailChanged) {
      try {
        await this.sendSubAdminVerificationEmail({
          email: updatedSubAdmin.email,
          first_name: updatedSubAdmin.first_name,
          last_name: updatedSubAdmin.last_name,
          token: updatedSubAdmin.email_verification_token.token,
        });
      } catch (error) {
        console.error("Failed to send verification email to sub admin:", error);
        // Don't throw error as the update was successful
      }
    }

    return {
      id: updatedSubAdmin._id.toString(),
      email: updatedSubAdmin.email,
      first_name: updatedSubAdmin.first_name,
      last_name: updatedSubAdmin.last_name,
      role: updatedSubAdmin.role,
      role_id: updatedSubAdmin.role_id.toString(),
      status: updatedSubAdmin.status,
      is_email_verified: updatedSubAdmin.is_email_verified,
      phone_number: updatedSubAdmin.phone_number,
      country_code: updatedSubAdmin.country_code,
      address: updatedSubAdmin.address,
      last_login_at: updatedSubAdmin.last_login_at,
      created_at: updatedSubAdmin.created_at,
      updated_at: updatedSubAdmin.updated_at,
    };
  }

  /**
   * Update sub admin status
   */
  async updateSubAdminStatus(
    subAdminId: string,
    statusData: UpdateSubAdminStatusDto
  ): Promise<UpdateSubAdminStatusResponseDto> {
    try {
      // Validate sub admin ID
      if (!subAdminId || subAdminId.trim() === "") {
        throw new BadRequestException("Sub admin ID is required");
      }

      // Check if sub admin exists
      const existingSubAdmin = await this.userModel
        .findOne({
          _id: new Types.ObjectId(subAdminId),
          role: RoleEnum.SUB_ADMIN,
        })
        .exec();

      if (!existingSubAdmin) {
        throw new NotFoundException("Sub admin not found");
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

      // Update sub admin status
      const updatedSubAdmin = await this.userModel
        .findByIdAndUpdate(subAdminId, updateData, { new: true })
        .select("-password")
        .exec();

      // Send suspension email if sub admin was suspended
      if (
        statusData.status === UserStatusEnum.SUSPENDED &&
        statusData.suspension_reason
      ) {
        try {
          await this.emailService.sendAccountSuspensionEmail({
            email: updatedSubAdmin.email,
            firstName: updatedSubAdmin.first_name,
            lastName: updatedSubAdmin.last_name,
            suspensionReason: statusData.suspension_reason,
          });
        } catch (emailError) {
          // Log email error but don't fail the status update
          console.error("Failed to send suspension email:", emailError);
        }
      }

      // Send account restoration email if sub admin was reactivated from suspended status
      if (
        statusData.status === UserStatusEnum.ACTIVE &&
        existingSubAdmin.status === UserStatusEnum.SUSPENDED
      ) {
        try {
          await this.emailService.sendAccountRestorationEmail({
            email: updatedSubAdmin.email,
            firstName: updatedSubAdmin.first_name,
            lastName: updatedSubAdmin.last_name,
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

      // Generate status-based success message
      let message = "Sub admin status updated successfully";
      switch (statusData.status) {
        case UserStatusEnum.ACTIVE:
          message = "Sub admin account activated successfully";
          break;
        case UserStatusEnum.SUSPENDED:
          message = "Sub admin account suspended successfully";
          break;
        case UserStatusEnum.DELETED:
          message = "Sub admin account deleted successfully";
          break;
        case UserStatusEnum.INACTIVE:
          message = "Sub admin account deactivated successfully";
          break;
        default:
          message = `Sub admin status updated to ${String(statusData.status).toLowerCase()} successfully`;
      }

      return {
        message,
        sub_admin: {
          id: updatedSubAdmin._id.toString(),
          email: updatedSubAdmin.email,
          first_name: updatedSubAdmin.first_name,
          last_name: updatedSubAdmin.last_name,
          status: updatedSubAdmin.status,
          suspension_reason: updatedSubAdmin.suspension_reason,
          updated_at: updatedSubAdmin.updated_at,
        },
      };
    } catch (error) {
      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException("Failed to update sub admin status");
    }
  }

  /**
   * Generate a secure random password
   */
  private generateSecurePassword(): string {
    const length = 12;
    const charset =
      "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*";
    let password = "";

    // Ensure at least one character from each category
    const lowercase = "abcdefghijklmnopqrstuvwxyz";
    const uppercase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const numbers = "0123456789";
    const symbols = "!@#$%^&*";

    password += lowercase[Math.floor(Math.random() * lowercase.length)];
    password += uppercase[Math.floor(Math.random() * uppercase.length)];
    password += numbers[Math.floor(Math.random() * numbers.length)];
    password += symbols[Math.floor(Math.random() * symbols.length)];

    // Fill the rest with random characters
    for (let i = 4; i < length; i++) {
      password += charset[Math.floor(Math.random() * charset.length)];
    }

    // Shuffle the password
    return password
      .split("")
      .sort(() => Math.random() - 0.5)
      .join("");
  }

  /**
   * Send sub admin credentials email
   */
  private async sendSubAdminCredentialsEmail(data: {
    email: string;
    first_name: string;
    last_name: string;
    password: string;
  }): Promise<void> {
    const { email, first_name, last_name, password } = data;

    const emailData = {
      to: email,
      subject: "Sub Admin Account Created - Login Credentials",
      template: "sub-admin-credentials",
      context: {
        first_name,
        last_name,
        email,
        password,
        logoUrl:
          process.env.LOGO_URL ||
          `${process.env.BASE_URL || "http://localhost:3000"}/static/full_logo.svg`,
        admin_panel_url: `${process.env.FRONTEND_URL_ADMIN_PANEL || "http://localhost:3000/login"}`,
        currentYear: new Date().getFullYear(),
      },
    };

    await this.emailService.sendMail(emailData);
  }

  /**
   * Send email verification email to sub admin
   */
  private async sendSubAdminVerificationEmail(data: {
    email: string;
    first_name: string;
    last_name: string;
    token: string;
  }): Promise<void> {
    const { email, first_name, last_name, token } = data;

    // Generate verification URL
    const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";
    const verificationUrl = `${backendUrl}/static/email-verification-page.html?token=${token}`;

    await this.emailService.sendVerificationEmail({
      email,
      firstName: first_name,
      lastName: last_name,
      verificationToken: token,
      verificationUrl,
    });
  }
}
