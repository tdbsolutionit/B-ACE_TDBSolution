export type LeadScoreInput = {
  createdAt: Date;
  email?: string | null;
  phone?: string | null;
  openOpportunityCount: number;
  lastActivityAt?: Date | null;
  lastEmailClickAt?: Date | null;
  now?: Date;
};

export type LeadScore = {
  score: number;
  band: 'high' | 'medium' | 'low';
  reasons: string[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

function daysSince(date: Date | null | undefined, now: Date) {
  if (!date) return Number.POSITIVE_INFINITY;
  return Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
}

/** Transparent rule-based prioritization; this is guidance, not an AI prediction. */
export function scoreLead(input: LeadScoreInput): LeadScore {
  const now = input.now ?? new Date();
  let score = 0;
  const reasons: string[] = [];
  const leadAge = daysSince(input.createdAt, now);

  if (leadAge <= 7) {
    score += 10;
    reasons.push('Lead mới trong 7 ngày');
  }
  if (input.email?.trim()) {
    score += 10;
    reasons.push('Có email liên hệ');
  }
  if (input.phone?.trim()) {
    score += 10;
    reasons.push('Có số điện thoại');
  }
  if (input.openOpportunityCount > 0) {
    score += 20;
    reasons.push('Đang có cơ hội mở');
  }

  const activityAge = daysSince(input.lastActivityAt, now);
  if (activityAge <= 7) {
    score += 20;
    reasons.push('Có hoạt động CRM trong 7 ngày');
  } else if (activityAge <= 30) {
    score += 10;
    reasons.push('Có hoạt động CRM trong 30 ngày');
  }

  if (daysSince(input.lastEmailClickAt, now) <= 30) {
    score += 30;
    reasons.push('Đã nhấp liên kết email trong 30 ngày');
  }

  return {
    score: Math.min(score, 100),
    band: score >= 60 ? 'high' : score >= 35 ? 'medium' : 'low',
    reasons,
  };
}
