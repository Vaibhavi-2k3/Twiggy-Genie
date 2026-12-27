import { config } from './config.js';

export interface OtpDeliveryResult {
  delivery: 'resend' | 'demo_preview';
  dev_otp?: string;
}

/**
 * Send a 6-digit OTP email.
 * - Uses Resend HTTPS API when RESEND_API_KEY is configured (zero extra npm deps).
 * - Otherwise transparently returns demo_preview + dev_otp so live testing works
 *   without SMTP credentials while being 100% honest that no real inbox email was sent.
 */
export async function sendOtpEmail(params: {
  to: string;
  otp: string;
  purpose: 'verify_email' | 'reset_password';
}): Promise<OtpDeliveryResult> {
  const subject =
    params.purpose === 'verify_email'
      ? 'Verify your Twiggy Genie email'
      : 'Reset your Twiggy Genie password';

  const heading =
    params.purpose === 'verify_email'
      ? 'Verify your email address'
      : 'Password reset verification code';

  if (config.resendApiKey) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: [params.to],
        subject,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:460px;margin:auto;padding:24px;border:1px solid #fed7aa;border-radius:16px;">
            <h2 style="color:#ea580c;margin:0 0 8px;">Twiggy Genie</h2>
            <p style="color:#292524;font-size:15px;margin:0 0 16px;">${heading}</p>
            <div style="font-size:32px;font-weight:800;letter-spacing:8px;text-align:center;background:#fff7ed;color:#9a3412;padding:16px;border-radius:12px;">
              ${params.otp}
            </div>
            <p style="color:#78716c;font-size:12px;margin:16px 0 0;">
              This code expires in 10 minutes. If you didn't request this, you can safely ignore this email.
            </p>
          </div>
        `,
      }),
    });

    if (res.ok) {
      return { delivery: 'resend' };
    }
    const errText = await res.text().catch(() => '');
    console.warn(`[Email] Resend failed (${res.status}): ${errText.slice(0, 200)} — falling back to demo_preview.`);
  }

  console.log(`[OTP:${params.purpose}] ${params.to} -> ${params.otp} (set RESEND_API_KEY for real email delivery)`);
  return { delivery: 'demo_preview', dev_otp: params.otp };
}
