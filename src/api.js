import { auth } from './firebase'

// Calls one of the app's /api functions. Sends the signed-in user's ID token,
// and throws an Error with the server's message and `code` on failure.
export const callApi = async (path, body = {}) => {
  const headers = { 'Content-Type': 'application/json' }
  const token = await auth.currentUser?.getIdToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let res
  try {
    res = await fetch(`/api/${path}`, { method: 'POST', headers, body: JSON.stringify(body) })
  } catch {
    throw Object.assign(new Error('Could not reach the server. Check your connection.'), { code: 'network' })
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { code: data.code })
  return data
}

// Shows +15551234567 as (555) 123-4567
export const formatPhone = (e164) => {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164 ?? '')
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : (e164 ?? '')
}
