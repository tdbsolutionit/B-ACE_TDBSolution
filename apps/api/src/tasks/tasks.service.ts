import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { AuthUser, owned, scope } from '../common/auth';
import { logActivity } from '../common/activity';
import { TaskDto, UpdateTaskDto } from './dto/tasks.dto';
import { PRIORITY, dueFlags } from './tasks.helper';
import { EmailService } from '../common/services/email.service';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly emailService: EmailService,
  ) {}

  async list(user: AuthUser) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const rows = await tx.task.findMany({
        where: owned(user),
        orderBy: [{ status: 'asc' }, { dueDate: 'asc' }],
      });
      const users = await tx.user.findMany({
        where: scope(user.tenantId),
        select: { id: true, name: true },
      });
      const names = new Map(users.map((item) => [item.id, item.name]));
      const customers = await tx.customer.findMany({
        where: scope(user.tenantId),
        select: { id: true, name: true },
      });
      const customerNames = new Map(customers.map((item) => [item.id, item.name]));

      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        dueDate: row.dueDate ? row.dueDate.toISOString() : null,
        priority: row.priority,
        priorityLabel: PRIORITY[row.priority],
        status: row.status,
        done: row.status === 'done',
        assignedTo: row.assignedTo,
        assigneeName: row.assignedTo ? names.get(row.assignedTo) ?? null : null,
        ...dueFlags(row.status, row.dueDate),
        customer:
          row.relatedType === 'customer' && row.relatedId
            ? customerNames.get(row.relatedId) ?? 'Nội bộ'
            : 'Nội bộ',
        relatedType: row.relatedType,
        relatedId: row.relatedId,
      }));
    });
  }

  async create(user: AuthUser, dto: TaskDto) {
    const created = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const row = await tx.task.create({
        data: {
          tenantId: user.tenantId,
          title: dto.title.trim(),
          description: dto.description,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : new Date(),
          priority: dto.priority ?? 'medium',
          relatedType: dto.relatedType,
          relatedId: dto.relatedId,
          assignedTo: dto.assignedTo
            ? (await tx.user.findFirstOrThrow({ where: scope(user.tenantId, { id: dto.assignedTo }) })).id
            : user.sub,
          createdBy: user.sub,
        },
      });
      await logActivity(tx, user, {
        type: 'task',
        subject: 'Tạo công việc',
        content: row.title,
        relatedType: dto.relatedType,
        relatedId: dto.relatedId,
      });
      return row;
    });

    this.realtime.emit(
      'task:created',
      {
        id: created.id,
        title: created.title,
        priority: created.priority,
        assignedTo: created.assignedTo,
      },
      { tenantId: user.tenantId, userId: created.assignedTo ?? undefined },
    );

    if (created.assignedTo) {
      this.sendTaskEmail(user.tenantId, created);
    }

    return created;
  }

  async update(user: AuthUser, id: string, dto: UpdateTaskDto) {
    const updated = await this.prisma.withTenant(user.tenantId, async (tx) => {
      await tx.task.findFirstOrThrow({ where: owned(user, { id }) });

      const assignedTo = dto.assignedTo?.trim();
      if (assignedTo) {
        await tx.user.findFirstOrThrow({
          where: scope(user.tenantId, { id: assignedTo }),
          select: { id: true },
        });
      }

      const data: any = {};
      if (dto.title !== undefined) data.title = dto.title.trim();
      if (dto.description !== undefined) data.description = dto.description;
      if (dto.dueDate !== undefined) data.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
      if (dto.priority !== undefined) data.priority = dto.priority;
      if (dto.relatedType !== undefined) data.relatedType = dto.relatedType;
      if (dto.relatedId !== undefined) data.relatedId = dto.relatedId;
      if (dto.assignedTo !== undefined) data.assignedTo = assignedTo || null;
      if (dto.status !== undefined) data.status = dto.status;

      return tx.task.update({ where: { id }, data });
    });

    this.realtime.emit(
      'task:updated',
      {
        id: updated.id,
        title: updated.title,
        status: updated.status,
      },
      { tenantId: user.tenantId, userId: updated.assignedTo ?? undefined },
    );

    return updated;
  }

  private async sendTaskEmail(tenantId: string, task: any) {
    try {
      const tenant = await this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { smtpHost: true, smtpPort: true, smtpUser: true, smtpPass: true, smtpFromName: true },
      });
      if (!tenant || !tenant.smtpUser || !tenant.smtpPass) return;

      const assignee = await this.prisma.user.findUnique({ where: { id: task.assignedTo } });
      if (!assignee || !assignee.email) return;

      const priorityText = PRIORITY[task.priority] || task.priority;
      const dateText = task.dueDate ? new Date(task.dueDate).toLocaleDateString('vi-VN') : 'Không có';

      const htmlContent = `
        <h3>Xin chào ${assignee.name},</h3>
        <p>Bạn vừa được giao một công việc mới trên hệ thống:</p>
        <ul>
          <li><strong>Công việc:</strong> ${task.title}</li>
          <li><strong>Độ ưu tiên:</strong> ${priorityText}</li>
          <li><strong>Hạn chót:</strong> ${dateText}</li>
        </ul>
        <p>Vui lòng truy cập hệ thống CRM để xem chi tiết và xử lý.</p>
      `;

      await this.emailService.sendNotification(
        tenant,
        assignee.email,
        `[CRM] Công việc mới: ${task.title}`,
        htmlContent,
      );
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      const safeCode = typeof code === 'string' && /^[A-Z0-9_-]{1,40}$/i.test(code)
        ? code
        : 'EMAIL_SEND_FAILED';
      console.error(`Lỗi gửi email thông báo task [${safeCode}]`);
    }
  }

  async getTaskStatsByUser(tenantId: string) {
    return this.prisma.withTenant(tenantId, async (tx) => {
      const users = await tx.user.findMany({
        where: scope(tenantId, { status: 'active' }), 
        select: { id: true, name: true, email: true },
      });

      const stats = await Promise.all(
        users.map(async (u) => {
          const [pending, done] = await Promise.all([
            tx.task.count({ where: { tenantId, assignedTo: u.id, status: 'pending' } }),
            tx.task.count({ where: { tenantId, assignedTo: u.id, status: 'done' } }),
          ]);
          return { user: u, pending, done, total: pending + done };
        })
      );

      return stats;
    });
  }
}
