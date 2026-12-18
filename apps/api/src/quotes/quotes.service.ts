import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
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

  private async nextNumber(tx: Prisma.TransactionClient, tenantId: string, kind: 'quote' | 'po') {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${kind}))`;
    const last = await tx.quote.findFirst({
      where: scope(tenantId, { kind }),
      orderBy: { createdAt: 'desc' },
      select: { quoteNumber: true },
    });
    const previous = last ? Number.parseInt(last.quoteNumber.split('-').pop() || '', 10) : 0;
    const sequence = Number.isFinite(previous) ? previous + 1 : 1;
    return (kind === 'po' ? 'PO-' : 'BG-') + String(sequence).padStart(4, '0');
  }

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
        include: { customer: true, opportunity: true, items: true, sourceQuote: { select: { id: true, quoteNumber: true } }, convertedOrder: { select: { id: true, quoteNumber: true } } },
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
      const kind = 'quote' as const;
      const quoteNumber = await this.nextNumber(tx, user.tenantId, kind);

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
        subject: 'Tạo báo giá',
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
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.tenantId}), hashtext(${'quote:' + id}))`;
      // 1. Tìm báo giá hiện tại
      const quote = await tx.quote.findFirstOrThrow({
        where: scope(user.tenantId, {
          id,
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
      });
      
      if (quote.kind !== 'quote' || quote.status === 'accepted') {
        throw new ConflictException('Không thể sửa chứng từ đã xác nhận');
      }

      // 2. Tính toán lại từng hạng mục (đã bao gồm chiết khấu)
      const clean = dto.items
        .map((item, index) => {
          const quantity = item.quantity;
          const unitPrice = Math.round(item.unitPrice);
          const vat = item.vat || 0;
          const discount = item.discount || 0;

          if (![quantity, unitPrice, vat, discount].every(Number.isFinite)
            || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647
            || !Number.isSafeInteger(unitPrice) || unitPrice < 0
            || !Number.isSafeInteger(discount) || discount < 0 || vat < 0 || vat > 100) {
            throw new BadRequestException('Số lượng, đơn giá, VAT hoặc chiết khấu không hợp lệ');
          }
          
          const subTotal = quantity * unitPrice;
          const vatAmount = Math.round(subTotal * (vat / 100));
          if (discount > subTotal + vatAmount) {
            throw new BadRequestException('Chiết khấu hạng mục không được vượt quá thành tiền');
          }
          // Công thức tính tổng: (Số lượng * Đơn giá) + VAT - Chiết khấu
          const total = subTotal + vatAmount - discount;
          if (!Number.isSafeInteger(total)) throw new BadRequestException('Thành tiền vượt giới hạn cho phép');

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
      await tx.quoteItem.createMany({
        data: clean.map((item) => ({ ...item, unitPrice: BigInt(item.unitPrice), total: BigInt(item.total) })),
      });
      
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
    const result = await this.prisma.withTenant(user.tenantId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.tenantId}), hashtext(${'quote:' + id}))`;
      const quote = await tx.quote.findFirstOrThrow({
        where: scope(user.tenantId, {
          id,
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
        include: { items: true, convertedOrder: { select: { id: true, quoteNumber: true } } },
      });

      if (quote.kind !== 'quote' || (quote.status === 'accepted' && dto.status !== 'accepted')) {
        throw new ConflictException('Chứng từ đã xác nhận không thể đổi trạng thái');
      }

      let order = quote.convertedOrder;
      let converted = false;
      if (dto.status === 'accepted' && !order) {
        if (!quote.items.length) throw new BadRequestException('Hãy lưu ít nhất một hạng mục trước khi xác nhận');
        const quoteNumber = await this.nextNumber(tx, user.tenantId, 'po');
        order = await tx.quote.create({
          data: {
            tenantId: user.tenantId, opportunityId: quote.opportunityId, customerId: quote.customerId,
            sourceQuoteId: quote.id, quoteNumber, kind: 'po', status: 'accepted',
            title: quote.title, scenario: quote.scenario, validUntil: quote.validUntil,
            notes: quote.notes, productInfo: quote.productInfo, discount: quote.discount,
            ...(quote.paymentTerms !== null ? { paymentTerms: quote.paymentTerms } : {}),
            createdBy: user.sub,
          },
          select: { id: true, quoteNumber: true },
        });
        const orderId = order.id;
        await tx.quoteItem.createMany({
          data: quote.items.map((item) => ({
            tenantId: user.tenantId, quoteId: orderId, moduleCode: item.moduleCode,
            moduleName: item.moduleName, unit: item.unit, quantity: item.quantity,
            unitPrice: item.unitPrice, vat: item.vat, discount: item.discount,
            total: item.total, sortOrder: item.sortOrder,
          })),
        });
        converted = true;
      }

      const updated = await tx.quote.update({ where: { id }, data: { status: dto.status } });
      if (converted || quote.status !== dto.status) {
        await logActivity(tx, user, {
          type: 'note',
          subject: converted ? 'Xác nhận báo giá và tạo đơn hàng' : 'Cập nhật trạng thái báo giá',
          content: converted ? quote.quoteNumber + ' → ' + order!.quoteNumber : quote.quoteNumber + ' → ' + dto.status,
          relatedType: 'quote', relatedId: quote.id,
        });
      }
      return { id: updated.id, quoteNumber: updated.quoteNumber, title: updated.title,
        status: updated.status, orderId: order?.id, orderNumber: order?.quoteNumber, converted };
    });

    if (result.converted) {
      this.realtime.emit('quote:accepted', {
        id: result.id, quoteNumber: result.quoteNumber, title: result.title,
      }, { tenantId: user.tenantId });
    }
    return result;
  }

  async remove(user: AuthUser, id: string) {
    return this.prisma.withTenant(user.tenantId, async (tx) => {
      const quote = await tx.quote.findFirstOrThrow({
        where: scope(user.tenantId, {
          id,
          ...(user.role === 'sales' ? { opportunity: { assignedTo: user.sub } } : {}),
        }),
      });
      
      const linked = await tx.quote.findFirst({
        where: scope(user.tenantId, { id, OR: [{ sourceQuoteId: { not: null } }, { convertedOrder: { isNot: null } }] }),
        select: { id: true },
      });
      if (linked) throw new ConflictException('Không thể xóa báo giá hoặc đơn hàng đã liên kết');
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
      const linked = await tx.quote.findFirst({
        where: scope(user.tenantId, { id: { in: ids }, OR: [{ sourceQuoteId: { not: null } }, { convertedOrder: { isNot: null } }] }),
        select: { id: true },
      });
      if (linked) throw new ConflictException('Không thể xóa báo giá hoặc đơn hàng đã liên kết');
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
