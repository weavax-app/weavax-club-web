import {
  Timestamp,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore'
import { getFirebaseDb } from '@/lib/firebase'

/**
 * Colecciones de Firestore en el proyecto `weavax-club`.
 * Ajusta estos nombres si tu esquema usa rutas distintas.
 */
export const MEMBERS_COLLECTION = 'members'
export const ATTENDANCES_COLLECTION = 'attendances'

export interface MemberPass {
  hasRecord: boolean
  qrValue: string
  planName: string
  gymName: string
  status: 'active' | 'inactive' | 'pending'
  daysRemaining: number | null
  streak: number
}

export interface AttendanceRecord {
  id: string
  gymName: string
  createdAt: Date | null
  status?: string
}

function parseDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate()
  if (value instanceof Date) return value
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

export function subscribeToMemberPass(
  uid: string,
  onData: (pass: MemberPass) => void,
  onError: (error: Error) => void,
): () => void {
  const db = getFirebaseDb()
  if (!db) {
    onData({
      hasRecord: false,
      qrValue: `weavax:${uid}`,
      planName: 'Sin conexión a Firestore',
      gymName: 'WeaVax Club',
      status: 'pending',
      daysRemaining: null,
      streak: 0,
    })
    return () => {}
  }

  const memberRef = doc(db, MEMBERS_COLLECTION, uid)
  return onSnapshot(
    memberRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData({
          hasRecord: false,
          qrValue: `weavax:${uid}`,
          planName: 'Membresía pendiente',
          gymName: 'WeaVax Club',
          status: 'pending',
          daysRemaining: null,
          streak: 0,
        })
        return
      }

      const data = snapshot.data()
      const rawStatus = String(data.status ?? 'active').toLowerCase()
      const status: MemberPass['status'] =
        rawStatus === 'inactive' || rawStatus === 'expired'
          ? 'inactive'
          : rawStatus === 'pending'
            ? 'pending'
            : 'active'

      onData({
        hasRecord: true,
        qrValue: String(data.qrToken ?? data.qrCode ?? data.passCode ?? `weavax:${uid}`),
        planName: String(data.planName ?? data.plan ?? 'Plan Club'),
        gymName: String(data.gymName ?? data.clubName ?? 'WeaVax Club'),
        status,
        daysRemaining: typeof data.daysRemaining === 'number' ? data.daysRemaining : null,
        streak: typeof data.streak === 'number' ? data.streak : 0,
      })
    },
    (error) => onError(error),
  )
}

export function subscribeToAttendances(
  uid: string,
  onData: (records: AttendanceRecord[]) => void,
  onError: (error: Error) => void,
): () => void {
  const db = getFirebaseDb()
  if (!db) {
    onData([])
    return () => {}
  }

  const q = query(
    collection(db, ATTENDANCES_COLLECTION),
    where('userId', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(10),
  )

  return onSnapshot(
    q,
    (snapshot) => {
      const items: AttendanceRecord[] = snapshot.docs.map((item) => {
        const data = item.data()
        return {
          id: item.id,
          gymName: String(data.gymName ?? data.clubName ?? 'Gimnasio WeaVax'),
          createdAt: parseDate(data.createdAt ?? data.timestamp),
          status: data.status ? String(data.status) : undefined,
        }
      })
      onData(items)
    },
    (error) => onError(error),
  )
}
