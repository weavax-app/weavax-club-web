'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  User,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth'
import QRCode from 'qrcode'
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Flame,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from '@/lib/firebase'
import { AttendanceRecord, MemberPass, subscribeToMemberData } from '@/lib/club-data'

function formatAttendanceDate(date: Date | null): string {
  if (!date) return 'Fecha por confirmar'
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export default function ClubApp() {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [signingIn, setSigningIn] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  const [memberPass, setMemberPass] = useState<MemberPass | null>(null)
  const [attendances, setAttendances] = useState<AttendanceRecord[]>([])
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)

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

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser)
      setAuthLoading(false)
    })

    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (!user) {
      setMemberPass(null)
      setAttendances([])
      setQrDataUrl(null)
      return
    }

    return subscribeToMemberData(
      user.uid,
      (pass) => setMemberPass(pass),
      (records) => setAttendances(records),
    )
  }, [user])

  useEffect(() => {
    const value = memberPass?.linkStatus === 'linked' ? memberPass.qrValue : null
    if (!value) {
      setQrDataUrl(null)
      return
    }

    let active = true
    QRCode.toDataURL(value, {
      width: 240,
      margin: 2,
      color: {
        dark: '#0A0A0C',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl(null)
      })

    return () => {
      active = false
    }
  }, [memberPass?.linkStatus, memberPass?.qrValue])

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
            <img
              src="/logo.png"
              alt=""
              width={31}
              height={31}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </span>
          <span>
            weavax<span className="brand-club">club</span>
          </span>
        </Link>

        {user ? (
          <button
            type="button"
            onClick={handleLogout}
            className="header-link"
            style={{ background: 'transparent', border: 0, cursor: 'pointer' }}
          >
            <LogOut size={14} /> Salir
          </button>
        ) : (
          <Link className="header-link" href="/">
            <ArrowLeft size={14} /> Inicio
          </Link>
        )}
      </header>

      <div className="page-content" style={{ paddingTop: 28 }}>
        {!isFirebaseConfigured ? (
          <section className="platform-card" aria-labelledby="setup-title">
            <div className="platform-topline">
              <span className="platform-icon">
                <AlertCircle size={19} />
              </span>
              <span className="platform-label">CONFIGURACIÓN PENDIENTE · WEAVAX-CLUB</span>
            </div>
            <h1 id="setup-title" style={{ margin: '18px 0 8px', fontSize: 28, fontWeight: 620, letterSpacing: '-1px' }}>
              Conecta Firebase
            </h1>
            <p className="platform-copy">
              Agrega las variables públicas del proyecto <code>weavax-club</code> en{' '}
              <code>.env.local</code> (<code>NEXT_PUBLIC_FIREBASE_API_KEY</code> y{' '}
              <code>NEXT_PUBLIC_FIREBASE_APP_ID</code>) para activar el acceso con Google y Firestore.
            </p>
          </section>
        ) : authLoading ? (
          <section className="platform-card" style={{ textAlign: 'center', padding: '42px 24px' }}>
            <RefreshCw size={22} className="mx-auto animate-spin" style={{ color: '#b9a4ff' }} />
            <p className="platform-copy" style={{ margin: '12px auto 0' }}>
              Cargando tu sesión...
            </p>
          </section>
        ) : !user ? (
          <section className="platform-card" aria-labelledby="login-title">
            <div className="platform-topline">
              <span className="platform-icon">
                <QrCode size={19} />
              </span>
              <span className="platform-label">WEAVAX CLUB · ACCESO</span>
            </div>
            <h1
              id="login-title"
              style={{
                margin: '20px 0 8px',
                fontSize: 'clamp(27px, 7vw, 35px)',
                fontWeight: 620,
                lineHeight: 1.13,
                letterSpacing: '-1.5px',
              }}
            >
              Tu club,
              <br />
              en tu bolsillo.
            </h1>
            <p className="platform-copy">
              Inicia sesión con tu cuenta de Google para abrir tu pase QR y revisar tus asistencias.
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
        ) : memberPass === null ? (
          <section className="platform-card" style={{ textAlign: 'center', padding: '42px 24px' }}>
            <RefreshCw size={22} className="mx-auto animate-spin" style={{ color: '#b9a4ff' }} />
            <p className="platform-copy" style={{ margin: '12px auto 0' }}>
              Consultando tu membresía en WeaVax Club...
            </p>
          </section>
        ) : memberPass.linkStatus !== 'linked' ? (
          <section className="platform-card" aria-labelledby="unlinked-title">
            <div className="platform-topline" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="platform-icon">
                  <ShieldCheck size={19} />
                </span>
                <span className="platform-label">CUENTA SIN GIMNASIO VINCULADO</span>
              </div>
              <span
                style={{
                  fontSize: 11,
                  padding: '4px 9px',
                  borderRadius: 999,
                  border: '1px solid var(--border)',
                  color: '#b9a4ff',
                  background: '#0a0a0c',
                }}
              >
                Pendiente
              </span>
            </div>

            <h1
              id="unlinked-title"
              style={{
                margin: '18px 0 6px',
                fontSize: 24,
                fontWeight: 620,
                letterSpacing: '-0.8px',
              }}
            >
              {user.displayName ?? user.email ?? 'Socio WeaVax'}
            </h1>
            <p className="platform-copy">
              Aún no encontramos una membresía activa asociada a{' '}
              <strong>{user.email ?? 'tu cuenta'}</strong>.
            </p>

            <div className="guide-divider" />
            <h2 className="guide-heading">¿Cómo vincular tu cuenta?</h2>
            <p className="platform-copy">
              Escanea el código QR de tu gimnasio o pide en recepción que asocien tu correo de Google a tu ficha de socio para ver aquí tu pase, plan y asistencias.
            </p>

            {memberPass.linkStatus === 'permission_denied' && (
              <p className="ios-tip" style={{ marginTop: 14 }}>
                Si ya eres socio activo, verifica que las reglas de Firestore permitan leer tu documento de socio.
              </p>
            )}
          </section>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <section className="platform-card" aria-labelledby="pass-title">
              <div className="platform-topline" style={{ justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="platform-icon">
                    <QrCode size={19} />
                  </span>
                  <span className="platform-label">
                    {(memberPass.gymName ?? 'WEAVAX CLUB').toUpperCase()}
                  </span>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    padding: '4px 9px',
                    borderRadius: 999,
                    border: '1px solid var(--border)',
                    color: memberPass.status === 'active' ? '#86efac' : '#b9a4ff',
                    background: '#0a0a0c',
                  }}
                >
                  {memberPass.status === 'active'
                    ? 'Activo'
                    : memberPass.status === 'inactive'
                      ? 'Inactivo'
                      : 'Pendiente'}
                </span>
              </div>

              <h1
                id="pass-title"
                style={{
                  margin: '18px 0 4px',
                  fontSize: 24,
                  fontWeight: 620,
                  letterSpacing: '-0.8px',
                }}
              >
                {user.displayName ?? user.email ?? 'Socio WeaVax'}
              </h1>
              <p className="platform-copy">
                {memberPass.planName ?? 'Plan Club'}
                {memberPass.daysRemaining !== null
                  ? ` · ${memberPass.daysRemaining} días restantes`
                  : ''}
              </p>

              {qrDataUrl ? (
                <>
                  <div
                    style={{
                      marginTop: 20,
                      padding: 18,
                      borderRadius: 14,
                      background: '#ffffff',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <img
                      src={qrDataUrl}
                      alt="Código QR de acceso a WeaVax Club"
                      width={210}
                      height={210}
                      style={{ display: 'block', borderRadius: 6 }}
                    />
                  </div>
                  <p className="pilot-note">
                    <span className="status-dot" /> Muestra este código en recepción al llegar
                  </p>
                </>
              ) : (
                <p className="ios-tip" style={{ marginTop: 16 }}>
                  Tu membresía está vinculada, pero aún no tiene un token QR asignado.
                </p>
              )}
            </section>

            <section className="platform-card" aria-labelledby="attendance-title">
              <div className="platform-topline" style={{ justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="platform-icon">
                    <CalendarDays size={19} />
                  </span>
                  <span className="platform-label">ASISTENCIAS RECIENTES</span>
                </div>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#b9a4ff',
                  }}
                >
                  <Flame size={15} /> {memberPass.streak} días
                </span>
              </div>

              <h2 id="attendance-title" style={{ margin: '16px 0 12px', fontSize: 18, letterSpacing: '-0.4px' }}>
                Historial de check-in
              </h2>

              {attendances.length === 0 ? (
                <p className="platform-copy">
                  Aún no hay asistencias registradas para esta cuenta. Cuando hagas check-in aparecerán aquí.
                </p>
              ) : (
                <div className="feature-list">
                  {attendances.map((item) => (
                    <div className="feature-item" key={item.id}>
                      <span className="feature-icon">
                        <CheckCircle2 size={18} strokeWidth={1.8} />
                      </span>
                      <span className="feature-text">
                        <strong>{item.gymName}</strong>
                        <small>{formatAttendanceDate(item.createdAt)}</small>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  )
}
