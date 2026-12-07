import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/auth';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { EmailService } from '../common/services/email.service';
import { SmtpSecretService } from '../common/services/smtp-secret.service';

const tenantProfileSelect = {
  id: true,
  name: true,
  slug: true,
  taxCode: true,
  email: true,
  phone: true,
  website: true,
  address: true,
  logoUrl: true,
  bankName: true,
  bankAccount: true,
  bankOwner: true,
  smtpHost: true,
  smtpPort: true,
  smtpUser: true,
  smtpPass: true,
  smtpFromName: true,
  directorName: true,
  quoteTerms: true,
  quoteNotes: true,
  quoteUnit: true,
  timezone: true,
  currency: true,
  language: true,
  dateFormat: true,
} as const;

function publicTenantProfile<T extends { smtpPass?: string | null }>(tenant: T) {
  const { smtpPass, ...profile } = tenant;
  return { ...profile, smtpPassSet: Boolean(smtpPass) };
}

@Injectable()
export class TenantsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly smtpSecrets: SmtpSecretService,
  ) {}

  async getProfile(user: AuthUser) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      select: tenantProfileSelect,
    });
    return publicTenantProfile(tenant);
  }

  async updateProfile(user: AuthUser, dto: UpdateTenantDto) {
    const isAdmin = user.role?.toLowerCase() === 'admin';
    if (!isAdmin) {
      throw new ForbiddenException('Chỉ quản trị viên mới có quyền cập nhật thông tin công ty');
    }

    const existing = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      select: { smtpPass: true },
    });
    const suppliedSmtpPass = dto.smtpPass?.trim();
    const smtpPassToStore = suppliedSmtpPass
      ? this.smtpSecrets.encrypt(suppliedSmtpPass)
      : this.smtpSecrets.encryptIfNeeded(existing.smtpPass);

    const tenant = await this.prisma.tenant.update({
      where: { id: user.tenantId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.taxCode !== undefined ? { taxCode: dto.taxCode.trim() } : {}),
        ...(dto.email !== undefined ? { email: dto.email.trim() } : {}), 
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
        ...(dto.website !== undefined ? { website: dto.website.trim() } : {}),
        ...(dto.address !== undefined ? { address: dto.address.trim() } : {}),
        ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl.trim() } : {}),
        ...(dto.bankName !== undefined ? { bankName: dto.bankName.trim() } : {}),
        ...(dto.bankAccount !== undefined ? { bankAccount: dto.bankAccount.trim() } : {}),
        ...(dto.bankOwner !== undefined ? { bankOwner: dto.bankOwner.trim() } : {}),
        ...(dto.directorName !== undefined ? { directorName: dto.directorName.trim() } : {}),
        ...(dto.quoteTerms !== undefined ? { quoteTerms: dto.quoteTerms.trim() } : {}),
        ...(dto.quoteNotes !== undefined ? { quoteNotes: dto.quoteNotes.trim() } : {}),
        ...(dto.quoteUnit !== undefined ? { quoteUnit: dto.quoteUnit.trim() } : {}),
        ...(dto.timezone !== undefined ? { timezone: dto.timezone.trim() } : {}), 
        ...(dto.currency !== undefined ? { currency: dto.currency.trim() } : {}), 
        ...(dto.language !== undefined ? { language: dto.language.trim() } : {}), 
        ...(dto.dateFormat !== undefined ? { dateFormat: dto.dateFormat.trim() } : {}), 
        ...(dto.smtpHost !== undefined ? { smtpHost: dto.smtpHost.trim() } : {}),
        ...(dto.smtpPort !== undefined ? { smtpPort: dto.smtpPort } : {}),
        ...(dto.smtpUser !== undefined ? { smtpUser: dto.smtpUser.trim() } : {}),
        ...(dto.smtpFromName !== undefined ? { smtpFromName: dto.smtpFromName.trim() } : {}),
        ...(smtpPassToStore !== undefined ? { smtpPass: smtpPassToStore } : {}),
      },
      select: tenantProfileSelect,
    });
    return publicTenantProfile(tenant);
  }

  async testEmail(user: AuthUser, dto: Partial<UpdateTenantDto>) {
    this.assertAdmin(user);

    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: user.tenantId },
      select: {
        smtpHost: true,
        smtpPort: true,
        smtpUser: true,
        smtpPass: true,
        smtpFromName: true,
      },
    });

    return this.emailService.testConnection({
      ...tenant,
      ...(dto.smtpUser?.trim() ? { smtpUser: dto.smtpUser.trim() } : {}),
      ...(dto.smtpPass?.trim() ? { smtpPass: dto.smtpPass.trim() } : {}),
      ...(dto.smtpFromName?.trim() ? { smtpFromName: dto.smtpFromName.trim() } : {}),
    });
  }

  private assertAdmin(user: AuthUser) {
    if (user.role?.toLowerCase() !== 'admin') {
      throw new ForbiddenException('Chỉ quản trị viên mới có quyền cấu hình email');
    }
  }
}
