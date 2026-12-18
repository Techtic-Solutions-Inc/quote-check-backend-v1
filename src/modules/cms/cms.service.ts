import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  CmsPage,
  CmsPageDocument,
} from "../../database/schemas/cms-page.schema";
import { UpdateCmsPageDto } from "./dto/update-cms-page.dto";
import { CmsPageResponseDto } from "./dto/cms-page-response.dto";
import { CmsPagesListDto } from "./dto/cms-pages-list.dto";

@Injectable()
export class CmsService {
  constructor(
    @InjectModel(CmsPage.name) private cmsPageModel: Model<CmsPageDocument>
  ) {}

  /**
   * Get all CMS pages
   */
  async getAllPages(type?: string): Promise<CmsPagesListDto> {
    try {
      const query: any = {};
      if (type && (type === "customer" || type === "vendor")) {
        query.type = type;
      }

      const pages = await this.cmsPageModel
        .find(query)
        .sort({ created_at: -1 })
        .exec();

      const pagesResponse = pages.map((page) => this.mapToResponseDto(page));

      return {
        pages: pagesResponse,
        total: pages.length,
      };
    } catch (error) {
      throw new BadRequestException("Failed to retrieve CMS pages");
    }
  }

  /**
   * Get a specific CMS page by page key
   */
  async getPageByKey(pageKey: string): Promise<CmsPageResponseDto> {
    try {
      const page = await this.cmsPageModel
        .findOne({ page_key: pageKey })
        .exec();

      if (!page) {
        throw new NotFoundException(`CMS page with key '${pageKey}' not found`);
      }

      return this.mapToResponseDto(page);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to retrieve CMS page");
    }
  }

  /**
   * Update a CMS page by page key
   */
  async updatePage(
    pageKey: string,
    updateDto: UpdateCmsPageDto,
    updatedBy?: string
  ): Promise<CmsPageResponseDto> {
    try {
      const existingPage = await this.cmsPageModel
        .findOne({ page_key: pageKey })
        .exec();

      if (!existingPage) {
        throw new NotFoundException(`CMS page with key '${pageKey}' not found`);
      }

      const updateData = {
        ...updateDto,
        updated_by: updatedBy,
      };

      const updatedPage = await this.cmsPageModel
        .findOneAndUpdate({ page_key: pageKey }, updateData, {
          new: true,
          runValidators: true,
        })
        .exec();

      if (!updatedPage) {
        throw new BadRequestException("Failed to update CMS page");
      }

      return this.mapToResponseDto(updatedPage);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to update CMS page");
    }
  }

  /**
   * Delete a CMS page by page key
   */
  async deletePage(pageKey: string): Promise<{ message: string }> {
    try {
      const existingPage = await this.cmsPageModel
        .findOne({ page_key: pageKey })
        .exec();

      if (!existingPage) {
        throw new NotFoundException(`CMS page with key '${pageKey}' not found`);
      }

      await this.cmsPageModel.findOneAndDelete({ page_key: pageKey }).exec();

      return { message: "CMS page deleted successfully" };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to delete CMS page");
    }
  }

  /**
   * Map database document to response DTO
   */
  private mapToResponseDto(page: CmsPageDocument): CmsPageResponseDto {
    return {
      _id: page._id.toString(),
      page_key: page.page_key,
      title: page.title,
      content: page.content,
      meta_title: page.meta_title,
      meta_description: page.meta_description,
      meta_keywords: page.meta_keywords,
      is_active: page.is_active,
      type: page.type,
      updated_by: page.updated_by,
      created_at: page.created_at,
      updated_at: page.updated_at,
    };
  }
}
