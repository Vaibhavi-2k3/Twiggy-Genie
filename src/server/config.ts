import 'dotenv/config';
import path from 'node:path';

export const config = {
  port: Number(process.env.PORT ?? 3001),
  dbPath: process.env.DB_PATH ?? path.resolve(process.cwd(), 'data/twiggy.db'),
  datasetDir: path.resolve(process.cwd(), 'data/twiggy_genie_v1'),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  highValueThreshold: 2000, // M5: ask again above ₹2,000
  confirmationTtlSeconds: Number(process.env.CONFIRMATION_TTL_SECONDS ?? 600), // 10 min
  sessionTtlDays: 14,
  // Optional real email delivery via Resend (falls back to honest demo_preview mode)
  resendApiKey: process.env.RESEND_API_KEY?.trim() || '',
  emailFrom: process.env.EMAIL_FROM?.trim() || 'Twiggy Genie <onboarding@resend.dev>',
  otpTtlMinutes: Number(process.env.OTP_TTL_MINUTES ?? 10),
  orderStepSeconds: Number(process.env.ORDER_STEP_SECONDS ?? 12),
};
