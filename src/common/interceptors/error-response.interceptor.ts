import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { Observable, throwError } from "rxjs";
import { catchError } from "rxjs/operators";
import { ApiErrorResponseDto } from "../dto/api-response.dto";

@Injectable()
export class ErrorResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      catchError((error) => {
        const response = context.switchToHttp().getResponse();

        let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
        let message = "Internal server error";
        let errors = null;

        if (error instanceof HttpException) {
          statusCode = error.getStatus();
          const errorResponse = error.getResponse();

          if (typeof errorResponse === "string") {
            message = errorResponse;
          } else if (
            typeof errorResponse === "object" &&
            errorResponse !== null
          ) {
            const errorObj = errorResponse as any;
            message = errorObj.message || error.message;
            errors = errorObj.errors || null;

            // Include transparency_issues if present
            if (errorObj.transparency_issues) {
              if (
                errors === null ||
                (typeof errors === "object" && !Array.isArray(errors))
              ) {
                errors = errors || {};
                (errors as any).transparency_issues =
                  errorObj.transparency_issues;
              } else {
                errors = {
                  original_errors: errors,
                  transparency_issues: errorObj.transparency_issues,
                };
              }
            }
          }
        } else if (error.name === "ValidationError") {
          statusCode = HttpStatus.BAD_REQUEST;
          message = "Validation failed";
          errors = error.details || error.message;
        } else if (error.name === "CastError") {
          statusCode = HttpStatus.BAD_REQUEST;
          message = "Invalid parameter format";
        } else if (error.code === 11000) {
          statusCode = HttpStatus.CONFLICT;
          message = "Duplicate entry found";
        } else {
          message = error.message || "Internal server error";
        }

        const errorResponse: ApiErrorResponseDto = {
          success: false,
          status_code: statusCode,
          message,
          errors,
          timestamp: new Date().toISOString(),
        };

        return throwError(() => new HttpException(errorResponse, statusCode));
      })
    );
  }
}
