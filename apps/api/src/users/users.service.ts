import { ForbiddenException, ConflictException, Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, scope } from '../common/auth';
import { UserDto, MeDto } from './dto/users.dto';
import { legacyRoleFor } from './users.helper';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private async lockTenantForAdminChange(tx: any, tenantId: string) {
    await tx.$queryRaw`SELECT id FROM tenants WHERE id = ${tenantId} FOR UPDATE`;
  }

  private async ensureAnotherActiveAdmin(tx: any, tenantId: string, userId: string) {
    const activeAdminCount = await tx.user.count({
      where: {
        tenantId,
        role: 'admin',
        status: 'active',
        id: { not: userId },
      },
    });

    if (activeAdminCount === 0) {
      throw new ConflictException('Không thể hạ quyền, vô hiệu hóa hoặc xóa quản trị viên hoạt động cuối cùng của tenant.');
    }
  }

  async list(user: AuthUser) {
    return this.prisma.withTenant(user.tenantId, (tx) =>
      tx.user.findMany({
        where: scope(user.tenantId),
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          roleId: true,
          teamId: true,
          roleRef: { select: { id: true, name: true } },
          team: { select: { id: true, name: true } },
          phone: true,
          status: true,
          createdAt: true,
        },
      }),
    );
  }

  async create(user: AuthUser, dto: UserDto) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const normalizedEmail = dto.email.toLowerCase();

      const emailExists = await tx.user.findFirst({
        where: {
          tenantId: user.tenantId,
          email: normalizedEmail,
        },
      });

      if (emailExists) {
        throw new ConflictException('Email này đã được sử dụng bởi nhân viên khác.');
      }

      const temporaryPassword = dto.password === undefined
        ? randomBytes(32).toString('base64url')
        : undefined;
      const passwordHash = await bcrypt.hash(dto.password ?? temporaryPassword!, 10);

      let roleId = dto.roleId;
      let legacyRole: 'admin' | 'manager' | 'sales' = dto.role ?? 'sales';

      if (!roleId) {
        const fallbackName =
          legacyRole === 'admin'
            ? 'Quản trị viên'
            : legacyRole === 'manager'
              ? 'Quản lý'
              : 'Nhân viên Sales';
        const fallbackRole = await tx.role.findFirst({
          where: { tenantId: user.tenantId, name: fallbackName },
        });
        if (!fallbackRole) {
          throw new ForbiddenException('Không tìm thấy vai trò mặc định. Vui lòng chọn vai trò cụ thể.');
        }
        roleId = fallbackRole.id;
      } else {
        const role = await tx.role.findFirst({
          where: { id: roleId, tenantId: user.tenantId },
        });
        if (!role) throw new ForbiddenException('Vai trò không tồn tại');
        legacyRole = legacyRoleFor(role.name);
      }

      const createdUser = await tx.user.create({
        data: {
          tenantId: user.tenantId,
          name: dto.name,
          email: normalizedEmail,
          passwordHash,
          role: legacyRole,
          roleId,
          teamId: dto.teamId ?? null,
          phone: dto.phone,
          status: dto.status ?? 'active',
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          roleId: true,
          teamId: true,
          roleRef: { select: { id: true, name: true } },
          team: { select: { id: true, name: true } },
          phone: true,
          status: true,
          createdAt: true,
        },
      });
      return temporaryPassword
        ? { ...createdUser, temporaryPassword }
        : createdUser;
    });
  }

  async updateMe(user: AuthUser, dto: MeDto) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const data: { name?: string; phone?: string; passwordHash?: string } = {};
      if (dto.name) data.name = dto.name;
      if (dto.phone !== undefined) data.phone = dto.phone;
      if (dto.password) data.passwordHash = await bcrypt.hash(dto.password, 10);
      
      return tx.user.update({
        where: { id: user.sub },
        data,
        select: { id: true, name: true, email: true, role: true, phone: true, status: true },
      });
    });
  }

  async update(user: AuthUser, id: string, dto: UserDto) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      await this.lockTenantForAdminChange(tx, user.tenantId);
      const existingUser = await tx.user.findFirstOrThrow({
        where: scope(user.tenantId, { id }),
        select: { role: true, roleId: true, status: true },
      });

      const data: Record<string, unknown> = {
        name: dto.name,
        phone: dto.phone,
        status: dto.status,
      };

      if (dto.email) {
        const normalizedEmail = dto.email.toLowerCase();
        const emailExists = await tx.user.findFirst({
          where: {
            tenantId: user.tenantId,
            email: normalizedEmail,
            id: { not: id },
          },
        });

        if (emailExists) {
          throw new ConflictException('Email này đã được sử dụng bởi nhân viên khác.');
        }
        data.email = normalizedEmail;
      }

      if (dto.password) {
        data.passwordHash = await bcrypt.hash(dto.password, 10);
      }

      let roleChanged = false;
      if (dto.roleId) {
        const role = await tx.role.findFirst({
          where: { id: dto.roleId, tenantId: user.tenantId },
        });
        if (!role) throw new ForbiddenException('Vai trò không tồn tại');
        data.roleId = role.id;
        data.role = legacyRoleFor(role.name);
        roleChanged = existingUser.roleId !== role.id || existingUser.role !== data.role;
      } else if (dto.role) {
        data.role = dto.role;
        roleChanged = existingUser.role !== dto.role;
      }

      const nextRole = (data.role as string | undefined) ?? existingUser.role;
      const nextStatus = dto.status ?? existingUser.status;
      if (
        existingUser.role === 'admin' &&
        existingUser.status === 'active' &&
        (nextRole !== 'admin' || nextStatus !== 'active')
      ) {
        await this.ensureAnotherActiveAdmin(tx, user.tenantId, id);
      }

      const statusChanged = dto.status !== undefined && dto.status !== existingUser.status;
      if (roleChanged || statusChanged) {
        data.tokenVersion = { increment: 1 };
        data.hashedRefreshToken = null;
      }

      if (dto.teamId !== undefined) {
        data.teamId = dto.teamId ?? null;
      }

      return tx.user.update({
        where: { id },
        data,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          roleId: true,
          teamId: true,
          roleRef: { select: { id: true, name: true } },
          team: { select: { id: true, name: true } },
          phone: true,
          status: true,
          createdAt: true,
        },
      });
    });
  }

  async remove(user: AuthUser, id: string) {
    if (id === user.sub) throw new ForbiddenException('Không thể xoá chính mình');
    
    await this.prisma.withTenant(user.tenantId, async (tx) => {
      await this.lockTenantForAdminChange(tx, user.tenantId);
      const existingUser = await tx.user.findFirstOrThrow({
        where: scope(user.tenantId, { id }),
        select: { role: true, status: true },
      });
      if (existingUser.role === 'admin' && existingUser.status === 'active') {
        await this.ensureAnotherActiveAdmin(tx, user.tenantId, id);
      }
      await tx.user.delete({ where: { id } });
    });
    return { ok: true };
  }
}
