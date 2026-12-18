import { RoleEnum } from "../constants/roles.constant";

export interface JWTUserPayload {
  _id: string;
  email: string | null;
  role: RoleEnum;
  role_id: string;
  token_type: "access" | "refresh";
  iat: number;
  exp: number;
  guest_ip?: string; // For guest users
  user_agent?: string; // For guest users
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResponse {
  user: {
    id: string;
    email: string | null;
    role: RoleEnum;
    role_id: string;
  };
  tokens: TokenPair;
}
