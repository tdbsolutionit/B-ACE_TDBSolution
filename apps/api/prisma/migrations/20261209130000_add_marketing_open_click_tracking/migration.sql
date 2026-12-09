ALTER TABLE "marketing_campaigns"
ADD COLUMN "opened_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "clicked_count" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "marketing_recipients"
ADD COLUMN "open_token_hash" TEXT,
ADD COLUMN "opened_at" TIMESTAMP(3),
ADD COLUMN "open_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "clicked_at" TIMESTAMP(3),
ADD COLUMN "click_count" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "marketing_recipients_open_token_hash_key"
ON "marketing_recipients"("open_token_hash");

CREATE TABLE "marketing_tracked_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "recipient_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "target_url" TEXT NOT NULL,
    "click_count" INTEGER NOT NULL DEFAULT 0,
    "first_clicked_at" TIMESTAMP(3),
    "last_clicked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "marketing_tracked_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "marketing_tracked_links_token_hash_key"
ON "marketing_tracked_links"("token_hash");
CREATE INDEX "marketing_tracked_links_tenant_id_campaign_id_idx"
ON "marketing_tracked_links"("tenant_id", "campaign_id");
CREATE INDEX "marketing_tracked_links_tenant_id_recipient_id_idx"
ON "marketing_tracked_links"("tenant_id", "recipient_id");

ALTER TABLE "marketing_tracked_links"
ADD CONSTRAINT "marketing_tracked_links_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "marketing_tracked_links_campaign_id_fkey"
FOREIGN KEY ("campaign_id") REFERENCES "marketing_campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "marketing_tracked_links_recipient_id_fkey"
FOREIGN KEY ("recipient_id") REFERENCES "marketing_recipients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
