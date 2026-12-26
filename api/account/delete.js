// POST /api/account/delete — deletes the signed-in customer's account.
//
// See deleteAccountData for what's removed. Staff accounts can't be deleted
// this way, so the shop can't lock itself out; an admin can remove staff
// from Settings (api/admin/delete-user.js).
import { handle, getCaller, getUserDoc, HttpError } from '../_lib/http.js'
import { deleteAccountData } from '../_lib/accounts.js'

export { DELETED_NAME } from '../_lib/accounts.js'

export default handle(async (body, req) => {
  const { uid } = await getCaller(req)
  const user = await getUserDoc(uid)
  if (user && ['employee', 'admin'].includes(user.role)) {
    throw new HttpError(403, 'Staff accounts can only be removed by the shop owner.', 'staff-account')
  }
  return deleteAccountData(uid)
})
