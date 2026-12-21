import {
  DocumentData,
  FirestoreError,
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
 * Soporta tanto estructura multi-gimnasio (`users/{uid}` -> `gyms/{gymId}/members/{uid}`)
 * como colecciones raíz (`members/{uid}` y `attendances`).
 */
export const USERS_COLLECTION = 'users'
export const GYMS_COLLECTION = 'gyms'
export const MEMBERS_COLLECTION = 'members'
export const ATTENDANCES_COLLECTION = 'attendances'

export type LinkStatus = 'linked' | 'unlinked' | 'permission_denied'

export interface MemberPass {
  linkStatus: LinkStatus
  qrValue: string | null
  planName: string | null
  gymName: string | null
  gymId: string | null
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

function isPermissionDenied(error: unknown): boolean {
  const code = (error as FirestoreError | undefined)?.code ?? ''
  return code === 'permission-denied'
}

function mapMemberDoc(data: DocumentData, gymIdFallback: string | null = null): MemberPass {
  const rawStatus = String(data.status ?? 'active').toLowerCase()
  const status: MemberPass['status'] =
    rawStatus === 'inactive' || rawStatus === 'expired'
      ? 'inactive'
      : rawStatus === 'pending'
        ? 'pending'
        : 'active'

  const rawQr = data.qrToken ?? data.qrCode ?? data.passCode ?? null
  const qrValue = typeof rawQr === 'string' && rawQr.trim().length > 0 ? rawQr.trim() : null

  return {
    linkStatus: 'linked',
    qrValue,
    planName: data.planName ? String(data.planName) : data.plan ? String(data.plan) : null,
    gymName: data.gymName ? String(data.gymName) : data.clubName ? String(data.clubName) : null,
    gymId: data.gymId ? String(data.gymId) : data.clubId ? String(data.clubId) : gymIdFallback,
    status,
    daysRemaining: typeof data.daysRemaining === 'number' ? data.daysRemaining : null,
    streak: typeof data.streak === 'number' ? data.streak : 0,
  }
}

function unlinkedPass(linkStatus: 'unlinked' | 'permission_denied' = 'unlinked'): MemberPass {
  return {
    linkStatus,
    qrValue: null,
    planName: null,
    gymName: null,
    gymId: null,
    status: 'pending',
    daysRemaining: null,
    streak: 0,
  }
}

/**
 * Suscribe al pase del socio y sus asistencias recientes en Firestore.
 * Maneja cuentas aún no vinculadas a un gimnasio y errores de permisos sin lanzar fallos en rojo.
 */
export function subscribeToMemberData(
  uid: string,
  onPass: (pass: MemberPass) => void,
  onAttendances: (records: AttendanceRecord[]) => void,
): () => void {
  const db = getFirebaseDb()
  if (!db) {
    onPass(unlinkedPass('unlinked'))
    onAttendances([])
    return () => {}
  }

  let unsubMember: (() => void) | null = null
  let unsubAttendances: (() => void) | null = null

  const clearNested = () => {
    unsubMember?.()
    unsubMember = null
    unsubAttendances?.()
    unsubAttendances = null
  }

  const subscribeAttendances = (gymId: string | null) => {
    unsubAttendances?.()
    const targetCollection = gymId
      ? collection(db, GYMS_COLLECTION, gymId, ATTENDANCES_COLLECTION)
      : collection(db, ATTENDANCES_COLLECTION)

    const q = query(
      targetCollection,
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(10),
    )

    unsubAttendances = onSnapshot(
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
        onAttendances(items)
      },
      () => {
        // Si aún no hay permisos o índice compuesto para asistencias, devolvemos lista vacía sin romper la vista.
        onAttendances([])
      },
    )
  }

  const subscribeFallbackMember = () => {
    unsubMember?.()
    unsubMember = onSnapshot(
      doc(db, MEMBERS_COLLECTION, uid),
      (snapshot) => {
        if (!snapshot.exists()) {
          onPass(unlinkedPass('unlinked'))
          onAttendances([])
          return
        }
        const pass = mapMemberDoc(snapshot.data())
        onPass(pass)
        subscribeAttendances(pass.gymId)
      },
      (error) => {
        onPass(unlinkedPass(isPermissionDenied(error) ? 'permission_denied' : 'unlinked'))
        onAttendances([])
      },
    )
  }

  const unsubUser = onSnapshot(
    doc(db, USERS_COLLECTION, uid),
    (userSnap) => {
      if (!userSnap.exists()) {
        subscribeFallbackMember()
        return
      }

      const userData = userSnap.data()
      const gymId = userData.gymId
        ? String(userData.gymId)
        : userData.activeGymId
          ? String(userData.activeGymId)
          : userData.clubId
            ? String(userData.clubId)
            : null

      if (!gymId) {
        if (userData.planName || userData.qrToken || userData.qrCode) {
          onPass(mapMemberDoc(userData, null))
          subscribeAttendances(null)
        } else {
          subscribeFallbackMember()
        }
        return
      }

      clearNested()
      unsubMember = onSnapshot(
        doc(db, GYMS_COLLECTION, gymId, MEMBERS_COLLECTION, uid),
        (gymMemberSnap) => {
          if (gymMemberSnap.exists()) {
            onPass(mapMemberDoc(gymMemberSnap.data(), gymId))
          } else if (userData.planName || userData.qrToken || userData.qrCode) {
            onPass(mapMemberDoc(userData, gymId))
          } else {
            onPass(unlinkedPass('unlinked'))
          }
          subscribeAttendances(gymId)
        },
        (error) => {
          if (userData.planName || userData.qrToken || userData.qrCode) {
            onPass(mapMemberDoc(userData, gymId))
          } else {
            onPass(unlinkedPass(isPermissionDenied(error) ? 'permission_denied' : 'unlinked'))
          }
          subscribeAttendances(gymId)
        },
      )
    },
    (error) => {
      if (isPermissionDenied(error)) {
        subscribeFallbackMember()
      } else {
        onPass(unlinkedPass('unlinked'))
        onAttendances([])
      }
    },
  )

  return () => {
    unsubUser()
    clearNested()
  }
}
