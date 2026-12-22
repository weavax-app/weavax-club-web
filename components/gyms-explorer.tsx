'use client'

import 'leaflet/dist/leaflet.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Building2,
  Check,
  Clock,
  ExternalLink,
  List,
  Map as MapIcon,
  MapPin,
  Search,
  X,
} from 'lucide-react'
import { GymInfo } from '@/lib/club-data'

function buildMapsUrl(gym: GymInfo): string | null {
  if (gym.location) {
    return `https://www.google.com/maps/search/?api=1&query=${gym.location.lat},${gym.location.lng}`
  }
  if (gym.address.trim()) {
    const query = [gym.name, gym.address, gym.city].filter(Boolean).join(', ')
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
  }
  return null
}

function GymsLeafletMap({
  gyms,
  activeGymId,
  linkingId,
  onSelectGym,
}: {
  gyms: GymInfo[]
  activeGymId: string | null
  linkingId: string | null
  onSelectGym: (gymId: string) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [selectedGym, setSelectedGym] = useState<GymInfo | null>(
    () => gyms.find((g) => g.id === activeGymId && g.location) ?? gyms.find((g) => g.location) ?? null,
  )

  const gymsWithCoords = useMemo(() => gyms.filter((g) => g.location !== null), [gyms])

  useEffect(() => {
    if (selectedGym && !gymsWithCoords.some((g) => g.id === selectedGym.id)) {
      setSelectedGym(gymsWithCoords[0] ?? null)
    } else if (!selectedGym && gymsWithCoords.length > 0) {
      setSelectedGym(gymsWithCoords[0])
    }
  }, [gymsWithCoords, selectedGym])

  useEffect(() => {
    const el = containerRef.current
    if (!el || gymsWithCoords.length === 0) return

    let destroyed = false
    let mapInstance: import('leaflet').Map | null = null

    void import('leaflet').then((L) => {
      if (destroyed || !containerRef.current) return

      const first = gymsWithCoords[0].location!
      const map = L.map(containerRef.current, {
        center: [first.lat, first.lng],
        zoom: 13,
        zoomControl: false,
      })
      mapInstance = map

      const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_TOKEN?.trim()
      if (mapboxToken) {
        L.tileLayer(
          `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/256/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(mapboxToken)}`,
          {
            attribution: '&copy; Mapbox &copy; OpenStreetMap',
            maxZoom: 19,
          },
        ).addTo(map)
      } else {
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
          attribution: '&copy; OpenStreetMap &copy; CARTO',
          maxZoom: 19,
        }).addTo(map)
      }

      const bounds = L.latLngBounds([])
      gymsWithCoords.forEach((gym) => {
        const loc = gym.location!
        bounds.extend([loc.lat, loc.lng])
        const isCurrent = gym.id === activeGymId
        const marker = L.circleMarker([loc.lat, loc.lng], {
          radius: isCurrent ? 10 : 8,
          color: '#ffffff',
          weight: 2,
          fillColor: isCurrent ? '#22c55e' : '#8B5CF6',
          fillOpacity: 0.95,
        }).addTo(map)

        marker.on('click', () => setSelectedGym(gym))
      })

      if (gymsWithCoords.length > 1) {
        map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 })
      }
    })

    return () => {
      destroyed = true
      mapInstance?.remove()
    }
  }, [activeGymId, gymsWithCoords])

  if (gymsWithCoords.length === 0) {
    return (
      <div className="platform-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
        <MapIcon size={28} style={{ color: '#b9a4ff', margin: '0 auto 10px' }} />
        <p className="platform-copy" style={{ margin: '0 auto' }}>
          Ninguno de los gimnasios filtrados tiene coordenadas GPS registradas todavía.
        </p>
      </div>
    )
  }

  const mapsUrl = selectedGym ? buildMapsUrl(selectedGym) : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        ref={containerRef}
        style={{
          width: '100%',
          height: 320,
          borderRadius: 16,
          overflow: 'hidden',
          border: '1px solid var(--border)',
          background: '#121216',
        }}
      />

      {selectedGym && (
        <div className="platform-card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <strong style={{ fontSize: 15 }}>{selectedGym.name}</strong>
            {selectedGym.id === activeGymId && (
              <span style={{ fontSize: 11, color: '#86efac', fontWeight: 600 }}>Activo</span>
            )}
          </div>
          {(selectedGym.address || selectedGym.city) && (
            <p className="platform-copy" style={{ marginTop: 4, fontSize: 12 }}>
              {[selectedGym.address, selectedGym.city].filter(Boolean).join(' · ')}
            </p>
          )}
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button
              type="button"
              disabled={linkingId === selectedGym.id || selectedGym.id === activeGymId}
              onClick={() => onSelectGym(selectedGym.id)}
              style={{
                flex: 1,
                minHeight: 42,
                borderRadius: 10,
                border: '1px solid #9a70f7',
                background: selectedGym.id === activeGymId ? '#121216' : 'var(--primary)',
                color: '#fff',
                fontSize: 12,
                fontWeight: 600,
                cursor: selectedGym.id === activeGymId ? 'default' : 'pointer',
              }}
            >
              {selectedGym.id === activeGymId
                ? 'Gimnasio actual'
                : linkingId === selectedGym.id
                  ? 'Vinculando...'
                  : 'Vincular gimnasio'}
            </button>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  minHeight: 42,
                  padding: '0 14px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  background: '#0a0a0c',
                  color: '#f4f4f5',
                  fontSize: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <ExternalLink size={14} /> Maps
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function GymsExplorerModal({
  gyms,
  activeGymId,
  onClose,
  onSelectGym,
}: {
  gyms: GymInfo[]
  activeGymId: string | null
  onClose: () => void
  onSelectGym: (gymId: string) => Promise<void>
}) {
  const [search, setSearch] = useState('')
  const [selectedCity, setSelectedCity] = useState<string>('all')
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list')
  const [linkingId, setLinkingId] = useState<string | null>(null)

  const cities = useMemo(() => {
    const unique = Array.from(
      new Set(gyms.map((g) => g.city.trim()).filter((c) => c.length > 0)),
    ).sort((a, b) => a.localeCompare(b))
    return unique
  }, [gyms])

  const filteredGyms = useMemo(() => {
    const q = search.trim().toLowerCase()
    return gyms.filter((gym) => {
      if (selectedCity !== 'all' && gym.city.trim().toLowerCase() !== selectedCity.toLowerCase()) {
        return false
      }
      if (!q) return true
      return (
        gym.name.toLowerCase().includes(q) ||
        gym.address.toLowerCase().includes(q) ||
        gym.city.toLowerCase().includes(q)
      )
    })
  }, [gyms, search, selectedCity])

  async function handleLink(gymId: string) {
    setLinkingId(gymId)
    try {
      await onSelectGym(gymId)
      onClose()
    } finally {
      setLinkingId(null)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Explorar gimnasios WeaVax"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: '#0A0A0C',
        display: 'flex',
        flexDirection: 'column',
        paddingTop: 'max(14px, env(safe-area-inset-top))',
        paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
      }}
    >
      <div
        style={{
          width: 'min(100% - 32px, 560px)',
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div>
            <span className="platform-label">RED WEAVAX CLUB</span>
            <h2 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 680, letterSpacing: '-0.5px' }}>
              Explorar gimnasios
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar explorador"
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

        {/* Search + View Mode Switcher */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'rgb(244 244 245 / 45%)',
              }}
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, ciudad o zona..."
              style={{
                width: '100%',
                minHeight: 42,
                padding: '0 12px 0 36px',
                borderRadius: 10,
                border: '1px solid var(--border)',
                background: '#121216',
                color: '#f4f4f5',
                fontSize: 13,
              }}
            />
          </div>

          <div className="switcher-options" style={{ padding: 3, flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={viewMode === 'list' ? 'switcher-button selected' : 'switcher-button'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 34, padding: '0 11px' }}
            >
              <List size={14} /> Lista
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={viewMode === 'map' ? 'switcher-button selected' : 'switcher-button'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 34, padding: '0 11px' }}
            >
              <MapIcon size={14} /> Mapa
            </button>
          </div>
        </div>

        {/* City filter chips */}
        {cities.length > 0 && (
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 10 }}>
            <button
              type="button"
              onClick={() => setSelectedCity('all')}
              className={selectedCity === 'all' ? 'switcher-button selected' : 'switcher-button'}
              style={{ border: '1px solid var(--border)', whiteSpace: 'nowrap' }}
            >
              Todas
            </button>
            {cities.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => setSelectedCity(city)}
                className={selectedCity === city ? 'switcher-button selected' : 'switcher-button'}
                style={{ border: '1px solid var(--border)', whiteSpace: 'nowrap' }}
              >
                {city}
              </button>
            ))}
          </div>
        )}

        {/* Content */}
        <div style={{ flex: 1, overflowY: 'auto', paddingTop: 4 }}>
          {viewMode === 'map' ? (
            <GymsLeafletMap
              gyms={filteredGyms}
              activeGymId={activeGymId}
              linkingId={linkingId}
              onSelectGym={(id) => void handleLink(id)}
            />
          ) : filteredGyms.length === 0 ? (
            <div className="platform-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
              <Building2 size={26} style={{ color: '#b9a4ff', margin: '0 auto 10px' }} />
              <p className="platform-copy" style={{ margin: '0 auto' }}>
                No se encontraron gimnasios con ese criterio.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 16 }}>
              {filteredGyms.map((gym) => {
                const isCurrent = gym.id === activeGymId
                const mapsUrl = buildMapsUrl(gym)
                return (
                  <article key={gym.id} className="platform-card" style={{ padding: 16 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <img
                        src={gym.logoUrl || '/logo.png'}
                        alt={gym.name}
                        width={46}
                        height={46}
                        style={{
                          width: 46,
                          height: 46,
                          borderRadius: 12,
                          objectFit: 'cover',
                          border: '1px solid var(--border)',
                          background: '#0a0a0c',
                          flexShrink: 0,
                        }}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <strong style={{ fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {gym.name}
                          </strong>
                          {isCurrent && (
                            <span style={{ fontSize: 11, color: '#86efac', fontWeight: 600, flexShrink: 0 }}>
                              Activo
                            </span>
                          )}
                        </div>
                        {(gym.address || gym.city) && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4, fontSize: 12, color: 'rgb(244 244 245 / 60%)' }}>
                            <MapPin size={12} style={{ flexShrink: 0 }} />
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {[gym.address, gym.city].filter(Boolean).join(' · ')}
                            </span>
                          </div>
                        )}
                        {gym.hours && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3, fontSize: 11, color: 'rgb(244 244 245 / 50%)' }}>
                            <Clock size={12} style={{ flexShrink: 0 }} />
                            <span>{gym.hours}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                      <button
                        type="button"
                        disabled={isCurrent || linkingId === gym.id}
                        onClick={() => void handleLink(gym.id)}
                        style={{
                          flex: 1,
                          minHeight: 40,
                          borderRadius: 10,
                          border: isCurrent ? '1px solid var(--border)' : '1px solid #9a70f7',
                          background: isCurrent ? '#0a0a0c' : 'var(--primary)',
                          color: isCurrent ? '#86efac' : '#fff',
                          fontSize: 12,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          cursor: isCurrent ? 'default' : 'pointer',
                        }}
                      >
                        {isCurrent ? (
                          <>
                            <Check size={14} /> Gimnasio activo
                          </>
                        ) : linkingId === gym.id ? (
                          'Vinculando...'
                        ) : (
                          'Ver / Vincular'
                        )}
                      </button>
                      {mapsUrl && (
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            minHeight: 40,
                            padding: '0 12px',
                            borderRadius: 10,
                            border: '1px solid var(--border)',
                            background: '#0a0a0c',
                            color: '#f4f4f5',
                            fontSize: 12,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <ExternalLink size={13} /> Maps
                        </a>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
