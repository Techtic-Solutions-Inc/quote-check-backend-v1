import { SetMetadata } from "@nestjs/common";
import { RoleEnum, ROLE_KEY } from "../constants/roles.constant";

export const Roles = (...roles: RoleEnum[]) => SetMetadata(ROLE_KEY, roles);
