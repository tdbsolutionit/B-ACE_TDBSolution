import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { InternalServerErrorException } from '@nestjs/common';
import { GlobalExceptionFilter } from '../src/common/filters/http-exception.filter';

test('500 responses hide internal exception messages and stack traces', () => {
  const marker = randomUUID();
  for (const exception of [new Error(marker), new InternalServerErrorException(marker)]) {
    let statusCode = 0;
    let responseBody: any;
    const response: any = {
      status(code: number) { statusCode = code; return this; },
      json(body: any) { responseBody = body; return this; },
    };
    const host: any = { switchToHttp: () => ({ getResponse: () => response }) };

    new GlobalExceptionFilter().catch(exception, host);

    assert.equal(statusCode, 500);
    assert.equal(responseBody.message, 'Đã có lỗi xảy ra trên hệ thống');
    assert.equal(JSON.stringify(responseBody).includes(marker), false);
    assert.equal('stack' in responseBody, false);
  }
});
