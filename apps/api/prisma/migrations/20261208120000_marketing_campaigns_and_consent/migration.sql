ALTER TABLE "customers"
ADD COLUMN "marketing_consent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "marketing_consent_at" TIMESTAMP(3),
ADD COLUMN "marketing_consent_revoked_at" TIMESTAMP(3),
ADD COLUMN "marketing_consent_source" TEXT;

CREATE TABLE "marketing_campaigns" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience_status" TEXT NOT NULL DEFAULT 'all',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "sent_count" INTEGER NOT NULL DEFAULT 0,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "unsubscribed_count" INTEGER NOT NULL DEFAULT 0,
    "created_by" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "marketing_campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "marketing_recipients" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "unsubscribe_token_hash" TEXT,
    "sent_at" TIMESTAMP(3),
    "error_code" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketing_recipients_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "marketing_campaigns_tenant_id_status_created_at_idx"
ON "marketing_campaigns"("tenant_id", "status", "created_at");
CREATE UNIQUE INDEX "marketing_recipients_unsubscribe_token_hash_key"
ON "marketing_recipients"("unsubscribe_token_hash");
CREATE UNIQUE INDEX "marketing_recipients_campaign_id_customer_id_key"
ON "marketing_recipients"("campaign_id", "customer_id");
CREATE INDEX "marketing_recipients_tenant_id_status_idx"
ON "marketing_recipients"("tenant_id", "status");

ALTER TABLE "marketing_campaigns"
ADD CONSTRAINT "marketing_campaigns_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "marketing_recipients"
ADD CONSTRAINT "marketing_recipients_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "marketing_recipients_campaign_id_fkey"
FOREIGN KEY ("campaign_id") REFERENCES "marketing_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "marketing_recipients_customer_id_fkey"
FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "permissions" ("id", "code", "module", "description")
VALUES
    ('8068ff1d-f2c3-4dba-a63d-c76df76bc7a3', 'marketing:read', 'MARKETING', 'Xem Marketing và phân khúc'),
    ('7385481a-b198-410f-922b-4aaa772df1db', 'marketing:create', 'MARKETING', 'Tạo chiến dịch nháp'),
    ('e0fda681-0211-4676-8ad6-1c16d4c15251', 'marketing:update', 'MARKETING', 'Quản lý consent và sửa chiến dịch nháp'),
    ('d1890877-2091-4ec9-ba1d-8502a2741ade', 'marketing:send', 'MARKETING', 'Gửi chiến dịch email')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("roleId", "permissionId")
SELECT DISTINCT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."code" IN (
    'marketing:read', 'marketing:create', 'marketing:update', 'marketing:send'
)
LEFT JOIN "users" u ON u."role_id" = r."id" AND u."role" = 'admin'
WHERE lower(r."name") IN ('admin', 'quản trị viên') OR u."id" IS NOT NULL
ON CONFLICT ("roleId", "permissionId") DO NOTHING;
