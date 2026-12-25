// Admin switches in settings/store, so text features can be turned on without a
// redeploy (for example once Twilio approves the sending number). Missing = off.
import { db } from './firebaseAdmin.js'
import { HttpError } from './http.js'

export const getFeatures = async () => {
  const data = (await db().collection('settings').doc('store').get()).data() ?? {}
  return { phoneSignIn: data.phoneSignIn === true, readyTexts: data.readyTexts === true }
}

export const requirePhoneSignIn = async () => {
  if (!(await getFeatures()).phoneSignIn) {
    throw new HttpError(503, 'Phone sign-in is not available right now.', 'phone-disabled')
  }
}
