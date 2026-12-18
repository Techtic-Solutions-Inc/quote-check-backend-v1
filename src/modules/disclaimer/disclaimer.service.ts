import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  Disclaimer,
  DisclaimerDocument,
} from "../../database/schemas/disclaimer.schema";
import { UpdateDisclaimerDto } from "./dto/update-disclaimer.dto";
import { DisclaimerResponseDto } from "./dto/disclaimer-response.dto";
import { DisclaimersListDto } from "./dto/disclaimers-list.dto";

@Injectable()
export class DisclaimerService {
  constructor(
    @InjectModel(Disclaimer.name)
    private disclaimerModel: Model<DisclaimerDocument>
  ) {}

  /**
   * Get all disclaimers by type
   */
  async getAllDisclaimers(
    type: "customer" | "vendor"
  ): Promise<DisclaimersListDto> {
    try {
      const disclaimers = await this.disclaimerModel
        .find({ type, is_active: true })
        .sort({ created_at: -1 })
        .exec();

      const disclaimersResponse = disclaimers.map((disclaimer) =>
        this.mapToResponseDto(disclaimer)
      );

      return {
        disclaimers: disclaimersResponse,
        total: disclaimers.length,
      };
    } catch (error) {
      throw new BadRequestException("Failed to retrieve disclaimers");
    }
  }

  /**
   * Get all disclaimers (admin only)
   */
  async getAllDisclaimersAdmin(type?: string): Promise<DisclaimersListDto> {
    try {
      const query: any = {};
      if (type && (type === "customer" || type === "vendor")) {
        query.type = type;
      }

      const disclaimers = await this.disclaimerModel
        .find(query)
        .sort({ created_at: -1 })
        .exec();

      const disclaimersResponse = disclaimers.map((disclaimer) =>
        this.mapToResponseDto(disclaimer)
      );

      return {
        disclaimers: disclaimersResponse,
        total: disclaimers.length,
      };
    } catch (error) {
      throw new BadRequestException("Failed to retrieve disclaimers");
    }
  }

  /**
   * Get a specific disclaimer by type
   */
  async getDisclaimerByType(
    type: "customer" | "vendor"
  ): Promise<DisclaimerResponseDto> {
    try {
      const disclaimer = await this.disclaimerModel
        .findOne({ type, is_active: true })
        .exec();

      if (!disclaimer) {
        throw new NotFoundException(
          `Active disclaimer for type '${type}' not found`
        );
      }

      return this.mapToResponseDto(disclaimer);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to retrieve disclaimer");
    }
  }

  /**
   * Get a specific disclaimer by key (admin only)
   */
  async getDisclaimerByKey(
    disclaimerKey: string
  ): Promise<DisclaimerResponseDto> {
    try {
      const disclaimer = await this.disclaimerModel
        .findOne({ disclaimer_key: disclaimerKey })
        .exec();

      if (!disclaimer) {
        throw new NotFoundException(
          `Disclaimer with key '${disclaimerKey}' not found`
        );
      }

      return this.mapToResponseDto(disclaimer);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to retrieve disclaimer");
    }
  }

  /**
   * Update a disclaimer by key
   */
  async updateDisclaimer(
    disclaimerKey: string,
    updateDto: UpdateDisclaimerDto,
    updatedBy?: string
  ): Promise<DisclaimerResponseDto> {
    try {
      const existingDisclaimer = await this.disclaimerModel
        .findOne({ disclaimer_key: disclaimerKey })
        .exec();

      if (!existingDisclaimer) {
        throw new NotFoundException(
          `Disclaimer with key '${disclaimerKey}' not found`
        );
      }

      const updateData = {
        ...updateDto,
        updated_by: updatedBy,
      };

      const updatedDisclaimer = await this.disclaimerModel
        .findOneAndUpdate({ disclaimer_key: disclaimerKey }, updateData, {
          new: true,
          runValidators: true,
        })
        .exec();

      if (!updatedDisclaimer) {
        throw new BadRequestException("Failed to update disclaimer");
      }

      return this.mapToResponseDto(updatedDisclaimer);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to update disclaimer");
    }
  }

  /**
   * Map database document to response DTO
   */
  private mapToResponseDto(
    disclaimer: DisclaimerDocument
  ): DisclaimerResponseDto {
    return {
      _id: disclaimer._id.toString(),
      disclaimer_key: disclaimer.disclaimer_key,
      title: disclaimer.title,
      content: disclaimer.content,
      meta_title: disclaimer.meta_title,
      meta_description: disclaimer.meta_description,
      meta_keywords: disclaimer.meta_keywords,
      is_active: disclaimer.is_active,
      type: disclaimer.type,
      updated_by: disclaimer.updated_by,
      created_at: disclaimer.created_at,
      updated_at: disclaimer.updated_at,
    };
  }
}
