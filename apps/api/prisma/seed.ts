import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PERMISSION_CATALOG } from '@bace/shared';

const prisma = new PrismaClient();

const PERMISSIONS = PERMISSION_CATALOG;

const STAGES = [
  { name: 'Tiếp cận', color: '#3b82f6', orderIndex: 1, isWon: false, isLost: false },
  { name: 'Đàm phán', color: '#eab308', orderIndex: 2, isWon: false, isLost: false },
  { name: 'Đề xuất', color: '#a855f7', orderIndex: 3, isWon: false, isLost: false },
  { name: 'Thắng (Won)', color: '#22c55e', orderIndex: 4, isWon: true, isLost: false },
  { name: 'Thua (Lost)', color: '#ef4444', orderIndex: 5, isWon: false, isLost: true },
];

async function main() {
  console.log('Bắt đầu seed dữ liệu...');

  const tenant = await prisma.tenant.upsert({
    where: { slug: 'b-ace' },
    update: {},
    create: {
      name: 'B-ACE',
      slug: 'b-ace',
    },
  });

  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: p.code },
      update: {},
      create: p,
    });
  }

  for (const s of STAGES) {
    const existingStage = await prisma.stage.findFirst({
      where: {
        tenantId: tenant.id,
        name: s.name,
      },
    });

    if (!existingStage) {
      await prisma.stage.create({
        data: {
          ...s,
          tenantId: tenant.id,
        },
      });
    }
  }

  const role = await prisma.role.upsert({
    where: {
      tenantId_name: {
        tenantId: tenant.id,
        name: 'admin',
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'admin',
      description: 'Quản trị viên hệ thống',
      isSystem: true,
    },
  });

  for (const p of PERMISSIONS) {
    const permission = await prisma.permission.findUniqueOrThrow({
      where: { code: p.code },
    });

    await prisma.rolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: role.id,
        permissionId: permission.id,
      },
    });
  }

  const email = 'admin@b-ace.vn';
  const passwordHash = await bcrypt.hash('password', 10);

  await prisma.user.upsert({
    where: {
      tenantId_email: {
        tenantId: tenant.id,
        email,
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Administrator',
      email,
      passwordHash,
      role: 'admin',
      status: 'active',
      roleId: role.id,
    },
  });

  console.log('Seed thành công!');
  console.log('Tenant:', tenant.name);
  console.log('Admin email:', email);
  console.log('Admin password: password');
}

main()
  .catch((e) => {
    console.error('Seed thất bại:', e);
    throw e;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
