import { HttpError } from './http.js'

// Normalizes a phone number to E.164 (+15551234567). Numbers without a
// country code are treated as US numbers.
export const normalizePhone = (input) => {
  const raw = String(input ?? '').trim()
  const digits = raw.replace(/\D/g, '')
  let e164
  if (raw.startsWith('+')) e164 = '+' + digits
  else if (digits.length === 10) e164 = '+1' + digits
  else if (digits.length === 11 && digits.startsWith('1')) e164 = '+' + digits
  if (!e164 || !/^\+[1-9]\d{7,14}$/.test(e164)) {
    throw new HttpError(400, 'Enter a valid phone number, like (555) 123-4567.', 'invalid-phone')
  }
  return e164
}
