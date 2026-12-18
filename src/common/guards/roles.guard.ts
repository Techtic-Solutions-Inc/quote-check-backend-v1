import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { RoleEnum, ROLE_KEY } from "../constants/roles.constant";
import { JWTUserPayload } from "../types/jwt.types";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleEnum[]>(
      ROLE_KEY,
      [context.getHandler(), context.getClass()]
    );

    if (!requiredRoles) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();

    if (!user) {
      throw new ForbiddenException("Authentication required");
    }

    const userPayload = user as JWTUserPayload;

    if (!userPayload.role) {
      throw new ForbiddenException("User role not found");
    }

    const hasRole = requiredRoles.some((role) => userPayload.role === role);

    if (!hasRole) {
      console.log(
        `Access denied: User ${userPayload.email} with role ${userPayload.role} attempted to access endpoint requiring roles: ${requiredRoles.join(", ")}`
      );
      throw new ForbiddenException(
        `Access denied. Required roles: ${requiredRoles.join(", ")}`
      );
    }

    return true;
  }
}
