import { JwtService } from "@nestjs/jwt";
import { JWTUserPayload } from "../types/jwt.types";

export class JwtUtil {
  static extractTokenFromHeader(request: any): string | undefined {
    const [type, token] = request.headers.authorization?.split(" ") ?? [];
    return type === "Bearer" ? token : undefined;
  }

  static verifyToken(jwtService: JwtService, token: string): JWTUserPayload {
    try {
      return jwtService.verify(token);
    } catch (error) {
      throw new Error("Invalid token");
    }
  }

  static decodeToken(jwtService: JwtService, token: string): JWTUserPayload {
    try {
      return jwtService.decode(token) as JWTUserPayload;
    } catch (error) {
      throw new Error("Invalid token format");
    }
  }

  static isTokenExpired(token: JWTUserPayload): boolean {
    const currentTime = Math.floor(Date.now() / 1000);
    return token.exp < currentTime;
  }

  static isAccessToken(token: JWTUserPayload): boolean {
    return token.token_type === "access";
  }

  static isRefreshToken(token: JWTUserPayload): boolean {
    return token.token_type === "refresh";
  }
}
