// Twilio: Verify for sign-in codes, Messaging for "your drink is ready" texts.
//
// Set in Vercel's environment variables:
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN
//   TWILIO_VERIFY_SERVICE_SID   (Verify service, for codes)
//   TWILIO_FROM                 (a registered number like +15551234567, or a Messaging Service SID MG...)
//
// For local development set SMS_DEV_MODE=true instead: every code is 123456 and
// texts are printed to the console. Dev mode only runs against the Firebase
// emulators, so a deploy pointed at live data can never accept the fixed code.
import twilio from 'twilio'
import { HttpError } from './http.js'
import { ConfigError } from './firebaseAdmin.js'

export const DEV_CODE = '123456'

const devMode = process.env.SMS_DEV_MODE === 'true'
if (devMode && (!process.env.FIRESTORE_EMULATOR_HOST || process.env.VERCEL)) {
  throw new Error('SMS_DEV_MODE only works with the Firebase emulators')
}

let client = null
const getClient = () => {
  if (!client) {
    const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env
    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) throw new ConfigError('TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN is not set on this deployment')
    client = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN)
  }
  return client
}

const verifyService = () => {
  const sid = process.env.TWILIO_VERIFY_SERVICE_SID
  if (!sid?.startsWith('VA')) throw new ConfigError('TWILIO_VERIFY_SERVICE_SID is not set (it starts with VA)')
  return getClient().verify.v2.services(sid)
}

export const sendCode = async (phone) => {
  if (devMode) {
    console.log(`[sms dev] verification code for ${phone}: ${DEV_CODE}`)
    return
  }
  try {
    await verifyService().verifications.create({ to: phone, channel: 'sms' })
  } catch (err) {
    // 60200: invalid number, 60203: too many attempts for this number
    if (err.code === 60203) throw new HttpError(429, 'Too many codes sent to this number. Try again in a few minutes.', 'too-many-requests')
    if (err.code === 60200 || err.code === 21614) throw new HttpError(400, "That number can't receive texts.", 'invalid-phone')
    throw err
  }
}

// True when the code is right for this number
export const checkCode = async (phone, code) => {
  code = String(code ?? '').trim()
  if (!/^\d{4,10}$/.test(code)) return false
  if (devMode) return code === DEV_CODE
  try {
    const check = await verifyService().verificationChecks.create({ to: phone, code })
    return check.status === 'approved'
  } catch (err) {
    // 20404: no pending verification (expired or already used)
    if (err.status === 404 || err.code === 20404) return false
    if (err.code === 60202) throw new HttpError(429, 'Too many wrong codes. Request a new one.', 'too-many-requests')
    throw err
  }
}

export const sendText = async (phone, body) => {
  if (devMode) {
    console.log(`[sms dev] text to ${phone}: ${body}`)
    return
  }
  const from = process.env.TWILIO_FROM
  if (!from) throw new ConfigError('TWILIO_FROM is not set on this deployment')
  const sender = from.startsWith('MG') ? { messagingServiceSid: from } : { from }
  await getClient().messages.create({ to: phone, body, ...sender })
}
