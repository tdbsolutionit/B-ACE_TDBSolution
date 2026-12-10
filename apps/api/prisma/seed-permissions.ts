import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PERMISSION_CATALOG } from '@bace/shared';

const prisma = new PrismaClient();

function assertLocalDatabaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error('DATABASE_URL is required');

  const url = new URL(value);
  const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
  if (
    !localHosts.has(url.hostname) ||
    url.port !== '5433' ||
    url.pathname !== '/bace'
  ) {
    throw new Error('Permission initialization is restricted to local database bace on port 5433');
  }
}

async function main() {
  assertLocalDatabaseUrl();

  const tenants = await prisma.$queryRaw<Array<{ id: string }>>`SELECT id FROM tenants`;
  const adminRoles: Array<{ id: string; tenantId: string }> = [];

  for (const tenant of tenants) {
    const roles = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;
      return tx.role.findMany({
        where: {
          tenantId: tenant.id,
          OR: [
            { name: { equals: 'admin', mode: 'insensitive' } },
            { name: { equals: 'Quản trị viên', mode: 'insensitive' } },
            { users: { some: { role: 'admin' } } },
          ],
        },
        select: { id: true, tenantId: true },
      });
    });
    adminRoles.push(...roles);
  }

  if (adminRoles.length === 0) {
    throw new Error('No tenant admin role found; permission data was not changed');
  }

  const permissions = await Promise.all(
    PERMISSION_CATALOG.map((permission) =>
      prisma.permission.upsert({
        where: { code: permission.code },
        update: { module: permission.module, description: permission.description },
        create: permission,
        select: { id: true },
      }),
    ),
  );

  let newAssignments = 0;
  let invalidatedUsers = 0;

  for (const role of adminRoles) {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${role.tenantId}, true)`;
      const result = await tx.rolePermission.createMany({
        data: permissions.map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
        })),
        skipDuplicates: true,
      });
      newAssignments += result.count;

      if (result.count > 0) {
        const revoked = await tx.user.updateMany({
          where: { tenantId: role.tenantId, roleId: role.id },
          data: { tokenVersion: { increment: 1 }, hashedRefreshToken: null },
        });
        invalidatedUsers += revoked.count;
      }
    });
  }

  console.log(`Permission catalog ready: ${PERMISSION_CATALOG.length} entries`);
  console.log(`Admin roles initialized: ${adminRoles.length}`);
  console.log(`New role assignments: ${newAssignments}`);
  console.log(`Admin sessions revoked: ${invalidatedUsers}`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : 'Permission initialization failed');
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
