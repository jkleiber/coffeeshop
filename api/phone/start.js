// POST /api/phone/start { phone } — texts a verification code to the number
import { handle } from '../_lib/http.js'
import { normalizePhone } from '../_lib/phone.js'
import { sendCode } from '../_lib/sms.js'
import { requirePhoneSignIn } from '../_lib/features.js'

export default handle(async (body) => {
  await requirePhoneSignIn()
  const phone = normalizePhone(body.phone)
  await sendCode(phone)
  return { phone }
})
