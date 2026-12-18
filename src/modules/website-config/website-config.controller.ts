import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  UseGuards,
  HttpStatus,
  HttpCode,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBody,
  ApiBearerAuth,
  ApiParam,
} from "@nestjs/swagger";
import { WebsiteConfigService } from "./website-config.service";
import { CreateWebsiteConfigDto } from "./dto/create-website-config.dto";
import { UpdateWebsiteConfigDto } from "./dto/update-website-config.dto";
import { JwtAuthGuard } from "../../common/guards/jwt.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { User } from "../../common/decorators/user.decorator";
import { RoleEnum } from "../../common/constants/roles.constant";
import { JWTUserPayload } from "../../common/types/jwt.types";

@ApiTags("Website Configuration")
@ApiBearerAuth()
@Controller("website-config")
export class WebsiteConfigController {
  constructor(private readonly websiteConfigService: WebsiteConfigService) {}

  // @Post()
  // @ApiOperation({
  //   summary: "Create website configuration",
  //   description:
  //     "Create a new website configuration with site name, logo, favicon, social media links, contact information, and SEO settings. Only one configuration can exist at a time.",
  // })
  // @ApiBody({
  //   type: CreateWebsiteConfigDto,
  //   description: "Website configuration data",
  //   examples: {
  //     complete: {
  //       summary: "Complete website configuration",
  //       value: {
  //         site_name: "QuoteCheckIt",
  //         logo_url: "/static/full_logo.svg",
  //         favicon_url: "/static/favicon.ico",
  //         social_media: {
  //           facebook: "https://facebook.com/quotecheckit",
  //           twitter: "https://twitter.com/quotecheckit",
  //           linkedin: "https://linkedin.com/company/quotecheckit",
  //           instagram: "https://instagram.com/quotecheckit",
  //           youtube: "https://youtube.com/quotecheckit",
  //         },
  //         contact_info: {
  //           address: "123 Business Street, Suite 100",
  //           phone_number: "+1 (555) 123-4567",
  //           state: "California",
  //           zip_code: "90210",
  //           country: "United States",
  //           email: "info@quotecheckit.com",
  //         },
  //         seo_settings: {
  //           meta_title: "QuoteCheckIt - Professional Quote Management Platform",
  //           meta_description:
  //             "Streamline your quote management process with QuoteCheckIt.",
  //           meta_keywords: "quote management, quote checking, business quotes",
  //         },
  //         is_active: true,
  //       },
  //     },
  //     minimal: {
  //       summary: "Minimal configuration",
  //       value: {
  //         site_name: "My Website",
  //       },
  //     },
  //   },
  // })
  // @ApiResponse({
  //   status: 201,
  //   description: "Website configuration created successfully",
  //   content: {
  //     "application/json": {
  //       examples: {
  //         success: {
  //           summary: "Configuration created",
  //           value: {
  //             success: true,
  //             message: "Website configuration created successfully",
  //             data: {
  //               _id: "507f1f77bcf86cd799439011",
  //               site_name: "QuoteCheckIt",
  //               logo_url: "/static/full_logo.svg",
  //               favicon_url: "/static/favicon.ico",
  //               social_media: {
  //                 facebook: "https://facebook.com/quotecheckit",
  //                 twitter: "https://twitter.com/quotecheckit",
  //               },
  //               contact_info: {
  //                 address: "123 Business Street, Suite 100",
  //                 phone_number: "+1 (555) 123-4567",
  //               },
  //               seo_settings: {
  //                 meta_title:
  //                   "QuoteCheckIt - Professional Quote Management Platform",
  //               },
  //               is_active: true,
  //               updated_by: "admin@example.com",
  //               created_at: "2024-01-15T10:30:00.000Z",
  //               updated_at: "2024-01-15T10:30:00.000Z",
  //             },
  //           },
  //         },
  //       },
  //     },
  //   },
  // })
  // @ApiResponse({
  //   status: 400,
  //   description: "Bad request - Invalid data or configuration already exists",
  //   content: {
  //     "application/json": {
  //       examples: {
  //         alreadyExists: {
  //           summary: "Configuration already exists",
  //           value: {
  //             success: false,
  //             error:
  //               "Website configuration already exists. Use update endpoint instead.",
  //             code: "CONFIGURATION_EXISTS",
  //           },
  //         },
  //         validationError: {
  //           summary: "Validation error",
  //           value: {
  //             success: false,
  //             error: "Validation failed",
  //             details: [
  //               {
  //                 field: "site_name",
  //                 message: "Site name is required",
  //               },
  //             ],
  //             code: "VALIDATION_ERROR",
  //           },
  //         },
  //       },
  //     },
  //   },
  // })
  // @ApiResponse({
  //   status: 401,
  //   description: "Unauthorized - Invalid or missing JWT token",
  //   content: {
  //     "application/json": {
  //       examples: {
  //         unauthorized: {
  //           summary: "Authentication required",
  //           value: {
  //             success: false,
  //             error: "Authentication required",
  //             code: "UNAUTHORIZED",
  //           },
  //         },
  //       },
  //     },
  //   },
  // })
  // @ApiResponse({
  //   status: 403,
  //   description: "Forbidden - Non-admin user attempting access",
  //   content: {
  //     "application/json": {
  //       examples: {
  //         forbidden: {
  //           summary: "Admin access required",
  //           value: {
  //             success: false,
  //             error: "Access denied. Required roles: ADMIN",
  //             code: "FORBIDDEN",
  //           },
  //         },
  //       },
  //     },
  //   },
  // })
  // @UseGuards(JwtAuthGuard, RolesGuard)
  // @Roles(RoleEnum.ADMIN)
  // @HttpCode(HttpStatus.CREATED)
  // async create(
  //   @Body() createWebsiteConfigDto: CreateWebsiteConfigDto,
  //   @User() user: JWTUserPayload
  // ) {
  //   const websiteConfig = await this.websiteConfigService.create(
  //     createWebsiteConfigDto,
  //     user.email
  //   );

  //   return {
  //     success: true,
  //     message: "Website configuration created successfully",
  //     data: websiteConfig,
  //   };
  // }

  @Patch()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleEnum.ADMIN, RoleEnum.SUB_ADMIN)
  @ApiOperation({
    summary: "Update website configuration",
    description:
      "Update the existing website configuration. All fields are optional and only provided fields will be updated.",
  })
  @ApiBody({
    type: UpdateWebsiteConfigDto,
    description: "Website configuration update data",
    examples: {
      updateSiteName: {
        summary: "Update site name only",
        value: {
          site_name: "Updated Site Name",
        },
      },
      updateContactInfo: {
        summary: "Update contact information",
        value: {
          contact_info: {
            phone_number: "+1 (555) 999-8888",
            email: "contact@updatedsite.com",
          },
        },
      },
      updateSocialMedia: {
        summary: "Update social media links",
        value: {
          social_media: {
            facebook: "https://facebook.com/updatedpage",
            twitter: "https://twitter.com/updatedpage",
          },
        },
      },
      updateSeoSettings: {
        summary: "Update SEO settings",
        value: {
          seo_settings: {
            meta_title: "Updated Meta Title",
            meta_description: "Updated meta description for better SEO",
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: "Website configuration updated successfully",
    content: {
      "application/json": {
        examples: {
          success: {
            summary: "Configuration updated",
            value: {
              success: true,
              message: "Website configuration updated successfully",
              data: {
                _id: "507f1f77bcf86cd799439011",
                site_name: "Updated Site Name",
                logo_url: "/static/full_logo.svg",
                favicon_url: "/static/favicon.ico",
                social_media: {
                  facebook: "https://facebook.com/updatedpage",
                  twitter: "https://twitter.com/updatedpage",
                },
                contact_info: {
                  phone_number: "+1 (555) 999-8888",
                  email: "contact@updatedsite.com",
                },
                seo_settings: {
                  meta_title: "Updated Meta Title",
                  meta_description: "Updated meta description for better SEO",
                },
                is_active: true,
                updated_by: "admin@example.com",
                updated_at: "2024-01-15T11:30:00.000Z",
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Website configuration not found",
    content: {
      "application/json": {
        examples: {
          notFound: {
            summary: "Configuration not found",
            value: {
              success: false,
              error: "Website configuration not found",
              code: "NOT_FOUND",
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: "Bad request - Invalid data provided",
  })
  @ApiResponse({
    status: 401,
    description: "Unauthorized - Invalid or missing JWT token",
  })
  @ApiResponse({
    status: 403,
    description: "Forbidden - Non-admin user attempting access",
  })
  async update(
    @Body() updateWebsiteConfigDto: UpdateWebsiteConfigDto,
    @User() user: JWTUserPayload
  ) {
    const websiteConfig = await this.websiteConfigService.update(
      updateWebsiteConfigDto,
      user.email
    );

    return {
      success: true,
      message: "Website configuration updated successfully",
      data: websiteConfig,
    };
  }

  @Get("public")
  @ApiOperation({
    summary: "Get public website configuration",
    description:
      "Retrieve the active website configuration for public access. No authentication required. This endpoint is used by frontend applications to display website information.",
  })
  @ApiResponse({
    status: 200,
    description: "Public website configuration retrieved successfully",
    content: {
      "application/json": {
        examples: {
          success: {
            summary: "Public configuration",
            value: {
              success: true,
              message: "Public website configuration retrieved successfully",
              data: {
                _id: "507f1f77bcf86cd799439011",
                site_name: "QuoteCheckIt",
                logo_url: "/static/full_logo.svg",
                favicon_url: "/static/favicon.ico",
                social_media: {
                  facebook: "https://facebook.com/quotecheckit",
                  twitter: "https://twitter.com/quotecheckit",
                  linkedin: "https://linkedin.com/company/quotecheckit",
                  instagram: "https://instagram.com/quotecheckit",
                  youtube: "https://youtube.com/quotecheckit",
                },
                contact_info: {
                  address: "123 Business Street, Suite 100",
                  phone_number: "+1 (555) 123-4567",
                  state: "California",
                  zip_code: "90210",
                  country: "United States",
                  email: "info@quotecheckit.com",
                },
                seo_settings: {
                  meta_title:
                    "QuoteCheckIt - Professional Quote Management Platform",
                  meta_description:
                    "Streamline your quote management process with QuoteCheckIt. Professional, efficient, and reliable quote checking services.",
                  meta_keywords:
                    "quote management, quote checking, business quotes, professional services",
                },
                is_active: true,
                created_at: "2024-01-15T10:30:00.000Z",
                updated_at: "2024-01-15T10:30:00.000Z",
              },
            },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: "Website configuration not found",
    content: {
      "application/json": {
        examples: {
          notFound: {
            summary: "Configuration not found",
            value: {
              success: false,
              error: "Website configuration not found",
              code: "NOT_FOUND",
            },
          },
        },
      },
    },
  })
  async getPublicConfig() {
    const websiteConfig = await this.websiteConfigService.getPublicConfig();

    return {
      success: true,
      message: "Public website configuration retrieved successfully",
      data: websiteConfig,
    };
  }
}
