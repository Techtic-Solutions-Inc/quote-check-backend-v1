import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Guest, GuestDocument } from "../../database/schemas/guest.schema";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { ROLE_IDS, RoleEnum } from "../../common/constants/roles.constant";
import { PasswordUtil } from "../../common/utils/password.util";
import { GuestLoginDto } from "./dto/guest-login.dto";
import { GuestToUserDto } from "./dto/guest-to-user.dto";
import { TokenUtil } from "@/common/utils/token.util";

@Injectable()
export class GuestService {
  private readonly logger = new Logger(GuestService.name);

  constructor(
    @InjectModel(Guest.name) private guestModel: Model<GuestDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly tokenUtil: TokenUtil
  ) {}

  async createGuestSession(guestLoginDto: GuestLoginDto): Promise<any> {
    const { ip_address, user_agent } = guestLoginDto;

    // Check if guest already exists with same IP and user agent
    let existingGuest = await this.guestModel
      .findOne({
        guest_ip: ip_address,
        user_agent: user_agent,
        is_active: true,
      })
      .exec();

    if (existingGuest) {
      // Update last activity and optional fields
      existingGuest.last_activity_at = new Date();
      await existingGuest.save();
    } else {
      // Create new guest session
      const newGuest = new this.guestModel({
        guest_ip: ip_address,
        user_agent: user_agent,
        is_active: true,
        last_activity_at: new Date(),
      });

      existingGuest = await newGuest.save();
    }

    const payload = {
      _id: existingGuest._id.toString(),
      email: null,
      role: RoleEnum.GUEST,
      role_id: ROLE_IDS.GUEST,
      guest_ip: existingGuest.guest_ip,
      user_agent: existingGuest.user_agent,
    };

    // Generate tokens for guest
    const tokens = await this.tokenUtil.generateTokenPair(payload);

    return {
      guest: existingGuest,
      ...tokens,
    };
  }

  async convertGuestToUser(
    guest_id: string,
    guestToUserDto: GuestToUserDto
  ): Promise<any> {
    const {
      email,
      password,
      confirm_password,
      first_name,
      last_name,
      phone_number,
      country_code,
    } = guestToUserDto;

    // Validate password confirmation
    if (password !== confirm_password) {
      throw new BadRequestException(
        "Password and confirm password do not match"
      );
    }

    // Validate password strength
    const passwordValidation = PasswordUtil.validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      throw new BadRequestException(
        `Password requirements not met: ${passwordValidation.errors.join(", ")}`
      );
    }

    // Find guest by ID
    const guest = await this.guestModel
      .findOne({
        _id: new Types.ObjectId(guest_id),
        is_active: true,
      })
      .exec();

    if (!guest) {
      throw new NotFoundException("Guest not found or expired");
    }

    // Check if email already exists
    const existingUser = await this.userModel
      .findOne({ email: email.toLowerCase() })
      .exec();
    if (existingUser) {
      throw new ConflictException(
        "Email already registered. Please use another email."
      );
    }

    // Hash password
    const hashedPassword = await PasswordUtil.hashPassword(password);

    // Create new user
    const newUser = new this.userModel({
      email: email.toLowerCase(),
      password: hashedPassword,
      first_name,
      last_name,
      role: RoleEnum.USER,
      role_id: new Types.ObjectId(ROLE_IDS.USER),
      is_active: true,
      is_email_verified: false,
      // Transfer guest's IP address and user agent
      ip_address: guest.guest_ip,
      user_agent: guest.user_agent,
      // Add phone number and country code
      phone_number,
      country_code,
      // Transfer guest's quote upload count and timestamp
      quote_uploads_count: guest.quote_uploads_count || 0,
      last_quote_upload_at: guest.last_quote_upload_at,
    });

    const savedUser = await newUser.save();

    // Deactivate guest session
    guest.is_active = false;
    guest.deleted_at = new Date();
    await guest.save();

    const payload = {
      _id: savedUser._id.toString(),
      email: savedUser.email,
      role: RoleEnum.USER,
      role_id: ROLE_IDS.USER,
    };

    // Generate tokens for new user
    const tokens = await this.tokenUtil.generateTokenPair(payload);

    return {
      user: savedUser,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      message: "Guest account converted to user account successfully",
    };
  }
}
