import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(`Lỗi hệ thống [${exception instanceof HttpException ? `HTTP_${status}` : 'INTERNAL_SERVER_ERROR'}]`);
    }

    const exceptionResponse = exception instanceof HttpException ? exception.getResponse() : null;
    
    let message = 'Đã có lỗi xảy ra trên hệ thống';
    let errorCode = 'INTERNAL_SERVER_ERROR';

    if (status < HttpStatus.INTERNAL_SERVER_ERROR && typeof exceptionResponse === 'object' && exceptionResponse !== null) {
      message = (exceptionResponse as any).message || message;
      const resError = (exceptionResponse as any).error;
      
      if ((exceptionResponse as any).errorCode) {
        errorCode = (exceptionResponse as any).errorCode;
      } else if (resError && typeof resError === 'string') {
        errorCode = resError.toUpperCase().replace(/\s+/g, '_');
      }
    }

    response.status(status).json({
      statusCode: status,
      message,
      errorCode,
      timestamp: new Date().toISOString(),
    });
  }
}
