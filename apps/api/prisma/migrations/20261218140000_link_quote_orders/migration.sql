-- Preserve the accepted quote and link its generated order.
ALTER TABLE "quotes" ADD COLUMN "source_quote_id" TEXT;
CREATE UNIQUE INDEX "quotes_source_quote_id_key" ON "quotes"("source_quote_id");
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_source_quote_id_fkey" FOREIGN KEY ("source_quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
