import { Global, Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { ResponseInterceptor } from "./response.interceptor";
import { ErrorResponseInterceptor } from "./error-response.interceptor";

// @Global()
@Module({
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ErrorResponseInterceptor,
    },
  ],
})
export class GlobalInterceptorsModule {}


