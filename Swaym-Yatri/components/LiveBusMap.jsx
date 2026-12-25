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

export default function LiveBusMap({ buses = [], stops = [] }) {
  const mapElementRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef(null)
  const hasFittedBoundsRef = useRef(false)
  const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL

  useEffect(() => {
    if (!mapElementRef.current || !tileUrl) return undefined

    const map = L.map(mapElementRef.current, { scrollWheelZoom: false })
    L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap contributors",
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
  }, [tileUrl])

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
        .bindTooltip(stop.stop_name || stop.name || "Route stop")
        .addTo(markers)
    }

    for (const bus of buses) {
      const position = getCoordinates(bus)
      if (!position) continue
      coordinates.push(position)
      L.marker(position, {
        icon: L.divIcon({
          className: "live-map-bus-marker",
          html: "<span aria-hidden=\"true\">🚌</span>",
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
        title: bus.bus_registration || "Active bus",
      })
        .bindTooltip(`${bus.bus_registration || "Active bus"}${bus.route_name ? ` · ${bus.route_name}` : ""}`)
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
        Configure NEXT_PUBLIC_MAP_TILE_URL in the Swaym-Yatri environment to load map tiles.
      </p>
    )
  }

  return (
    <section className="live-map-card" aria-label="Live bus and route stop map">
      <div className="live-map-heading">
        <b>Live bus map</b>
        <small>{buses.length} active {buses.length === 1 ? "bus" : "buses"}</small>
      </div>
      <div className="live-map-canvas" ref={mapElementRef} />
      <small className="live-map-attribution">Map data &copy; OpenStreetMap contributors</small>
    </section>
  )
}
