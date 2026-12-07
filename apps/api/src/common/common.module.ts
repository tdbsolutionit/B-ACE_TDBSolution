import { Global, Module } from '@nestjs/common';
import { EmailService } from './services/email.service';
import { SmtpSecretService } from './services/smtp-secret.service';

@Global()
@Module({
  providers: [EmailService, SmtpSecretService],
  exports: [EmailService, SmtpSecretService],
})
export class CommonModule {}
