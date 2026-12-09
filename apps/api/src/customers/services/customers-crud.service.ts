import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../../realtime/realtime.service';
import { AuthUser, owned, scope } from '../../common/auth';
import { logActivity } from '../../common/activity';
import { CustomerDto, CustomerPatchDto } from '../dto/customer.dto';
import { CustomerStatus } from '@prisma/client';
import { CustomerHelperService } from './customer-helper.service';
import { scoreLead } from '../lead-scoring';
import { 
  CustomerHasActiveProjectsException, 
  DuplicateCustomerException 
} from '../../common/exceptions/customer.exception';

@Injectable()
export class CustomersCrudService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly helper: CustomerHelperService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async list(user: AuthUser, q?: string, status?: string, tab?: string, page: number = 1, limit: number = 20, sortBy: string = 'createdAt', sortOrder: 'asc' | 'desc' = 'desc', contactFilter?: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const conditions: any[] = [];
      if (status) conditions.push({ status: status as CustomerStatus }); 
      if (q) {
        conditions.push({
          OR: [
            { name: { contains: q, mode: 'insensitive' as const } },
            { company: { contains: q, mode: 'insensitive' as const } },
            { email: { contains: q, mode: 'insensitive' as const } },
            { phone: { contains: q, mode: 'insensitive' as const } },
            { taxCode: { contains: q, mode: 'insensitive' as const } },
            { code: { contains: q, mode: 'insensitive' as const } },
            { shortCode: { contains: q, mode: 'insensitive' as const } },
          ],
        });
      }
      const noEmail = {
        AND: [
          { OR: [{ email: null }, { email: '' }] },
          { OR: [{ contactEmail: null }, { contactEmail: '' }] },
        ],
      };
      const noPhone = {
        AND: [
          { OR: [{ phone: null }, { phone: '' }] },
          { OR: [{ contactPhone: null }, { contactPhone: '' }] },
        ],
      };
      if (contactFilter === 'missing-email') conditions.push(noEmail);
      if (contactFilter === 'missing-phone') conditions.push(noPhone);
      if (contactFilter === 'missing-contact') conditions.push({ AND: [noEmail, noPhone] });

      const baseWhere = owned(user, { ...(conditions.length > 0 ? { AND: conditions } : {}) });
      const tabWhere = {
        ...(tab === 'lead' ? { status: CustomerStatus.lead } : {}),
        ...(tab === 'customer' ? { status: CustomerStatus.active } : {}),
        ...(tab === 'has_opp' ? { opportunities: { some: {} } } : {}),
      };

      let orderByClause: any = {};
      
      if (sortBy === 'oppCount') {
        orderByClause.opportunities = { _count: sortOrder };
      } else {
        const allowedFields = ['name', 'code', 'status', 'createdAt', 'company', 'email', 'phone'];
        const safeSortBy = allowedFields.includes(sortBy) ? sortBy : 'createdAt';
        orderByClause[safeSortBy] = sortOrder;
      }

      const [rows, totalCount, leadCount, activeCount, hasOppCount] = await Promise.all([
        tx.customer.findMany({
          where: { ...baseWhere, ...tabWhere },
          skip: (Number(page) - 1) * Number(limit),
          take: Number(limit),
          orderBy: orderByClause,
          include: { opportunities: { select: { id: true, status: true, stage: { select: { name: true } } } } },
        }),
        tx.customer.count({ where: { ...baseWhere, ...tabWhere } }),
        tx.customer.count({ where: { ...baseWhere, status: 'lead' } }),
        tx.customer.count({ where: { ...baseWhere, status: 'active' } }),
        tx.customer.count({ where: { ...baseWhere, opportunities: { some: {} } } }),
      ]);

      const users = await tx.user.findMany({ where: scope(user.tenantId), select: { id: true, name: true } });
      const names = new Map(users.map((item) => [item.id, item.name]));
      const leadRows = rows.filter((row) => row.status === CustomerStatus.lead);
      const leadIds = leadRows.map((row) => row.id);
      const [activities, emailClicks] = leadIds.length
        ? await Promise.all([
          tx.activity.groupBy({
            by: ['relatedId'],
            where: scope(user.tenantId, { relatedType: 'customer', relatedId: { in: leadIds } }),
            _max: { createdAt: true },
          }),
          tx.marketingRecipient.groupBy({
            by: ['customerId'],
            where: scope(user.tenantId, {
              customerId: { in: leadIds },
              clickedAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
            }),
            _max: { clickedAt: true },
          }),
        ])
        : [[], []];
      const lastActivity = new Map(activities.map((item) => [item.relatedId, item._max.createdAt]));
      const lastEmailClick = new Map(emailClicks.map((item) => [item.customerId, item._max.clickedAt]));

      return {
        data: rows.map((row) => {
          const customer = this.helper.present(row, names);
          if (row.status !== CustomerStatus.lead) return customer;
          const priority = scoreLead({
            createdAt: row.createdAt,
            email: row.email || row.contactEmail,
            phone: row.phone || row.contactPhone,
            openOpportunityCount: customer.openOppCount,
            lastActivityAt: lastActivity.get(row.id),
            lastEmailClickAt: lastEmailClick.get(row.id),
          });
          return { ...customer, leadPriorityScore: priority.score, leadPriorityBand: priority.band, leadPriorityReasons: priority.reasons };
        }),
        meta: {
          total: totalCount,
          page,
          limit,
          totalPages: Math.ceil(totalCount / limit) || 1,
          stats: { lead: leadCount, active: activeCount, hasOpp: hasOppCount }
        }
      };
    });
  }

  async create(user: AuthUser, dto: CustomerDto & { forceCreate?: boolean }) {
    const result = await this.prisma.withTenant(user.tenantId, async (tx) => {
      if (!dto.forceCreate && (dto.phone || dto.email)) {
        const existing = await tx.customer.findFirst({
          where: {
            tenantId: user.tenantId,
            OR: [
              dto.phone ? { phone: dto.phone } : undefined,
              dto.email ? { email: dto.email } : undefined,
            ].filter(Boolean) as any,
          },
        });

        if (existing) {
          throw new DuplicateCustomerException();
        }
      }

      const { code, shortCode } = await this.helper.generateNextCode(tx, user.tenantId);

      const created = await tx.customer.create({
        data: {
          tenantId: user.tenantId,
          code,
          shortCode,
          name: dto.name.trim(),
          company: this.helper.blank(dto.company),
          phone: this.helper.blank(dto.phone),
          email: this.helper.blank(dto.email),
          address: this.helper.blank(dto.address),
          taxCode: this.helper.blank(dto.taxCode),
          industry: this.helper.blank(dto.industry),
          contactName: this.helper.blank(dto.contactName),
          contactPhone: this.helper.blank(dto.contactPhone),
          contactEmail: this.helper.blank(dto.contactEmail),
          contactDepartment: this.helper.blank(dto.contactDepartment),
          contactNotes: this.helper.blank(dto.contactNotes),           
          type: this.helper.dbType(dto.type),
          status: dto.status ?? 'lead',
          sourceName: this.helper.blank(dto.sourceName),
          notes: this.helper.blank(dto.notes),
          assignedTo: user.sub,
          createdBy: user.sub,
        },
        include: { opportunities: { select: { id: true, status: true, stage: { select: { name: true } } } } },
      });

      await logActivity(tx, user, {
        type: 'note',
        subject: 'Tạo khách hàng',
        content: created.name,
        relatedType: 'customer',
        relatedId: created.id,
      });

      return { presented: this.helper.present(created, new Map([[user.sub, user.name]])), raw: created };
    });

    this.realtime.emit('customer:created', { id: result.presented.id, name: result.presented.name, company: result.presented.company, createdBy: user.sub }, { tenantId: user.tenantId });
    this.eventEmitter.emit('customer.sync.odoo', { customer: result.raw, user });

    return result.presented;
  }

  async update(user: AuthUser, id: string, dto: CustomerPatchDto, fromOdoo: boolean = false) {
    const result = await this.prisma.withTenant(user.tenantId, async (tx) => {
      await tx.customer.findFirstOrThrow({ where: owned(user, { id }) });
      const candidatePhones = [dto.phone, dto.contactPhone].filter((value): value is string => Boolean(value?.trim()));
      const candidateEmails = [dto.email, dto.contactEmail].filter((value): value is string => Boolean(value?.trim()));
      if (candidatePhones.length || candidateEmails.length) {
        const existing = await tx.customer.findMany({
          where: { tenantId: user.tenantId, id: { not: id } },
          select: { phone: true, contactPhone: true, email: true, contactEmail: true },
        });
        const duplicate = existing.some((customer) =>
          candidatePhones.some((phone) =>
            this.helper.sameContact(phone, customer.phone) || this.helper.sameContact(phone, customer.contactPhone),
          ) || candidateEmails.some((email) =>
            this.helper.sameEmail(email, customer.email) || this.helper.sameEmail(email, customer.contactEmail),
          ),
        );
        if (duplicate) throw new DuplicateCustomerException();
      }

      const updated = await tx.customer.update({
        where: { id },
        data: {
          ...(dto.code !== undefined ? { code: this.helper.blank(dto.code) } : {}),
          ...(dto.shortCode !== undefined ? { shortCode: this.helper.blank(dto.shortCode) } : {}),
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.company !== undefined ? { company: this.helper.blank(dto.company) } : {}),
          ...(dto.phone !== undefined ? { phone: this.helper.blank(dto.phone) } : {}),
          ...(dto.email !== undefined ? { email: this.helper.blank(dto.email) } : {}),
          ...(dto.address !== undefined ? { address: this.helper.blank(dto.address) } : {}),
          ...(dto.taxCode !== undefined ? { taxCode: this.helper.blank(dto.taxCode) } : {}),
          ...(dto.industry !== undefined ? { industry: this.helper.blank(dto.industry) } : {}),
          ...(dto.contactName !== undefined ? { contactName: this.helper.blank(dto.contactName) } : {}),
          ...(dto.contactPhone !== undefined ? { contactPhone: this.helper.blank(dto.contactPhone) } : {}),
          ...(dto.contactEmail !== undefined ? { contactEmail: this.helper.blank(dto.contactEmail) } : {}),
          ...(dto.contactDepartment !== undefined ? { contactDepartment: this.helper.blank(dto.contactDepartment) } : {}),
          ...(dto.contactNotes !== undefined ? { contactNotes: this.helper.blank(dto.contactNotes) } : {}),
          ...(dto.type !== undefined ? { type: this.helper.dbType(dto.type) } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.sourceName !== undefined ? { sourceName: this.helper.blank(dto.sourceName) } : {}),
          ...(dto.notes !== undefined ? { notes: this.helper.blank(dto.notes) } : {}),
        },
        include: { opportunities: { select: { id: true, status: true, stage: { select: { name: true } } } } },
      });
      await logActivity(tx, user, {
        type: 'note',
        subject: fromOdoo ? 'Cập nhật từ Odoo' : (dto.notes !== undefined ? 'Cập nhật ghi chú' : 'Cập nhật khách hàng'),
        content: updated.name,
        relatedType: 'customer',
        relatedId: updated.id,
      });
      return { presented: this.helper.present(updated, new Map([[user.sub, user.name]])), raw: updated };
    });

    this.realtime.emit('customer:updated', {...result.presented, userId: user.sub}, { tenantId: user.tenantId });

    if (!fromOdoo) {
      this.eventEmitter.emit('customer.sync.odoo', { customer: result.raw, user });
    }

    return result.presented;
  }

  async get(user: AuthUser, id: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const row = await tx.customer.findFirst({
        where: owned(user, { id }),
        include: { opportunities: { include: { stage: true }, orderBy: { updatedAt: 'desc' } } },
      });
      if (!row) return null;
      const users = await tx.user.findMany({ where: scope(user.tenantId), select: { id: true, name: true } });
      const names = new Map(users.map((item) => [item.id, item.name]));
      const activities = await tx.activity.findMany({
        where: scope(user.tenantId, { relatedType: 'customer', relatedId: id }),
        orderBy: { createdAt: 'desc' },
        take: 30,
      });
      return {
        ...this.helper.present(row, names),
        opportunities: row.opportunities.map((item) => ({
          id: item.id,
          code: item.code || null,
          name: item.name,
          stage: item.stage.name,
          stageColor: item.stage.color,
          value: Number(item.value),
          probability: item.probability,
          closeDate: item.expectedCloseDate ? item.expectedCloseDate.toISOString().slice(0, 10) : '',
          status: item.status,
          isLead: item.stage.name === 'Lead mới',
          description: item.description,
        })),
        activities: activities.map((item) => ({
          id: item.id,
          type: item.type,
          subject: item.subject,
          content: item.content,
          owner: item.userId ? names.get(item.userId) ?? '' : '',
          createdAt: item.createdAt,
        })),
      };
    });
  }

  async convert(user: AuthUser, id: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const current = await tx.customer.findFirstOrThrow({ where: owned(user, { id }) });
      const updated = await tx.customer.update({
        where: { id: current.id },
        data: { type: 'business', status: current.status === 'lead' ? 'active' : current.status },
        include: { opportunities: { select: { id: true, status: true, stage: { select: { name: true } } } } },
      });
      await logActivity(tx, user, {
        type: 'note',
        subject: 'Chuyển thành doanh nghiệp',
        content: updated.name,
        relatedType: 'customer',
        relatedId: updated.id,
      });
      return this.helper.present(updated, new Map([[user.sub, user.name]]));
    });
  }

  async remove(user: AuthUser, id: string) {
    await this.prisma.withTenant(user.tenantId, async (tx) => {
      const current = await tx.customer.findFirstOrThrow({ 
        where: owned(user, { id }),
        include: { opportunities: { where: { status: 'open' } } } 
      });
      if (current.opportunities.length > 0) {
        throw new CustomerHasActiveProjectsException(current.name);
      }
      await logActivity(tx, user, {
        type: 'note',
        subject: 'Xoá khách hàng',
        content: current.name,
        relatedType: 'customer',
        relatedId: current.id,
      });
      await tx.customer.delete({ where: { id: current.id } });
    });
    return { ok: true };
  }

  async duplicates(user: AuthUser, phone?: string, email?: string, exclude?: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const rows = await tx.customer.findMany({
        where: scope(user.tenantId),
        select: { id: true, name: true, phone: true, email: true, contactPhone: true, contactEmail: true },
      });
      const matches = rows.filter((row) => {
        if (exclude && row.id === exclude) return false;
        return (
          this.helper.sameContact(phone, row.phone) ||
          this.helper.sameContact(phone, row.contactPhone) ||
          this.helper.sameEmail(email, row.email) ||
          this.helper.sameEmail(email, row.contactEmail)
        );
      });
      return { matches: matches.slice(0, 5).map((row) => ({ id: row.id, name: row.name })) };
    });
  }
}
