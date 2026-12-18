import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Faq, FaqDocument } from "../../database/schemas/faq.schema";
import { CreateFaqDto } from "./dto/create-faq.dto";
import { UpdateFaqDto } from "./dto/update-faq.dto";
import { ReorderFaqDto } from "./dto/reorder-faq.dto";
import { FaqResponseDto } from "./dto/faq-response.dto";
import { FaqListDto } from "./dto/faq-list.dto";
import { FaqQueryDto } from "./dto/faq-query.dto";
import { CategoryWiseFaqListDto } from "./dto/category-wise-faq-response.dto";

@Injectable()
export class FaqService {
  constructor(@InjectModel(Faq.name) private faqModel: Model<FaqDocument>) {}

  /**
   * Create a new FAQ
   */
  async createFaq(
    createFaqDto: CreateFaqDto,
    createdBy?: string
  ): Promise<FaqResponseDto> {
    try {
      // Get the highest sort_order and add 1 for the new FAQ
      const lastFaq = await this.faqModel
        .findOne()
        .sort({ sort_order: -1 })
        .select("sort_order")
        .lean();

      const nextSortOrder = lastFaq ? lastFaq.sort_order + 1 : 1;

      const faqData = {
        ...createFaqDto,
        created_by: createdBy,
        sort_order: nextSortOrder,
        is_active:
          createFaqDto.is_active !== undefined ? createFaqDto.is_active : true,
      };

      const faq = new this.faqModel(faqData);
      const savedFaq = await faq.save();

      return this.mapToResponseDto(savedFaq);
    } catch (error) {
      throw new BadRequestException("Failed to create FAQ");
    }
  }

  /**
   * Get all FAQs with optional filtering and pagination
   */
  async getAllFaqs(query?: FaqQueryDto): Promise<FaqListDto> {
    try {
      const filter: any = {};

      if (query?.category) {
        filter.category = query.category;
      }

      if (query?.is_active !== undefined) {
        filter.is_active = query.is_active;
      }

      if (query?.search) {
        filter.$or = [
          { question: { $regex: query.search, $options: "i" } },
          { answer: { $regex: query.search, $options: "i" } },
        ];
      }

      // Set default pagination values
      const page = query?.page || 1;
      const limit = query?.limit || 10;
      const skip = (page - 1) * limit;

      // Get total count for pagination metadata
      const total = await this.faqModel.countDocuments(filter);

      // Get paginated results
      const faqs = await this.faqModel
        .find(filter)
        .sort({ sort_order: -1, created_at: -1 })
        .skip(skip)
        .limit(limit)
        .exec();

      const faqsResponse = faqs.map((faq) => this.mapToResponseDto(faq));

      // Calculate pagination metadata
      const total_pages = Math.ceil(total / limit);
      const has_next = page < total_pages;
      const has_prev = page > 1;

      return {
        faqs: faqsResponse,
        total,
        page,
        limit,
        total_pages,
        has_next,
        has_prev,
      };
    } catch (error) {
      throw new BadRequestException("Failed to retrieve FAQs");
    }
  }

  /**
   * Get a specific FAQ by ID
   */
  async getFaqById(id: string): Promise<FaqResponseDto> {
    try {
      const faq = await this.faqModel.findById(new Types.ObjectId(id)).exec();

      if (!faq) {
        throw new NotFoundException(`FAQ with ID '${id}' not found`);
      }

      return this.mapToResponseDto(faq);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to retrieve FAQ");
    }
  }

  /**
   * Update a FAQ by ID
   */
  async updateFaq(
    id: string,
    updateFaqDto: UpdateFaqDto,
    updatedBy?: string
  ): Promise<FaqResponseDto> {
    try {
      const existingFaq = await this.faqModel
        .findById(new Types.ObjectId(id))
        .exec();

      if (!existingFaq) {
        throw new NotFoundException(`FAQ with ID '${id}' not found`);
      }

      const updateData = {
        ...updateFaqDto,
        updated_by: updatedBy,
      };

      const updatedFaq = await this.faqModel
        .findByIdAndUpdate(new Types.ObjectId(id), updateData, {
          new: true,
          runValidators: true,
        })
        .exec();

      if (!updatedFaq) {
        throw new BadRequestException("Failed to update FAQ");
      }

      return this.mapToResponseDto(updatedFaq);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to update FAQ");
    }
  }

  /**
   * Delete a FAQ by ID
   */
  async deleteFaq(id: string): Promise<{ message: string }> {
    try {
      const existingFaq = await this.faqModel
        .findById(new Types.ObjectId(id))
        .exec();

      if (!existingFaq) {
        throw new NotFoundException(`FAQ with ID '${id}' not found`);
      }

      await this.faqModel.findByIdAndDelete(new Types.ObjectId(id)).exec();

      return { message: "FAQ deleted successfully" };
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new BadRequestException("Failed to delete FAQ");
    }
  }

  /**
   * Get FAQs by category (public endpoint)
   */
  async getFaqsByCategory(
    category?: string,
    page?: number,
    limit?: number
  ): Promise<FaqListDto> {
    try {
      const filter: any = { is_active: true };

      if (category) {
        filter.category = category;
      }

      // Set default pagination values
      const currentPage = page || 1;
      const pageLimit = limit || 10;
      const skip = (currentPage - 1) * pageLimit;

      // Get total count for pagination metadata
      const total = await this.faqModel.countDocuments(filter);

      // Get paginated results
      const faqs = await this.faqModel
        .find(filter)
        .sort({ sort_order: -1, created_at: -1 })
        .skip(skip)
        .limit(pageLimit)
        .exec();

      const faqsResponse = faqs.map((faq) => this.mapToResponseDto(faq));

      // Calculate pagination metadata
      const total_pages = Math.ceil(total / pageLimit);
      const has_next = currentPage < total_pages;
      const has_prev = currentPage > 1;

      return {
        faqs: faqsResponse,
        total,
        page: currentPage,
        limit: pageLimit,
        total_pages,
        has_next,
        has_prev,
      };
    } catch (error) {
      throw new BadRequestException("Failed to retrieve FAQs");
    }
  }

  /**
   * Get FAQs grouped by category (public endpoint)
   */
  async getFaqsByCategoryWise(): Promise<CategoryWiseFaqListDto> {
    try {
      // Get all active FAQs
      const faqs = await this.faqModel
        .find({ is_active: true })
        .sort({ sort_order: -1, created_at: -1 })
        .exec();

      // Group FAQs by category
      const categoryMap = new Map<string, any[]>();
      let totalFaqs = 0;

      faqs.forEach((faq) => {
        const category = faq.category || "General";
        if (!categoryMap.has(category)) {
          categoryMap.set(category, []);
        }
        categoryMap.get(category)!.push(this.mapToResponseDto(faq));
        totalFaqs++;
      });

      // Convert map to array format
      const categories = Array.from(categoryMap.entries()).map(
        ([category, faqs]) => ({
          category,
          faqs,
          total: faqs.length,
        })
      );

      return {
        categories,
        total_categories: categories.length,
        total_faqs: totalFaqs,
      };
    } catch (error) {
      throw new BadRequestException("Failed to retrieve category-wise FAQs");
    }
  }

  /**
   * Reorder FAQs based on provided order
   */
  async reorderFaqs(
    reorderFaqDto: ReorderFaqDto,
    updatedBy?: string
  ): Promise<{ message: string }> {
    try {
      const { faqs } = reorderFaqDto;

      // Extract FAQ IDs from the provided data
      const faqIds = faqs.map((faq) => faq.id);

      // Verify all FAQ IDs exist
      const existingFaqs = await this.faqModel.find({
        _id: { $in: faqIds },
      });

      if (existingFaqs.length !== faqIds.length) {
        throw new BadRequestException("One or more FAQ IDs not found");
      }

      // Update sort_order for each FAQ based on the provided order numbers
      const updatePromises = faqs.map((faq) =>
        this.faqModel.updateOne(
          { _id: faq.id },
          {
            sort_order: faq.order,
            updated_by: updatedBy,
          }
        )
      );

      await Promise.all(updatePromises);

      return { message: "FAQs reordered successfully" };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException("Failed to reorder FAQs");
    }
  }

  /**
   * Map database document to response DTO
   */
  private mapToResponseDto(faq: FaqDocument): FaqResponseDto {
    return {
      _id: faq._id.toString(),
      question: faq.question,
      answer: faq.answer,
      category: faq.category,
      sort_order: faq.sort_order,
      is_active: faq.is_active,
      created_by: faq.created_by,
      updated_by: faq.updated_by,
      created_at: faq.created_at,
      updated_at: faq.updated_at,
    };
  }
}
