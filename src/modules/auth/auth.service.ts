import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  InternalServerErrorException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { Guest, GuestDocument } from "../../database/schemas/guest.schema";
import { Vendor } from "../../database/schemas/vendor.schema";
import {
  Subscription,
  SubscriptionDocument,
} from "../../database/schemas/subscription.schema";
import { Plan, PlanDocument } from "../../database/schemas/plan.schema";
import { RoleEnum, ROLE_IDS } from "../../common/constants/roles.constant";
import { VendorStatusEnum } from "../../common/constants/vendor-status.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { PasswordUtil } from "../../common/utils/password.util";
import { TokenUtil } from "../../common/utils/token.util";
import { VerificationTokenUtil } from "../../common/utils/verification-token.util";
import { EmailService } from "../../common/services/email.service";
import { SubscriptionService } from "../../common/services/subscription.service";
import { AdminNotificationPreferencesService } from "./admin-notification-preferences.service";
import { CustomerSignupDto } from "./dto/customer-signup.dto";
import { VendorSignupDto } from "./dto/vendor-signup.dto";
import { UserLoginDto } from "./dto/user-login.dto";
import { VendorLoginDto } from "./dto/vendor-login.dto";
import { ProfileResponseDto } from "./dto/profile-response.dto";
import {
  VerifyEmailDto,
  ResendVerificationDto,
} from "./dto/email-verification.dto";
import { ForgotPasswordDto } from "./dto/forgot-password.dto";
import {
  ResetPasswordDto,
  VendorSetPasswordDto,
} from "./dto/reset-password.dto";
import { AdminLoginDto } from "./dto/admin-login.dto";
import {
  AdminForgotPasswordDto,
  AdminForgotPasswordResponseDto,
} from "./dto/admin-forgot-password.dto";
import { AdminResetPasswordDto } from "./dto/admin-reset-password.dto";
import { AdminRefreshTokenDto, AdminLogoutDto } from "./dto/admin-session.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { VendorService } from "../vendor/vendor.service";
import { NotificationService } from "../notification/notification.service";
import { JwtService } from "@nestjs/jwt";
import { AdminCreateVendorDto } from "./dto/admin-create-vendor.dto";
import { AdminCheckEmailDto } from "./dto/admin-check-email.dto";

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Guest.name) private guestModel: Model<GuestDocument>,
    @InjectModel(Vendor.name) private vendorModel: Model<Vendor>,
    @InjectModel(Subscription.name)
    private subscriptionModel: Model<SubscriptionDocument>,
    @InjectModel(Plan.name) private planModel: Model<PlanDocument>,
    private tokenUtil: TokenUtil,
    private verificationTokenUtil: VerificationTokenUtil,
    private emailService: EmailService,
    private vendorService: VendorService,
    private subscriptionService: SubscriptionService,
    private adminNotificationPreferencesService: AdminNotificationPreferencesService,
    private notificationService: NotificationService,
    private jwtService: JwtService,
  ) {}

  async registerCustomer(signupDto: CustomerSignupDto): Promise<any> {
    const {
      email,
      password,
      confirm_password,
      first_name,
      last_name,
      ip_address,
      user_agent,
      phone_number,
      country_code,
    } = signupDto;

    // Check if email already exists
    const existingUser = await this.userModel.findOne({ email: email }).exec();
    if (existingUser) {
      // If user exists and is deleted, remove the deleted user and continue registration
      if (existingUser.status === UserStatusEnum.DELETED) {
        await this.userModel.findByIdAndDelete(existingUser._id).exec();
        console.log(`Removed deleted user with email: ${email}`);
      } else {
        throw new ConflictException(
          "Email already registered. Please use another email.",
        );
      }
    }

    // Check if guest with same IP and user agent exists
    let guestQuoteCount = 0;
    let guestLastQuoteUpload = null;

    if (ip_address && user_agent) {
      const existingGuest = await this.guestModel
        .findOne({
          guest_ip: ip_address,
          user_agent: user_agent,
          is_active: true,
        })
        .exec();

      if (existingGuest) {
        guestQuoteCount = existingGuest.quote_uploads_count || 0;
        guestLastQuoteUpload = existingGuest.last_quote_upload_at;
      }
    }

    // Hash password
    const hashedPassword = await PasswordUtil.hashPassword(password);

    // Generate verification token
    const verificationToken = this.verificationTokenUtil.generateToken();

    // Create new user with transferred quote count
    const newUser = new this.userModel({
      email: email,
      password: hashedPassword,
      first_name,
      last_name,
      role: RoleEnum.USER,
      role_id: new Types.ObjectId(ROLE_IDS.USER),
      status: UserStatusEnum.ACTIVE,
      is_email_verified: false,
      email_verification_token: {
        token: verificationToken,
        created_at: new Date(),
      },
      ip_address,
      user_agent,
      phone_number,
      country_code,
      quote_uploads_count: guestQuoteCount,
      last_quote_upload_at: guestLastQuoteUpload,
    });

    const savedUser = await newUser.save();

    // Create free subscription for customer
    try {
      await this.subscriptionService.createFreeSubscription(
        savedUser._id.toString(),
        "customer",
      );
    } catch (error) {
      console.error("failed to create free subscription for customer:", error);
      // Continue with registration even if subscription creation fails
    }

    // Send verification email
    await this.sendVerificationEmail(savedUser);

    // Send admin notification for customer registration
    await this.sendAdminNotificationForCustomerRegistration(
      savedUser,
      ip_address,
    );

    // Send notification to notification system
    try {
      await this.notificationService.notifyNewCustomerRegistration(
        savedUser._id.toString(),
        `${savedUser.first_name} ${savedUser.last_name}`,
        savedUser.email,
        ip_address,
      );
    } catch (error) {
      console.error(
        "Failed to send customer registration notification:",
        error,
      );
      // Don't fail registration if notification fails
    }

    // Return response without tokens
    return {
      message:
        "User registered successfully. Please check your email to verify your account before logging in.",
      user: {
        id: savedUser._id,
        email: savedUser.email,
        first_name: savedUser.first_name,
        last_name: savedUser.last_name,
        is_email_verified: savedUser.is_email_verified,
        role: savedUser.role,
        quote_uploads_count: savedUser.quote_uploads_count,
      },
    };
  }

  async registerVendor(signupDto: VendorSignupDto): Promise<any> {
    const {
      email,
      password,
      confirm_password,
      first_name,
      last_name,
      phone_number,
      country_code,
      address,
      business_name,
      business_license_number,
      service_categories,
      other_service_description,
      service_zip_codes,
      base_zip_code,
      business_documents,
      referred_by,
    } = signupDto;

    // Check if email already exists
    const existingUser = await this.userModel.findOne({ email: email }).exec();
    if (existingUser) {
      // If user exists and is deleted, remove the deleted user and continue registration
      if (existingUser.status === UserStatusEnum.DELETED) {
        await this.userModel.findByIdAndDelete(existingUser._id).exec();
        console.log(`Removed deleted user with email: ${email}`);
      } else {
        throw new ConflictException(
          "Email already registered. Please use another email.",
        );
      }
    }

    // Check if business license number already exists ONLY when one is provided (e.g. for license-required categories).
    // Skip check when undefined/empty so vendors with only non-license categories (e.g. OTHER) can register.
    const hasLicenseNumber =
      business_license_number &&
      typeof business_license_number === "string" &&
      business_license_number.trim().length > 0;
    if (hasLicenseNumber) {
      const existingVendor = await this.vendorModel
        .findOne({
          business_license_number: business_license_number.trim(),
        })
        .exec();
      if (existingVendor) {
        throw new ConflictException(
          "Business license number already registered. Please use another license number.",
        );
      }
    }

    // Check if user with this email already exists (including deleted users)
    const existingVendorUser = await this.userModel
      .findOne({ email: email })
      .exec();
    if (existingVendorUser) {
      if (existingVendorUser.status === UserStatusEnum.DELETED) {
        // Remove the deleted user to allow re-registration
        await this.userModel.findByIdAndDelete(existingVendorUser._id).exec();
        console.log(`Removed deleted vendor user with email: ${email}`);
      } else {
        throw new ConflictException(
          "Email already registered. Please use another email.",
        );
      }
    }

    // Hash password
    const hashedPassword = await PasswordUtil.hashPassword(password);

    // Generate verification token
    const verificationToken = this.verificationTokenUtil.generateToken();

    // Create new user with vendor role
    const newUser = new this.userModel({
      email: email,
      password: hashedPassword,
      first_name,
      last_name,
      phone_number,
      country_code,
      address,
      role: RoleEnum.VENDOR,
      role_id: new Types.ObjectId(ROLE_IDS.VENDOR),
      status: UserStatusEnum.ACTIVE,
      is_email_verified: false,
      email_verification_token: {
        token: verificationToken,
        created_at: new Date(),
      },
    });

    const savedUser = await newUser.save();

    // Create free subscription for vendor
    try {
      await this.subscriptionService.createFreeSubscription(
        savedUser._id.toString(),
        "vendor",
      );
    } catch (error) {
      console.error("failed to create free subscription for vendor:", error);
      // Continue with registration even if subscription creation fails
    }

    // Create business profile using VendorService (required for vendor registration)
    let businessProfile: Awaited<
      ReturnType<VendorService["createBusinessProfileForRegistration"]>
    > | null = null;
    try {
      businessProfile =
        await this.vendorService.createBusinessProfileForRegistration(
          savedUser._id.toString(),
          {
            business_name,
            business_license_number,
            service_categories,
            other_service_description,
            service_zip_codes,
            base_zip_code,
            address,
            business_documents,
            referred_by,
          },
        );
    } catch (error) {
      // Business profile is required; remove the created user and rethrow so client gets the real error
      console.error(
        "Failed to create business profile during vendor registration:",
        error,
      );
      await this.userModel.findByIdAndDelete(savedUser._id).exec();
      throw error;
    }

    // Send verification email
    await this.sendVerificationEmail(savedUser);

    // Send admin notification for vendor registration
    await this.sendAdminNotificationForVendorRegistration(
      savedUser,
      businessProfile,
      "N/A", // IP address not available in vendor registration
    );

    // Create in-app + FCM notification for vendor registration
    try {
      await this.notificationService.notifyNewVendorRegistration(
        savedUser._id.toString(),
        business_name,
        savedUser.email,
      );
    } catch (notifError) {
      console.error(
        "Failed to create vendor registration notification:",
        notifError,
      );
      // Don't fail the registration if notification fails
    }

    // Return response without tokens
    return {
      message: "Thank you, Registration Submitted!",
      user: {
        id: savedUser._id,
        email: savedUser.email,
        first_name: savedUser.first_name,
        last_name: savedUser.last_name,
        is_email_verified: savedUser.is_email_verified,
        role: savedUser.role,
        phone_number: savedUser.phone_number,
        country_code: savedUser.country_code,
        address: savedUser.address,
      },
      business_profile: businessProfile
        ? businessProfile.business_profile
        : null,
    };
  }

  /**
   * Check whether an email address is already registered.
   */
  async checkAdminEmailExists(email: string): Promise<boolean> {
    const existingUser = await this.userModel
      .findOne({ email: email.toLowerCase() })
      .exec();

    return !!existingUser;
  }

  /**
   * Create a vendor user from admin panel without password.
   * Sends a non-expiring email verification link. After the vendor verifies
   * their email, they can set their own password using the verification token.
   */
  async adminCreateVendor(
    adminId: string,
    dto: AdminCreateVendorDto,
  ): Promise<any> {
    const {
      email,
      first_name,
      last_name,
      phone_number,
      country_code,
      address,
      business_name,
      business_license_number,
      service_categories,
      other_service_description,
      service_zip_codes,
      base_zip_code,
      business_documents,
      referred_by,
    } = dto;

    // Check if email already exists
    const existingUser = await this.userModel.findOne({ email }).exec();
    if (existingUser) {
      // If user exists and is deleted, remove the deleted user and continue
      if (existingUser.status === UserStatusEnum.DELETED) {
        await this.userModel.findByIdAndDelete(existingUser._id).exec();
        console.log(`Removed deleted vendor user with email: ${email}`);
      } else {
        throw new ConflictException(
          "Email already registered. Please use another email.",
        );
      }
    }

    // Check if business license number already exists ONLY when one is provided.
    const hasLicenseNumber =
      business_license_number &&
      typeof business_license_number === "string" &&
      business_license_number.trim().length > 0;
    if (hasLicenseNumber) {
      const existingVendor = await this.vendorModel
        .findOne({
          business_license_number: business_license_number.trim(),
        })
        .exec();
      if (existingVendor) {
        throw new ConflictException(
          "Business license number already registered. Please use another license number.",
        );
      }
    }

    // Generate verification token for admin-invited vendor (non-expiring)
    const verificationToken = this.verificationTokenUtil.generateToken();

    // Create new vendor user WITHOUT password; vendor will set it after verification
    const newUser = new this.userModel({
      email,
      first_name,
      last_name,
      role: RoleEnum.VENDOR,
      role_id: new Types.ObjectId(ROLE_IDS.VENDOR),
      status: UserStatusEnum.ACTIVE,
      is_email_verified: false,
      phone_number,
      country_code,
      address,
      email_verification_token: {
        token: verificationToken,
        created_at: new Date(),
        invite_type: "ADMIN_VENDOR",
        no_expiry: true,
      } as any,
    });

    const savedUser = await newUser.save();

    // Create free subscription for vendor (same behavior as normal registration)
    try {
      await this.subscriptionService.createFreeSubscription(
        savedUser._id.toString(),
        "vendor",
      );
    } catch (error) {
      console.error(
        "failed to create free subscription for admin vendor:",
        error,
      );
    }

    // Create vendor business profile
    let businessProfile: Awaited<
      ReturnType<VendorService["createBusinessProfileForRegistration"]>
    > | null = null;
    try {
      businessProfile =
        await this.vendorService.createBusinessProfileForRegistration(
          savedUser._id.toString(),
          {
            business_name,
            business_license_number,
            service_categories,
            other_service_description,
            service_zip_codes,
            base_zip_code,
            address,
            business_documents,
            referred_by,
          },
        );
    } catch (error) {
      console.error(
        "Failed to create business profile during admin vendor creation:",
        error,
      );
      await this.userModel.findByIdAndDelete(savedUser._id).exec();
      throw error;
    }

    // Send verification email (link will not expire for admin-invited vendors)
    await this.sendVerificationEmail(savedUser);

    return {
      message:
        "Vendor invited successfully. A verification email has been sent to the vendor to create their password.",
      user: {
        id: savedUser._id,
        email: savedUser.email,
        first_name: savedUser.first_name,
        last_name: savedUser.last_name,
        is_email_verified: savedUser.is_email_verified,
        role: savedUser.role,
      },
      business_profile: businessProfile
        ? businessProfile.business_profile
        : null,
    };
  }

  async loginUser(loginDto: UserLoginDto): Promise<any> {
    const { email, password, ip_address, user_agent } = loginDto;

    // Find user by email
    const user = await this.userModel.findOne({ email: email }).exec();
    if (!user) {
      throw new UnauthorizedException("Invalid email or password");
    }

    // Restrict endpoint to customer accounts only
    if (user.role !== RoleEnum.USER) {
      throw new ForbiddenException("Invalid email or password");
    }

    // Check if user is deleted
    if (user.status === UserStatusEnum.DELETED) {
      throw new UnauthorizedException("Account closed. Contact support.");
    }

    // Check if user is suspended
    if (user.status === UserStatusEnum.SUSPENDED) {
      throw new ForbiddenException(
        "Your account is suspended. Please contact support.",
      );
    }

    // Check if user is active
    if (user.status !== UserStatusEnum.ACTIVE) {
      throw new UnauthorizedException("User account is inactive");
    }

    // Check if email is verified
    if (!user.is_email_verified) {
      // Generate new verification token
      const verificationToken = this.verificationTokenUtil.generateToken();

      // Update user with new token
      user.email_verification_token = {
        token: verificationToken,
        created_at: new Date(),
      };
      await user.save();

      // Send new verification email
      await this.sendVerificationEmail(user);

      // Throw ForbiddenException with message about email verification
      throw new ForbiddenException(
        "Please verify your email address before logging in. A new verification email has been sent to your inbox.",
      );
    }

    // Verify password
    const isPasswordValid = await PasswordUtil.comparePassword(
      password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException("Invalid email or password");
    }

    // Check if guest with same IP and user agent exists and transfer quote count
    if (ip_address && user_agent) {
      const existingGuest = await this.guestModel
        .findOne({
          guest_ip: ip_address,
          user_agent: user_agent,
          is_active: true,
        })
        .exec();

      if (existingGuest && existingGuest.quote_uploads_count > 0) {
        // Transfer quote count from guest to user
        const guestQuoteCount = existingGuest.quote_uploads_count || 0;
        const guestLastQuoteUpload = existingGuest.last_quote_upload_at;

        // Update user's quote count (add guest's count to existing user count)
        user.quote_uploads_count =
          (user.quote_uploads_count || 0) + guestQuoteCount;

        // Update last quote upload time if guest's is more recent
        if (
          guestLastQuoteUpload &&
          (!user.last_quote_upload_at ||
            guestLastQuoteUpload > user.last_quote_upload_at)
        ) {
          user.last_quote_upload_at = guestLastQuoteUpload;
        }

        // Update user's IP and user agent if not already set
        if (!user.ip_address) {
          user.ip_address = ip_address;
        }
        if (!user.user_agent) {
          user.user_agent = user_agent;
        }
      }
    }

    // Update last login
    user.last_login_at = new Date();
    await user.save();

    // Generate tokens
    const payload = {
      _id: user._id.toString(),
      email: user.email,
      role: user.role,
      role_id: user.role_id.toString(),
    };
    const tokenPair = await this.tokenUtil.generateTokenPair(payload);

    // Auto-register FCM device token for USER users (if provided)
    if (loginDto.device_token) {
      try {
        await this.notificationService.registerDeviceToken(
          user._id.toString(),
          loginDto.device_token,
          loginDto.device_type,
          loginDto.device_name,
        );
        console.log(`✅ Auto-registered FCM token for USER: ${user.email}`);
      } catch (deviceTokenError) {
        // Don't fail login if device token registration fails
        console.error(
          `❌ Failed to auto-register device token on user login: ${deviceTokenError.message}`,
        );
      }
    }

    // Return response
    return {
      user: user,
      ...tokenPair,
      message: "Login successful",
    };
  }

  async loginVendor(loginDto: VendorLoginDto): Promise<any> {
    const { email, password } = loginDto;

    // Find user by email with vendor role
    const user = await this.userModel
      .findOne({ email: email, role: RoleEnum.VENDOR })
      .exec();
    if (!user) {
      throw new UnauthorizedException("Invalid email or password");
    }

    // Check if user is deleted
    if (user.status === UserStatusEnum.DELETED) {
      throw new UnauthorizedException("Account closed. Contact support.");
    }

    // Check if user is suspended
    if (user.status === UserStatusEnum.SUSPENDED) {
      throw new ForbiddenException(
        "Your account is suspended. Please contact support.",
      );
    }

    // Check if user is active
    if (user.status !== UserStatusEnum.ACTIVE) {
      throw new UnauthorizedException("Vendor account is inactive");
    }

    // Check if email is verified
    if (!user.is_email_verified) {
      // Generate new verification token
      const verificationToken = this.verificationTokenUtil.generateToken();

      // Update user with new token
      user.email_verification_token = {
        token: verificationToken,
        created_at: new Date(),
      };
      await user.save();

      // Send new verification email
      await this.sendVerificationEmail(user);

      // Throw ForbiddenException with message about email verification
      throw new ForbiddenException(
        "Please verify your email address before logging in. A new verification email has been sent to your inbox.",
      );
    }

    // Verify password
    const isPasswordValid = await PasswordUtil.comparePassword(
      password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException("Invalid email or password");
    }

    // Get vendor profile
    const vendorProfile = await this.vendorModel
      .findOne({ user_id: user._id })
      .exec();

    // Check if business profile is complete
    // VENDOR REGISTRATION: business_documents no longer required - commented out (can be re-enabled later)
    const hasServiceArea =
      (vendorProfile?.service_zip_codes?.length ?? 0) > 0 ||
      !!vendorProfile?.base_zip_code?.trim();
    const hasBusinessProfile =
      vendorProfile &&
      vendorProfile.business_name &&
      vendorProfile.service_categories?.length > 0 &&
      hasServiceArea;
    // && vendorProfile.business_documents.length > 0;

    // Check business profile status and handle accordingly
    // if (vendorProfile) {
    //   if (vendorProfile.status === VendorStatusEnum.REJECTED) {
    //     // Vendor profile is rejected - provide rejection note and support contact
    //     const supportEmail =
    //       process.env.SUPPORT_EMAIL || "support@quotecheckit.com";
    //     const errorMessage = vendorProfile.rejection_note
    //       ? `Your business profile has been rejected. Reason: ${vendorProfile.rejection_note}. Please contact support at ${supportEmail} for assistance.`
    //       : `Your business profile has been rejected. Please contact support at ${supportEmail} for assistance.`;

    //     const errorResponse = {
    //       message: errorMessage,
    //       rejection_note: vendorProfile.rejection_note,
    //       status: vendorProfile.status,
    //       support_email: supportEmail,
    //     };

    //     throw new ForbiddenException(errorResponse);
    //   } else if (vendorProfile.status === VendorStatusEnum.SUSPENDED) {
    //     // Vendor profile is suspended
    //     const supportEmail =
    //       process.env.SUPPORT_EMAIL || "support@quotecheckit.com";
    //     const errorMessage = `Your vendor account has been suspended. Please contact support at ${supportEmail} for assistance.`;

    //     const errorResponse = {
    //       message: errorMessage,
    //       rejection_note: null,
    //       status: vendorProfile.status,
    //       support_email: supportEmail,
    //     };

    //     throw new ForbiddenException(errorResponse);
    //   } else if (vendorProfile.status === VendorStatusEnum.PENDING) {
    //     // Vendor profile is pending approval - block login
    //     const supportEmail =
    //       process.env.SUPPORT_EMAIL || "support@quotecheckit.com";
    //     const errorMessage = `Your business profile is pending admin approval. Please wait for approval or contact support at ${supportEmail} for assistance.`;

    //     const errorResponse = {
    //       message: errorMessage,
    //       rejection_note: null,
    //       status: vendorProfile.status,
    //       support_email: supportEmail,
    //     };

    //     throw new ForbiddenException(errorResponse);
    //   }
    //   // If status is VERIFIED, continue with normal login flow
    // }

    // Update last login
    user.last_login_at = new Date();
    await user.save();

    // Generate tokens
    const payload = {
      _id: user._id.toString(),
      email: user.email,
      role: user.role,
      role_id: user.role_id.toString(),
    };
    const tokenPair = await this.tokenUtil.generateTokenPair(payload);

    // Auto-register FCM device token for VENDOR users (if provided)
    if (loginDto.device_token) {
      try {
        await this.notificationService.registerDeviceToken(
          user._id.toString(),
          loginDto.device_token,
          loginDto.device_type,
          loginDto.device_name,
        );
        console.log(
          `✅ Auto-registered FCM token for VENDOR user: ${user.email}`,
        );
      } catch (deviceTokenError) {
        // Don't fail login if device token registration fails
        console.error(
          `❌ Failed to auto-register device token on vendor login: ${deviceTokenError.message}`,
        );
      }
    }

    // Return response
    const vendorUser = user.toObject();
    delete vendorUser.password;
    delete vendorUser.zip_code;

    return {
      user: vendorUser,
      vendor: {
        id: vendorProfile?._id,
        status: vendorProfile?.status,
        has_business_profile: hasBusinessProfile,
        rejection_note: vendorProfile?.rejection_note,
      },
      ...tokenPair,
      message: "Vendor login successful",
    };
  }

  async validateUserById(userId: string): Promise<UserDocument | null> {
    return this.userModel.findById(userId).exec();
  }

  async getCurrentUser(
    userId: string,
    userRole: RoleEnum,
  ): Promise<ProfileResponseDto | null> {
    // Handle guest users
    if (userRole === RoleEnum.GUEST) {
      const guest = await this.guestModel.findById(userId).exec();
      if (!guest) {
        return null;
      }

      // Transform the guest document to match the DTO structure
      const guestData = {
        id: guest._id.toString(),
        guest_ip: guest.guest_ip,
        user_agent: guest.user_agent,
        role: RoleEnum.GUEST,
        status: guest.is_active
          ? UserStatusEnum.ACTIVE
          : UserStatusEnum.INACTIVE,
        last_activity_at: guest.last_activity_at,
        first_visit_at: guest.first_visit_at,
        total_visits: guest.total_visits,
        quote_uploads_count: guest.quote_uploads_count,
        last_quote_upload_at: guest.last_quote_upload_at,
        created_at: guest.created_at,
        updated_at: guest.updated_at,
      };

      return { guest: guestData };
    }

    // Handle regular users (USER, ADMIN, VENDOR)
    const user = await this.userModel
      .findById(userId)
      .select("-password")
      .exec();
    if (!user) {
      return null;
    }

    // Check if user is deleted
    if (user.status === UserStatusEnum.DELETED) {
      return null;
    }

    // Transform the user document to match the DTO structure
    const userData = {
      id: user._id.toString(),
      email: user.email,
      first_name: user.first_name,
      last_name: user.last_name,
      role: user.role,
      role_id: user.role_id.toString(),
      status: user.status,
      suspension_reason: user.suspension_reason,
      is_email_verified: user.is_email_verified,
      is_social_login: !!user.oauth_provider,
      last_login_at: user.last_login_at,
      phone_number: user.phone_number,
      country_code: user.country_code,
      address: user.address,
      ...(user.role !== RoleEnum.VENDOR ? { zip_code: user.zip_code } : {}),
      profile_pic: user.profile_pic,
      quote_uploads_count: user.quote_uploads_count,
      last_quote_upload_at: user.last_quote_upload_at,
      admin_quote_upload_limit: (user as any).admin_quote_upload_limit,
      vendor_quote_submissions_used: (user as any)
        .vendor_quote_submissions_used,
      last_vendor_quote_submission_at: (user as any)
        .last_vendor_quote_submission_at,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };

    // Fetch subscription details for users and vendors (not for admins or guests)
    let subscriptionDetails = null;
    if (user.role === RoleEnum.USER || user.role === RoleEnum.VENDOR) {
      let subscription = await this.subscriptionModel
        .findOne({ user_id: new Types.ObjectId(userId) })
        .exec();

      // Check and auto-reset expired flag if more than 1 day has passed
      if (subscription && subscription.subscription_expired_flag) {
        if (subscription.subscription_expired_flag_set_at) {
          const oneDayAgo = new Date();
          oneDayAgo.setDate(oneDayAgo.getDate() - 1);

          if (subscription.subscription_expired_flag_set_at < oneDayAgo) {
            // More than 1 day has passed, reset the flag
            subscription.subscription_expired_flag = false;
            subscription.subscription_expired_flag_set_at = undefined;
            await subscription.save();
          }
        }
      }

      if (subscription) {
        const planType = user.role === RoleEnum.USER ? "customer" : "vendor";
        const plan = await this.planModel
          .findOne({ price_id: subscription.price_id, type: planType })
          .exec();

        subscriptionDetails = {
          subscription: {
            id: subscription._id.toString(),
            sub_id: subscription.sub_id,
            customer_id: subscription.customer_id,
            price_id: subscription.price_id,
            status: subscription.status,
            type: subscription.type,
            current_period_start: subscription.current_period_start,
            current_period_end: subscription.current_period_end,
            start_date: subscription.start_date,
            price: subscription.price,
            currency: subscription.currency,
            cancel_at_period_end: subscription.cancel_at_period_end,
            subscription_expired_flag:
              subscription.subscription_expired_flag || false,
            collection_method: subscription.collection_method,
            latest_invoice: subscription.latest_invoice,
            subscription_item_id: subscription.subscription_item_id,
            scheduled_downgrade: subscription.scheduled_downgrade,
          },
          plan: plan
            ? {
                id: plan._id.toString(),
                name: plan.name,
                description: plan.description,
                product_id: plan.product_id,
                price_id: plan.price_id,
                recurring_interval: plan.recurring_interval,
                unit_amount: plan.unit_amount,
                currency: plan.currency,
                billing_scheme: plan.billing_scheme,
                quote_uploads_count: plan.quote_uploads_count,
                vendor_quote_submissions_count:
                  plan.vendor_quote_submissions_count,
                status: plan.status,
              }
            : null,
        };
      }
    }

    // If user is a vendor, get vendor profile
    if (user.role === RoleEnum.VENDOR) {
      const vendorProfile = await this.vendorModel
        .findOne({ user_id: user._id })
        .exec();

      const vendorData = vendorProfile
        ? {
            id: vendorProfile._id.toString(),
            user_id: vendorProfile.user_id.toString(),
            business_name: vendorProfile.business_name,
            business_license_number: vendorProfile.business_license_number,
            service_categories: vendorProfile.service_categories,
            other_service_description: vendorProfile.other_service_description,
            service_zip_codes: vendorProfile.service_zip_codes,
            base_zip_code: (vendorProfile as any).base_zip_code,
            address: vendorProfile.address,
            service_area: vendorProfile.service_area,
            business_documents: vendorProfile.business_documents,
            rating: vendorProfile.rating,
            status: vendorProfile.status,
            rejection_note: vendorProfile.rejection_note,
            referred_by: vendorProfile.referred_by,
            created_at: vendorProfile.created_at,
            updated_at: vendorProfile.updated_at,
          }
        : null;

      return {
        user: userData,
        vendor: vendorData,
        subscription_details: subscriptionDetails,
      };
    }

    return {
      user: userData,
      subscription_details: subscriptionDetails,
    };
  }

  async updateProfile(
    userId: string,
    updateProfileDto: UpdateProfileDto,
  ): Promise<any> {
    const {
      first_name,
      last_name,
      phone_number,
      country_code,
      address,
      city,
      state,
      country,
      zip_code,
      profile_pic,
      status,
      suspension_reason,
    } = updateProfileDto;

    // Find the user
    const user = await this.userModel.findById(userId).exec();
    if (!user) {
      throw new NotFoundException("User not found");
    }

    if (user.role === RoleEnum.VENDOR && zip_code !== undefined) {
      throw new BadRequestException(
        "Personal zip_code is not used for vendor accounts. Update base_zip_code or service_zip_codes on the business profile instead.",
      );
    }

    // Update only the provided fields
    const updateData: any = {};
    if (first_name !== undefined) updateData.first_name = first_name;
    if (last_name !== undefined) updateData.last_name = last_name;
    if (phone_number !== undefined) updateData.phone_number = phone_number;
    if (country_code !== undefined) updateData.country_code = country_code;
    if (address !== undefined) updateData.address = address;
    if (city !== undefined) updateData.city = city;
    if (state !== undefined) updateData.state = state;
    if (country !== undefined) updateData.country = country;
    if (zip_code !== undefined) updateData.zip_code = zip_code;
    if (profile_pic !== undefined) updateData.profile_pic = profile_pic;
    if (status !== undefined) updateData.status = status;
    if (suspension_reason !== undefined)
      updateData.suspension_reason = suspension_reason;

    // Update the user
    const updatedUser = await this.userModel
      .findByIdAndUpdate(userId, updateData, { new: true })
      .select("-password")
      .exec();

    if (!updatedUser) {
      throw new InternalServerErrorException("Failed to update user profile");
    }

    return {
      message: "Profile updated successfully",
      user: {
        id: updatedUser._id.toString(),
        email: updatedUser.email,
        first_name: updatedUser.first_name,
        last_name: updatedUser.last_name,
        phone_number: updatedUser.phone_number,
        country_code: updatedUser.country_code,
        address: updatedUser.address,
        ...(updatedUser.role !== RoleEnum.VENDOR
          ? { zip_code: updatedUser.zip_code }
          : {}),
        profile_pic: updatedUser.profile_pic,
        status: updatedUser.status,
        suspension_reason: updatedUser.suspension_reason,
        updated_at: updatedUser.updated_at,
      },
    };
  }

  async refreshTokens(
    refreshToken: string,
  ): Promise<{ access_token: string; refresh_token: string }> {
    try {
      const payload = this.tokenUtil.verifyRefreshToken(refreshToken);

      const user = await this.userModel.findById(payload._id).exec();
      if (!user || user.status !== UserStatusEnum.ACTIVE) {
        throw new UnauthorizedException("User not found or inactive");
      }

      const refreshPayload = {
        _id: user._id.toString(),
        email: user.email,
        role: user.role,
        role_id: user.role_id.toString(),
      };
      const tokenPair = await this.tokenUtil.generateTokenPair(refreshPayload);
      return {
        ...tokenPair,
      };
    } catch (error) {
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  async verifyEmail(verifyEmailDto: VerifyEmailDto): Promise<any> {
    const { token } = verifyEmailDto;

    // Find user by verification token
    const user = await this.userModel
      .findOne({
        "email_verification_token.token": token,
      })
      .exec();

    if (!user) {
      throw new NotFoundException("Invalid verification token");
    }

    if (!user.email_verification_token?.token) {
      throw new NotFoundException("Invalid verification token");
    }

    // Enforce expiry for all standard verification links
    if (
      this.verificationTokenUtil.isTokenExpired(
        user.email_verification_token.created_at,
      )
    ) {
      throw new BadRequestException(
        "Verification token has expired. Please request a new one.",
      );
    }

    // Check if email is already verified
    if (user.is_email_verified) {
      throw new BadRequestException("Email is already verified");
    }

    // Mark email as verified and clear verification-related fields
    this.markEmailAsVerified(user);
    await user.save();

    return {
      message: "Email verified successfully",
      is_email_verified: user.is_email_verified,
      user_id: user._id.toString(),
    };
  }

  async resendVerificationEmail(
    resendDto: ResendVerificationDto,
  ): Promise<any> {
    const { email } = resendDto;

    // Find user by email
    const user = await this.userModel.findOne({ email: email }).exec();
    if (!user) {
      throw new NotFoundException("User not found with this email address");
    }

    // Check if email is already verified
    if (user.is_email_verified) {
      throw new BadRequestException("Email is already verified");
    }

    await this.regenerateVerificationTokenAndSend(user);

    return {
      message: "Verification email sent successfully. Please check your inbox.",
    };
  }

  async sendAutomatedVerificationReminder(user: UserDocument): Promise<void> {
    if (user.is_email_verified) {
      return;
    }

    user.email_verification_token = this.buildVerificationToken(user);
    user.verification_reminder_count =
      this.getVerificationReminderCount(user) + 1;
    await user.save();

    await this.sendVerificationEmail(user);
  }

  private async regenerateVerificationTokenAndSend(
    user: UserDocument,
  ): Promise<void> {
    user.email_verification_token = this.buildVerificationToken(user);
    await user.save();

    await this.sendVerificationEmail(user);
  }

  private buildVerificationToken(user: UserDocument): {
    token: string;
    created_at: Date;
    invite_type?: string;
    no_expiry?: boolean;
  } {
    const tokenMeta = user.email_verification_token as
      | { invite_type?: string }
      | undefined;
    const isAdminVendorInvite = tokenMeta?.invite_type === "ADMIN_VENDOR";

    const newToken = {
      token: this.verificationTokenUtil.generateToken(),
      created_at: new Date(),
    };

    if (isAdminVendorInvite) {
      return {
        ...newToken,
        invite_type: "ADMIN_VENDOR",
        no_expiry: true,
      };
    }

    return newToken;
  }

  async forgotPassword(forgotPasswordDto: ForgotPasswordDto): Promise<any> {
    const { email } = forgotPasswordDto;

    // Find user by email
    const user = await this.userModel
      .findOne({ email: email, role: RoleEnum.USER })
      .exec();

    // Check if user exists
    if (!user) {
      throw new NotFoundException(
        "No account found with this email address. Please check your email or create a new account.",
      );
    }

    // Check if user is deleted
    if (user.status === UserStatusEnum.DELETED) {
      throw new ForbiddenException(
        "Account has been deleted. Please contact support for assistance.",
      );
    }

    // Check if user is active
    if (user.status !== UserStatusEnum.ACTIVE) {
      throw new ForbiddenException(
        "This account is currently inactive. Please contact support for assistance.",
      );
    }

    // Generate password reset token
    const resetToken = this.verificationTokenUtil.generateToken();

    // Update user with reset token
    user.password_reset_token = {
      token: resetToken,
      created_at: new Date(),
    };
    await user.save();

    // Send password reset email
    await this.sendPasswordResetEmail(user);

    return {
      message:
        "Password reset link has been sent to your email address. Please check your inbox.",
    };
  }
  async forgotPasswordVendor(
    forgotPasswordDto: ForgotPasswordDto,
  ): Promise<any> {
    const { email } = forgotPasswordDto;

    // Find user by email
    const user = await this.userModel
      .findOne({ email: email, role: RoleEnum.VENDOR })
      .exec();

    // Check if user exists
    if (!user) {
      throw new NotFoundException(
        "No account found with this email address. Please check your email or create a new account.",
      );
    }

    // Check if user is deleted
    if (user.status === UserStatusEnum.DELETED) {
      throw new ForbiddenException(
        "Account has been deleted. Please contact support for assistance.",
      );
    }

    // Check if user is active
    if (user.status !== UserStatusEnum.ACTIVE) {
      throw new ForbiddenException(
        "This account is currently inactive. Please contact support for assistance.",
      );
    }

    // Generate password reset token
    const resetToken = this.verificationTokenUtil.generateToken();

    // Update user with reset token
    user.password_reset_token = {
      token: resetToken,
      created_at: new Date(),
    };
    await user.save();

    // Send password reset email
    await this.sendPasswordResetEmail(user);

    return {
      message:
        "Password reset link has been sent to your email address. Please check your inbox.",
    };
  }

  async resetPassword(resetPasswordDto: ResetPasswordDto): Promise<any> {
    const { token, password, confirm_password } = resetPasswordDto;

    // Check if passwords match
    if (password !== confirm_password) {
      throw new BadRequestException("Passwords do not match");
    }

    // Find user by reset token
    const user = await this.userModel
      .findOne({
        "password_reset_token.token": token,
      })
      .exec();

    if (!user) {
      throw new NotFoundException("Invalid or expired reset link");
    }

    // Check if token has expired
    if (
      this.verificationTokenUtil.isTokenExpired(
        user.password_reset_token.created_at,
      )
    ) {
      throw new BadRequestException(
        "This link has expired. Please request a new one.",
      );
    }

    // Hash new password
    const hashedPassword = await PasswordUtil.hashPassword(password);

    // Update user password and clear reset token
    user.password = hashedPassword;
    await user.save();

    return {
      message:
        "Password reset successfully. You can now login with your new password.",
    };
  }

  /**
   * Allow an admin-invited vendor to create their password using the
   * non-expiring email verification token.
   */
  async vendorSetPassword(
    dto: VendorSetPasswordDto,
  ): Promise<{ message: string }> {
    const { token, password, confirm_password } = dto;

    if (password !== confirm_password) {
      throw new BadRequestException("Passwords do not match");
    }

    // Find vendor user by email verification token
    const user = await this.userModel
      .findOne({
        "email_verification_token.token": token,
        role: RoleEnum.VENDOR,
      })
      .exec();

    if (!user) {
      throw new NotFoundException("Invalid or expired link");
    }

    const tokenMeta = user.email_verification_token as any;
    const isAdminVendorInvite =
      tokenMeta && tokenMeta.invite_type === "ADMIN_VENDOR";

    if (!isAdminVendorInvite) {
      throw new ForbiddenException(
        "This link is not valid for vendor password creation.",
      );
    }

    // Hash new password, mark email verified, and clear verification fields
    const hashedPassword = await PasswordUtil.hashPassword(password);
    user.password = hashedPassword;
    this.markEmailAsVerified(user);
    await user.save();

    return {
      message:
        "Password created successfully. You can now login with your vendor account.",
    };
  }

  private markEmailAsVerified(user: UserDocument): void {
    user.is_email_verified = true;
    user.email_verification_token = undefined;

    if (!user.$isDefault("verification_reminder_count")) {
      user.set("verification_reminder_count", undefined);
    }
  }

  private getVerificationReminderCount(user: UserDocument): number {
    if (user.$isDefault("verification_reminder_count")) {
      return 0;
    }

    const count = user.verification_reminder_count;
    return typeof count === "number" && !Number.isNaN(count) ? count : 0;
  }

  private async sendVerificationEmail(user: UserDocument): Promise<void> {
    // Use BACKEND_URL environment variable for generating verification links
    // This allows the template to work in any environment without hardcoded URLs
    const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";

    const tokenMeta = user.email_verification_token as any;
    const isAdminVendorInvite =
      tokenMeta && tokenMeta.invite_type === "ADMIN_VENDOR";

    // For admin-created vendors, send them directly to the backend password page.
    // For all other users, send to the standard email verification page.
    const basePath =
      user.role === RoleEnum.VENDOR && isAdminVendorInvite
        ? "/static/vendor-set-password-page.html"
        : "/static/email-verification-page.html";

    const verificationUrl = `${backendUrl}${basePath}?token=${user.email_verification_token.token}&role=${user.role}`;

    await this.emailService.sendVerificationEmail({
      email: user.email,
      firstName: user.first_name,
      lastName: user.last_name,
      verificationToken: user.email_verification_token.token,
      verificationUrl: verificationUrl,
      role: user.role,
      isAdminVendorInvite: isAdminVendorInvite,
    });
  }

  private async sendPasswordResetEmail(user: UserDocument): Promise<void> {
    // Use BACKEND_URL environment variable for generating reset links
    const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";
    const resetUrl = `${backendUrl}/static/reset-password-page.html?token=${user.password_reset_token.token}&role=${user.role}`;

    await this.emailService.sendPasswordResetEmail({
      email: user.email,
      resetToken: user.password_reset_token.token,
      resetUrl: resetUrl,
    });
  }

  async adminForgotPassword(
    adminForgotPasswordDto: AdminForgotPasswordDto,
  ): Promise<AdminForgotPasswordResponseDto> {
    try {
      const { email } = adminForgotPasswordDto;

      // Find admin or sub-admin by email
      const admin = await this.userModel.findOne({
        email: email.toLowerCase(),
        role: { $in: [RoleEnum.ADMIN, RoleEnum.SUB_ADMIN] },
      });

      // For security, don't reveal if the email exists or not
      if (!admin) {
        throw new NotFoundException(
          "No account found with this email address.",
        );
      }

      // Check if admin account is active
      if (admin.status !== UserStatusEnum.ACTIVE) {
        throw new ForbiddenException(
          "This account is currently inactive. Please contact support for assistance.",
        );
      }

      // Generate password reset token (30 minutes expiry)
      const resetToken = this.verificationTokenUtil.generateToken();

      // Update admin with reset token
      admin.password_reset_token = {
        token: resetToken,
        created_at: new Date(),
      };
      await admin.save();

      // Use BACKEND_URL environment variable for generating reset links
      const backendUrl = process.env.BACKEND_URL || "http://localhost:5000";

      // Send password reset email
      await this.emailService.sendPasswordResetEmail({
        email: admin.email,
        resetToken: admin.password_reset_token.token,
        resetUrl: `${backendUrl}/static/reset-password-page.html?token=${admin.password_reset_token.token}&role=${admin.role}`,
      });

      return {
        message:
          "Password reset link has been sent to your email address. Please check your inbox.",
      };
    } catch (error) {
      // Log the error for debugging
      console.error("Admin forgot password service error:", error);

      // Re-throw NestJS exceptions
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error;
      }

      // Handle database or email sending errors
      throw new InternalServerErrorException(
        "An error occurred while processing your request. Please try again later.",
      );
    }
  }

  async adminRefreshToken(refreshTokenDto: AdminRefreshTokenDto): Promise<any> {
    try {
      const { refresh_token } = refreshTokenDto;

      // Verify refresh token
      const payload = this.tokenUtil.verifyRefreshToken(refresh_token);

      // Find admin or sub-admin user
      const admin = await this.userModel.findOne({
        _id: payload._id,
        role: { $in: [RoleEnum.ADMIN, RoleEnum.SUB_ADMIN] },
      });

      if (!admin || admin.status !== UserStatusEnum.ACTIVE) {
        throw new UnauthorizedException("Invalid refresh token");
      }

      // Generate new token pair
      const tokenPayload = {
        _id: admin._id.toString(),
        email: admin.email,
        role: admin.role,
        role_id: admin.role_id.toString(),
      };

      const tokenPair = await this.tokenUtil.generateTokenPair(tokenPayload);

      return {
        message: "Tokens refreshed successfully",
        ...tokenPair,
      };
    } catch (error) {
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  async adminLogout(logoutDto: AdminLogoutDto): Promise<any> {
    // Simply return success - token management handled by frontend
    return {
      message: "Logged out successfully",
    };
  }

  async adminResetPassword(
    adminResetPasswordDto: AdminResetPasswordDto,
  ): Promise<any> {
    try {
      const { token, new_password, confirm_password } = adminResetPasswordDto;

      // Check if passwords match
      if (new_password !== confirm_password) {
        throw new BadRequestException("Passwords do not match");
      }

      // Find admin or sub-admin by reset token
      const admin = await this.userModel.findOne({
        "password_reset_token.token": token,
        role: { $in: [RoleEnum.ADMIN, RoleEnum.SUB_ADMIN] },
      });

      if (!admin) {
        throw new NotFoundException("Invalid or expired reset link");
      }

      // Check if token has expired (30 minutes)
      if (
        this.verificationTokenUtil.isTokenExpired(
          admin.password_reset_token.created_at,
        )
      ) {
        throw new BadRequestException(
          "This link has expired. Please request a new one.",
        );
      }

      // Hash new password
      const hashedPassword = await PasswordUtil.hashPassword(new_password);

      try {
        // Update admin password but keep the reset token until it expires
        admin.password = hashedPassword;
        await admin.save();

        return {
          message:
            "Password reset successfully. You can now login with your new password.",
        };
      } catch (saveError) {
        // Log the specific database error
        console.error("Error saving new password:", saveError);
        throw new InternalServerErrorException(
          "Failed to update password. Please try again later.",
        );
      }
    } catch (error) {
      // Log the error for debugging
      console.error("Admin reset password service error:", error);

      // Re-throw specific NestJS exceptions
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof InternalServerErrorException
      ) {
        throw error;
      }

      // Handle unexpected errors
      throw new InternalServerErrorException(
        "An error occurred while resetting the password. Please try again later.",
      );
    }
  }

  async adminLogin(
    adminLoginDto: AdminLoginDto,
    ip_address?: string,
    user_agent?: string,
  ) {
    const { email, password } = adminLoginDto;

    // Find admin or sub-admin user
    const admin = await this.userModel.findOne({
      email: email.toLowerCase(),
      role: { $in: [RoleEnum.ADMIN, RoleEnum.SUB_ADMIN] },
    });

    if (!admin) {
      throw new UnauthorizedException("Invalid credentials");
    }

    // Check if admin is deleted
    if (admin.status === UserStatusEnum.DELETED) {
      throw new UnauthorizedException("Account closed. Contact support.");
    }

    // Check if admin is suspended
    if (admin.status === UserStatusEnum.SUSPENDED) {
      throw new ForbiddenException(
        "Your account is suspended. Please contact support.",
      );
    }

    // Check if account is active
    if (admin.status !== UserStatusEnum.ACTIVE) {
      throw new UnauthorizedException("Account is inactive");
    }

    // Check email verification for sub-admin users
    if (admin.role === RoleEnum.SUB_ADMIN && !admin.is_email_verified) {
      // Generate new verification token for sub-admin
      const verificationToken = this.verificationTokenUtil.generateToken();

      // Update user with new token
      admin.email_verification_token = {
        token: verificationToken,
        created_at: new Date(),
      };
      await admin.save();

      // Send verification email to sub-admin
      await this.sendVerificationEmail(admin);

      throw new ForbiddenException(
        "Please verify your email address before logging in. A new verification email has been sent to your inbox.",
      );
    }

    // Verify password
    const isPasswordValid = await PasswordUtil.comparePassword(
      password,
      admin.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    // Update audit trail on successful login
    await this.userModel.updateOne(
      { _id: admin._id },
      {
        $set: {
          last_login_at: new Date(),
          ip_address,
          user_agent,
        },
      },
    );

    // Generate tokens
    const payload = {
      _id: admin._id.toString(),
      email: admin.email,
      role: admin.role,
      role_id: admin.role_id.toString(),
    };

    const tokenPair = await this.tokenUtil.generateTokenPair(payload);

    // Auto-register FCM device token for ADMIN users (if provided)
    if (admin.role === RoleEnum.ADMIN && adminLoginDto.device_token) {
      try {
        await this.notificationService.registerDeviceToken(
          admin._id.toString(),
          adminLoginDto.device_token,
          adminLoginDto.device_type,
          adminLoginDto.device_name,
        );
        console.log(
          `✅ Auto-registered FCM token for ADMIN user: ${admin.email}`,
        );
      } catch (deviceTokenError) {
        // Don't fail login if device token registration fails
        console.error(
          `❌ Failed to auto-register device token on login: ${deviceTokenError.message}`,
        );
      }
    }

    return {
      message: "Login successfully",
      ...tokenPair,
      user: {
        id: admin._id.toString(),
        email: admin.email,
        first_name: admin.first_name,
        last_name: admin.last_name,
        role: admin.role,
        role_id: admin.role_id.toString(),
        status: admin.status,
        is_email_verified: admin.is_email_verified,
        created_at: admin.created_at,
        updated_at: admin.updated_at,
      },
    };
  }

  /**
   * Update admin profile information
   */
  async updateAdminProfile(
    adminId: string,
    updateProfileDto: UpdateProfileDto,
  ): Promise<any> {
    const {
      first_name,
      last_name,
      phone_number,
      country_code,
      address,
      zip_code,
      profile_pic,
    } = updateProfileDto;

    // Find the admin user
    const admin = await this.userModel
      .findOne({ _id: new Types.ObjectId(adminId), role: RoleEnum.ADMIN })
      .exec();
    if (!admin) {
      throw new NotFoundException("Admin not found");
    }

    // Check if admin is active
    if (admin.status !== UserStatusEnum.ACTIVE) {
      throw new ForbiddenException("Admin account is inactive");
    }

    // Update only the provided fields
    const updateData: any = {};
    if (first_name !== undefined) updateData.first_name = first_name;
    if (last_name !== undefined) updateData.last_name = last_name;
    if (phone_number !== undefined) updateData.phone_number = phone_number;
    if (country_code !== undefined) updateData.country_code = country_code;
    if (address !== undefined) updateData.address = address;
    if (zip_code !== undefined) updateData.zip_code = zip_code;
    if (profile_pic !== undefined) updateData.profile_pic = profile_pic;

    // Update the admin
    const updatedAdmin = await this.userModel
      .findByIdAndUpdate(new Types.ObjectId(adminId), updateData, {
        new: true,
      })
      .select("-password")
      .exec();

    if (!updatedAdmin) {
      throw new InternalServerErrorException("Failed to update admin profile");
    }

    return {
      message: "Admin profile updated successfully",
      admin: {
        id: updatedAdmin._id.toString(),
        email: updatedAdmin.email,
        first_name: updatedAdmin.first_name,
        last_name: updatedAdmin.last_name,
        phone_number: updatedAdmin.phone_number,
        country_code: updatedAdmin.country_code,
        address: updatedAdmin.address,
        zip_code: updatedAdmin.zip_code,
        profile_pic: updatedAdmin.profile_pic,
        role: updatedAdmin.role,
        status: updatedAdmin.status,
        is_email_verified: updatedAdmin.is_email_verified,
        updated_at: updatedAdmin.updated_at,
      },
    };
  }

  /**
   * Change user password
   */
  async changePassword(
    userId: string,
    changePasswordDto: ChangePasswordDto,
  ): Promise<{ message: string; success: boolean }> {
    const { current_password, new_password, confirm_new_password } =
      changePasswordDto;

    // Validate that new password and confirm password match
    if (new_password !== confirm_new_password) {
      throw new BadRequestException(
        "New password and confirm password do not match",
      );
    }

    // Validate new password strength
    const passwordValidation =
      PasswordUtil.validatePasswordStrength(new_password);
    if (!passwordValidation.isValid) {
      throw new BadRequestException(
        `New password validation failed: ${passwordValidation.errors.join(", ")}`,
      );
    }

    // Find the user
    const user = await this.userModel
      .findById(new Types.ObjectId(userId))
      .exec();
    if (!user) {
      throw new NotFoundException("User not found");
    }

    // Check if user is active
    if (user.status !== UserStatusEnum.ACTIVE) {
      throw new ForbiddenException("User account is inactive");
    }

    // Validate current password format
    const currentPasswordValidation =
      PasswordUtil.validateCurrentPassword(current_password);
    if (!currentPasswordValidation.isValid) {
      throw new BadRequestException(
        `Current password validation failed: ${currentPasswordValidation.errors.join(", ")}`,
      );
    }

    // Verify current password
    const isCurrentPasswordValid = await PasswordUtil.comparePassword(
      current_password,
      user.password,
    );
    if (!isCurrentPasswordValid) {
      throw new BadRequestException(
        "Current password is incorrect. Please enter your current password correctly.",
      );
    }

    // Check if new password is different from current password
    const isSamePassword = await PasswordUtil.comparePassword(
      new_password,
      user.password,
    );
    if (isSamePassword) {
      throw new BadRequestException(
        "New password must be different from your current password. Please choose a different password.",
      );
    }

    // Hash the new password
    const hashedNewPassword = await PasswordUtil.hashPassword(new_password);

    // Update the user's password
    await this.userModel.updateOne(
      { _id: new Types.ObjectId(userId) },
      {
        $set: {
          password: hashedNewPassword,
          updated_at: new Date(),
        },
      },
    );

    return {
      message: "Password changed successfully",
      success: true,
    };
  }

  /**
   * Send admin notification for customer registration
   * @param customer Customer user object
   * @param ipAddress Customer IP address
   */
  private async sendAdminNotificationForCustomerRegistration(
    customer: UserDocument,
    ipAddress: string,
  ): Promise<void> {
    try {
      // Get all admin users
      const adminUsers = await this.userModel
        .find({ role: RoleEnum.ADMIN })
        .exec();

      if (adminUsers.length === 0) {
        console.log(
          "No admin users found for customer registration notification",
        );
        return;
      }

      // Send notification to each admin
      for (const admin of adminUsers) {
        try {
          // Get admin notification preferences
          const preferences =
            await this.adminNotificationPreferencesService.getAdminNotificationPreferencesForEmail(
              admin._id.toString(),
            );

          // Prepare notification data
          const notificationData = {
            adminEmail: admin.email,
            adminName: `${admin.first_name} ${admin.last_name}`,
            notificationType: "customer_registration" as const,
            customerName: `${customer.first_name} ${customer.last_name}`,
            customerEmail: customer.email,
            registrationDate: new Date().toLocaleString(),
            ipAddress: ipAddress,
            status: "Active",
          };

          // Send notification email
          await this.emailService.sendAdminNotificationEmail(
            notificationData,
            preferences,
          );
        } catch (error) {
          console.error(
            `Failed to send customer registration notification to admin ${admin.email}:`,
            error,
          );
        }
      }
    } catch (error) {
      console.error(
        "Failed to send admin notification for customer registration:",
        error,
      );
    }
  }

  /**
   * Send admin notification for vendor registration
   * @param vendor Vendor user object
   * @param businessProfile Vendor business profile
   * @param ipAddress Vendor IP address
   */
  private async sendAdminNotificationForVendorRegistration(
    vendor: UserDocument,
    businessProfile: any,
    ipAddress: string,
  ): Promise<void> {
    try {
      // Get all admin users
      const adminUsers = await this.userModel
        .find({ role: RoleEnum.ADMIN })
        .exec();

      if (adminUsers.length === 0) {
        console.log(
          "No admin users found for vendor registration notification",
        );
        return;
      }

      // Send notification to each admin
      for (const admin of adminUsers) {
        try {
          // Get admin notification preferences
          const preferences =
            await this.adminNotificationPreferencesService.getAdminNotificationPreferencesForEmail(
              admin._id.toString(),
            );

          // Prepare notification data
          const notificationData = {
            adminEmail: admin.email,
            adminName: `${admin.first_name} ${admin.last_name}`,
            notificationType: "vendor_registration" as const,
            vendorName: `${vendor.first_name} ${vendor.last_name}`,
            vendorEmail: vendor.email,
            businessName:
              businessProfile?.business_profile?.business_name || "N/A",
            businessLicenseNumber:
              businessProfile?.business_profile?.business_license_number ||
              "N/A",
            serviceCategories:
              businessProfile?.business_profile?.service_categories?.join(
                ", ",
              ) || "N/A",
            referredBy: businessProfile?.business_profile?.referred_by || "N/A",
            registrationDate: new Date().toLocaleString(),
            ipAddress: ipAddress,
            status: "Pending Review",
          };

          // Send notification email
          await this.emailService.sendAdminNotificationEmail(
            notificationData,
            preferences,
          );
        } catch (error) {
          console.error(
            `Failed to send vendor registration notification to admin ${admin.email}:`,
            error,
          );
        }
      }
    } catch (error) {
      console.error(
        "Failed to send admin notification for vendor registration:",
        error,
      );
    }
  }

  /**
   * Handle OAuth login/registration
   * Creates new user if doesn't exist, or logs in existing user
   */
  async handleOAuthLogin(oauthUser: any): Promise<any> {
    const { email, first_name, last_name, profile_pic, provider } = oauthUser;

    // Check if user exists
    let user = await this.userModel.findOne({ email: email }).exec();

    // If user exists and is deleted, remove and continue with new registration
    if (user && user.status === UserStatusEnum.DELETED) {
      await this.userModel.findByIdAndDelete(user._id).exec();
      console.log(`Removed deleted user with email: ${email}`);
      user = null;
    }

    // If user doesn't exist, create a new one
    if (!user) {
      const newUser = new this.userModel({
        email: email,
        first_name: first_name,
        last_name: last_name || "",
        profile_pic: profile_pic,
        role: RoleEnum.USER,
        role_id: new Types.ObjectId(ROLE_IDS.USER),
        status: UserStatusEnum.ACTIVE,
        is_email_verified: true, // OAuth emails are pre-verified
        oauth_provider: provider,
        quote_uploads_count: 0,
      });

      user = await newUser.save();

      // Create free subscription for new OAuth user
      try {
        await this.subscriptionService.createFreeSubscription(
          user._id.toString(),
          "customer",
        );
      } catch (error) {
        console.error(
          "Failed to create free subscription for OAuth user:",
          error,
        );
      }

      // Send admin notification for new customer registration
      try {
        await this.sendAdminNotificationForCustomerRegistration(user, "OAuth");
      } catch (error) {
        console.error(
          "Failed to send admin notification for OAuth registration:",
          error,
        );
      }

      // Send notification to notification system
      try {
        await this.notificationService.notifyNewCustomerRegistration(
          user._id.toString(),
          `${user.first_name} ${user.last_name}`,
          user.email,
          "OAuth",
        );
      } catch (error) {
        console.error(
          "Failed to send customer registration notification:",
          error,
        );
      }
    } else {
      // Social login is customer-only (same as email/password customer login)
      if (user.role !== RoleEnum.USER) {
        if (user.role === RoleEnum.VENDOR) {
          throw new ForbiddenException(
            "This account is already registered as a vendor. Please log in through the vendor portal.",
          );
        }
        throw new ForbiddenException(
          "This email is not registered as a customer account.",
        );
      }

      // User exists - check if suspended
      if (user.status === UserStatusEnum.SUSPENDED) {
        throw new ForbiddenException(
          "Your account is suspended. Please contact support.",
        );
      }

      // Check if user is active
      if (user.status !== UserStatusEnum.ACTIVE) {
        throw new UnauthorizedException("User account is inactive");
      }

      // Update last login and OAuth info
      user.last_login_at = new Date();
      if (!user.oauth_provider) {
        user.oauth_provider = provider;
      }
      if (!user.is_email_verified) {
        this.markEmailAsVerified(user);
      }
      await user.save();
    }

    // Generate a temporary JWT token for the frontend callback
    const tempToken = this.jwtService.sign(
      {
        _id: user._id.toString(),
        email: user.email,
        role: user.role,
        role_id: user.role_id.toString(),
        temp: true,
      },
      {
        expiresIn: "5m", // Short-lived token for callback
      },
    );

    return {
      tempToken,
      user,
    };
  }

  /**
   * Exchange temporary OAuth token for full session tokens
   */
  async exchangeOAuthToken(tempToken: string): Promise<any> {
    try {
      // Verify the temporary token
      const decoded = this.jwtService.verify(tempToken);

      if (!decoded.temp) {
        throw new UnauthorizedException("Invalid token type");
      }

      // Get user details
      const user = await this.userModel.findById(decoded._id).exec();
      if (!user) {
        throw new NotFoundException("User not found");
      }

      // Check user status
      if (user.status === UserStatusEnum.DELETED) {
        throw new UnauthorizedException("Account closed. Contact support.");
      }

      if (user.status === UserStatusEnum.SUSPENDED) {
        throw new ForbiddenException(
          "Your account is suspended. Please contact support.",
        );
      }

      if (user.status !== UserStatusEnum.ACTIVE) {
        throw new UnauthorizedException("User account is inactive");
      }

      if (user.role !== RoleEnum.USER) {
        if (user.role === RoleEnum.VENDOR) {
          throw new ForbiddenException(
            "This account is already registered as a vendor. Please log in through the vendor portal.",
          );
        }
        throw new ForbiddenException(
          "This email is not registered as a customer account.",
        );
      }

      // Generate full session tokens
      const payload = {
        _id: user._id.toString(),
        email: user.email,
        role: user.role,
        role_id: user.role_id.toString(),
      };
      const tokenPair = await this.tokenUtil.generateTokenPair(payload);

      // Get subscription details
      const subscription = await this.subscriptionModel
        .findOne({ user_id: user._id })
        .exec();

      let subscriptionDetails = null;
      if (subscription) {
        const planType = user.role === RoleEnum.USER ? "customer" : "vendor";
        const plan = await this.planModel
          .findOne({ price_id: subscription.price_id, type: planType })
          .exec();

        subscriptionDetails = {
          subscription: {
            id: subscription._id.toString(),
            sub_id: subscription.sub_id,
            status: subscription.status,
            type: subscription.type,
            price: subscription.price,
            currency: subscription.currency,
          },
          plan: plan
            ? {
                name: plan.name,
                quote_uploads_count: plan.quote_uploads_count,
                status: plan.status,
              }
            : null,
        };
      }

      // Calculate expiry in seconds
      const accessTokenExpiry = process.env.JWT_ACCESS_EXPIRY || "15m";
      let expiresInSeconds = 900; // Default 15 minutes
      if (accessTokenExpiry.endsWith("m")) {
        expiresInSeconds = parseInt(accessTokenExpiry.slice(0, -1)) * 60;
      } else if (accessTokenExpiry.endsWith("h")) {
        expiresInSeconds = parseInt(accessTokenExpiry.slice(0, -1)) * 3600;
      } else if (accessTokenExpiry.endsWith("d")) {
        expiresInSeconds = parseInt(accessTokenExpiry.slice(0, -1)) * 86400;
      }

      return {
        message: "OAuth authentication successful",
        access_token: tokenPair.access_token,
        refresh_token: tokenPair.refresh_token,
        access_token_expires_in: expiresInSeconds,
        user: {
          _id: user._id.toString(),
          email: user.email,
          first_name: user.first_name,
          last_name: user.last_name,
          role: user.role,
          is_email_verified: user.is_email_verified,
          quote_uploads_count: user.quote_uploads_count,
          subscription_details: subscriptionDetails,
        },
      };
    } catch (error) {
      if (error.name === "JsonWebTokenError") {
        throw new UnauthorizedException("Invalid token");
      }
      if (error.name === "TokenExpiredError") {
        throw new UnauthorizedException("Token expired");
      }
      throw error;
    }
  }
}
