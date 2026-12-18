import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  WebsiteConfig,
  WebsiteConfigDocument,
} from "../../database/schemas/website-config.schema";
import { CreateWebsiteConfigDto } from "./dto/create-website-config.dto";
import { UpdateWebsiteConfigDto } from "./dto/update-website-config.dto";

@Injectable()
export class WebsiteConfigService {
  constructor(
    @InjectModel(WebsiteConfig.name)
    private websiteConfigModel: Model<WebsiteConfigDocument>
  ) {}

  async create(
    createWebsiteConfigDto: CreateWebsiteConfigDto,
    updatedBy: string
  ): Promise<WebsiteConfig> {
    try {
      // Check if website config already exists
      const existingConfig = await this.websiteConfigModel.findOne();
      if (existingConfig) {
        throw new BadRequestException(
          "Website configuration already exists. Use update endpoint instead."
        );
      }

      const websiteConfig = new this.websiteConfigModel({
        ...createWebsiteConfigDto,
        updated_by: updatedBy,
      });

      const savedConfig = await websiteConfig.save();
      return this.ensureVendorInviteRadius(savedConfig);
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException("Failed to create website configuration");
    }
  }

  async findAll(): Promise<WebsiteConfig[]> {
    try {
      const configs = await this.websiteConfigModel
        .find()
        .sort({ created_at: -1 });
      return configs.map((config) => this.ensureVendorInviteRadius(config));
    } catch (error) {
      throw new BadRequestException(
        "Failed to retrieve website configurations"
      );
    }
  }

  async findOne(): Promise<WebsiteConfig> {
    try {
      const websiteConfig = await this.websiteConfigModel.findOne();
      if (!websiteConfig) {
        throw new NotFoundException("Website configuration not found");
      }
      return this.ensureVendorInviteRadius(websiteConfig);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to retrieve website configuration");
    }
  }

  async update(
    updateWebsiteConfigDto: UpdateWebsiteConfigDto,
    updatedBy: string
  ): Promise<WebsiteConfig> {
    try {
      const websiteConfig = await this.websiteConfigModel.findOne();

      if (!websiteConfig) {
        throw new NotFoundException("Website configuration not found");
      }

      const updatedConfig = await this.websiteConfigModel.findByIdAndUpdate(
        websiteConfig._id,
        {
          ...updateWebsiteConfigDto,
          updated_by: updatedBy,
        },
        { new: true }
      );

      if (!updatedConfig) {
        throw new NotFoundException("Website configuration not found");
      }

      return this.ensureVendorInviteRadius(updatedConfig);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to update website configuration");
    }
  }

  async remove(): Promise<{ message: string }> {
    try {
      const websiteConfig = await this.websiteConfigModel.findOne();

      if (!websiteConfig) {
        throw new NotFoundException("Website configuration not found");
      }

      await this.websiteConfigModel.findByIdAndDelete(websiteConfig._id);

      return { message: "Website configuration deleted successfully" };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to delete website configuration");
    }
  }

  async getPublicConfig(): Promise<WebsiteConfig> {
    try {
      const websiteConfig = await this.websiteConfigModel.findOne({
        is_active: true,
      });
      if (!websiteConfig) {
        throw new NotFoundException("Website configuration not found");
      }
      return this.ensureVendorInviteRadius(websiteConfig);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to retrieve website configuration");
    }
  }

  /**
   * Ensure vendor_invite_radius_miles is always present (defaults to 10)
   */
  private ensureVendorInviteRadius(
    config: WebsiteConfig | null
  ): WebsiteConfig {
    if (
      config &&
      (config.vendor_invite_radius_miles === undefined ||
        config.vendor_invite_radius_miles === null)
    ) {
      (config as any).vendor_invite_radius_miles = 10;
    }
    return config;
  }
}
