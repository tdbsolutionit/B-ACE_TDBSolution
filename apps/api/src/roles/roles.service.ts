import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/auth';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRolePermissionsDto } from './dto/update-role-permissions.dto';

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdmin(user: AuthUser) {
    if (user.role?.toLowerCase() !== 'admin') {
      throw new ForbiddenException('Chỉ quản trị viên mới có quyền quản lý vai trò');
    }
  }

  async list(user: AuthUser) {
    const roles = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.role.findMany({
        where: { tenantId: user.tenantId },
        include: {
          permissions: {
            include: { permission: true },
          },
        },
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      }),
    );

    return roles.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      permissionCodes: r.permissions.map((p) => p.permission.code),
    }));
  }

  async updatePermissions(user: AuthUser, id: string, dto: UpdateRolePermissionsDto) {
    this.assertAdmin(user);
    const codes = [...new Set(Array.isArray(dto.permissions) ? dto.permissions : [])];

    const count = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const role = await tx.role.findFirst({
        where: { id, tenantId: user.tenantId },
        select: { id: true },
      });
      if (!role) throw new NotFoundException('Không tìm thấy vai trò');

      const perms = await tx.permission.findMany({
        where: { code: { in: codes } },
        select: { id: true },
      });
      if (perms.length !== codes.length) {
        throw new BadRequestException('Danh sách quyền chứa mã không hợp lệ');
      }

      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      if (perms.length > 0) {
        await tx.rolePermission.createMany({
          data: perms.map((p) => ({ roleId: id, permissionId: p.id })),
          skipDuplicates: true,
        });
      }

      await tx.user.updateMany({
        where: { tenantId: user.tenantId, roleId: id },
        data: { tokenVersion: { increment: 1 }, hashedRefreshToken: null },
      });

      return perms.length;
    });

    return { success: true, count };
  }

  async create(user: AuthUser, dto: CreateRoleDto) {
    this.assertAdmin(user);
    const name = dto.name.trim();

    const existing = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.role.findFirst({
        where: { tenantId: user.tenantId, name },
      }),
    );
    if (existing) throw new ConflictException('Vai trò này đã tồn tại');

    const role = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.role.create({
        data: {
          tenantId: user.tenantId,
          name,
          description: dto.description?.trim() || null,
          isSystem: false,
        },
      }),
    );

    const codes = Array.isArray(dto.permissionCodes) ? dto.permissionCodes : [];
    let permissionCodes: string[] = [];

    if (codes.length > 0) {
      const perms = await this.prisma.permission.findMany({
        where: { code: { in: codes } },
        select: { id: true, code: true },
      });
      if (perms.length > 0) {
        await this.prisma.withTenant(user.tenantId, (tx) =>
          tx.rolePermission.createMany({
            data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })),
            skipDuplicates: true,
          }),
        );
        permissionCodes = perms.map((p) => p.code);
      }
    }

    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      permissionCodes,
    };
  }

  async remove(user: AuthUser, id: string) {
    this.assertAdmin(user);
    const role = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.role.findFirst({ where: { id, tenantId: user.tenantId } }),
    );
    if (!role) throw new NotFoundException('Không tìm thấy vai trò');
    if (role.isSystem) throw new ConflictException('Không thể xóa vai trò hệ thống');

    const userCount = await this.prisma.withTenant(user.tenantId, (tx) =>
      tx.user.count({ where: { roleId: id, tenantId: user.tenantId } }),
    );
    if (userCount > 0) {
      throw new ConflictException(
        `Có ${userCount} người dùng đang dùng vai trò này. Chuyển họ sang vai trò khác trước.`,
      );
    }

    await this.prisma.withTenant(user.tenantId, async (tx) => {
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await tx.role.delete({ where: { id } });
    });

    return { success: true };
  }

  async getAllPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { code: 'asc' }],
    });
  }
}
