import { User } from 'firebase/auth'
import {
  DocumentData,
  DocumentReference,
  DocumentSnapshot,
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getFirebaseDb } from '@/lib/firebase'

export const USERS_COLLECTION = 'users'
export const GYMS_COLLECTION = 'gyms'
export const MEMBERS_COLLECTION = 'members'
export const MEMBERSHIPS_COLLECTION = 'memberships'
export const CHECKINS_COLLECTION = 'checkins'

const QR_PREFIX = 'weavax://checkin/'
const QR_WEB_PREFIX = 'https://club.weavax.link/checkin/'
const QR_WEB_HTTP_PREFIX = 'http://club.weavax.link/checkin/'
const DOC_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/

export type MembershipVisualState = 'active' | 'expiring_soon' | 'expired' | 'pending_approval'

export interface GymLocation {
  lat: number
  lng: number
}

export interface GymInfo {
  id: string
  name: string
  logoUrl: string
  address: string
  city: string
  hours: string
  phone: string
  isActive: boolean
  location: GymLocation | null
}

export interface MembershipInfo {
  id: string
  userName: string
  planName: string
  status: string
  visualState: MembershipVisualState
  startDate: Date | null
  endDate: Date | null
  daysRemaining: number
  progressFraction: number
  totalCheckins: number
}

export interface CheckInRecord {
  id: string
  userId: string
  userName: string
  timestamp: Date | null
  accessGranted: boolean
}

export interface ClubSessionState {
  loading: boolean
  activeGymId: string | null
  activeGym: GymInfo | null
  gyms: GymInfo[]
  membership: MembershipInfo | null
  checkins: CheckInRecord[]
  totalCheckins: number
  monthlyCheckins: number
  streakDays: number
}

export type QrCheckInResult =
  | {
      outcome: 'granted'
      gymId: string
      gymName: string
      planName: string
      daysRemaining: number
      totalCheckins: number
    }
  | { outcome: 'expired'; gymId: string; gymName: string; planName: string }
  | { outcome: 'pending_approval'; gymId: string; gymName: string; planName: string }
  | { outcome: 'not_enrolled'; gymId: string; gymName: string }
  | { outcome: 'gym_not_found'; gymId: string }
  | { outcome: 'invalid_qr'; rawContent: string }
  | { outcome: 'error'; message: string }

function parseTimestamp(value: unknown): Date | null {
  if (!value) return null
  if (value instanceof Timestamp) return value.toDate()
  if (value instanceof Date) return value
  if (typeof value === 'number' && value > 0) {
    const ms = value < 10_000_000_000 ? value * 1000 : value
    return new Date(ms)
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    const secs = Number(record.seconds ?? record._seconds ?? 0)
    if (secs > 0) return new Date(secs * 1000)
  }
  if (typeof value === 'string' && value.trim()) {
    const d = new Date(value.trim())
    return Number.isNaN(d.getTime()) ? null : d
  }
  return null
}

function safeString(data: DocumentData, ...keys: string[]): string {
  for (const key of keys) {
    const val = data[key]
    if (typeof val === 'string' && val.trim().length > 0) return val.trim()
  }
  return ''
}

function safeInt(data: DocumentData, ...keys: string[]): number {
  for (const key of keys) {
    const val = data[key]
    if (typeof val === 'number' && Number.isFinite(val)) return Math.trunc(val)
    if (typeof val === 'string') {
      const parsed = Number(val)
      if (Number.isFinite(parsed)) return Math.trunc(parsed)
    }
  }
  return 0
}

function cleanGymName(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  return trimmed.includes('/') ? trimmed.slice(trimmed.lastIndexOf('/') + 1).trim() || trimmed : trimmed
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim().length > 0) {
    const parsed = Number(val.trim())
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function resolveGymLocation(data: DocumentData): GymLocation | null {
  const loc = data.location
  let lat: number | null = null
  let lng: number | null = null

  if (loc && typeof loc === 'object') {
    const record = loc as Record<string, unknown>
    lat = toFiniteNumber(record.latitude ?? record.lat)
    lng = toFiniteNumber(record.longitude ?? record.lng)
  } else {
    lat = toFiniteNumber(data.latitude ?? data.lat)
    lng = toFiniteNumber(data.longitude ?? data.lng)
  }

  if (
    lat === null ||
    lng === null ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180 ||
    (lat === 0 && lng === 0)
  ) {
    return null
  }

  return { lat, lng }
}

function mapGymSnapshot(snap: DocumentSnapshot): GymInfo | null {
  if (!snap.exists()) return null
  const data = snap.data() ?? {}
  const name = cleanGymName(safeString(data, 'name', 'gymName')) || cleanGymName(snap.id)
  return {
    id: snap.id,
    name,
    logoUrl: safeString(data, 'logoUrl'),
    address: safeString(data, 'address'),
    city: safeString(data, 'city', 'zone', 'neighborhood'),
    hours: safeString(data, 'hours'),
    phone: safeString(data, 'phone', 'phoneNumber'),
    isActive: data.isActive !== false && data.active !== false,
    location: resolveGymLocation(data),
  }
}

export async function fetchActiveGyms(): Promise<GymInfo[]> {
  const db = getFirebaseDb()
  if (!db) return []
  const snapshot = await getDocs(collection(db, GYMS_COLLECTION))
  return snapshot.docs
    .map(mapGymSnapshot)
    .filter((g): g is GymInfo => g !== null && g.isActive)
    .sort((a, b) => a.name.localeCompare(b.name))
}

function computeDaysRemaining(endDate: Date | null, nowMs = Date.now()): number {
  if (!endDate) return 0
  const diff = endDate.getTime() - nowMs
  if (diff <= 0) return 0
  return Math.ceil(diff / 86_400_000)
}

function computeProgressFraction(startDate: Date | null, endDate: Date | null, nowMs = Date.now()): number {
  if (!startDate || !endDate) return 0
  const total = Math.max(1, endDate.getTime() - startDate.getTime())
  const remaining = Math.min(total, Math.max(0, endDate.getTime() - nowMs))
  return Math.min(1, Math.max(0, remaining / total))
}

function mapMembershipSnapshot(snap: DocumentSnapshot): MembershipInfo | null {
  if (!snap.exists()) return null
  const data = snap.data() ?? {}
  const rawStatus =
    safeString(data, 'status', 'membershipStatus') ||
    (data.active === true || data.isActive === true ? 'active' : 'expired')
  const normalizedStatus = rawStatus.toLowerCase()

  const startDate = parseTimestamp(data.startDate ?? data.createdAt ?? data.joinedAt)
  const endDate = parseTimestamp(data.endDate ?? data.expiresAt ?? data.expirationDate)
  const nowMs = Date.now()
  const daysRemaining = computeDaysRemaining(endDate, nowMs)

  let visualState: MembershipVisualState = 'expired'
  if (
    normalizedStatus === 'pending_approval' ||
    normalizedStatus === 'pending_qr' ||
    normalizedStatus === 'pending_cash'
  ) {
    visualState = 'pending_approval'
  } else if (normalizedStatus === 'active') {
    if (!endDate || endDate.getTime() < nowMs) {
      visualState = 'expired'
    } else if (daysRemaining <= 5) {
      visualState = 'expiring_soon'
    } else {
      visualState = 'active'
    }
  }

  return {
    id: snap.id,
    userName: safeString(data, 'name', 'fullName', 'userName', 'memberName'),
    planName: safeString(data, 'currentPlanName', 'planName', 'plan') || 'Plan Club',
    status: rawStatus,
    visualState,
    startDate,
    endDate,
    daysRemaining,
    progressFraction: computeProgressFraction(startDate, endDate, nowMs),
    totalCheckins: safeInt(data, 'totalCheckins', 'checkInsCount', 'checkinsCount'),
  }
}

function isValidForCheckIn(m: MembershipInfo | null, nowMs = Date.now()): boolean {
  if (!m || !m.endDate) return false
  return m.status.toLowerCase() === 'active' && m.endDate.getTime() >= nowMs
}

function dayKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function computeStreakDays(checkins: CheckInRecord[]): number {
  const validDates = checkins
    .filter((c) => c.timestamp && c.accessGranted)
    .map((c) => c.timestamp as Date)
  if (validDates.length === 0) return 0

  const uniqueDays = new Set(validDates.map(dayKey))
  const cursor = new Date()
  cursor.setHours(0, 0, 0, 0)

  if (!uniqueDays.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
    if (!uniqueDays.has(dayKey(cursor))) return 0
  }

  let streak = 0
  while (uniqueDays.has(dayKey(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

function computeMonthlyCheckins(checkins: CheckInRecord[]): number {
  const now = new Date()
  const month = now.getMonth()
  const year = now.getFullYear()
  return checkins.filter((c) => {
    if (!c.timestamp || !c.accessGranted) return false
    return c.timestamp.getMonth() === month && c.timestamp.getFullYear() === year
  }).length
}

export function parseWeaVaxCheckInGymId(rawContent: string, allowRawGymId = false): string | null {
  const trimmed = rawContent.trim()
  if (!trimmed) return null

  const lower = trimmed.toLowerCase()
  let candidate: string | null = null
  if (lower.startsWith(QR_PREFIX)) {
    candidate = trimmed.slice(QR_PREFIX.length)
  } else if (lower.startsWith(QR_WEB_PREFIX)) {
    candidate = trimmed.slice(QR_WEB_PREFIX.length)
  } else if (lower.startsWith(QR_WEB_HTTP_PREFIX)) {
    candidate = trimmed.slice(QR_WEB_HTTP_PREFIX.length)
  } else if (allowRawGymId && DOC_ID_REGEX.test(trimmed)) {
    candidate = trimmed
  }

  if (!candidate) return null
  const clean = candidate.split('?')[0].split('#')[0].trim().replace(/\/+$/, '')
  return DOC_ID_REGEX.test(clean) ? clean : null
}

export function subscribeToClubSession(
  user: User,
  onState: (state: ClubSessionState) => void,
): () => void {
  const db = getFirebaseDb()
  if (!db) {
    onState({
      loading: false,
      activeGymId: null,
      activeGym: null,
      gyms: [],
      membership: null,
      checkins: [],
      totalCheckins: 0,
      monthlyCheckins: 0,
      streakDays: 0,
    })
    return () => {}
  }

  let currentState: ClubSessionState = {
    loading: true,
    activeGymId: null,
    activeGym: null,
    gyms: [],
    membership: null,
    checkins: [],
    totalCheckins: 0,
    monthlyCheckins: 0,
    streakDays: 0,
  }

  const emit = (patch: Partial<ClubSessionState>) => {
    currentState = { ...currentState, ...patch }
    const grantedCount = currentState.checkins.filter((c) => c.accessGranted).length
    const membershipCount = currentState.membership?.totalCheckins ?? 0
    currentState.totalCheckins = Math.max(membershipCount, grantedCount)
    currentState.monthlyCheckins = computeMonthlyCheckins(currentState.checkins)
    currentState.streakDays = computeStreakDays(currentState.checkins)
    onState({ ...currentState })
  }

  let unsubGym: (() => void) | null = null
  let unsubCheckins: (() => void) | null = null
  let memberUnsubs: Array<() => void> = []

  const clearGymScoped = () => {
    unsubGym?.()
    unsubGym = null
    unsubCheckins?.()
    unsubCheckins = null
    memberUnsubs.forEach((u) => u())
    memberUnsubs = []
  }

  const unsubGymsCatalog = onSnapshot(
    collection(db, GYMS_COLLECTION),
    (snapshot) => {
      const gyms = snapshot.docs
        .map(mapGymSnapshot)
        .filter((g): g is GymInfo => g !== null && g.isActive)
        .sort((a, b) => a.name.localeCompare(b.name))
      emit({ gyms })
    },
    () => {
      // Catálogo opcional
    },
  )

  const subscribeGymScoped = (gymId: string) => {
    clearGymScoped()
    const gymRef = doc(db, GYMS_COLLECTION, gymId)

    unsubGym = onSnapshot(
      gymRef,
      (snap) => {
        emit({ activeGym: mapGymSnapshot(snap), loading: false })
      },
      () => {
        emit({ activeGym: null, loading: false })
      },
    )

    let byUidDoc: DocumentSnapshot | null = null
    let byUserIdDoc: DocumentSnapshot | null = null
    let byEmailDoc: DocumentSnapshot | null = null
    let byMembershipDoc: DocumentSnapshot | null = null

    const recomputeMembership = () => {
      const candidates = [byUidDoc, byUserIdDoc, byEmailDoc, byMembershipDoc]
        .map((d) => (d ? mapMembershipSnapshot(d) : null))
        .filter((m): m is MembershipInfo => m !== null)

      const nowMs = Date.now()
      const resolved =
        candidates.find((m) => isValidForCheckIn(m, nowMs)) ??
        candidates.find((m) => m.visualState === 'pending_approval') ??
        candidates[0] ??
        null

      emit({ membership: resolved, loading: false })
    }

    memberUnsubs.push(
      onSnapshot(
        doc(gymRef, MEMBERS_COLLECTION, user.uid),
        (snap) => {
          byUidDoc = snap.exists() ? snap : null
          recomputeMembership()
        },
        () => {
          byUidDoc = null
          recomputeMembership()
        },
      ),
    )

    memberUnsubs.push(
      onSnapshot(
        doc(gymRef, MEMBERSHIPS_COLLECTION, user.uid),
        (snap) => {
          byMembershipDoc = snap.exists() ? snap : null
          recomputeMembership()
        },
        () => {
          byMembershipDoc = null
          recomputeMembership()
        },
      ),
    )

    memberUnsubs.push(
      onSnapshot(
        query(collection(gymRef, MEMBERS_COLLECTION), where('userId', '==', user.uid), limit(1)),
        (snap) => {
          byUserIdDoc = snap.docs[0] ?? null
          recomputeMembership()
        },
        () => {
          byUserIdDoc = null
        },
      ),
    )

    if (user.email?.trim()) {
      memberUnsubs.push(
        onSnapshot(
          query(
            collection(gymRef, MEMBERS_COLLECTION),
            where('email', '==', user.email.trim()),
            limit(1),
          ),
          (snap) => {
            byEmailDoc = snap.docs[0] ?? null
            recomputeMembership()
          },
          () => {
            byEmailDoc = null
          },
        ),
      )
    }

    // Igual que GymClubRepository.observeRecentCheckIns:
    // filtramos por userId y ordenamos en cliente por `timestamp` para no depender de índices compuestos.
    unsubCheckins = onSnapshot(
      query(collection(gymRef, CHECKINS_COLLECTION), where('userId', '==', user.uid)),
      (snap) => {
        const records: CheckInRecord[] = snap.docs
          .map((d) => {
            const data = d.data()
            return {
              id: d.id,
              userId: safeString(data, 'userId'),
              userName: safeString(data, 'userName', 'memberName'),
              timestamp: parseTimestamp(data.timestamp ?? data.createdAt),
              accessGranted: Boolean(data.accessGranted),
            }
          })
          .sort((a, b) => (b.timestamp?.getTime() ?? 0) - (a.timestamp?.getTime() ?? 0))
        emit({ checkins: records })
      },
      () => {
        emit({ checkins: [] })
      },
    )
  }

  let subscribedGymId: string | null = null
  const unsubUser = onSnapshot(
    doc(db, USERS_COLLECTION, user.uid),
    (snap) => {
      const data = snap.exists() ? snap.data() : {}
      const activeGymId = safeString(data, 'activeGymId', 'gymId', 'clubId') || null
      if (!activeGymId) {
        subscribedGymId = null
        clearGymScoped()
        emit({
          loading: false,
          activeGymId: null,
          activeGym: null,
          membership: null,
          checkins: [],
        })
        return
      }
      if (activeGymId !== subscribedGymId) {
        subscribedGymId = activeGymId
        emit({ activeGymId })
        subscribeGymScoped(activeGymId)
      }
    },
    () => {
      emit({ loading: false })
    },
  )

  return () => {
    unsubUser()
    unsubGymsCatalog()
    clearGymScoped()
  }
}

export async function linkActiveGym(user: User, gymId: string): Promise<void> {
  const db = getFirebaseDb()
  if (!db || !DOC_ID_REGEX.test(gymId)) return

  await setDoc(
    doc(db, USERS_COLLECTION, user.uid),
    {
      activeGymId: gymId,
      userName: (user.displayName?.trim() || user.email?.split('@')[0] || 'Socio WeaVax').slice(0, 120),
      userPhotoUrl: (user.photoURL ?? '').slice(0, 500),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  )
}

export async function processQrCheckIn(
  user: User,
  rawQrContent: string,
  allowRawGymId = false,
): Promise<QrCheckInResult> {
  const gymId = parseWeaVaxCheckInGymId(rawQrContent, allowRawGymId)
  if (!gymId) return { outcome: 'invalid_qr', rawContent: rawQrContent }

  const db = getFirebaseDb()
  if (!db) return { outcome: 'error', message: 'Firebase no está configurado.' }

  try {
    const gymRef = doc(db, GYMS_COLLECTION, gymId)
    const gymSnap = await getDoc(gymRef)
    if (!gymSnap.exists()) {
      return { outcome: 'gym_not_found', gymId }
    }
    const gym = mapGymSnapshot(gymSnap)
    const gymName = gym?.name || gymId

    const membersCol = collection(gymRef, MEMBERS_COLLECTION)
    let matchedMemberRef: DocumentReference | null = null
    let matchedMemberSnap: DocumentSnapshot | null = null

    const byUidSnap = await getDoc(doc(membersCol, user.uid))
    if (byUidSnap.exists()) {
      matchedMemberRef = byUidSnap.ref
      matchedMemberSnap = byUidSnap
    }

    if (!matchedMemberSnap) {
      const qUid = await getDocs(query(membersCol, where('userId', '==', user.uid), limit(1)))
      if (qUid.docs[0]?.exists()) {
        matchedMemberRef = qUid.docs[0].ref
        matchedMemberSnap = qUid.docs[0]
      }
    }

    if (!matchedMemberSnap && user.email?.trim()) {
      const qEmail = await getDocs(
        query(membersCol, where('email', '==', user.email.trim()), limit(1)),
      )
      if (qEmail.docs[0]?.exists()) {
        matchedMemberRef = qEmail.docs[0].ref
        matchedMemberSnap = qEmail.docs[0]
      }
    }

    if (!matchedMemberSnap) {
      const membershipSnap = await getDoc(doc(gymRef, MEMBERSHIPS_COLLECTION, user.uid))
      if (membershipSnap.exists()) {
        matchedMemberRef = membershipSnap.ref
        matchedMemberSnap = membershipSnap
      }
    }

    const membership = matchedMemberSnap ? mapMembershipSnapshot(matchedMemberSnap) : null
    const nowMs = Date.now()
    const isGranted = isValidForCheckIn(membership, nowMs)
    const realDisplayName = (
      user.displayName?.trim() ||
      user.email?.split('@')[0] ||
      'Socio WeaVax'
    ).slice(0, 120)

    const checkInRef = doc(collection(gymRef, CHECKINS_COLLECTION))
    const resolvedMemberName = membership?.userName?.trim() || realDisplayName
    const batch = writeBatch(db)
    batch.set(checkInRef, {
      userId: user.uid,
      memberId: matchedMemberRef?.id ?? user.uid,
      userName: realDisplayName,
      memberName: resolvedMemberName,
      userEmail: user.email?.trim() ?? '',
      userPhotoUrl: (user.photoURL ?? '').slice(0, 500),
      planName: membership?.planName ?? 'Sin plan',
      daysLeft: membership?.daysRemaining ?? 0,
      granted: isGranted,
      accessGranted: isGranted,
      source: 'weavax_club_app',
      timestamp: serverTimestamp(),
    })

    if (isGranted && matchedMemberRef) {
      batch.update(matchedMemberRef, { totalCheckins: increment(1) })
    }
    await batch.commit()

    // Vincular gimnasio activo automáticamente si el usuario no tenía uno seleccionado
    await linkActiveGym(user, gymId).catch(() => {})

    if (isGranted && membership) {
      return {
        outcome: 'granted',
        gymId,
        gymName,
        planName: membership.planName,
        daysRemaining: membership.daysRemaining,
        totalCheckins: membership.totalCheckins + 1,
      }
    }
    if (!membership) {
      return { outcome: 'not_enrolled', gymId, gymName }
    }
    if (membership.visualState === 'pending_approval') {
      return { outcome: 'pending_approval', gymId, gymName, planName: membership.planName }
    }
    return { outcome: 'expired', gymId, gymName, planName: membership.planName }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'No se pudo registrar el check-in.'
    return { outcome: 'error', message }
  }
}
