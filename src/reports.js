import { collection, query, where, orderBy, limit, getDocs, addDoc, serverTimestamp } from 'firebase/firestore'
import { db } from './firebase'
import { summarizeSession } from './pricing'

// Saves the report for the shop session that just ended: every order placed
// since the shop opened. If it was opened before this existed (no openedAt),
// the session starts at the last report, or else at midnight.
export const saveSessionReport = async ({ openedAt, closedAt = Date.now(), closedBy = '' }) => {
  let start = typeof openedAt === 'number' && openedAt <= closedAt ? openedAt : null
  if (start == null) {
    const last = await getDocs(query(collection(db, 'reports'), orderBy('closedAt', 'desc'), limit(1)))
    const midnight = new Date(closedAt); midnight.setHours(0, 0, 0, 0)
    start = Math.max(last.docs[0]?.data().closedAt ?? 0, midnight.getTime())
  }

  const snap = await getDocs(query(collection(db, 'orders'), where('createdAt', '>=', start), where('createdAt', '<=', closedAt)))
  const summary = summarizeSession(snap.docs.map((d) => d.data()))
  const report = {
    ...summary,
    openedAt: start,
    closedAt,
    closedBy,
    note: '',
    createdAt: serverTimestamp(),
  }
  const ref = await addDoc(collection(db, 'reports'), report)
  return { id: ref.id, ...report }
}
