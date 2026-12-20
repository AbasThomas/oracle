import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import type { Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '@oracle/shared';

@Catch(ZodError, AppError)
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: ZodError | AppError, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof ZodError) {
      return res.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Validation failed',
        issues: exception.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }

    return res.status(exception.statusCode).json({
      statusCode: exception.statusCode,
      message: exception.message,
      code: exception.code,
      details: exception.details,
    });
  }
}
