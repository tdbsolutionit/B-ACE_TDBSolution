import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { permissionForRequest } from '@bace/shared';
import { IS_PUBLIC, ROLES_KEY, AuthUser } from './auth';
import { PrismaService } from '../prisma/prisma.service';

type AccessTokenPayload = AuthUser & {
  tokenVersion: number;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  /** Kiểm tra tính hợp lệ của Token (từ Cookie) và quyền truy cập của User */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();

    const header = String(request.headers.authorization || '');
    const bearerToken = header.startsWith('Bearer ') ? header.slice(7) : '';
    const token = request.cookies?.accessToken || bearerToken;

    if (!token) {
      throw new UnauthorizedException('Chưa đăng nhập');
    }

    try {
      const payload = this.jwt.verify<AccessTokenPayload>(token, {
        secret: process.env.JWT_SECRET,
      });

      if (
        !payload.sub ||
        !payload.tenantId ||
        typeof payload.tokenVersion !== 'number'
      ) {
        throw new UnauthorizedException('Token không hợp lệ');
      }

      const user = await this.prisma.user.findFirst({
        where: {
          id: payload.sub,
          tenantId: payload.tenantId,
          status: 'active',
        },
        select: {
          id: true,
          tokenVersion: true,
        },
      });

      if (!user || user.tokenVersion !== payload.tokenVersion) {
        throw new UnauthorizedException(
          'Phiên đăng nhập đã hết hạn hoặc bị thu hồi',
        );
      }

      request.user = payload;

      const roles = this.reflector.getAllAndOverride<AuthUser['role'][]>(
        ROLES_KEY,
        [context.getHandler(), context.getClass()],
      );

      if (roles?.length && !roles.includes(payload.role)) {
        throw new ForbiddenException('Chỉ quản trị viên mới được thực hiện thao tác này');
      }

      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof ForbiddenException) {
        throw error;
      }
      throw new UnauthorizedException('Token không hợp lệ hoặc đã hết hạn');
    }
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly reflector = new Reflector();

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest();
    const requiredPermission = permissionForRequest(
      request.method,
      request.originalUrl || request.url || '',
    );
    if (!requiredPermission) return true;

    const user = request.user as AuthUser | undefined;
    if (!user?.permissions?.includes(requiredPermission)) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }

    return true;
  }
}
