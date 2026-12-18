import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from "@nestjs/common";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { ApiResponseDto, PaginationDto } from "../dto/api-response.dto";

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, ApiResponseDto<T>> {
  intercept(context: ExecutionContext, next: CallHandler): Observable<ApiResponseDto<T>> {
    const request = context.switchToHttp().getRequest();
    const response = context.switchToHttp().getResponse();
    
    return next.handle().pipe(
      map((data) => {
        // If data is already in the correct format, return as is
        if (data && typeof data === 'object' && 'success' in data) {
          return data;
        }

        // Handle different response types
        if (this.isPaginatedResponse(data)) {
          return this.formatPaginatedResponse(data, response.statusCode);
        }

        if (this.isListResponse(data)) {
          return this.formatListResponse(data, response.statusCode);
        }

        if (this.isDeleteResponse(data)) {
          return this.formatDeleteResponse(data, response.statusCode);
        }

        // Default single item response
        return this.formatSuccessResponse(data, response.statusCode);
      })
    );
  }

  private isPaginatedResponse(data: any): boolean {
    return data && 
           typeof data === 'object' && 
           ('data' in data || this.hasArrayProperty(data)) && 
           'total' in data && 
           'page' in data && 
           'limit' in data && 
           'total_pages' in data;
  }

  private isListResponse(data: any): boolean {
    return data && 
           typeof data === 'object' && 
           Array.isArray(data.data) && 
           'total' in data && 
           !('page' in data);
  }

  private isDeleteResponse(data: any): boolean {
    return data && 
           typeof data === 'object' && 
           'message' in data && 
           data.message && 
           data.message.toLowerCase().includes('deleted');
  }

  private hasArrayProperty(data: any): boolean {
    if (!data || typeof data !== 'object') return false;
    
    // Check if any property contains an array (excluding pagination metadata)
    const excludeKeys = ['total', 'page', 'limit', 'total_pages', 'has_next', 'has_prev', 'message'];
    return Object.keys(data).some(key => 
      !excludeKeys.includes(key) && Array.isArray(data[key])
    );
  }

  private getArrayData(data: any): any[] {
    if (Array.isArray(data.data)) return data.data;
    
    // Find the first array property (excluding pagination metadata)
    const excludeKeys = ['total', 'page', 'limit', 'total_pages', 'has_next', 'has_prev', 'message'];
    for (const [key, value] of Object.entries(data)) {
      if (!excludeKeys.includes(key) && Array.isArray(value)) {
        return value;
      }
    }
    
    return [];
  }

  private formatPaginatedResponse(data: any, statusCode: number): ApiResponseDto {
    const pagination: PaginationDto = {
      page: data.page || 1,
      limit: data.limit || 10,
      total: data.total || 0,
      total_pages: data.total_pages || 0,
      has_next: (data.page || 1) < (data.total_pages || 0),
      has_prev: (data.page || 1) > 1,
    };

    return {
      success: true,
      status_code: statusCode,
      message: data.message || "Data retrieved successfully",
      data: this.getArrayData(data),
      pagination,
      timestamp: new Date().toISOString(),
    };
  }

  private formatListResponse(data: any, statusCode: number): ApiResponseDto {
    return {
      success: true,
      status_code: statusCode,
      message: data.message || "Data retrieved successfully",
      data: data.data || [],
      timestamp: new Date().toISOString(),
      meta: {
        total: data.total || 0,
      },
    };
  }

  private formatDeleteResponse(data: any, statusCode: number): ApiResponseDto {
    return {
      success: true,
      status_code: statusCode,
      message: data.message || "Item deleted successfully",
      timestamp: new Date().toISOString(),
    };
  }

  private formatSuccessResponse(data: any, statusCode: number): ApiResponseDto {
    // Extract the actual data, removing wrapper properties
    let responseData = data;
    if (data && typeof data === 'object') {
      // If there's a 'data' property, use it
      if (data.data !== undefined) {
        responseData = data.data;
      } else {
        // Find the first non-metadata property that's not an array
        const excludeKeys = ['message', 'success', 'status_code', 'timestamp'];
        for (const [key, value] of Object.entries(data)) {
          if (!excludeKeys.includes(key) && !Array.isArray(value) && value !== null) {
            responseData = value;
            break;
          }
        }
      }
    }

    return {
      success: true,
      status_code: statusCode,
      message: data?.message || "Operation completed successfully",
      data: responseData,
      timestamp: new Date().toISOString(),
    };
  }
}
