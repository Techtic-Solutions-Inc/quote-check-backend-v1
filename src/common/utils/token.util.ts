import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { RoleEnum } from "../constants/roles.constant";

export interface AccessTokenPayload {
  _id: string;
  email: string;
  role: RoleEnum;
  role_id: string;
  token_type: "access";
  guest_ip?: string;
  user_agent?: string;
  exp?: number;
}

export interface RefreshTokenPayload {
  _id: string;
  email: string;
  role: RoleEnum;
  role_id: string;
  token_type: "refresh";
  guest_ip?: string;
  user_agent?: string;
  exp?: number;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  access_token_expires_in: number;
  refresh_token_expires_in: number;
}

@Injectable()
export class TokenUtil {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService
  ) {}

  generateAccessToken(
    payload: Omit<AccessTokenPayload, "token_type" | "exp" | "iat">
  ): string {
    const secret = this.configService.get<string>("JWT_SECRET");
    if (!secret) {
      throw new Error("JWT_SECRET is not configured");
    }

    const expiresIn =
      (this.configService.get<string>("JWT_ACCESS_EXPIRY") || "15m") as any;

    return this.jwtService.sign(
      { ...payload, token_type: "access" },
      {
        expiresIn,
        secret,
      }
    );
  }

  generateRefreshToken(
    payload: Omit<RefreshTokenPayload, "token_type" | "exp" | "iat">
  ): string {
    const secret = this.configService.get<string>("JWT_SECRET");
    if (!secret) {
      throw new Error("JWT_SECRET is not configured");
    }

    const expiresIn =
      (this.configService.get<string>("JWT_REFRESH_EXPIRY") || "30d") as any;

    return this.jwtService.sign(
      { ...payload, token_type: "refresh" },
      {
        expiresIn,
        secret,
      }
    );
  }

  generateTokenPair(
    payload: Omit<AccessTokenPayload, "token_type" | "exp" | "iat">
  ): TokenPair {
    const access_token = this.generateAccessToken(payload);
    const refresh_token = this.generateRefreshToken(payload);

    const access_expires_in = this.getTokenExpiryInSeconds(
      this.configService.get<string>("JWT_ACCESS_EXPIRY") || "15m"
    );
    const refresh_expires_in = this.getTokenExpiryInSeconds(
      this.configService.get<string>("JWT_REFRESH_EXPIRY") || "30d"
    );

    return {
      access_token,
      refresh_token,
      access_token_expires_in: access_expires_in,
      refresh_token_expires_in: refresh_expires_in,
    };
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    try {
      const secret = this.configService.get<string>("JWT_SECRET");
      if (!secret) {
        throw new Error("JWT_SECRET is not configured");
      }

      const payload = this.jwtService.verify<AccessTokenPayload>(token, {
        secret,
      });

      if (payload.token_type !== "access") {
        throw new UnauthorizedException();
      }

      return payload;
    } catch (error) {
      throw new UnauthorizedException();
    }
  }

  verifyRefreshToken(token: string): RefreshTokenPayload {
    try {
      const secret = this.configService.get<string>("JWT_SECRET");
      if (!secret) {
        throw new Error("JWT_SECRET is not configured");
      }

      const payload = this.jwtService.verify<RefreshTokenPayload>(token, {
        secret,
      });

      if (payload.token_type !== "refresh") {
        throw new UnauthorizedException();
      }

      return payload;
    } catch (error) {
      throw new UnauthorizedException();
    }
  }

  private getTokenExpiryInSeconds(expiry: string): number {
    const unit = expiry.slice(-1);
    const value = parseInt(expiry.slice(0, -1));

    switch (unit) {
      case "s":
        return value;
      case "m":
        return value * 60;
      case "h":
        return value * 60 * 60;
      case "d":
        return value * 24 * 60 * 60;
      default:
        return 900; // 15 minutes default
    }
  }
}
