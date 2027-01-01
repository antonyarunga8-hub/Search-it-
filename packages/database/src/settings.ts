import type { PrismaClient } from './generated/client.js';

export interface PlatformSettings {
  registrationOpen: boolean; aiEnabled: boolean; aiMonthlyBudgetUsd: number;
  retention: { verificationDays: number; securityEventDays: number; notificationDays: number };
}
export const DEFAULT_SETTINGS: PlatformSettings = {
  registrationOpen: true, aiEnabled: true, aiMonthlyBudgetUsd: 50,
  retention: { verificationDays: 1095, securityEventDays: 365, notificationDays: 180 },
};
export async function getSettings(db: PrismaClient): Promise<PlatformSettings> {
  const row = await db.setting.findUnique({ where: { key: 'platform' } });
  return { ...DEFAULT_SETTINGS, ...((row?.value as object | null) ?? {}) };
}
