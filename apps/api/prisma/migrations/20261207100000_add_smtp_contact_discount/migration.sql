-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "smtp_from_name" TEXT,
ADD COLUMN     "smtp_host" TEXT,
ADD COLUMN     "smtp_pass" TEXT,
ADD COLUMN     "smtp_port" INTEGER,
ADD COLUMN     "smtp_user" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "contact_department" TEXT,
ADD COLUMN     "contact_notes" TEXT;

-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "discount" DOUBLE PRECISION DEFAULT 0;

-- AlterTable
ALTER TABLE "quote_items" ADD COLUMN     "discount" DOUBLE PRECISION NOT NULL DEFAULT 0;

