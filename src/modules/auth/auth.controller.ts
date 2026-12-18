import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  Get,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  UnauthorizedException,
  Req,
  Res,
} from "@nestjs/common";
import { Request, Response } from "express";
import { AuthGuard } from "@nestjs/passport";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { AuthService } from "./auth.service";
import { AdminNotificationPreferencesService } from "./admin-notification-preferences.service";
import { CustomerSignupDto } from "./dto/customer-signup.dto";
import { VendorSignupDto } from "./dto/vendor-signup.dto";
import { UserLoginDto } from "./dto/user-login.dto";
import { VendorLoginDto } from "./dto/vendor-login.dto";
import { AdminLoginDto } from "./dto/admin-login.dto";
import {
  AdminForgotPasswordDto,
  AdminForgotPasswordResponseDto,
} from "./dto/admin-forgot-password.dto";
import {
  AdminResetPasswordDto,
  AdminResetPasswordResponseDto,
} from "./dto/admin-reset-password.dto";
import {
  AdminRefreshTokenDto,
  AdminLogoutDto,
  AdminSessionResponseDto,
} from "./dto/admin-session.dto";
import { ProfileResponseDto } from "./dto/profile-response.dto";
import {
  UpdateProfileDto,
  UpdateProfileResponseDto,
  UpdateAdminProfileResponseDto,
} from "./dto/update-profile.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";
import {
  AuthResponseDto,
  VendorAuthResponseDto,
  RefreshTokenResponseDto,
} from "./dto/auth-response.dto";
import {
  CustomerRegistrationResponseDto,
  VendorRegistrationResponseDto,
} from "./dto/registration-response.dto";
import { VendorLoginErrorResponseDto } from "./dto/vendor-login-error.dto";
import {
  VerifyEmailDto,
  ResendVerificationDto,
  EmailVerificationResponseDto,
} from "./dto/email-verification.dto";
import {
  ForgotPasswordDto,
  ForgotPasswordResponseDto,
} from "./dto/forgot-password.dto";
import {
  ResetPasswordDto,
  ResetPasswordResponseDto,
  VendorSetPasswordDto,
} from "./dto/reset-password.dto";
import {
  ChangePasswordDto,
  ChangePasswordResponseDto,
} from "./dto/change-password.dto";
import {
  UpdateAdminNotificationPreferencesDto,
  AdminNotificationPreferencesResponseDto,
} from "./dto/admin-notification-preferences.dto";
import {
  OAuthTokenExchangeDto,
  OAuthTokenExchangeResponseDto,
} from "./dto/oauth-token-exchange.dto";
import {
  getOAuthFrontendBaseUrl,
  redirectOAuthFailure,
} from "./utils/oauth-frontend-redirect.util";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { User } from "../../common/decorators/user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { JWTUserPayload } from "../../common/types/jwt.types";
import { AdminCreateVendorDto } from "./dto/admin-create-vendor.dto";
import { AdminCheckEmailDto } from "./dto/admin-check-email.dto";

@ApiTags("Authentication")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly adminNotificationPreferencesService: AdminNotificationPreferencesService
  ) {}

  @Post("register")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Register a new customer account",
    description:
      "Creates a new user account with USER role. A verification email will be sent to the user's email address. User must verify email before logging in.",
  })
  @ApiResponse({
    status: 201,
    description: "User registered successfully",
    type: CustomerRegistrationResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors or password mismatch",
  })
  @ApiResponse({
    status: 409,
    description: "Email already registered",
  })
  async register(
    @Body() signupDto: CustomerSignupDto
  ): Promise<CustomerRegistrationResponseDto> {
    return this.authService.registerCustomer(signupDto);
  }

  @Post("register/vendor")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Register a new vendor account",
    description:
      "Creates a new user account with VENDOR role and vendor profile. Service area zip codes are collected via base_zip_code or service_zip_codes on the business profile (not a separate personal zip_code field). A verification email will be sent to the user's email address. User must verify email before logging in.",
  })
  @ApiResponse({
    status: 201,
    description: "Vendor registered successfully",
    type: VendorRegistrationResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors or password mismatch",
  })
  @ApiResponse({
    status: 409,
    description: "Email already registered",
  })
  async registerVendor(
    @Body() signupDto: VendorSignupDto
  ): Promise<VendorRegistrationResponseDto> {
    return this.authService.registerVendor(signupDto);
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Login with email and password",
    description:
      "Authenticates a user with email and password. Returns user profile and authentication tokens. If email is not verified, automatically sends a new verification email.",
  })
  @ApiResponse({
    status: 200,
    description: "Login successful",
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: "Email verification required - verification email sent",
  })
  @ApiResponse({
    status: 401,
    description: "Invalid credentials or inactive account",
  })
  async login(@Body() loginDto: UserLoginDto): Promise<AuthResponseDto> {
    return this.authService.loginUser(loginDto);
  }

  @Post("login/vendor")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Vendor login with email and password",
    description:
      "Authenticates a vendor with email and password. Returns user profile, vendor profile, and authentication tokens. Only vendors with VERIFIED business profile status can login. PENDING, REJECTED, and SUSPENDED statuses will result in 403 Forbidden with structured error responses. If email is not verified, automatically sends a new verification email.",
  })
  @ApiResponse({
    status: 200,
    description: "Vendor login successful - only for VERIFIED vendors",
    type: VendorAuthResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      "Email verification required, business profile pending/rejected, or account suspended - includes structured error with message, rejection_note, status, and support_email",
    type: VendorLoginErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Invalid credentials or inactive account",
  })
  async loginVendor(
    @Body() loginDto: VendorLoginDto
  ): Promise<VendorAuthResponseDto> {
    return this.authService.loginVendor(loginDto);
  }

  @Post("admin/login")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Admin and Sub-Admin login with email and password",
    description:
      "Authenticates an admin or sub-admin user with email and password. Returns user profile and authentication tokens. This endpoint supports both ADMIN and SUB_ADMIN roles since they share the same dashboard.",
  })
  @ApiResponse({
    status: 200,
    description: "Admin or Sub-Admin login successful",
    type: AuthResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Invalid credentials",
  })
  @ApiResponse({
    status: 403,
    description: "Account is locked or suspended",
  })
  async adminLogin(
    @Body() loginDto: AdminLoginDto,
    @Req() req: Request
  ): Promise<AuthResponseDto> {
    const ip_address = req.ip;
    const user_agent = req.headers["user-agent"];
    return this.authService.adminLogin(loginDto, ip_address, user_agent);
  }

  @Post("admin/register/vendor")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: "Create a vendor from admin without password",
    description:
      "Admin creates a vendor user and business profile without setting a password. Service area zip codes are collected via base_zip_code or service_zip_codes on the business profile (not a separate personal zip_code field). The system sends a non-expiring verification link to the vendor email, and after verification the vendor can create their own password.",
  })
  @ApiResponse({
    status: 201,
    description: "Vendor invited successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  @ApiResponse({
    status: 409,
    description: "Email or business license already registered",
  })
  async adminCreateVendor(
    @User() user: JWTUserPayload,
    @Body() dto: AdminCreateVendorDto
  ): Promise<any> {
    return this.authService.adminCreateVendor(user._id, dto);
  }

  @Post("admin/check-email")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Check if email address already exists",
    description:
      "Returns true if the email is already registered, false otherwise. Only accessible by admin and sub-admin.",
  })
  @ApiResponse({
    status: 200,
    description: "Returns true if email exists, false otherwise",
    schema: { type: "boolean", example: true },
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions",
  })
  async checkAdminEmailExists(
    @Body() dto: AdminCheckEmailDto
  ): Promise<boolean> {
    return this.authService.checkAdminEmailExists(dto.email);
  }

  @Post("admin/forgot-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Request password reset for admin or sub-admin account",
    description:
      "Sends a password reset email to the admin's or sub-admin's email address with a secure reset link. This endpoint supports both ADMIN and SUB_ADMIN roles since they share the same dashboard.",
  })
  @ApiResponse({
    status: 200,
    description: "Password reset email sent successfully",
    type: AdminForgotPasswordResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: "Account is inactive",
  })
  @ApiResponse({
    status: 404,
    description: "No account found with this email address",
  })
  @ApiResponse({
    status: 500,
    description: "Internal server error",
  })
  async adminForgotPassword(
    @Body() forgotPasswordDto: AdminForgotPasswordDto
  ): Promise<AdminForgotPasswordResponseDto> {
    try {
      return await this.authService.adminForgotPassword(forgotPasswordDto);
    } catch (error) {
      // Log the error for internal tracking
      console.error("Admin forgot password error:", error);

      // Handle specific error types
      if (
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error; // Re-throw NestJS exceptions
      }

      // For unknown errors, return a generic message
      throw new InternalServerErrorException(
        "An error occurred while processing your request. Please try again later."
      );
    }
  }

  @Post("admin/reset-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Reset admin or sub-admin password using token",
    description:
      "Resets the admin's or sub-admin's password using the token received via email. The token must be valid and not expired. This endpoint supports both ADMIN and SUB_ADMIN roles since they share the same dashboard.",
  })
  @ApiResponse({
    status: 200,
    description: "Password reset successfully",
    type: AdminResetPasswordResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - token expired, passwords don't match, or validation errors",
  })
  @ApiResponse({
    status: 404,
    description: "Invalid reset token",
  })
  async adminResetPassword(
    @Body() resetPasswordDto: AdminResetPasswordDto
  ): Promise<AdminResetPasswordResponseDto> {
    try {
      return await this.authService.adminResetPassword(resetPasswordDto);
    } catch (error) {
      // Log the error for internal tracking
      console.error("Admin reset password error:", error);

      // Handle specific error types
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ForbiddenException
      ) {
        throw error; // Re-throw NestJS exceptions
      }

      // For unknown errors, return a generic message
      throw new InternalServerErrorException(
        "An error occurred while resetting the password. Please try again later."
      );
    }
  }

  @Post("admin/refresh-token")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Refresh admin or sub-admin access token",
    description:
      "Generates new access and refresh tokens using a valid refresh token. This endpoint supports both ADMIN and SUB_ADMIN roles since they share the same dashboard.",
  })
  @ApiResponse({
    status: 200,
    description: "Tokens refreshed successfully",
    type: AdminSessionResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Invalid or expired refresh token",
  })
  async adminRefreshToken(
    @Body() refreshTokenDto: AdminRefreshTokenDto
  ): Promise<AdminSessionResponseDto> {
    try {
      return await this.authService.adminRefreshToken(refreshTokenDto);
    } catch (error) {
      console.error("Admin refresh token error:", error);
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  @Post("admin/logout")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Admin logout",
    description: "Invalidates the refresh token and ends the admin session",
  })
  @ApiResponse({
    status: 200,
    description: "Logged out successfully",
  })
  async adminLogout(
    @Body() logoutDto: AdminLogoutDto
  ): Promise<{ message: string }> {
    return this.authService.adminLogout(logoutDto);
  }

  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Refresh access token using refresh token",
    description:
      "Exchanges a valid refresh token for new access and refresh tokens.",
  })
  @ApiResponse({
    status: 200,
    description: "Tokens refreshed successfully",
    type: RefreshTokenResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Invalid refresh token",
  })
  async refresh(
    @Body() refreshTokenDto: RefreshTokenDto
  ): Promise<RefreshTokenResponseDto> {
    return this.authService.refreshTokens(refreshTokenDto.refresh_token);
  }

  @Post("verify-email")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Verify user email address",
    description:
      "Verifies a user's email address using the verification token sent via email. Marks the user account as verified.",
  })
  @ApiResponse({
    status: 200,
    description: "Email verified successfully",
    type: EmailVerificationResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - token expired or already verified",
  })
  @ApiResponse({
    status: 404,
    description: "Invalid verification token",
  })
  async verifyEmail(
    @Body() verifyEmailDto: VerifyEmailDto
  ): Promise<EmailVerificationResponseDto> {
    return this.authService.verifyEmail(verifyEmailDto);
  }

  @Post("resend-verification")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Resend email verification",
    description:
      "Resends a verification email to the user's email address. Useful when the original token has expired or the user didn't receive the email.",
  })
  @ApiResponse({
    status: 200,
    description: "Verification email sent successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - email already verified",
  })
  @ApiResponse({
    status: 404,
    description: "User not found with this email",
  })
  async resendVerification(
    @Body() resendDto: ResendVerificationDto
  ): Promise<{ message: string }> {
    return this.authService.resendVerificationEmail(resendDto);
  }

  @Post("forgot-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Request password reset",
    description:
      "Sends a password reset email to the user's email address. The email contains a secure link to reset the password.",
  })
  @ApiResponse({
    status: 200,
    description: "Password reset email sent successfully",
    type: ForgotPasswordResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "User not found with this email address",
  })
  @ApiResponse({
    status: 403,
    description: "User account is inactive",
  })
  async forgotPassword(
    @Body() forgotPasswordDto: ForgotPasswordDto
  ): Promise<ForgotPasswordResponseDto> {
    return this.authService.forgotPassword(forgotPasswordDto);
  }
  @Post("vendor/forgot-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Request password reset",
    description:
      "Sends a password reset email to the user's email address. The email contains a secure link to reset the password.",
  })
  @ApiResponse({
    status: 200,
    description: "Password reset email sent successfully",
    type: ForgotPasswordResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: "User not found with this email address",
  })
  @ApiResponse({
    status: 403,
    description: "User account is inactive",
  })
  async forgotPasswordVendor(
    @Body() forgotPasswordDto: ForgotPasswordDto
  ): Promise<ForgotPasswordResponseDto> {
    return this.authService.forgotPasswordVendor(forgotPasswordDto);
  }

  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Reset password using token",
    description:
      "Resets the user's password using the token received via email. The token must be valid and not expired.",
  })
  @ApiResponse({
    status: 200,
    description: "Password reset successfully",
    type: ResetPasswordResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - token expired, passwords don't match, or validation errors",
  })
  @ApiResponse({
    status: 404,
    description: "Invalid reset token",
  })
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto
  ): Promise<ResetPasswordResponseDto> {
    return this.authService.resetPassword(resetPasswordDto);
  }

  @Post("vendor/set-password")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Vendor creates password after admin invitation",
    description:
      "Allows an admin-invited vendor to create a new password using the non-expiring verification token sent via email.",
  })
  @ApiResponse({
    status: 200,
    description: "Password created successfully",
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - passwords don't match or validation errors",
  })
  @ApiResponse({
    status: 403,
    description:
      "Forbidden - email not verified yet or token not valid for vendor password creation",
  })
  @ApiResponse({
    status: 404,
    description: "Invalid or expired link",
  })
  async vendorSetPassword(
    @Body() dto: VendorSetPasswordDto
  ): Promise<{ message: string }> {
    return this.authService.vendorSetPassword(dto);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get current user profile information",
    description:
      "Retrieves the profile information of the currently authenticated user. For vendors, also returns vendor profile data.",
  })
  @ApiResponse({
    status: 200,
    description: "User profile retrieved successfully",
    type: ProfileResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 404,
    description: "User not found",
  })
  async getCurrentUser(
    @User() user: JWTUserPayload
  ): Promise<ProfileResponseDto> {
    const userProfile = await this.authService.getCurrentUser(
      user._id,
      user.role
    );
    if (!userProfile) {
      throw new NotFoundException("User not found");
    }
    return userProfile;
  }

  @Post("profile/update")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Update user profile information",
    description:
      "Updates the profile information of the currently authenticated user. Only provided fields will be updated.",
  })
  @ApiResponse({
    status: 200,
    description: "Profile updated successfully",
    type: UpdateProfileResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 404,
    description: "User not found",
  })
  async updateProfile(
    @User() user: JWTUserPayload,
    @Body() updateProfileDto: UpdateProfileDto
  ): Promise<UpdateProfileResponseDto> {
    return this.authService.updateProfile(user._id, updateProfileDto);
  }

  @Post("change-password")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Change user password",
    description:
      "Allows authenticated users to change their password by providing current password and new password. The new password must meet security requirements.",
  })
  @ApiResponse({
    status: 200,
    description: "Password changed successfully",
    type: ChangePasswordResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      "Bad request - validation errors, passwords don't match, or new password same as current",
  })
  @ApiResponse({
    status: 401,
    description:
      "Unauthorized - invalid or missing JWT token, or incorrect current password",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - user account is inactive",
  })
  @ApiResponse({
    status: 404,
    description: "User not found",
  })
  async changePassword(
    @User() user: JWTUserPayload,
    @Body() changePasswordDto: ChangePasswordDto
  ): Promise<ChangePasswordResponseDto> {
    return this.authService.changePassword(user._id, changePasswordDto);
  }

  @Post("admin/profile/update")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Update admin profile information",
    description:
      "Updates the profile information of the currently authenticated admin user. Only provided fields will be updated. Only admin users can access this endpoint.",
  })
  @ApiResponse({
    status: 200,
    description: "Admin profile updated successfully",
    type: UpdateAdminProfileResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description:
      "Forbidden - Admin account is inactive or insufficient permissions",
  })
  @ApiResponse({
    status: 404,
    description: "Admin not found",
  })
  async updateAdminProfile(
    @User() user: JWTUserPayload,
    @Body() updateProfileDto: UpdateProfileDto
  ): Promise<UpdateAdminProfileResponseDto> {
    return this.authService.updateAdminProfile(user._id, updateProfileDto);
  }

  @Get("admin/notification-preferences")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Get admin notification preferences",
    description:
      "Retrieves the notification preferences for the authenticated admin user.",
  })
  @ApiResponse({
    status: 200,
    description: "Notification preferences retrieved successfully",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions",
  })
  @ApiResponse({
    status: 404,
    description: "Admin not found",
  })
  async getAdminNotificationPreferences(
    @User() user: JWTUserPayload
  ): Promise<any> {
    return this.adminNotificationPreferencesService.getAdminNotificationPreferences(
      user._id
    );
  }

  @Post("admin/notification-preferences")
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Update admin notification preferences",
    description:
      "Updates the notification preferences for the authenticated admin user. Includes master toggle and sub-preferences.",
  })
  @ApiResponse({
    status: 200,
    description: "Notification preferences updated successfully",
    type: AdminNotificationPreferencesResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - validation errors",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Insufficient permissions",
  })
  @ApiResponse({
    status: 404,
    description: "Admin not found",
  })
  async updateAdminNotificationPreferences(
    @User() user: JWTUserPayload,
    @Body() updateDto: UpdateAdminNotificationPreferencesDto
  ): Promise<AdminNotificationPreferencesResponseDto> {
    // Override admin_id from JWT token for security
    updateDto.admin_id = user._id;
    return this.adminNotificationPreferencesService.updateAdminNotificationPreferences(
      updateDto
    );
  }

  @Get("google")
  @UseGuards(AuthGuard("google"))
  @ApiOperation({
    summary: "Initiate Google OAuth flow",
    description:
      "Redirects to Google OAuth consent screen. After user authorization, Google will redirect back to the callback URL.",
  })
  @ApiResponse({
    status: 302,
    description: "Redirects to Google OAuth consent screen",
  })
  async googleAuth(@Req() req: Request) {
    // Guard handles the redirect to Google
  }

  @Get("google/callback")
  @UseGuards(AuthGuard("google"))
  @ApiOperation({
    summary: "Google OAuth callback",
    description:
      "Receives authorization code from Google and completes authentication. Redirects to frontend with temporary JWT token.",
  })
  @ApiResponse({
    status: 302,
    description: "Redirects to frontend callback URL with JWT token",
  })
  async googleAuthCallback(@Req() req: Request, @Res() res: Response) {
    try {
      const oauthUser = req.user;
      const result = await this.authService.handleOAuthLogin(oauthUser);

      const frontendUrl = getOAuthFrontendBaseUrl();
      const redirectUrl = `${frontendUrl}/auth/callback?token=${result.tempToken}`;

      return res.redirect(redirectUrl);
    } catch (error) {
      console.error("Google OAuth callback error:", error);
      return redirectOAuthFailure(res, error);
    }
  }

  @Get("facebook")
  @UseGuards(AuthGuard("facebook"))
  @ApiOperation({
    summary: "Initiate Facebook OAuth flow",
    description:
      "Redirects to Facebook OAuth consent screen. After user authorization, Facebook will redirect back to the callback URL.",
  })
  @ApiResponse({
    status: 302,
    description: "Redirects to Facebook OAuth consent screen",
  })
  async facebookAuth(@Req() req: Request) {
    // Guard handles the redirect to Facebook
  }

  @Get("facebook/callback")
  @UseGuards(AuthGuard("facebook"))
  @ApiOperation({
    summary: "Facebook OAuth callback",
    description:
      "Receives authorization code from Facebook and completes authentication. Redirects to frontend with temporary JWT token.",
  })
  @ApiResponse({
    status: 302,
    description: "Redirects to frontend callback URL with JWT token",
  })
  async facebookAuthCallback(@Req() req: Request, @Res() res: Response) {
    try {
      const oauthUser = req.user;
      const result = await this.authService.handleOAuthLogin(oauthUser);

      const frontendUrl = getOAuthFrontendBaseUrl();
      const redirectUrl = `${frontendUrl}/auth/callback?token=${result.tempToken}`;

      return res.redirect(redirectUrl);
    } catch (error) {
      console.error("Facebook OAuth callback error:", error);
      return redirectOAuthFailure(res, error);
    }
  }

  @Post("oauth/callback")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Exchange OAuth temporary token for session tokens",
    description:
      "Exchanges the temporary JWT token received from OAuth callback for full access and refresh tokens. This endpoint is called by the frontend after receiving the token from the OAuth callback redirect.",
  })
  @ApiResponse({
    status: 200,
    description: "Token exchange successful",
    type: OAuthTokenExchangeResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: "Invalid or expired token",
  })
  async exchangeOAuthToken(
    @Body() tokenDto: OAuthTokenExchangeDto
  ): Promise<OAuthTokenExchangeResponseDto> {
    return this.authService.exchangeOAuthToken(tokenDto.token);
  }
}
