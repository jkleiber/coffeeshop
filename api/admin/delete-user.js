// POST /api/admin/delete-user { uid } — admins only. Deletes a customer's or
// staff member's account (see deleteAccountData). Admin accounts can't be
// deleted, so one admin can't remove another by accident: change their role
// first (api/admin/set-role.js).
import { handle, requireAdmin, getUserDoc, HttpError } from '../_lib/http.js'
import { deleteAccountData } from '../_lib/accounts.js'
import { checkUid } from './rename-user.js'

export default handle(async (body, req) => {
  const caller = await requireAdmin(req)
  const uid = checkUid(body.uid)
  if (uid === caller.uid) throw new HttpError(403, "You can't delete your own account here.", 'self')
  const user = await getUserDoc(uid)
  if (!user) throw new HttpError(404, 'That account no longer exists.', 'not-found')
  if (user.role === 'admin') throw new HttpError(403, "Admin accounts can't be deleted. Change their role first.", 'admin-account')
  return deleteAccountData(uid)
})
