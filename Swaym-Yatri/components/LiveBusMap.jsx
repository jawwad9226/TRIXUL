"use client"

import { useEffect, useRef } from "react"
import L from "leaflet"

function getCoordinates(item) {
  const latitude = Number(item?.latitude)
  const longitude = Number(item?.longitude)
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null
  }
  return [latitude, longitude]
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function getTileAttribution(tileUrl) {
  const configured = process.env.NEXT_PUBLIC_MAP_ATTRIBUTION?.trim()
  if (configured) return configured
  try {
    const hostname = new URL(tileUrl).hostname.toLowerCase()
    if (hostname === "openstreetmap.org" || hostname.endsWith(".openstreetmap.org")) {
      return "© OpenStreetMap contributors"
    }
  } catch {
    // Non-standard template URLs such as {s}.tile.openstreetmap.org
    if (tileUrl.toLowerCase().includes("openstreetmap.org")) {
      return "© OpenStreetMap contributors"
    }
  }
  return ""
}

function formatAge(value) {
  if (!value) return ""
  const ts = new Date(value).getTime()
  if (!Number.isFinite(ts)) return ""
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60_000))
  if (diffMin < 1) return "just now"
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  return `${Math.floor(diffHr / 24)}d ago`
}

export default function LiveBusMap({ buses = [], stops = [] }) {
  const mapElementRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef(null)
  const hasFittedBoundsRef = useRef(false)
  const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL?.trim() || ""
  const tileAttribution = tileUrl ? getTileAttribution(tileUrl) : ""

  const validBusCount = buses.filter((bus) => getCoordinates(bus) !== null).length
  const staleBusCount = buses.filter((bus) => getCoordinates(bus) !== null && bus?.is_stale).length
  const validStopCount = stops.filter((stop) => getCoordinates(stop) !== null).length
  const hasAnyCoordinates = validBusCount > 0 || validStopCount > 0

  useEffect(() => {
    if (!mapElementRef.current || !tileUrl || !hasAnyCoordinates) return undefined

    const map = L.map(mapElementRef.current, { scrollWheelZoom: false })
    L.tileLayer(tileUrl, {
      attribution: tileAttribution ? escapeHtml(tileAttribution) : "",
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    markersRef.current = L.layerGroup().addTo(map)

    return () => {
      map.remove()
      mapRef.current = null
      markersRef.current = null
      hasFittedBoundsRef.current = false
    }
  }, [tileUrl, tileAttribution, hasAnyCoordinates])

  useEffect(() => {
    const map = mapRef.current
    const markers = markersRef.current
    if (!map || !markers) return

    markers.clearLayers()
    const coordinates = []

    for (const stop of stops) {
      const position = getCoordinates(stop)
      if (!position) continue
      coordinates.push(position)
      L.circleMarker(position, {
        radius: 5,
        color: "#ffffff",
        weight: 2,
        fillColor: "#357764",
        fillOpacity: 1,
      })
        .bindTooltip(escapeHtml(stop.stop_name || stop.name || "Route stop"))
        .addTo(markers)
    }

    for (const bus of buses) {
      const position = getCoordinates(bus)
      if (!position) continue
      coordinates.push(position)
      const isStale = Boolean(bus?.is_stale)
      const reg = escapeHtml(bus.bus_registration || "Active bus")
      const routeLabel = bus.route_name ? ` · ${escapeHtml(bus.route_name)}` : ""
      const age = formatAge(bus.last_updated_at)
      const statusBadge = isStale
        ? `<span class="live-map-popup-badge live-map-popup-stale">Stale GPS${age ? ` · ${escapeHtml(age)}` : ""}</span>`
        : `<span class="live-map-popup-badge live-map-popup-live">Live GPS${age ? ` · ${escapeHtml(age)}` : ""}</span>`

      L.marker(position, {
        icon: L.divIcon({
          className: `live-map-bus-marker${isStale ? " live-map-bus-marker-stale" : ""}`,
          html: "<span aria-hidden=\"true\">🚌</span>",
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
        title: `${bus.bus_registration || "Active bus"}${isStale ? " (Stale GPS)" : ""}`,
      })
        .bindTooltip(`${reg}${routeLabel}${isStale ? " (Stale GPS)" : ""}`)
        .bindPopup(`<div class="live-map-popup"><b>${reg}</b>${routeLabel ? `<br/><small>${escapeHtml(bus.route_name)}</small>` : ""}<br/>${statusBadge}</div>`)
        .addTo(markers)
    }

    if (coordinates.length && !hasFittedBoundsRef.current) {
      const bounds = L.latLngBounds(coordinates)
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 13 })
      hasFittedBoundsRef.current = true
    }
  }, [buses, stops])

  if (!tileUrl) {
    return (
      <p className="live-map-message" role="status">
        Map tiles are not configured. Set <code>NEXT_PUBLIC_MAP_TILE_URL</code> in the Swaym-Yatri environment to display the live map.
      </p>
    )
  }

  return (
    <section className="live-map-card" aria-label="Live bus and route stop map">
      <div className="live-map-heading">
        <b>Live bus map</b>
        <small>
          {validBusCount === 0
            ? "No valid bus GPS"
            : staleBusCount === validBusCount
              ? `${validBusCount} stale signal`
              : staleBusCount > 0
                ? `${validBusCount - staleBusCount} live · ${staleBusCount} stale`
                : `${validBusCount} live ${validBusCount === 1 ? "bus" : "buses"}`}
        </small>
      </div>
      {hasAnyCoordinates ? (
        <>
          {validBusCount === 0 && (
            <p className="live-map-empty-bar" role="status">
              No active buses with valid GPS coordinates right now. Showing route stops only.
            </p>
          )}
          <div className="live-map-canvas" ref={mapElementRef} />
        </>
      ) : (
        <p className="live-map-message" role="status">
          No active buses or stops with valid GPS coordinates are available to plot right now.
        </p>
      )}
      {tileAttribution && <small className="live-map-attribution">Map data {tileAttribution}</small>}
    </section>
  )
}
