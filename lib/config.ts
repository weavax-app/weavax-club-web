/**
 * Configuración centralizada de enlaces de descarga y rutas de WeaVax Club.
 * Puedes sobrescribir NEXT_PUBLIC_ANDROID_APK_URL en tu archivo .env.local o en Vercel.
 */
export const ANDROID_APK_URL =
  process.env.NEXT_PUBLIC_ANDROID_APK_URL ??
  'https://github.com/weavax-app/weavax-club/releases/latest/download/weavax-club.apk'

export const CLUB_APP_PATH = '/app'
