import { PartialType } from "@nestjs/mapped-types";
import { CreateWebsiteConfigDto } from "./create-website-config.dto";

export class UpdateWebsiteConfigDto extends PartialType(
  CreateWebsiteConfigDto
) {}
