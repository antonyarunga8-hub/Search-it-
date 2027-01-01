import { z } from 'zod';

/* ---------- Roles and permissions ---------- */
export const ROLES = ['USER', 'SUPPORT', 'EDITOR', 'MARKETER', 'FINANCE', 'SECURITY', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'users.read', 'users.manage', 'verification.manage', 'monitoring.read',
  'crm.read', 'crm.write', 'cms.read', 'cms.write', 'cms.publish',
  'marketing.read', 'marketing.write', 'marketing.approve',
  'billing.read', 'billing.manage', 'analytics.read',
  'security.read', 'security.manage', 'audit.read',
  'system.read', 'system.manage', 'data.export', 'ai.admin',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  USER: [],
  SUPPORT: ['crm.read', 'crm.write', 'users.read', 'ai.admin'],
  EDITOR: ['cms.read', 'cms.write'],
  MARKETER: ['marketing.read', 'marketing.write', 'cms.read', 'cms.write', 'crm.read', 'analytics.read', 'ai.admin'],
  FINANCE: ['billing.read', 'billing.manage', 'analytics.read'],
  SECURITY: ['security.read', 'security.manage', 'audit.read', 'monitoring.read', 'verification.manage', 'users.read', 'system.read'],
  ADMIN: PERMISSIONS,
};
export function permissionsFor(roles: readonly Role[]): Permission[] {
  return [...new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? []))];
}

/* ---------- Verification evidence ---------- */
export const CHECK_STATUSES = ['PASS', 'INFO', 'WARN', 'FAIL', 'UNAVAILABLE', 'NOT_CONFIGURED', 'ERROR'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];
export const DIMENSIONS = ['registration', 'technical', 'identity', 'reputation'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';

export interface EvidenceCheck {
  id: string;
  dimension: Dimension;
  title: string;
  status: CheckStatus;
  /** True only when the source answered and the answer could be interpreted. */
  succeeded: boolean;
  summary: string;
  source: { name: string; url?: string };
  checkedAt: string;
  durationMs: number;
  confidence: Confidence;
  limitations: string[];
  warnings: string[];
  data?: Record<string, unknown>;
}

export const RISK_LEVELS = ['NO_WARNINGS_FOUND', 'CAUTION', 'HIGH_RISK', 'INSUFFICIENT_EVIDENCE'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];
export const RISK_LABELS: Record<RiskLevel, string> = {
  NO_WARNINGS_FOUND: 'No warnings found',
  CAUTION: 'Take care',
  HIGH_RISK: 'High risk',
  INSUFFICIENT_EVIDENCE: 'Not enough evidence',
};

export interface DimensionAssessment {
  dimension: Dimension;
  headline: string;
  checksRun: number;
  checksSucceeded: number;
  warnings: number;
  failures: number;
}
export interface SiteMetadata {
  finalUrl?: string; httpStatus?: number; title?: string; description?: string;
  siteName?: string; language?: string; organizationNames?: string[]; emails?: string[];
}
export interface VerificationReport {
  engineVersion: string;
  domain: string;
  unicodeDomain: string;
  registrableDomain: string;
  startedAt: string;
  completedAt: string;
  risk: RiskLevel;
  riskReasons: string[];
  notVerified: string[];
  dimensions: DimensionAssessment[];
  checks: EvidenceCheck[];
  metadata: SiteMetadata;
  registration: { registrar?: string; registeredAt?: string; expiresAt?: string; ageDays?: number };
  hosting: { addresses: string[]; asn?: string; network?: string; country?: string };
  disclaimer: string;
}
export const DISCLAIMER =
  'This report describes what each source returned at the time shown. It is not a guarantee that a website is safe, honest or operated by who it claims to be.';

/* ---------- Plans ---------- */
export const PLAN_IDS = ['FREE', 'PRO', 'BUSINESS'] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export interface Entitlements { checksPerDay: number; monitors: number; bulkPerRequest: number; apiKeys: number; aiPerDay: number; historyDays: number }
export const ENTITLEMENTS: Record<PlanId, Entitlements> = {
  FREE: { checksPerDay: 25, monitors: 3, bulkPerRequest: 0, apiKeys: 0, aiPerDay: 10, historyDays: 30 },
  PRO: { checksPerDay: 250, monitors: 50, bulkPerRequest: 0, apiKeys: 0, aiPerDay: 100, historyDays: 365 },
  BUSINESS: { checksPerDay: 2500, monitors: 500, bulkPerRequest: 50, apiKeys: 10, aiPerDay: 500, historyDays: 1095 },
};

/* ---------- Enumerations shared with the database ---------- */
export const CONTACT_STAGES = ['LEAD', 'QUALIFIED', 'CUSTOMER', 'INACTIVE'] as const;
export const LEAD_SOURCES = ['SIGNUP', 'CONTACT_FORM', 'SUPPORT', 'IMPORT', 'MANUAL'] as const;
export const DEAL_STAGES = ['NEW', 'CONTACTED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'] as const;
export const TICKET_STATUSES = ['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'] as const;
export const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
export const CONTENT_TYPES = ['PAGE', 'LANDING', 'POST'] as const;
export const CONTENT_STATUSES = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'] as const;
export const CAMPAIGN_KINDS = ['EDUCATION', 'SEO', 'SOCIAL', 'EMAIL', 'LEAD_GENERATION', 'RETENTION'] as const;
export const CAMPAIGN_STATUSES = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'ACTIVE', 'COMPLETED', 'CANCELLED'] as const;
export const CALENDAR_CHANNELS = ['BLOG', 'LINKEDIN', 'X', 'FACEBOOK', 'INSTAGRAM', 'EMAIL', 'IN_APP', 'LANDING'] as const;
export const CALENDAR_STATUSES = ['PLANNED', 'DRAFTED', 'APPROVED', 'PUBLISHED', 'SKIPPED'] as const;
export const PAYMENT_PROVIDERS = ['STRIPE', 'MPESA', 'PAYPAL', 'BANK_TRANSFER', 'PAYONEER'] as const;
export type PaymentProviderId = (typeof PAYMENT_PROVIDERS)[number];
export const INCIDENT_STATUSES = ['OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED'] as const;
export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export type ReadinessState = 'READY_PRODUCTION' | 'READY_SANDBOX' | 'NOT_CONFIGURED' | 'UNAVAILABLE';
export interface IntegrationStatus { id: string; name: string; category: string; state: ReadinessState; detail: string; requiredEnv: string[] }

/* ---------- Request schemas ---------- */
const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
const id = z.string().min(1).max(40);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z.string().min(12, 'Use at least 12 characters').max(200);
const httpsUrl = z.url({ protocol: /^https$/ }).max(500);
const isoDate = z.iso.datetime({ offset: true });
export const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens').max(120);

export const schemas = {
  register: z.object({ email, password, name: text(120), marketingConsent: z.boolean().default(false) }),
  login: z.object({ email, password: z.string().min(1).max(200), code: z.string().trim().max(20).optional(), client: z.enum(['web', 'native']).default('web') }),
  code: z.object({ code: z.string().trim().min(6).max(20) }),
  mfaDisable: z.object({ password: z.string().min(1).max(200), code: z.string().trim().min(6).max(20) }),
  forgot: z.object({ email }),
  reset: z.object({ token: z.string().min(20).max(200), password }),
  token: z.object({ token: z.string().min(20).max(200) }),
  profile: z.object({ name: text(120).optional(), marketingConsent: z.boolean().optional(), emailAlerts: z.boolean().optional() }),
  changePassword: z.object({ current: z.string().min(1).max(200), next: password }),
  deleteAccount: z.object({ password: z.string().min(1).max(200), confirm: z.literal('DELETE') }),

  verify: z.object({ input: text(2048), fresh: z.boolean().default(false) }),
  bulk: z.object({ inputs: z.array(text(2048)).min(1).max(50) }),
  monitor: z.object({ domain: text(253), intervalHours: z.union([z.literal(6), z.literal(12), z.literal(24), z.literal(168)]).default(24) }),
  monitorPatch: z.object({ active: z.boolean().optional(), intervalHours: z.union([z.literal(6), z.literal(12), z.literal(24), z.literal(168)]).optional() }),
  claim: z.object({ domain: text(253) }),
  listing: z.object({ listed: z.boolean(), organization: text(160).optional(), category: text(60).optional() }),
  apiKey: z.object({ name: text(80) }),
  report: z.object({ domain: text(253), reason: z.enum(['PHISHING', 'MALWARE', 'IMPERSONATION', 'SCAM', 'OTHER']), details: text(2000) }),

  ask: z.object({ question: text(1000, 2), domain: z.string().max(253).optional() }),
  nlSearch: z.object({ query: text(300, 2) }),
  aiDraft: z.object({ kind: z.enum(['LEAD_CLASSIFICATION', 'CAMPAIGN_BRIEF', 'ADMIN_SUMMARY', 'MONITOR_SUMMARY', 'TICKET_REPLY']), targetId: z.string().max(40).optional(), instructions: z.string().max(1000).optional() }),
  aiDecision: z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().max(500).optional() }),

  contactForm: z.object({ name: text(120), email, company: z.string().trim().max(160).optional(), message: text(4000), consent: z.literal(true) }),
  contact: z.object({ name: text(120), email, company: z.string().trim().max(160).optional(), phone: z.string().trim().max(40).optional(), stage: z.enum(CONTACT_STAGES).default('LEAD'), notes: z.string().max(4000).optional(), tags: z.array(text(40)).max(20).default([]), lawfulBasis: text(300) }),
  contactPatch: z.object({ name: text(120).optional(), company: z.string().trim().max(160).nullable().optional(), phone: z.string().trim().max(40).nullable().optional(), stage: z.enum(CONTACT_STAGES).optional(), notes: z.string().max(4000).nullable().optional(), tags: z.array(text(40)).max(20).optional() }),
  contactImport: z.object({ csv: z.string().min(5).max(1_000_000), attestation: z.literal(true), lawfulBasis: text(300, 10) }),
  activity: z.object({ kind: z.enum(['NOTE', 'CALL', 'MEETING', 'EMAIL_LOGGED']), body: text(4000) }),
  deal: z.object({ contactId: id, title: text(160), valueMinor: z.number().int().min(0).max(1_000_000_000).default(0), currency: z.string().regex(/^[A-Z]{3}$/).default('USD'), stage: z.enum(DEAL_STAGES).default('NEW') }),
  dealPatch: z.object({ stage: z.enum(DEAL_STAGES).optional(), title: text(160).optional(), valueMinor: z.number().int().min(0).max(1_000_000_000).optional() }),
  followUp: z.object({ contactId: id, title: text(200), dueAt: isoDate }),
  segment: z.object({ name: text(80), rule: z.object({ stage: z.enum(CONTACT_STAGES).optional(), source: z.enum(LEAD_SOURCES).optional(), tag: z.string().max(40).optional(), consentedOnly: z.boolean().optional() }) }),
  ticket: z.object({ subject: text(160), body: text(5000), priority: z.enum(PRIORITIES).default('NORMAL') }),
  ticketReply: z.object({ body: text(5000), internal: z.boolean().default(false) }),
  ticketPatch: z.object({ status: z.enum(TICKET_STATUSES).optional(), priority: z.enum(PRIORITIES).optional() }),

  content: z.object({ type: z.enum(CONTENT_TYPES), title: text(160), slug, excerpt: z.string().max(400).default(''), body: z.string().max(100_000), seoTitle: z.string().max(70).optional(), seoDescription: z.string().max(170).optional(), categoryId: id.nullable().optional(), tags: z.array(text(40)).max(15).default([]), coverId: id.nullable().optional() }),
  contentTransition: z.object({ to: z.enum(CONTENT_STATUSES), publishAt: isoDate.optional(), note: z.string().max(500).optional() }),
  category: z.object({ name: text(60), slug }),
  mediaPatch: z.object({ alt: text(300) }),

  campaign: z.object({ name: text(160), kind: z.enum(CAMPAIGN_KINDS), objective: text(1000), audience: text(500), startsAt: isoDate, endsAt: isoDate, budgetMinor: z.number().int().min(0).max(1_000_000_000).default(0), segmentId: id.nullable().optional() }),
  campaignTransition: z.object({ to: z.enum(CAMPAIGN_STATUSES), note: z.string().max(500).optional() }),
  calendarEntry: z.object({ date: z.iso.date(), channel: z.enum(CALENDAR_CHANNELS), title: text(200), brief: text(3000), audience: text(200), keyword: z.string().max(120).optional(), sourceUrl: httpsUrl.optional(), campaignId: id.nullable().optional() }),
  calendarPatch: z.object({ date: z.iso.date().optional(), title: text(200).optional(), brief: text(3000).optional(), status: z.enum(CALENDAR_STATUSES).optional(), publishedUrl: httpsUrl.optional() }),
  competitor: z.object({ name: text(120), url: httpsUrl, positioning: text(2000), sourceUrl: httpsUrl }),
  keyword: z.object({ term: text(120), intent: z.enum(['INFORMATIONAL', 'NAVIGATIONAL', 'COMMERCIAL', 'TRANSACTIONAL']), targetPath: z.string().max(200).optional(), notes: z.string().max(500).optional() }),

  checkout: z.object({ plan: z.enum(['PRO', 'BUSINESS']), provider: z.enum(PAYMENT_PROVIDERS), phone: z.string().regex(/^254[17]\d{8}$/, 'Use the format 2547XXXXXXXX').optional() }),
  planPatch: z.object({ priceMinor: z.number().int().min(1).max(100_000_000).nullable(), currency: z.string().regex(/^[A-Z]{3}$/), active: z.boolean() }),
  refund: z.object({ amountMinor: z.number().int().min(1), reason: text(500) }),
  bankMatch: z.object({ invoiceNumber: text(40), bankReference: text(80), amountMinor: z.number().int().min(1), currency: z.string().regex(/^[A-Z]{3}$/), receivedAt: isoDate }),

  rolesPatch: z.object({ roles: z.array(z.enum(ROLES)).min(1) }),
  userStatus: z.object({ disabled: z.boolean(), reason: text(300) }),
  listingDecision: z.object({ decision: z.enum(['APPROVED', 'REJECTED']), note: z.string().max(500).optional() }),
  incident: z.object({ title: text(160), severity: z.enum(SEVERITIES), description: text(4000) }),
  incidentPatch: z.object({ status: z.enum(INCIDENT_STATUSES).optional(), note: text(4000).optional() }),
  settings: z.object({
    registrationOpen: z.boolean().optional(), aiEnabled: z.boolean().optional(), aiMonthlyBudgetUsd: z.number().min(0).max(100_000).optional(),
    retention: z.object({ verificationDays: z.number().int().min(30).max(3650), securityEventDays: z.number().int().min(90).max(3650), notificationDays: z.number().int().min(7).max(3650) }).optional(),
  }),
} as const;

export const exportKinds = ['contacts', 'users', 'payments', 'verifications', 'audit'] as const;
export type ExportKind = (typeof exportKinds)[number];

/* ---------- API error shape ---------- */
export interface ApiError { statusCode: number; code: string; message: string; details?: unknown }

/** Typed fetch wrapper shared by the web, mobile and desktop clients. */
export class ApiClientError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) { super(message); this.name = 'ApiClientError'; }
}
export interface ClientOptions { baseUrl: string; getToken?: () => string | null | Promise<string | null>; fetchImpl?: typeof fetch }
export function createClient(opts: ClientOptions) {
  return async function request<T = unknown>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json', 'x-search-it-client': '1', ...init.headers };
    const token = await opts.getToken?.();
    if (token) headers.authorization = `Bearer ${token}`;
    const isForm = typeof FormData !== 'undefined' && init.body instanceof FormData;
    if (init.body !== undefined && !isForm) headers['content-type'] = 'application/json';
    let res: Response;
    try {
      res = await (opts.fetchImpl ?? fetch)(opts.baseUrl + path, {
        method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'), headers, credentials: token ? 'omit' : 'same-origin',
        body: init.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body),
      });
    } catch { throw new ApiClientError(0, 'NETWORK', 'Could not reach Search-it. Check your connection and try again.'); }
    const raw = await res.text();
    let data: any = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
    if (!res.ok) throw new ApiClientError(res.status, data?.code ?? 'HTTP_' + res.status, data?.message ?? `The request failed (${res.status}).`, data?.details);
    return data as T;
  };
}
