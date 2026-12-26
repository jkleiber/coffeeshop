import { adminAuth, db, ConfigError } from './firebaseAdmin.js'

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

// Wraps a handler: POST-only, JSON body, and errors returned as { error, code }
export const handle = (fn) => async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' })
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {})
    res.status(200).json(await fn(body, req))
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code })
    if (err instanceof ConfigError) {
      // Names the missing or broken setting, never its value
      console.error('Server configuration:', err.message)
      return res.status(500).json({ error: 'The server is not set up yet.', code: 'server-misconfigured', detail: err.message })
    }
    console.error(err)
    res.status(500).json({ error: 'Something went wrong on the server.' })
  }
}

// The signed-in caller, from the "Authorization: Bearer <Firebase ID token>" header
export const getCaller = async (req, { required = true } = {}) => {
  const header = req.headers.authorization ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) {
    if (required) throw new HttpError(401, 'Sign in first.', 'unauthenticated')
    return null
  }
  try {
    return await adminAuth().verifyIdToken(token)
  } catch {
    throw new HttpError(401, 'Your session expired. Sign in again.', 'unauthenticated')
  }
}

export const getUserDoc = async (uid) => {
  const snap = await db().collection('users').doc(uid).get()
  return snap.exists ? snap.data() : null
}

export const requireAdmin = async (req) => {
  const caller = await getCaller(req)
  const user = await getUserDoc(caller.uid)
  if (user?.role !== 'admin') throw new HttpError(403, 'Only admins can do that.', 'permission-denied')
  return caller
}

export const requireEmployee = async (req) => {
  const caller = await getCaller(req)
  const user = await getUserDoc(caller.uid)
  if (!user || !['employee', 'admin'].includes(user.role)) {
    throw new HttpError(403, 'Only staff can do that.', 'permission-denied')
  }
  return caller
}
