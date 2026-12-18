import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import { JWTUserPayload } from "../types/jwt.types";

export const User = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): JWTUserPayload => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as JWTUserPayload;
  }
);
