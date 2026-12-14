import { config } from '../config/env.js';

const PROVIDERS = ['africastalking'];

export const smsProviderName = () => (PROVIDERS.includes(config.sms.provider) ? config.sms.provider : null);
export const isSmsConfigured = () => Boolean(smsProviderName() && config.sms.apiKey && config.sms.username);

async function sendAfricasTalking(to, message) {
  const sandbox = config.sms.username === 'sandbox';
  const url = sandbox
    ? 'https://api.sandbox.africastalking.com/version1/messaging'
    : 'https://api.africastalking.com/version1/messaging';
  const body = new URLSearchParams({ username: config.sms.username, to, message });
  if (config.sms.senderId) body.set('from', config.sms.senderId);

  const res = await fetch(url, {
    method: 'POST',
    headers: { apiKey: config.sms.apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  if (!res.ok) return { status: 'failed', error: `HTTP ${res.status}: ${text.slice(0, 300)}` };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { status: 'failed', error: `Unexpected provider response: ${text.slice(0, 300)}` };
  }
  const r = data?.SMSMessageData?.Recipients?.[0];
  if (!r) return { status: 'failed', error: data?.SMSMessageData?.Message || 'No recipient result returned' };
  // statusCode 100/101/102 = Processed / Sent / Queued. Delivery is confirmed later via the callback.
  if ([100, 101, 102].includes(Number(r.statusCode))) {
    return { status: 'sent', providerMessageId: r.messageId };
  }
  return { status: 'failed', error: `${r.status} (code ${r.statusCode})` };
}

/**
 * Send an SMS. Returns { status: 'skipped' | 'sent' | 'failed', provider, providerMessageId?, error? }.
 * 'sent' means the provider accepted the message; 'delivered' is only recorded on a delivery report.
 */
export async function sendSms({ to, message }) {
  const provider = smsProviderName();
  if (!isSmsConfigured()) {
    return { status: 'skipped', provider, error: 'SMS channel not configured (SMS_PROVIDER / SMS_API_KEY / SMS_USERNAME)' };
  }
  if (!to) return { status: 'skipped', provider, error: 'Contact has no phone number' };
  try {
    const result = await sendAfricasTalking(to, message.slice(0, 459));
    return { provider, ...result };
  } catch (err) {
    return { status: 'failed', provider, error: String(err.message || err).slice(0, 480) };
  }
}
