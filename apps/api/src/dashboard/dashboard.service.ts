import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, owned, scope } from '../common/auth';
import { sameMonth } from './dashboard.helper';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getFollowUps(user: AuthUser) {
    const now = new Date();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const quoteWindow = new Date(today);
    quoteWindow.setDate(quoteWindow.getDate() + 7);
    const staleBefore = new Date(today);
    staleBefore.setDate(staleBefore.getDate() - 7);
    const recentEngagementAfter = new Date(today);
    recentEngagementAfter.setDate(recentEngagementAfter.getDate() - 30);
    const ownCustomer = user.role === 'sales' ? { assignedTo: user.sub } : {};
    const ownQuote = user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {};
    const ownOpportunity = user.role === 'sales' ? { assignedTo: user.sub } : {};

    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const [leads, staleOpportunities, expiringQuotes, urgentTickets, clickedRecipients] = await Promise.all([
        tx.customer.findMany({
          where: scope(user.tenantId, { ...ownCustomer, status: 'lead', createdAt: { lt: staleBefore } }),
          select: { id: true, name: true, company: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
          take: 50,
        }),
        tx.opportunity.findMany({
          where: scope(user.tenantId, {
            ...ownOpportunity,
            status: 'open',
            updatedAt: { lt: staleBefore },
          }),
          select: {
            id: true, name: true, updatedAt: true, expectedCloseDate: true,
            customer: { select: { id: true, name: true } },
          },
          orderBy: { updatedAt: 'asc' },
          take: 50,
        }),
        tx.quote.findMany({
          where: scope(user.tenantId, {
            ...ownQuote,
            status: 'sent',
            validUntil: { lte: quoteWindow },
          }),
          select: {
            id: true, quoteNumber: true, title: true, status: true, validUntil: true,
            customer: { select: { id: true, name: true } },
          },
          orderBy: { validUntil: 'asc' },
          take: 30,
        }),
        tx.ticket.findMany({
          where: scope(user.tenantId, {
            status: { in: ['open', 'in_progress'] },
            priority: { in: ['high', 'urgent'] },
            ...(user.role === 'sales' ? { customer: { assignedTo: user.sub } } : {}),
          }),
          select: {
            id: true, code: true, title: true, priority: true, status: true,
            customer: { select: { id: true, name: true } },
          },
          orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
          take: 30,
        }),
        tx.marketingRecipient.findMany({
          where: scope(user.tenantId, {
            clickedAt: { gte: recentEngagementAfter },
            ...(user.role === 'sales' ? { customer: { assignedTo: user.sub } } : {}),
          }),
          select: {
            customerId: true, clickCount: true, clickedAt: true,
            customer: { select: { id: true, name: true } },
            campaign: { select: { name: true } },
          },
          orderBy: { clickedAt: 'desc' },
          take: 100,
        }),
      ]);

      const leadActivity = leads.length
        ? await tx.activity.groupBy({
            by: ['relatedId'],
            where: scope(user.tenantId, { relatedType: 'customer', relatedId: { in: leads.map((lead) => lead.id) } }),
            _max: { createdAt: true },
          })
        : [];
      const lastActivityByCustomer = new Map(leadActivity.map((activity) => [activity.relatedId, activity._max.createdAt]));

      const items: Array<{
        id: string; kind: 'lead' | 'opportunity' | 'quote' | 'ticket' | 'email-click'; priority: 'high' | 'medium';
        title: string; reason: string; customerId: string; customerName: string;
        href: string; taskTitle: string; taskDescription: string; occurredAt: Date | null;
      }> = [];

      for (const lead of leads) {
        const latestActivity = lastActivityByCustomer.get(lead.id) ?? lead.createdAt;
        if (latestActivity >= staleBefore) continue;
        items.push({
          id: `lead:${lead.id}`, kind: 'lead', priority: 'medium',
          title: `Lead ${lead.name} chưa được chăm sóc gần đây`,
          reason: `Không có hoạt động CRM được ghi nhận từ ${latestActivity.toLocaleDateString('vi-VN')}`,
          customerId: lead.id, customerName: lead.name, href: `/customers/${lead.id}`,
          taskTitle: `Liên hệ lại lead: ${lead.name}`,
          taskDescription: 'Kiểm tra nhu cầu và cập nhật kết quả trao đổi vào hồ sơ khách hàng.',
          occurredAt: latestActivity,
        });
      }

      for (const opportunity of staleOpportunities) {
        items.push({
          id: `opportunity:${opportunity.id}`, kind: 'opportunity',
          priority: opportunity.expectedCloseDate && opportunity.expectedCloseDate <= quoteWindow ? 'high' : 'medium',
          title: `Cơ hội chưa được cập nhật: ${opportunity.name}`,
          reason: `Chưa có cập nhật từ ${opportunity.updatedAt.toLocaleDateString('vi-VN')}`,
          customerId: opportunity.customer.id, customerName: opportunity.customer.name,
          href: `/projects/${opportunity.id}`,
          taskTitle: `Cập nhật cơ hội: ${opportunity.name}`,
          taskDescription: `Liên hệ ${opportunity.customer.name}, cập nhật giai đoạn và bước tiếp theo của cơ hội.`,
          occurredAt: opportunity.updatedAt,
        });
      }

      for (const quote of expiringQuotes) {
        if (!quote.customer) continue;
        const expired = quote.validUntil && quote.validUntil < today;
        items.push({
          id: `quote:${quote.id}`, kind: 'quote', priority: expired || (quote.validUntil && quote.validUntil <= new Date(today.getTime() + 2 * 86_400_000)) ? 'high' : 'medium',
          title: `${expired ? 'Báo giá đã hết hạn' : 'Báo giá sắp hết hạn'}: ${quote.quoteNumber}`,
          reason: `${quote.title} · hạn ${quote.validUntil?.toLocaleDateString('vi-VN') ?? 'chưa có'}`,
          customerId: quote.customer.id, customerName: quote.customer.name, href: `/quotes/${quote.id}`,
          taskTitle: `Theo dõi báo giá ${quote.quoteNumber}`,
          taskDescription: `Liên hệ ${quote.customer.name} để xác nhận phản hồi hoặc thống nhất bước tiếp theo.`,
          occurredAt: quote.validUntil,
        });
      }

      for (const ticket of urgentTickets) {
        items.push({
          id: `ticket:${ticket.id}`, kind: 'ticket', priority: ticket.priority === 'urgent' ? 'high' : 'medium',
          title: `Yêu cầu hỗ trợ ${ticket.code} cần xử lý`,
          reason: `${ticket.title} · ${ticket.priority === 'urgent' ? 'khẩn cấp' : 'ưu tiên cao'}`,
          customerId: ticket.customer.id, customerName: ticket.customer.name, href: `/tickets/${ticket.id}`,
          taskTitle: `Xử lý yêu cầu ${ticket.code}`,
          taskDescription: `Cập nhật tiến độ hỗ trợ cho ${ticket.customer.name}.`,
          occurredAt: null,
        });
      }

      const engaged = new Set<string>();
      for (const recipient of clickedRecipients) {
        if (engaged.has(recipient.customerId)) continue;
        engaged.add(recipient.customerId);
        items.push({
          id: `email-click:${recipient.customerId}`, kind: 'email-click', priority: 'high',
          title: `${recipient.customer.name} đã nhấp liên kết trong email`,
          reason: `Chiến dịch “${recipient.campaign.name}” · ${recipient.clickCount} lượt nhấp`,
          customerId: recipient.customer.id, customerName: recipient.customer.name, href: `/customers/${recipient.customer.id}`,
          taskTitle: `Theo dõi khách quan tâm: ${recipient.customer.name}`,
          taskDescription: 'Khách đã nhấp liên kết từ email Marketing. Liên hệ để tìm hiểu nhu cầu và ghi lại kết quả.',
          occurredAt: recipient.clickedAt,
        });
      }

      return items
        .sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'high' ? -1 : 1)
          || (b.occurredAt?.getTime() ?? 0) - (a.occurredAt?.getTime() ?? 0))
        .slice(0, 20);
    });
  }

  async summary(user: AuthUser) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const where = owned(user);
      const tenantWhere = scope(user.tenantId);
      
      const [customers, opportunities, tasks, activities, quotes, stages, users] = await Promise.all([
        tx.customer.findMany({ where }),
        tx.opportunity.findMany({ where, include: { stage: true, customer: true } }),
        // The dashboard shows actionable work. Fetch pending tasks before limiting
        // the list so older completed tasks cannot hide today's open tasks.
        tx.task.findMany({ where: owned(user, { status: 'pending' }), orderBy: { dueDate: 'asc' } }),
        tx.activity.findMany({
          where: user.role === 'sales' ? scope(user.tenantId, { userId: user.sub }) : tenantWhere,
          orderBy: { createdAt: 'desc' },
          take: 8,
        }),
        tx.quote.findMany({
          where: scope(user.tenantId, user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
          include: { items: true },
        }),
        tx.stage.findMany({ where: tenantWhere, orderBy: { orderIndex: 'asc' } }),
        tx.user.findMany({ where: tenantWhere, select: { id: true, name: true } }),
      ]);

      const names = new Map(users.map((item) => [item.id, item.name]));
      const customerNames = new Map(customers.map((item) => [item.id, item.name]));
      const leads = customers.filter((item) => item.status === 'lead').length;
      const active = customers.filter((item) => item.status === 'active').length;
      const open = opportunities.filter((item) => item.status === 'open');
      const won = opportunities.filter((item) => item.status === 'won');
      const pipeline = open.reduce((sum, item) => sum + Number(item.value), 0);
      const conversion = customers.length ? Math.round((active / customers.length) * 1000) / 10 : 0;
      
      const sources = new Map<string, number>();
      for (const customer of customers) {
        const key = customer.sourceName || 'Khác';
        sources.set(key, (sources.get(key) || 0) + 1);
      }
      
      const months = Array.from({ length: 6 }, (_, index) => {
        const date = new Date();
        date.setDate(1);
        date.setMonth(date.getMonth() - (5 - index));
        const name = `T${date.getMonth() + 1}`;
        
        const actual = quotes
          .filter((quote) => quote.status === 'accepted' && sameMonth(quote.createdAt, date))
          .reduce((sum, quote) => {
            const quoteTotal = quote.items?.reduce((itemSum, item) => itemSum + Number(item.total), 0) || 0;
            return sum + quoteTotal;
          }, 0);
          
        const expected = opportunities
          .filter((item) => sameMonth(item.createdAt, date))
          .reduce((sum, item) => sum + Number(item.value), 0);
          
        return { name, actual: Math.round(actual / 1_000_000), expected: Math.round(expected / 1_000_000) };
      });

      return {
        leads,
        customers: customers.length,
        active,
        conversion,
        pipeline,
        openOpportunities: open.length,
        won: won.length,
        sources: [...sources.entries()].map(([name, value]) => ({ name, value })),
        stages: stages.map((stage) => ({
          label: stage.name,
          count: opportunities.filter((item) => item.stageId === stage.id).length,
          color: stage.color,
        })),
        months,
        tasks: tasks.slice(0, 8).map((task) => ({
          id: task.id,
          title: task.title,
          done: task.status === 'done',
          priority: task.priority === 'high' ? 'Cao' : task.priority === 'low' ? 'Thấp' : 'Trung bình',
          time: task.dueDate
            ? task.dueDate.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
            : '',
          customer:
            task.relatedType === 'customer' && task.relatedId
              ? customerNames.get(task.relatedId) || 'Nội bộ'
              : 'Nội bộ',
        })),
        activities: activities.map((item) => ({
          id: item.id,
          customer: item.relatedType === 'customer' && item.relatedId ? customerNames.get(item.relatedId) || 'Nội bộ' : item.subject,
          company: item.content || '',
          type: item.subject,
          text: item.content || '',
          owner: item.userId ? names.get(item.userId) || '' : '',
          time: item.createdAt.toLocaleString('vi-VN'),
          status: 'Hoàn thành',
        })),
      };
    });
  }

  async getDetailedReports(user: AuthUser, period: 'month' | 'quarter' | 'year' = 'month') {
    const now = new Date();
    const trendEnd = new Date(now);
    trendEnd.setHours(23, 59, 59, 999);
    const trendStart = new Date(trendEnd);
    trendStart.setHours(0, 0, 0, 0);
    trendStart.setDate(trendStart.getDate() - 6);
    let startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    let prevStartDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    
    if (period === 'quarter') {
      const quarterStartMonth = Math.floor(now.getMonth() / 3) * 3;
      startDate = new Date(now.getFullYear(), quarterStartMonth, 1);
      prevStartDate = new Date(now.getFullYear(), quarterStartMonth - 3, 1);
    } else if (period === 'year') {
      startDate = new Date(now.getFullYear(), 0, 1);
      prevStartDate = new Date(now.getFullYear() - 1, 0, 1);
    }

    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const currentScope = scope(user.tenantId, { createdAt: { gte: startDate } });
      const prevScope = scope(user.tenantId, { createdAt: { gte: prevStartDate, lt: startDate } });

      const currentWon = await tx.opportunity.findMany({
        where: { ...currentScope, status: 'won' },
        include: { customer: true, stage: true },
      });
      const prevWon = await tx.opportunity.findMany({
        where: { ...prevScope, status: 'won' },
      });

      const currentLost = await tx.opportunity.findMany({
        where: { ...currentScope, status: 'lost' },
      });
      const prevLostCount = await tx.opportunity.count({
        where: { ...prevScope, status: 'lost' },
      });
      const trendWon = await tx.opportunity.findMany({
        where: scope(user.tenantId, {
          status: 'won',
          createdAt: { gte: trendStart, lte: trendEnd },
        }),
        select: { value: true, createdAt: true },
      });

      const currentRevenue = currentWon.reduce((sum, opp) => sum + Number(opp.value), 0);
      const prevRevenue = prevWon.reduce((sum, opp) => sum + Number(opp.value), 0);
      const revenueGrowth = prevRevenue > 0 ? Math.round(((currentRevenue - prevRevenue) / prevRevenue) * 100) : 100;

      const winRate = currentWon.length + currentLost.length > 0 ? (currentWon.length / (currentWon.length + currentLost.length)) * 100 : 0;

      const lostReasons = new Map<string, number>();
      currentLost.forEach(opp => {
        const reason = opp.lostReason?.trim() || 'Không xác định';
        lostReasons.set(reason, (lostReasons.get(reason) || 0) + 1);
      });
      const topLostReasons = Array.from(lostReasons.entries())
        .map(([reason, count]) => ({ reason, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      const customerRevenue = new Map<string, { name: string; total: number }>();
      currentWon.forEach(opp => {
        if (opp.customer) {
          const existing = customerRevenue.get(opp.customer.id) || { name: opp.customer.name, total: 0 };
          existing.total += Number(opp.value);
          customerRevenue.set(opp.customer.id, existing);
        }
      });
      const topCustomers = Array.from(customerRevenue.values()).sort((a, b) => b.total - a.total).slice(0, 5);

      const userRevenue = new Map<string, { name: string; total: number }>();
      const users = await tx.user.findMany({ where: scope(user.tenantId) });
      const userNames = new Map(users.map(u => [u.id, u.name]));

      currentWon.forEach(opp => {
        if (opp.assignedTo) {
          const existing = userRevenue.get(opp.assignedTo) || { name: userNames.get(opp.assignedTo) || 'Unknown', total: 0 };
          existing.total += Number(opp.value);
          userRevenue.set(opp.assignedTo, existing);
        }
      });
      const topSales = Array.from(userRevenue.values()).sort((a, b) => b.total - a.total).slice(0, 5);

      const stages = await tx.stage.findMany({ where: scope(user.tenantId), orderBy: { orderIndex: 'asc' } });
      const funnel = await Promise.all(stages.map(async (stage) => {
        const count = await tx.opportunity.count({
          where: { ...currentScope, stageId: stage.id }
        });
        return { name: stage.name, count, color: stage.color };
      }));

      const trendData = Array.from({ length: 7 }, (_, i) => {
        const dayStart = new Date(trendStart);
        dayStart.setDate(dayStart.getDate() + i);
        const dayEnd = new Date(dayStart);
        dayEnd.setDate(dayEnd.getDate() + 1);
        const revenue = trendWon
          .filter((opp) => opp.createdAt >= dayStart && opp.createdAt < dayEnd)
          .reduce((sum, opp) => sum + Number(opp.value), 0);
        return {
          date: `T${dayStart.getDate()}/${dayStart.getMonth() + 1}`,
          revenue,
        };
      });

      return {
        summary: {
          totalWonRevenue: currentRevenue,
          revenueGrowth,
          wonCount: currentWon.length,
          lostCount: currentLost.length,
          winRate: Math.round(winRate * 10) / 10,
        },
        topCustomers,
        topSales,
        funnel,
        topLostReasons,
        trendData,
      };
    });
  }
  
  async getMonthlyReport(user: AuthUser) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const year = new Date().getFullYear();
      
      // Lấy tất cả cơ hội đã thắng trong năm nay
      const wonOpps = await tx.opportunity.findMany({
        where: scope(user.tenantId, {
          status: 'won',
          createdAt: {
            gte: new Date(`${year}-01-01T00:00:00.000Z`),
            lte: new Date(`${year}-12-31T23:59:59.999Z`),
          },
        }),
        select: { value: true, createdAt: true },
      });

      // Khởi tạo dữ liệu 12 tháng
      const monthlyData = Array.from({ length: 12 }, (_, i) => ({
        month: i + 1,
        label: `Tháng ${i + 1}`,
        revenue: 0,
        deals: 0,
      }));

      // Cộng dồn doanh thu theo tháng
      wonOpps.forEach((opp) => {
        const monthIndex = opp.createdAt.getMonth();
        monthlyData[monthIndex].revenue += Number(opp.value);
        monthlyData[monthIndex].deals += 1;
      });

      return {
        year,
        data: monthlyData,
        totalRevenue: monthlyData.reduce((sum, m) => sum + m.revenue, 0),
        totalDeals: monthlyData.reduce((sum, m) => sum + m.deals, 0),
      };
    });
  }
}
