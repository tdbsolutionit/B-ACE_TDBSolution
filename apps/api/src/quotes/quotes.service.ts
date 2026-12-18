import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from '../realtime/realtime.service';
import { AuthUser, owned, scope } from '../common/auth';
import { logActivity } from '../common/activity';
import { QuoteDto, QuoteItemsDto, StatusDto } from './dto/quotes.dto';

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  async list(
    user: AuthUser, 
    q?: string, 
    status?: string, 
    sortBy: string = 'createdAt', 
    sortOrder: 'asc' | 'desc' = 'desc'
  ) {
    const allowedFields = ['quoteNumber', 'title', 'status', 'kind', 'createdAt'];
    const safeSortBy = allowedFields.includes(sortBy) ? sortBy : 'createdAt';
    const safeSortOrder = sortOrder === 'asc' ? 'asc' : 'desc';

    const rows: any[] = await this.prisma.withTenant(user.tenantId, async (tx) => {
      return tx.quote.findMany({
        where: scope(user.tenantId, {
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
          ...(status ? { status: status as any } : {}),
          ...(q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' as const } },
                  { quoteNumber: { contains: q, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        }),
        include: { 
          customer: true, 
          opportunity: true,
          items: { select: { total: true } } 
        },
        orderBy: { [safeSortBy]: safeSortOrder },
      });
    });
    
    return rows.map((row: any) => {
      const calculatedTotal = Math.max(0, row.items.reduce((sum: number, item: any) => sum + Number(item.total), 0) - Number(row.discount || 0));
      const { items, ...quoteData } = row;
      return {
        ...quoteData,
        totalAmount: calculatedTotal,
      };
    });
  }

  async get(user: AuthUser, id: string) {
    const row: any = await this.prisma.withTenant(user.tenantId, async (tx) => {
      return tx.quote.findFirst({
        where: scope(user.tenantId, {
          id,
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
        include: { customer: true, opportunity: true, items: true },
      });
    });
    
    if (!row) return null;
    
    const calculatedTotal = Math.max(0, row.items.reduce((sum: number, item: any) => sum + Number(item.total), 0) - Number(row.discount || 0));

    return {
      ...row,
      totalAmount: calculatedTotal,
      items: row.items.map((item: any) => ({
        ...item,
        unitPrice: Number(item.unitPrice),
        total: Number(item.total),
      })),
    };
  }

  async create(user: AuthUser, dto: QuoteDto) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const opportunity = await tx.opportunity.findFirstOrThrow({
        where: owned(user, { id: dto.opportunityId }),
      });
      const kind = dto.kind ?? 'quote';
      const prefix = kind === 'proposal' ? 'DX' : kind === 'po' ? 'PO' : 'BG';

      // Serialize number allocation per tenant and document kind. This prevents
      // concurrent creates from reading the same last number and colliding on
      // the tenant/kind unique quote number.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.tenantId}), hashtext(${kind}))`;
      
      const lastQuote = await tx.quote.findFirst({
        where: scope(user.tenantId, { kind }),
        orderBy: { createdAt: 'desc' },
        select: { quoteNumber: true }
      });

      let nextSeq = 1;
      if (lastQuote && lastQuote.quoteNumber) {
        const parts = lastQuote.quoteNumber.split('-');
        const lastSeqStr = parts[parts.length - 1];
        const lastSeq = parseInt(lastSeqStr, 10);
        if (!isNaN(lastSeq)) {
          nextSeq = lastSeq + 1;
        }
      }
      
      const quoteNumber = `${prefix}-${String(nextSeq).padStart(4, '0')}`;
      
      const quote: any = await tx.quote.create({
        data: {
          tenantId: user.tenantId,
          opportunityId: opportunity.id,
          customerId: opportunity.customerId,
          quoteNumber,
          kind,
          title: dto.title,
          scenario: dto.scenario ?? 'mid',
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          notes: dto.notes,
          createdBy: user.sub,
        },
        include: { customer: true, opportunity: true, items: true },
      });
      
      await logActivity(tx, user, {
        type: 'note',
        subject: `Tạo ${kind === 'proposal' ? 'đề xuất' : kind === 'po' ? 'đơn hàng' : 'báo giá'}`,
        content: quote.quoteNumber,
        relatedType: 'opportunity',
        relatedId: opportunity.id,
      });
      
      return {
        id: quote.id,
        quoteNumber: quote.quoteNumber,
        kind: quote.kind,
        title: quote.title,
        status: quote.status,
        totalAmount: 0,
      };
    });
  }

  async saveItems(user: AuthUser, id: string, dto: QuoteItemsDto) {
    const lines = dto.items.map((item) => item.moduleName.trim()).filter(Boolean);
    if (!lines.length) throw new BadRequestException('Cần ít nhất một hạng mục');
    
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      // 1. Tìm báo giá hiện tại
      const quote = await tx.quote.findFirstOrThrow({
        where: scope(user.tenantId, {
          id,
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
      });
      
      // 2. Tính toán lại từng hạng mục (đã bao gồm chiết khấu)
      const clean = dto.items
        .map((item, index) => {
          const quantity = item.quantity;
          const unitPrice = Math.round(item.unitPrice);
          const vat = item.vat || 0;
          const discount = item.discount || 0;

          if (![quantity, unitPrice, vat, discount].every(Number.isFinite)
            || quantity < 0 || unitPrice < 0 || vat < 0 || vat > 100 || discount < 0) {
            throw new BadRequestException('Số lượng, đơn giá, VAT hoặc chiết khấu không hợp lệ');
          }
          
          const subTotal = quantity * unitPrice;
          const vatAmount = subTotal * (vat / 100);
          if (discount > subTotal + vatAmount) {
            throw new BadRequestException('Chiết khấu hạng mục không được vượt quá thành tiền');
          }
          // Công thức tính tổng: (Số lượng * Đơn giá) + VAT - Chiết khấu
          const total = subTotal + vatAmount - discount; 

          return {
            tenantId: user.tenantId,
            quoteId: quote.id,
            moduleCode: `L${index + 1}`,
            moduleName: item.moduleName.trim() || `Hạng mục ${index + 1}`,
            unit: item.unit || 'Gói',
            quantity,
            unitPrice,
            vat,
            discount,
            total,
            sortOrder: index + 1,
          };
        })
        .filter((item) => item.moduleName);
        
      // 3. Tính tổng tiền của toàn bộ báo giá (áp dụng chiết khấu tổng)
      const itemsTotal = clean.reduce((sum, item) => sum + item.total, 0);
      const globalDiscount = dto.discount || 0;
      if (!Number.isFinite(globalDiscount) || globalDiscount < 0 || globalDiscount > itemsTotal) {
        throw new BadRequestException('Chiết khấu báo giá phải nằm trong khoảng từ 0 đến tổng thành tiền');
      }
      const finalTotalAmount = itemsTotal - globalDiscount;

      // 4. Xóa các hạng mục cũ và thêm mới
      await tx.quoteItem.deleteMany({ where: { quoteId: quote.id, tenantId: user.tenantId } });
      await tx.quoteItem.createMany({ data: clean });
      
      // 5. Cập nhật lại thông tin báo giá (bao gồm chiết khấu tổng, điều khoản, productInfo)
      const updated: any = await tx.quote.update({
        where: { id: quote.id },
        data: {
          scenario: 'custom',
          discount: globalDiscount, // Lưu chiết khấu tổng vào Quote
          paymentTerms: (dto.paymentTerms || []) as any, // Đã khớp với PaymentTermDto
          productInfo: dto.productInfo || '',
        },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      });
      
      // 6. Ghi log hoạt động
      await logActivity(tx, user, {
        type: 'note',
        subject: 'Cập nhật hạng mục báo giá',
        content: quote.quoteNumber,
        relatedType: 'opportunity',
        relatedId: quote.opportunityId ?? undefined,
      });
      
      // 7. Trả về kết quả
      return {
        id: updated.id,
        totalAmount: finalTotalAmount, // Trả về tổng tiền đã trừ chiết khấu tổng
        globalDiscount: updated.discount,
        paymentTerms: updated.paymentTerms,
        productInfo: updated.productInfo,
        items: updated.items.map((item: any) => ({
          id: item.id,
          moduleName: item.moduleName,
          quantity: item.quantity,
          unitPrice: Number(item.unitPrice),
          vat: item.vat,
          discount: item.discount, // Trả về chiết khấu của từng hạng mục
          total: Number(item.total),
        })),
      };
    });
  }

  async setStatus(user: AuthUser, id: string, dto: StatusDto) {
    const updated: any = await this.prisma.withTenant(user.tenantId, async (tx) => {
      const quote = await tx.quote.findFirstOrThrow({
        where: scope(user.tenantId, {
          id,
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
      });
      
      const res: any = await tx.quote.update({ where: { id }, data: { status: dto.status } });
      
      await logActivity(tx, user, {
        type: 'note',
        subject: 'Cập nhật trạng thái chứng từ',
        content: `${quote.quoteNumber} → ${dto.status}`,
        relatedType: 'quote',
        relatedId: quote.id,
      });
      
      return {
        id: res.id,
        quoteNumber: res.quoteNumber,
        title: res.title,
        status: res.status,
      };
    });

    if (dto.status === 'accepted') {
      this.realtime.emit(
        'quote:accepted',
        {
          id: updated.id,
          quoteNumber: updated.quoteNumber,
          title: updated.title,
        },
        { tenantId: user.tenantId },
      );
    }

    return updated;
  }

  async remove(user: AuthUser, id: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const quote = await tx.quote.findFirstOrThrow({
        where: scope(user.tenantId, {
          id,
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
      });
      
      await logActivity(tx, user, {
        type: 'note',
        subject: 'Xóa báo giá',
        content: quote.quoteNumber,
        relatedType: 'quote',
        relatedId: quote.id,
      });
      
      await tx.quote.delete({ where: { id: quote.id } });
      
      return { ok: true };
    });
  }

  async bulkDelete(user: AuthUser, ids: string[]) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const deleted = await tx.quote.deleteMany({
        where: scope(user.tenantId, {
          id: { in: ids },
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
      });
      return { count: deleted.count };
    });
  }
}
