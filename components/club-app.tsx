'use client'

import Link from 'next/link'
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'
import jsQR from 'jsqr'
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarDays,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Flame,
  History,
  Home,
  LogOut,
  MapPin,
  QrCode,
  RefreshCw,
  Share,
  ShieldAlert,
  User as UserIcon,
  X,
  XCircle,
} from 'lucide-react'
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from '@/lib/firebase'
import {
  ClubSessionState,
  QrCheckInResult,
  linkActiveGym,
  processQrCheckIn,
  subscribeToClubSession,
} from '@/lib/club-data'
import { GymsExplorerModal } from '@/components/gyms-explorer'

type TabKey = 'home' | 'history' | 'profile'

function formatDate(date: Date | null): string {
  if (!date) return 'Sin fecha'
  return new Intl.DateTimeFormat('es-BO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function formatDateTime(date: Date | null): string {
  if (!date) return 'Fecha pendiente'
  return new Intl.DateTimeFormat('es-BO', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

function StatusBadge({ state }: { state: string }) {
  const styles: Record<string, { label: string; color: string; bg: string }> = {
    active: { label: 'Activo', color: '#86efac', bg: 'rgb(34 197 94 / 12%)' },
    expiring_soon: { label: 'Por vencer', color: '#fcd34d', bg: 'rgb(245 158 11 / 14%)' },
    pending_approval: { label: 'Pendiente', color: '#b9a4ff', bg: 'rgb(139 92 246 / 14%)' },
    expired: { label: 'Vencido', color: '#fca5a5', bg: 'rgb(239 68 68 / 14%)' },
  }
  const current = styles[state] ?? styles.expired
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 600,
        padding: '4px 10px',
        borderRadius: 999,
        color: current.color,
        background: current.bg,
        border: '1px solid rgb(255 255 255 / 8%)',
      }}
    >
      {current.label}
    </span>
  )
}

function QrScannerModal({
  user,
  onClose,
  onResult,
}: {
  user: User
  onClose: () => void
  onResult: (result: QrCheckInResult) => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const processingRef = useRef(false)

  const [cameraError, setCameraError] = useState<string | null>(null)
  const [manualCode, setManualCode] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }, [])

  const handleDetected = useCallback(
    async (rawText: string, allowRawGymId = false) => {
      if (processingRef.current) return
      processingRef.current = true
      setSubmitting(true)
      const res = await processQrCheckIn(user, rawText, allowRawGymId)
      stopCamera()
      setSubmitting(false)
      onResult(res)
    },
    [onResult, stopCamera, user],
  )

  useEffect(() => {
    let cancelled = false
    let rafId = 0

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Este navegador no permite acceso directo a la cámara. Usa el código manual abajo.')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()

        const tick = () => {
          if (cancelled || processingRef.current) return
          const v = videoRef.current
          const c = canvasRef.current
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
            c.width = v.videoWidth
            c.height = v.videoHeight
            const ctx = c.getContext('2d', { willReadFrequently: true })
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height)
              const imgData = ctx.getImageData(0, 0, c.width, c.height)
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              })
              if (code?.data) {
                void handleDetected(code.data, false)
                return
              }
            }
          }
          rafId = requestAnimationFrame(tick)
        }
        rafId = requestAnimationFrame(tick)
      } catch {
        setCameraError('No se pudo abrir la cámara. Verifica permisos en Safari o ingresa el código del gimnasio.')
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      stopCamera()
    }
  }, [handleDetected, stopCamera])

  async function handleManualSubmit(e: FormEvent) {
    e.preventDefault()
    if (!manualCode.trim() || submitting) return
    await handleDetected(manualCode.trim(), true)
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Escanear QR del gimnasio"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgb(10 10 12 / 96%)',
        display: 'flex',
        flexDirection: 'column',
        paddingTop: 'max(16px, env(safe-area-inset-top))',
        paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
        paddingLeft: 18,
        paddingRight: 18,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <span className="platform-label">ESCANEAR QR DE RECEPCIÓN</span>
        <button
          type="button"
          onClick={() => {
            stopCamera()
            onClose()
          }}
          aria-label="Cerrar escáner"
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: '#121216',
            color: '#f4f4f5',
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={18} />
        </button>
      </div>

      <div
        style={{
          position: 'relative',
          flex: 1,
          maxHeight: 420,
          borderRadius: 18,
          overflow: 'hidden',
          border: '1px solid var(--border)',
          background: '#121216',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {cameraError ? (
          <div style={{ padding: 24, textAlign: 'center', maxWidth: 320 }}>
            <Camera size={28} style={{ color: '#b9a4ff', margin: '0 auto 12px' }} />
            <p className="platform-copy">{cameraError}</p>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div
              style={{
                position: 'absolute',
                width: 210,
                height: 210,
                border: '2px solid #8B5CF6',
                borderRadius: 20,
                boxShadow: '0 0 0 9999px rgb(10 10 12 / 45%)',
                pointerEvents: 'none',
              }}
            />
          </>
        )}
        <canvas ref={canvasRef} style={{ display: 'none' }} />
      </div>

      <form onSubmit={handleManualSubmit} style={{ marginTop: 16 }}>
        <label htmlFor="manual-gym-code" className="platform-label" style={{ display: 'block', marginBottom: 8 }}>
          ¿SIN CÁMARA? INGRESA EL CÓDIGO O ENLACE DEL GIMNASIO
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            id="manual-gym-code"
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Ej: weavax://checkin/gym_id o gym_id"
            style={{
              flex: 1,
              minHeight: 46,
              padding: '0 12px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: '#121216',
              color: '#f4f4f5',
              fontSize: 13,
            }}
          />
          <button
            type="submit"
            disabled={submitting || !manualCode.trim()}
            style={{
              minHeight: 46,
              padding: '0 16px',
              borderRadius: 10,
              border: '1px solid #9a70f7',
              background: 'var(--primary)',
              color: '#fff',
              fontSize: 13,
              fontWeight: 600,
              cursor: submitting ? 'wait' : 'pointer',
            }}
          >
            {submitting ? 'Enviando...' : 'Registrar'}
          </button>
        </div>
      </form>
    </div>
  )
}

export default function ClubApp() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [signingIn, setSigningIn] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  const [tab, setTab] = useState<TabKey>('home')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [explorerOpen, setExplorerOpen] = useState(false)
  const [scanResult, setScanResult] = useState<QrCheckInResult | null>(null)
  const [switchingGym, setSwitchingGym] = useState(false)
  const [isStandalone, setIsStandalone] = useState(true)

  const [session, setSession] = useState<ClubSessionState>({
    loading: true,
    activeGymId: null,
    activeGym: null,
    gyms: [],
    membership: null,
    checkins: [],
    totalCheckins: 0,
    monthlyCheckins: 0,
    streakDays: 0,
  })

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone)
    setIsStandalone(standalone)
  }, [])

  useEffect(() => {
    const auth = getFirebaseAuth()
    if (!auth) {
      setAuthLoading(false)
      return
    }

    getRedirectResult(auth).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.'
      setAuthError(message)
    })

    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
      setAuthLoading(false)
    })
  }, [])

  useEffect(() => {
    if (!user) return
    return subscribeToClubSession(user, (next) => setSession(next))
  }, [user])

  async function handleGoogleLogin() {
    const auth = getFirebaseAuth()
    if (!auth) return

    setAuthError(null)
    setSigningIn(true)
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? ''
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, googleProvider)
        return
      }
      if (code !== 'auth/popup-closed-by-user') {
        const message = err instanceof Error ? err.message : 'Error al iniciar sesión con Google.'
        setAuthError(message)
      }
    } finally {
      setSigningIn(false)
    }
  }

  async function handleLogout() {
    const auth = getFirebaseAuth()
    if (!auth) return
    await signOut(auth)
  }

  async function handleGymSelect(gymId: string) {
    if (!user || !gymId) return
    setSwitchingGym(true)
    try {
      await linkActiveGym(user, gymId)
    } finally {
      setSwitchingGym(false)
    }
  }

  if (!isFirebaseConfigured || authLoading || !user) {
    return (
      <main
        className="club-page"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'calc(32px + env(safe-area-inset-bottom))',
        }}
      >
        <header className="site-header">
          <Link className="brand" href="/" aria-label="Volver a WeaVax Club">
            <span className="brand-mark" aria-hidden="true">
              <img src="/logo.png" alt="" width={31} height={31} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            </span>
            <span>weavax<span className="brand-club">club</span></span>
          </Link>
          <Link className="header-link" href="/">
            <ArrowLeft size={14} /> Inicio
          </Link>
        </header>

        <div className="page-content" style={{ paddingTop: 28 }}>
          {!isFirebaseConfigured ? (
            <section className="platform-card">
              <div className="platform-topline">
                <span className="platform-icon"><AlertCircle size={19} /></span>
                <span className="platform-label">CONFIGURACIÓN PENDIENTE · WEAVAX-CLUB</span>
              </div>
              <h1 style={{ margin: '18px 0 8px', fontSize: 28, fontWeight: 620, letterSpacing: '-1px' }}>
                Conecta Firebase
              </h1>
              <p className="platform-copy">
                Agrega las variables públicas de <code>weavax-club</code> en <code>.env.local</code> para activar el acceso con Google y Firestore.
              </p>
            </section>
          ) : authLoading ? (
            <section className="platform-card" style={{ textAlign: 'center', padding: '42px 24px' }}>
              <RefreshCw size={22} className="mx-auto animate-spin" style={{ color: '#b9a4ff' }} />
              <p className="platform-copy" style={{ margin: '12px auto 0' }}>Cargando tu sesión...</p>
            </section>
          ) : (
            <section className="platform-card">
              <div className="platform-topline">
                <span className="platform-icon"><QrCode size={19} /></span>
                <span className="platform-label">WEAVAX CLUB · ACCESO</span>
              </div>
              <h1 style={{ margin: '20px 0 8px', fontSize: 'clamp(27px, 7vw, 35px)', fontWeight: 620, lineHeight: 1.13, letterSpacing: '-1.5px' }}>
                Tu club,<br />en tu bolsillo.
              </h1>
              <p className="platform-copy">
                Inicia sesión con tu cuenta de Google para abrir tu pase, registrar asistencias con QR y ver tu historial.
              </p>

              {authError && (
                <p
                  role="alert"
                  style={{
                    marginTop: 16,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid rgb(239 68 68 / 40%)',
                    background: 'rgb(239 68 68 / 10%)',
                    color: '#fca5a5',
                    fontSize: 12,
                  }}
                >
                  {authError}
                </p>
              )}

              <button
                type="button"
                className="primary-cta"
                style={{ width: '100%', cursor: signingIn ? 'wait' : 'pointer' }}
                onClick={handleGoogleLogin}
                disabled={signingIn}
              >
                {signingIn ? 'Conectando con Google...' : 'Continuar con Google'}
              </button>

              <p className="pilot-note">
                <span className="status-dot" /> Proyecto Firebase: weavax-club
              </p>
            </section>
          )}
        </div>
      </main>
    )
  }

  const gymTitle = session.activeGym?.name ?? 'Selecciona tu gimnasio'
  const membership = session.membership

  return (
    <main
      className="club-page"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'calc(92px + env(safe-area-inset-bottom))',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {/* Top App Bar */}
      <header className="site-header" style={{ height: 68 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span className="brand-mark" aria-hidden="true">
            <img src="/logo.png" alt="WeaVax Club" width={31} height={31} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 680, letterSpacing: '-0.3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {gymTitle}
            </div>
            <div style={{ fontSize: 11, color: 'rgb(244 244 245 / 55%)' }}>
              {user.displayName ?? user.email}
            </div>
          </div>
        </div>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '6px 10px',
            borderRadius: 999,
            border: '1px solid var(--border)',
            background: '#121216',
            color: '#b9a4ff',
            fontSize: 12,
            fontWeight: 650,
            flexShrink: 0,
          }}
        >
          <Flame size={14} /> {session.streakDays}d
        </span>
      </header>

      <div className="page-content" style={{ paddingTop: 18 }}>
        {/* Scan Result Banner */}
        {scanResult && (
          <section
            className="platform-card"
            style={{
              marginBottom: 16,
              borderColor: scanResult.outcome === 'granted' ? 'rgb(34 197 94 / 45%)' : 'rgb(245 158 11 / 45%)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {scanResult.outcome === 'granted' ? (
                  <CheckCircle2 size={20} style={{ color: '#86efac', flexShrink: 0 }} />
                ) : (
                  <ShieldAlert size={20} style={{ color: '#fcd34d', flexShrink: 0 }} />
                )}
                <div>
                  <strong style={{ display: 'block', fontSize: 14 }}>
                    {scanResult.outcome === 'granted'
                      ? `¡Check-in registrado en ${scanResult.gymName}!`
                      : scanResult.outcome === 'not_enrolled'
                        ? `No estás inscrito en ${scanResult.gymName}`
                        : scanResult.outcome === 'expired'
                          ? `Membresía vencida en ${scanResult.gymName}`
                          : scanResult.outcome === 'pending_approval'
                            ? `Membresía pendiente en ${scanResult.gymName}`
                            : scanResult.outcome === 'gym_not_found'
                              ? 'Gimnasio no encontrado'
                              : scanResult.outcome === 'invalid_qr'
                                ? 'QR no válido para WeaVax Club'
                                : scanResult.message}
                  </strong>
                  {scanResult.outcome === 'granted' && (
                    <small style={{ color: 'rgb(244 244 245 / 65%)', fontSize: 12 }}>
                      {scanResult.planName} · {scanResult.daysRemaining} días restantes · {scanResult.totalCheckins} ingresos
                    </small>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setScanResult(null)}
                aria-label="Cerrar aviso"
                style={{ background: 'transparent', border: 0, color: 'rgb(244 244 245 / 60%)', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>
          </section>
        )}

        {/* TAB 1: INICIO / PASE */}
        {tab === 'home' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="platform-card">
              <div className="platform-topline" style={{ justifyContent: 'space-between' }}>
                <span className="platform-label">TU MEMBRESÍA</span>
                {membership && <StatusBadge state={membership.visualState} />}
              </div>

              {session.loading ? (
                <div style={{ padding: '28px 0', textAlign: 'center' }}>
                  <RefreshCw size={20} className="mx-auto animate-spin" style={{ color: '#b9a4ff' }} />
                </div>
              ) : !session.activeGymId ? (
                <div style={{ marginTop: 14 }}>
                  <h2 style={{ margin: '0 0 6px', fontSize: 22 }}>Vincula tu gimnasio</h2>
                  <p className="platform-copy">
                    Escanea el código QR de recepción de tu gimnasio para registrar tu entrada y vincular tu membresía automáticamente.
                  </p>
                </div>
              ) : !membership ? (
                <div style={{ marginTop: 14 }}>
                  <h2 style={{ margin: '0 0 6px', fontSize: 22 }}>{gymTitle}</h2>
                  <p className="platform-copy">
                    Aún no hay una ficha de socio activa para <strong>{user.email}</strong> en este gimnasio. Escanea el QR de recepción o consulta en caja.
                  </p>
                </div>
              ) : (
                <div style={{ marginTop: 14 }}>
                  <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 650, letterSpacing: '-0.8px' }}>
                    {membership.planName}
                  </h1>
                  <p className="platform-copy" style={{ marginBottom: 14 }}>
                    {gymTitle}
                    {membership.endDate ? ` · Vence ${formatDate(membership.endDate)}` : ''}
                  </p>

                  {/* Progress bar */}
                  <div
                    style={{
                      height: 6,
                      borderRadius: 999,
                      background: '#27272a',
                      overflow: 'hidden',
                      marginBottom: 14,
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.round(membership.progressFraction * 100)}%`,
                        height: '100%',
                        background: 'var(--primary)',
                        borderRadius: 999,
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div style={{ padding: '12px 14px', borderRadius: 12, background: '#0a0a0c', border: '1px solid var(--border)' }}>
                      <span className="platform-label">DÍAS RESTANTES</span>
                      <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{membership.daysRemaining}</div>
                    </div>
                    <div style={{ padding: '12px 14px', borderRadius: 12, background: '#0a0a0c', border: '1px solid var(--border)' }}>
                      <span className="platform-label">INGRESOS</span>
                      <div style={{ fontSize: 24, fontWeight: 700, marginTop: 4 }}>{session.totalCheckins}</div>
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="primary-cta"
                style={{ width: '100%', cursor: 'pointer', marginTop: 18 }}
                onClick={() => setScannerOpen(true)}
              >
                <QrCode size={18} /> Escanear QR del gimnasio
              </button>

              {(!session.activeGymId || !membership || membership.visualState === 'expired') && (
                <button
                  type="button"
                  onClick={() => setExplorerOpen(true)}
                  style={{
                    width: '100%',
                    minHeight: 46,
                    marginTop: 10,
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: '#0a0a0c',
                    color: '#f4f4f5',
                    fontSize: 13,
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    cursor: 'pointer',
                  }}
                >
                  <Compass size={16} style={{ color: '#b9a4ff' }} /> Explorar gimnasios
                </button>
              )}
            </section>

            {/* Quick Recent Check-ins */}
            <section className="platform-card">
              <div className="platform-topline" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
                <span className="platform-label">ÚLTIMAS ASISTENCIAS</span>
                {session.checkins.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab('history')}
                    style={{ background: 'transparent', border: 0, color: '#b9a4ff', fontSize: 11, cursor: 'pointer' }}
                  >
                    Ver todas ({session.checkins.length})
                  </button>
                )}
              </div>

              {session.checkins.length === 0 ? (
                <p className="platform-copy">
                  Aún no tienes asistencias registradas en {gymTitle}. Escanea el QR al llegar a entrenar.
                </p>
              ) : (
                <div className="feature-list">
                  {session.checkins.slice(0, 3).map((item) => (
                    <div className="feature-item" key={item.id}>
                      <span className="feature-icon">
                        {item.accessGranted ? (
                          <CheckCircle2 size={18} style={{ color: '#86efac' }} />
                        ) : (
                          <XCircle size={18} style={{ color: '#fca5a5' }} />
                        )}
                      </span>
                      <span className="feature-text">
                        <strong>{item.accessGranted ? 'Check-in confirmado' : 'Acceso denegado'}</strong>
                        <small>{formatDateTime(item.timestamp)}</small>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: ASISTENCIAS / HISTORIAL */}
        {tab === 'history' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="platform-card">
              <span className="platform-label">RESUMEN DE ASISTENCIA</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 12 }}>
                <div style={{ padding: '12px 10px', borderRadius: 12, background: '#0a0a0c', border: '1px solid var(--border)', textAlign: 'center' }}>
                  <span className="platform-label">TOTAL</span>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{session.totalCheckins}</div>
                </div>
                <div style={{ padding: '12px 10px', borderRadius: 12, background: '#0a0a0c', border: '1px solid var(--border)', textAlign: 'center' }}>
                  <span className="platform-label">ESTE MES</span>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{session.monthlyCheckins}</div>
                </div>
                <div style={{ padding: '12px 10px', borderRadius: 12, background: '#0a0a0c', border: '1px solid var(--border)', textAlign: 'center' }}>
                  <span className="platform-label">RACHA</span>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: '#b9a4ff' }}>{session.streakDays}d</div>
                </div>
              </div>
            </section>

            <section className="platform-card">
              <div className="platform-topline" style={{ marginBottom: 12 }}>
                <span className="platform-icon"><CalendarDays size={18} /></span>
                <span className="platform-label">HISTORIAL COMPLETO · {gymTitle.toUpperCase()}</span>
              </div>

              {session.checkins.length === 0 ? (
                <p className="platform-copy">No hay registros de check-in en este gimnasio.</p>
              ) : (
                <div className="feature-list">
                  {session.checkins.map((item) => (
                    <div className="feature-item" key={item.id}>
                      <span className="feature-icon">
                        {item.accessGranted ? (
                          <CheckCircle2 size={18} style={{ color: '#86efac' }} />
                        ) : (
                          <XCircle size={18} style={{ color: '#fca5a5' }} />
                        )}
                      </span>
                      <span className="feature-text">
                        <strong>{gymTitle}</strong>
                        <small>
                          {formatDateTime(item.timestamp)} · {item.accessGranted ? 'Permitido' : 'Denegado'}
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: PERFIL / GIMNASIO */}
        {tab === 'profile' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <section className="platform-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? 'Usuario'}
                    width={52}
                    height={52}
                    style={{ borderRadius: '50%', border: '1px solid var(--border)', objectFit: 'cover' }}
                  />
                ) : (
                  <span className="platform-icon" style={{ width: 52, height: 52, borderRadius: '50%' }}>
                    <UserIcon size={22} />
                  </span>
                )}
                <div style={{ minWidth: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 640 }}>{user.displayName ?? 'Socio WeaVax'}</h2>
                  <p className="platform-copy" style={{ fontSize: 12 }}>{user.email}</p>
                </div>
              </div>

              {session.activeGym && (
                <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    <Building2 size={15} style={{ color: '#b9a4ff' }} />
                    <strong>{session.activeGym.name}</strong>
                  </div>
                  {session.activeGym.address && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'rgb(244 244 245 / 60%)' }}>
                      <MapPin size={14} /> {session.activeGym.address}
                    </div>
                  )}
                  {session.activeGym.hours && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'rgb(244 244 245 / 60%)' }}>
                      <Clock size={14} /> {session.activeGym.hours}
                    </div>
                  )}
                </div>
              )}

              {session.gyms.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <label htmlFor="gym-selector" className="platform-label" style={{ display: 'block', marginBottom: 8 }}>
                    GIMNASIO VINCULADO
                  </label>
                  <select
                    id="gym-selector"
                    value={session.activeGymId ?? ''}
                    disabled={switchingGym}
                    onChange={(e) => void handleGymSelect(e.target.value)}
                    style={{
                      width: '100%',
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: '#0a0a0c',
                      color: '#f4f4f5',
                      fontSize: 13,
                    }}
                  >
                    <option value="" disabled>Selecciona un gimnasio</option>
                    {session.gyms.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => setExplorerOpen(true)}
                style={{
                  width: '100%',
                  minHeight: 44,
                  marginTop: 12,
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: '#0a0a0c',
                  color: '#f4f4f5',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                <Compass size={16} style={{ color: '#b9a4ff' }} /> Explorar gimnasios
              </button>

              <button
                type="button"
                onClick={handleLogout}
                style={{
                  width: '100%',
                  minHeight: 46,
                  marginTop: 18,
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: '#0a0a0c',
                  color: '#fca5a5',
                  fontSize: 13,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                <LogOut size={15} /> Cerrar sesión
              </button>
            </section>

            {!isStandalone && (
              <section className="platform-card">
                <div className="platform-topline" style={{ marginBottom: 8 }}>
                  <span className="platform-icon"><Share size={17} /></span>
                  <span className="platform-label">INSTALAR EN IPHONE</span>
                </div>
                <p className="platform-copy">
                  Para abrir WeaVax Club como app en pantalla completa: en Safari toca <strong>Compartir</strong> y luego <strong>Agregar a pantalla de inicio</strong>.
                </p>
              </section>
            )}
          </div>
        )}
      </div>

      {/* Fixed Mobile Bottom Navigation */}
      <nav
        aria-label="Navegación principal"
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 40,
          borderTop: '1px solid var(--border)',
          background: 'rgb(18 18 22 / 94%)',
          backdropFilter: 'blur(14px)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        <div
          style={{
            width: 'min(100%, 560px)',
            margin: '0 auto',
            height: 64,
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
          }}
        >
          {[
            { key: 'home' as const, label: 'Pase', icon: Home },
            { key: 'history' as const, label: 'Asistencias', icon: History },
            { key: 'profile' as const, label: 'Perfil', icon: UserIcon },
          ].map(({ key, label, icon: Icon }) => {
            const active = tab === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-current={active ? 'page' : undefined}
                style={{
                  background: 'transparent',
                  border: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 4,
                  color: active ? '#b9a4ff' : 'rgb(244 244 245 / 52%)',
                  fontSize: 11,
                  fontWeight: active ? 650 : 500,
                  cursor: 'pointer',
                }}
              >
                <Icon size={19} />
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {scannerOpen && (
        <QrScannerModal
          user={user}
          onClose={() => setScannerOpen(false)}
          onResult={(res) => {
            setScannerOpen(false)
            setScanResult(res)
          }}
        />
      )}

      {explorerOpen && (
        <GymsExplorerModal
          gyms={session.gyms}
          activeGymId={session.activeGymId}
          onClose={() => setExplorerOpen(false)}
          onSelectGym={async (gymId) => {
            await handleGymSelect(gymId)
            setTab('home')
          }}
        />
      )}
    </main>
  )
}
