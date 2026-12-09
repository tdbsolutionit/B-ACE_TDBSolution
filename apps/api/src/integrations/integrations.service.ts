import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/auth';
import { OdooService, OdooConfig } from './odoo.service';
import { UpdateOdooConfigDto } from './dto/integrations.dto';
import { SmtpSecretService } from '../common/services/smtp-secret.service';

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly odooService: OdooService,
    private readonly secrets: SmtpSecretService,
  ) {}

  async getOdooConfig(user: AuthUser) {
    const integration = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.integration.findUnique({
        where: { tenantId_provider: { tenantId: user.tenantId, provider: 'odoo' } },
      }),
    );

    if (!integration) return null;
    const config = integration.config as any;
    
    return {
      url: config.url,
      db: config.db,
      username: config.username,
      passwordSet: Boolean(config.password),
      isActive: integration.isActive,
      lastSyncedAt: integration.lastSyncedAt,
      syncStatus: integration.syncStatus,
      errorMessage: integration.errorMessage ? 'Lần đồng bộ gần nhất gặp lỗi.' : null,
    };
  }

  async getActiveIntegrations(user: AuthUser) {
    const integrations = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.integration.findMany({
        where: { tenantId: user.tenantId, isActive: true },
      }),
    );

    return integrations.map((i) => {
      const config = i.config as any;
      return {
      provider: i.provider,
      config: { url: config.url, db: config.db, username: config.username, passwordSet: Boolean(config.password) },
    };
    });
  }

  async saveOdooConfig(user: AuthUser, dto: UpdateOdooConfigDto) {
    if (user.role?.toLowerCase() !== 'admin') {
      throw new ForbiddenException('Chỉ quản trị viên mới có quyền cập nhật cấu hình Odoo');
    }
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const existing = await tx.integration.findUnique({
        where: { tenantId_provider: { tenantId: user.tenantId, provider: 'odoo' } }
      });

      const existingPassword = (existing?.config as any)?.password;
      const suppliedPassword = dto.password?.trim();
      const finalPassword = suppliedPassword
        ? this.secrets.encrypt(suppliedPassword)
        : this.secrets.encryptIfNeeded(existingPassword);

      const config = { 
        url: dto.url, 
        db: dto.db, 
        username: dto.username, 
        ...(finalPassword ? { password: finalPassword } : {}),
      };
      
      await tx.integration.upsert({
        where: { tenantId_provider: { tenantId: user.tenantId, provider: 'odoo' } },
        update: { config, isActive: dto.isActive ?? true },
        create: { tenantId: user.tenantId, provider: 'odoo', config, isActive: dto.isActive ?? true },
      });
      return { success: true, passwordSet: Boolean(finalPassword) };
    });
  }

  async testOdooConnection(user: AuthUser, dto: UpdateOdooConfigDto) {
    if (user.role?.toLowerCase() !== 'admin') {
      throw new ForbiddenException('Chỉ quản trị viên mới có quyền kiểm tra kết nối Odoo');
    }
    const existing = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.integration.findUnique({
        where: { tenantId_provider: { tenantId: user.tenantId, provider: 'odoo' } },
        select: { config: true },
      }),
    );
    const savedPassword = (existing?.config as any)?.password;
    const password = dto.password?.trim() || this.secrets.decrypt(savedPassword) || '';
    const config: OdooConfig = { url: dto.url, db: dto.db, username: dto.username, password };
    try {
      await this.odooService.authenticate(config);
      return { success: true, message: 'Kết nối Odoo thành công.' };
    } catch {
      return { success: false, message: 'Không thể kết nối Odoo. Vui lòng kiểm tra cấu hình.' };
    }
  }

  async updateSyncStatus(user: AuthUser, status: string, errorMessage?: string) {
    return this.prisma.withTenant(user.tenantId, (tx) =>
      tx.integration.update({
        where: { tenantId_provider: { tenantId: user.tenantId, provider: 'odoo' } },
        data: {
          syncStatus: status,
          lastSyncedAt: status === 'success' ? new Date() : undefined,
          errorMessage: errorMessage || null,
        },
      }),
    );
  }

  async logSync(user: AuthUser, integrationId: string, action: string, status: string, message: string) {
    return this.prisma.withTenant(user.tenantId, (tx) =>
      tx.integrationLog.create({
        data: {
          integrationId,
          action,
          status,
          message,
        },
      }),
    );
  }
}
