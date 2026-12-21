'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ANDROID_APK_URL, CLUB_APP_PATH } from '@/lib/config'
import {
  ArrowDownToLine,
  ArrowRight,
  CalendarDays,
  Check,
  Dumbbell,
  ExternalLink,
  Footprints,
  Home,
  QrCode,
  Share,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react'

type Platform = 'android' | 'ios' | 'desktop'

function detectPlatform(): Platform {
  const ua = navigator.userAgent
  if (/android/i.test(ua)) return 'android'
  if (/iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios'
  return 'desktop'
}

const features = [
  { icon: QrCode, title: 'Pase QR', description: 'Check-in rápido al llegar a tu gimnasio.' },
  { icon: Zap, title: 'Tu racha, al día', description: 'Sigue tus asistencias en tiempo real.' },
  { icon: CalendarDays, title: 'Todo tu plan', description: 'Gimnasios, plan y días restantes, de un vistazo.' },
]

const androidSteps = [
  { title: 'Descarga el archivo', detail: 'Guarda el APK en tu dispositivo.' },
  { title: 'Autoriza la instalación', detail: 'Permite instalar apps desconocidas si Android lo solicita.' },
  { title: 'Entra a tu club', detail: 'Abre WeaVax Club e inicia sesión con Google.' },
]

const iosSteps = [
  { icon: Share, title: 'Toca Compartir', detail: 'Abre esta página en Safari y toca el ícono de compartir.' },
  { icon: Smartphone, title: 'Agrega a inicio', detail: 'Desliza las opciones y selecciona “Agregar a pantalla de inicio”.' },
  { icon: Check, title: 'Confirma', detail: 'Toca “Agregar” arriba. Ya tienes tu app lista.' },
]

function BrandMark() {
  return (
    <a className="brand" href="https://weavax.link" aria-label="WeaVax, ir al inicio">
      <span className="brand-mark" aria-hidden="true">
        <img
          src="/logo.png"
          alt=""
          width={31}
          height={31}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      </span>
      <span>weavax<span className="brand-club">club</span></span>
    </a>
  )
}

function AndroidGuide() {
  return (
    <section className="platform-card" aria-labelledby="android-title">
      <div className="platform-topline">
        <span className="platform-icon"><ArrowDownToLine size={19} /></span>
        <span className="platform-label">ANDROID · ACCESO DIRECTO</span>
      </div>
      <h2 id="android-title">Tu club,<br />a un toque.</h2>
      <p className="platform-copy">Instala WeaVax Club y lleva tus accesos y asistencias contigo.</p>
      <a className="primary-cta" href={ANDROID_APK_URL} rel="noopener noreferrer">
        <ArrowDownToLine size={18} /> Descargar APK (Android) <ArrowRight className="cta-arrow" size={17} />
      </a>
      <p className="pilot-note"><span className="status-dot" /> Versión piloto directa <span className="pilot-separator">·</span> Próximamente en Google Play</p>
      <div className="guide-divider" />
      <h3 className="guide-heading">Instálala en menos de un minuto</h3>
      <ol className="steps-list">
        {androidSteps.map((step, index) => (
          <li className="step-row" key={step.title}>
            <span className="step-number">{index + 1}</span>
            <span><strong>{step.title}</strong><small>{step.detail}</small></span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function IOSGuide() {
  return (
    <section className="platform-card" aria-labelledby="ios-title">
      <div className="platform-topline">
        <span className="platform-icon"><Smartphone size={19} /></span>
        <span className="platform-label">IPHONE & IPAD · WEB APP</span>
      </div>
      <h2 id="ios-title">Se siente como app.<br />Es tuya en segundos.</h2>
      <p className="platform-copy">Abre WeaVax Club desde Safari y añádela a tu pantalla de inicio.</p>
      <Link className="primary-cta" href={CLUB_APP_PATH}>
        <ExternalLink size={17} /> Abrir WeaVax Club Web <ArrowRight className="cta-arrow" size={17} />
      </Link>
      <div className="ios-tip"><Sparkles size={15} /> Para instalarla, abre este enlace en Safari.</div>
      <div className="guide-divider" />
      <h3 className="guide-heading">Añádela a tu pantalla de inicio</h3>
      <ol className="steps-list ios-steps">
        {iosSteps.map((step, index) => {
          const Icon = step.icon
          return (
            <li className="step-row ios-step-row" key={step.title}>
              <span className="step-number">{index + 1}</span>
              <span className="step-symbol"><Icon size={17} /></span>
              <span><strong>{step.title}</strong><small>{step.detail}</small></span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

function DesktopGuide() {
  return (
    <section className="platform-card desktop-card" aria-labelledby="desktop-title">
      <div className="platform-topline">
        <span className="platform-icon"><Smartphone size={19} /></span>
        <span className="platform-label">ELIGE TU DISPOSITIVO</span>
      </div>
      <h2 id="desktop-title">WeaVax Club<br />va contigo.</h2>
      <p className="platform-copy">Selecciona tu teléfono para ver la forma más fácil de entrar a tu club.</p>
      <div className="device-actions">
        <a className="device-action" href={ANDROID_APK_URL} rel="noopener noreferrer">
          <span className="device-action-icon"><ArrowDownToLine size={18} /></span>
          <span><strong>Android</strong><small>Descargar APK</small></span><ArrowRight size={17} />
        </a>
        <Link className="device-action" href={CLUB_APP_PATH}>
          <span className="device-action-icon"><Smartphone size={18} /></span>
          <span><strong>iPhone / iPad</strong><small>Abrir versión web</small></span><ArrowRight size={17} />
        </Link>
      </div>
      <p className="desktop-hint"><Footprints size={15} /> ¿Estás en el celular? Usa el selector para ver tu guía.</p>
    </section>
  )
}

export default function ClubLanding() {
  const [platform, setPlatform] = useState<Platform>('desktop')

  useEffect(() => {
    setPlatform(detectPlatform())
  }, [])

  return (
    <main className="club-page">
      <header className="site-header">
        <BrandMark />
        <a className="header-link" href="https://weavax.link">Ecosistema WeaVax <ArrowRight size={14} /></a>
      </header>

      <div className="page-content">
        <section className="hero-intro" aria-labelledby="hero-title">
          <div className="eyebrow"><span className="eyebrow-dot" /> TU GIMNASIO, EN TU BOLSILLO</div>
          <h1 id="hero-title">Entrena. Suma.<br /><span>Vuelve más fuerte.</span></h1>
          <p className="hero-copy">Todo lo que necesitas para disfrutar tu club, en una sola app.</p>
        </section>

        <div className="platform-switcher" aria-label="Elige la guía de tu dispositivo">
          <span className="switcher-prompt">¿Usas otro dispositivo?</span>
          <div className="switcher-options">
            <button type="button" className={platform === 'android' ? 'switcher-button selected' : 'switcher-button'} onClick={() => setPlatform('android')} aria-pressed={platform === 'android'}>Android</button>
            <button type="button" className={platform === 'ios' ? 'switcher-button selected' : 'switcher-button'} onClick={() => setPlatform('ios')} aria-pressed={platform === 'ios'}>iPhone / iPad</button>
            <button type="button" className={platform === 'desktop' ? 'switcher-button selected' : 'switcher-button'} onClick={() => setPlatform('desktop')} aria-pressed={platform === 'desktop'}>PC</button>
          </div>
        </div>

        <div className="platform-content" aria-live="polite">
          {platform === 'android' && <AndroidGuide />}
          {platform === 'ios' && <IOSGuide />}
          {platform === 'desktop' && <DesktopGuide />}
        </div>

        <section className="features-section" aria-labelledby="features-title">
          <div className="section-heading">
            <div><span className="section-kicker">HECHA PARA TU RITMO</span><h2 id="features-title">Tu club, más cerca.</h2></div>
            <span className="section-mark"><Dumbbell size={18} /></span>
          </div>
          <div className="feature-list">
            {features.map(({ icon: Icon, title, description }) => (
              <article className="feature-item" key={title}>
                <span className="feature-icon"><Icon size={19} strokeWidth={1.8} /></span>
                <span className="feature-text"><strong>{title}</strong><small>{description}</small></span>
                <ArrowRight className="feature-arrow" size={16} />
              </article>
            ))}
          </div>
        </section>

        <div className="closing-note"><Home size={15} /> Nos vemos en tu próximo entrenamiento.</div>
      </div>

      <footer className="site-footer">
        <BrandMark />
        <div className="footer-links">
          <a href="https://weavax.link">weavax.link</a>
          <a href="mailto:soporte@weavax.link">Soporte</a>
          <a href="/privacidad">Privacidad</a>
          <a href="/condiciones">Condiciones</a>
        </div>
        <span className="copyright">© {new Date().getFullYear()} WeaVax</span>
      </footer>
    </main>
  )
}
