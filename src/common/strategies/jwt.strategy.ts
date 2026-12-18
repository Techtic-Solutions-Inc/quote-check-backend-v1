import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { config } from "dotenv";
import { JWTUserPayload } from "../types/jwt.types";
import { JwtUtil } from "../utils/jwt.util";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { Guest, GuestDocument } from "../../database/schemas/guest.schema";
import { RoleEnum } from "../constants/roles.constant";
import { UserStatusEnum } from "../constants/user-status.constant";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  private readonly logger = new Logger(JwtStrategy.name);
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Guest.name) private guestModel: Model<GuestDocument>
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || "your-secret-key",
    });

    console.log("✅ JWT Strategy initialized successfully");
  }

  async validate(payload: JWTUserPayload): Promise<JWTUserPayload> {
    try {
      // Validate token type
      if (!JwtUtil.isAccessToken(payload)) {
        console.log(
          "❌ Invalid token type. Expected 'access', got:",
          payload.token_type
        );
        throw new UnauthorizedException("Invalid token type");
      }

      // Check if token is expired
      if (JwtUtil.isTokenExpired(payload)) {
        console.log(
          "❌ Token is expired. Current time:",
          Math.floor(Date.now() / 1000),
          "Token exp:",
          payload.exp
        );
        throw new UnauthorizedException("Token expired");
      }

      // Validate required fields
      if (!payload._id || !payload.email || !payload.role) {
        console.log(
          "❌ Missing required fields. _id:",
          payload._id,
          "email:",
          payload.email,
          "role:",
          payload.role
        );
        throw new UnauthorizedException("Invalid token payload");
      }

      // Handle guest users differently
      if (payload.role === RoleEnum.GUEST) {
        const guest = await this.guestModel.findById(payload._id).exec();
        if (!guest) {
          throw new UnauthorizedException("Guest session not found");
        }

        if (!guest.is_active) {
          throw new UnauthorizedException("Guest session is inactive");
        }

        // Validate guest IP and user agent if present
        if (payload.guest_ip && guest.guest_ip !== payload.guest_ip) {
          throw new UnauthorizedException("Guest IP mismatch");
        }
        if (payload.user_agent && guest.user_agent !== payload.user_agent) {
          throw new UnauthorizedException("Guest user agent mismatch");
        }

        return payload;
      }

      // Handle regular users
      const user = await this.userModel.findById(payload._id).exec();
      if (!user) {
        throw new UnauthorizedException("User not found");
      }

      // Check if user is deleted
      if (user.status === UserStatusEnum.DELETED) {
        throw new UnauthorizedException("User account has been deleted");
      }

      // Check if user is suspended
      if (user.status === UserStatusEnum.SUSPENDED) {
        const suspensionMessage = user.suspension_reason
          ? `User account has been suspended. Reason: ${user.suspension_reason}`
          : "User account has been suspended";
        throw new UnauthorizedException(suspensionMessage);
      }

      if (user.status !== UserStatusEnum.ACTIVE) {
        throw new UnauthorizedException("User account is inactive");
      }

      // Validate role consistency
      if (user.role !== payload.role) {
        throw new UnauthorizedException("Role mismatch");
      }

      return payload;
    } catch (error) {
      console.error("JWT Strategy validation error:", error);
      throw new UnauthorizedException("Token validation failed");
    }
  }
}
