"use client"

import Link from "next/link"
import dynamic from "next/dynamic"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { apiGet, apiPost } from "@/lib/api"
import { GuideStartButton, useGuideTargetPrepare, useStartGuide } from "@/components/GuideProvider"
import BrandMark from "@/components/BrandMark"
import RouteProgress from "@/components/RouteProgress"
import StopCombobox from "@/components/StopCombobox"

const RECENT_SEARCHES_KEY = "swaym-yatri:recent-searches"
const ARRIVAL_ALERT_KEY = "swaym-yatri:arrival-alert"
const ALERT_THRESHOLD_MIN = 5
const SEARCH_REFRESH_INTERVAL_MS = 10_000
const CROWD_TIER_LABELS = new Set(["LOW", "MODERATE", "FULL", "OVERLOAD"])

const LiveBusMap = dynamic(() => import("@/components/LiveBusMap"), {
  ssr: false,
  loading: () => <p className="live-map-loading">Loading map…</p>,
})

const haptic = (ms = 10) => {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    navigator.vibrate(ms)
  }
}

function shortStopName(name) {
  const clean = String(name || "").trim()
  if (!clean) return ""
  return clean.split(/\s+/)[0]
}

function formatDurationCompact(minutes) {
  if (minutes == null || !Number.isFinite(Number(minutes))) return ""
  const total = Math.max(0, Math.round(Number(minutes)))
  if (total < 60) return `${total}m`
  const h = Math.floor(total / 60)
  const m = total % 60
  return m ? `${h}h ${m}m` : `${h}h`
}

function getCrowdDisplay(bus) {
  const rawStatus = typeof bus?.crowd_status === "string" ? bus.crowd_status.trim().toUpperCase() : ""
  let tier = CROWD_TIER_LABELS.has(rawStatus) ? rawStatus : ""
  if (!tier) {
    const count = Number(bus?.passenger_count)
    if (bus?.passenger_count != null && Number.isFinite(count) && count >= 0) {
      if (count <= 35) tier = "LOW"
      else if (count <= 45) tier = "MODERATE"
      else if (count <= 56) tier = "FULL"
      else tier = "OVERLOAD"
    } else {
      tier = "UNKNOWN"
    }
  }
  const labels = {
    LOW: "Seats Available",
    MODERATE: "Few Seats Left",
    FULL: "Standing Only",
    OVERLOAD: "Overloaded",
    UNKNOWN: "Load Unknown",
  }
  const capacity = bus?.capacity_total || 56
  const count = bus?.passenger_count ?? null
  const pct = count != null && Number.isFinite(Number(count))
    ? Math.min(100, Math.max(0, Math.round((Number(count) / capacity) * 100)))
    : 0
  return {
    tier,
    label: labels[tier],
    className: tier.toLowerCase(),
    count,
    capacity,
    pct,
  }
}

function formatRelativeAge(value) {
  if (!value) return ""
  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return ""
  const diffMinutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000))
  if (diffMinutes < 1) return "just now"
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  return `${Math.floor(diffHours / 24)}d ago`
}

function formatTrafficNote(eta) {
  if (!eta) return ""
  const parts = []
  if (eta.eta_source === "kinematic") {
    parts.push("Estimated (kinematic)")
  } else if (eta.traffic_basis === "estimated") {
    parts.push("Modelled traffic ETA")
  }
  const ratio = eta.congestion_ratio != null ? Number(eta.congestion_ratio) : Number.NaN
  if (Number.isFinite(ratio)) {
    if (eta.congestion_scope === "route") {
      parts.push(`Route ratio ${ratio.toFixed(2)}× (route-level)`)
    } else if (eta.congestion_scope === "leg") {
      parts.push(`Leg ratio ${ratio.toFixed(2)}×`)
    }
  }
  return parts.join(" · ")
}

function pickUpcomingStopEta(etaPayload, targetStopId) {
  if (!etaPayload || !targetStopId) return null
  if (Array.isArray(etaPayload.upcoming_stops)) {
    const match = etaPayload.upcoming_stops.find((stop) => stop.stop_id === targetStopId)
    if (match) {
      return {
        ...etaPayload,
        ...match,
        target_stop_id: targetStopId,
      }
    }
  }
  if (etaPayload.stop_id === targetStopId && etaPayload.eta_minutes != null) {
    return { ...etaPayload, target_stop_id: targetStopId }
  }
  return null
}

function formatUpdated(value) {
  if (!value) return ""
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value))
}

function formatArrivalTime(eta) {
  if (eta?.estimated_arrival_iso) {
    const isoTimestamp = new Date(eta.estimated_arrival_iso).getTime()
    if (Number.isFinite(isoTimestamp)) {
      return new Intl.DateTimeFormat("en-IN", {
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(isoTimestamp))
    }
  }
  if (eta?.eta_minutes == null) return ""
  const updatedAt = eta.last_updated_at ? new Date(eta.last_updated_at).getTime() : Date.now()
  if (!Number.isFinite(updatedAt)) return ""
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(updatedAt + eta.eta_minutes * 60_000))
}

function getArrivalTimestamp(eta) {
  if (eta?.estimated_arrival_iso) {
    const isoTimestamp = new Date(eta.estimated_arrival_iso).getTime()
    if (Number.isFinite(isoTimestamp)) return isoTimestamp
  }
  if (eta?.eta_minutes == null) return Number.POSITIVE_INFINITY
  const updatedAt = eta.last_updated_at ? new Date(eta.last_updated_at).getTime() : Date.now()
  return Number.isFinite(updatedAt)
    ? updatedAt + eta.eta_minutes * 60_000
    : Number.POSITIVE_INFINITY
}

function getJourneyProgress(bus, routeStops, boardingStopId, destinationStopId) {
  const boardingStop = routeStops.find((stop) => stop.stop_id === boardingStopId) || routeStops[0]
  const destinationStop = routeStops.find((stop) => stop.stop_id === destinationStopId)
    || routeStops[routeStops.length - 1]
  const currentIndex = routeStops.findIndex((stop) => stop.stop_id === bus?.current_stop_id)
  const boardingIndex = routeStops.findIndex((stop) => stop.stop_id === boardingStop?.stop_id)
  const destinationIndex = routeStops.findIndex((stop) => stop.stop_id === destinationStop?.stop_id)

  if (currentIndex < 0 || boardingIndex < 0 || destinationIndex < boardingIndex) {
    return { state: "unknown", label: "Position pending", targetStopId: null }
  }
  const currentShort = shortStopName(routeStops[currentIndex]?.stop_name)
  const nextShort = shortStopName(routeStops[currentIndex + 1]?.stop_name)
  if (currentIndex > destinationIndex) {
    return { state: "passed", label: `Passed ${shortStopName(destinationStop.stop_name)}`, targetStopId: null }
  }
  if (currentIndex === destinationIndex) {
    return { state: "arrived", label: `At ${shortStopName(destinationStop.stop_name)}`, targetStopId: null }
  }
  if (currentIndex < boardingIndex) {
    const label = nextShort ? `Left ${currentShort} · Towards ${nextShort}` : `Approaching ${shortStopName(boardingStop.stop_name)}`
    return { state: "approaching", label, targetStopId: boardingStop.stop_id }
  }
  if (currentIndex === boardingIndex) {
    return {
      state: "at_source",
      label: `At ${shortStopName(boardingStop.stop_name)}`,
      targetStopId: destinationIndex > boardingIndex ? destinationStop.stop_id : null,
    }
  }
  const label = nextShort ? `Between ${currentShort} & ${nextShort}` : `Left ${shortStopName(boardingStop.stop_name)}`
  return { state: "departed", label, targetStopId: destinationStop.stop_id }
}

function getRouteEndpoints(routeItem, allStops) {
  const rStops = routeItem?.stops || routeItem?.route_stops || []
  const originStop = rStops.find((s) => s.stop_id === routeItem?.origin_stop_id)
    || rStops[0]
    || allStops.find((s) => s.stop_id === routeItem?.origin_stop_id)
  const destStop = rStops.find((s) => s.stop_id === routeItem?.destination_stop_id)
    || rStops[rStops.length - 1]
    || allStops.find((s) => s.stop_id === routeItem?.destination_stop_id)
  return {
    originShort: shortStopName(originStop?.stop_name),
    destShort: shortStopName(destStop?.stop_name),
  }
}

function StatusChip({ isStale, age, totalBuses = 1, staleCount = 0 }) {
  if (totalBuses === 0) return <span className="status-chip status-muted">No bus</span>
  if (totalBuses > 1 && staleCount > 0 && staleCount < totalBuses) {
    return <span className="status-chip status-stale">{totalBuses - staleCount} live · {staleCount} stale</span>
  }
  if (isStale || staleCount === totalBuses) {
    return <span className="status-chip status-stale">Stale{age ? ` · ${age}` : ""}</span>
  }
  return <span className="status-chip status-live">Live</span>
}

function ChevronLeft() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

function UserIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
    </svg>
  )
}

export default function TransitDashboard() {
  const startGuide = useStartGuide()
  const [stops, setStops] = useState([])
  const [routes, setRoutes] = useState([])
  const [route, setRoute] = useState(null)
  const [buses, setBuses] = useState([])
  const [selectedBusId, setSelectedBusId] = useState("")
  const [origin, setOrigin] = useState("")
  const [destination, setDestination] = useState("")
  const [boardingStopId, setBoardingStopId] = useState("")
  const [etaByBus, setEtaByBus] = useState({})
  const [sessionUser, setSessionUser] = useState(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [arrivalAlert, setArrivalAlert] = useState(null)
  const [toast, setToast] = useState("")
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState("")
  const [lastSync, setLastSync] = useState(null)
  const [screen, setScreen] = useState("search")
  const [showMap, setShowMap] = useState(false)
  const [searchResults, setSearchResults] = useState([])
  const [recentSearches, setRecentSearches] = useState([])
  const searchRequestRef = useRef(0)
  const searchControllerRef = useRef(null)
  const routeControllerRef = useRef(null)
  const searchResultsRef = useRef(searchResults)
  searchResultsRef.current = searchResults
  const alertedKeyRef = useRef("")

  const authenticated = Boolean(sessionUser?.authenticated)

  const initialize = useCallback(async (isActive = () => true) => {
    setError("")
    setLoading(true)
    try {
      const [stopResult, routeResult, sessionResult] = await Promise.all([
        apiGet("/api/v1/public/stops/"),
        apiGet("/api/v1/public/routes/"),
        apiGet("/api/v1/public/auth/session/").catch(() => ({ authenticated: false })),
      ])
      if (!isActive()) return
      setSessionUser(sessionResult?.authenticated ? sessionResult : null)
      setStops(stopResult.stops || [])
      setRoutes(routeResult.routes || [])
    } catch (requestError) {
      if (isActive()) setError(requestError.message)
    } finally {
      if (isActive()) setLoading(false)
    }
  }, [])

  const refreshLiveBuses = useCallback(async (routeId, activeBoardingId, destinationId, routeStops) => {
    routeControllerRef.current?.abort()
    const controller = new AbortController()
    routeControllerRef.current = controller

    const liveResult = await apiGet("/api/v1/public/buses/live/", {
      route_id: routeId,
      destination_stop_id: destinationId,
    }, controller.signal)
    if (controller.signal.aborted) return

    const activeBuses = liveResult.buses || []
    setBuses(activeBuses)
    setSelectedBusId((currentId) => (
      activeBuses.some((bus) => bus.bus_id === currentId)
        ? currentId
        : activeBuses[0]?.bus_id || ""
    ))
    setLastSync(new Date())
    if (activeBuses.length) {
      const entries = await Promise.all(activeBuses.map(async (bus) => {
        const journey = getJourneyProgress(bus, routeStops, activeBoardingId, destinationId)
        try {
          const etaPayload = await apiGet(
            `/api/v1/public/buses/${encodeURIComponent(bus.bus_id)}/eta/`,
            undefined,
            controller.signal,
          )
          const targetEta = pickUpcomingStopEta(etaPayload, journey.targetStopId)
          return [bus.bus_id, {
            ...etaPayload,
            eta_minutes: targetEta ? targetEta.eta_minutes : null,
            estimated_arrival_iso: targetEta ? targetEta.estimated_arrival_iso : null,
            distance_km: targetEta ? targetEta.distance_km : etaPayload.distance_km,
            target_stop_id: journey.targetStopId,
          }]
        } catch (requestError) {
          if (controller.signal.aborted) return null
          return [bus.bus_id, { error: requestError.message, target_stop_id: journey.targetStopId }]
        }
      }))
      if (!controller.signal.aborted) {
        setEtaByBus(Object.fromEntries(entries.filter(Boolean)))
      }
    } else {
      setEtaByBus({})
    }
  }, [])

  const loadRoute = useCallback(async (routeId, boardingId, destinationId) => {
    const detail = await apiGet(`/api/v1/public/routes/${encodeURIComponent(routeId)}/`)
    setRoute(detail)
    const nextStopId = boardingId || detail.route_stops[0]?.stop_id || ""
    setBoardingStopId(nextStopId)
    await refreshLiveBuses(routeId, nextStopId, destinationId, detail.route_stops)
  }, [refreshLiveBuses])

  useEffect(() => {
    let active = true
    try {
      const saved = window.localStorage.getItem(RECENT_SEARCHES_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) setRecentSearches(parsed)
      }
      const savedAlert = window.localStorage.getItem(ARRIVAL_ALERT_KEY)
      if (savedAlert) {
        const parsedAlert = JSON.parse(savedAlert)
        if (parsedAlert?.busId && parsedAlert?.stopId) setArrivalAlert(parsedAlert)
      }
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }

    void initialize(() => active)
    return () => { active = false }
  }, [initialize])

  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!drawerOpen) return undefined
    const handleKey = (event) => {
      if (event.key === "Escape") setDrawerOpen(false)
    }
    window.addEventListener("keydown", handleKey)
    return () => window.removeEventListener("keydown", handleKey)
  }, [drawerOpen])

  useEffect(() => {
    if (!toast) return undefined
    const timer = window.setTimeout(() => setToast(""), 4500)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => () => {
    searchRequestRef.current += 1
    searchControllerRef.current?.abort()
    routeControllerRef.current?.abort()
  }, [])

  // Trigger real arrival alert during live polling when eta_minutes <= threshold
  useEffect(() => {
    if (!arrivalAlert) return
    const etaPayload = etaByBus[arrivalAlert.busId]
    const stopEta = pickUpcomingStopEta(etaPayload, arrivalAlert.stopId)
    if (!stopEta || stopEta.eta_minutes == null || stopEta.is_stale) return
    const fireKey = `${arrivalAlert.busId}:${arrivalAlert.stopId}`
    if (stopEta.eta_minutes <= arrivalAlert.thresholdMin && alertedKeyRef.current !== fireKey) {
      alertedKeyRef.current = fireKey
      const msg = `${arrivalAlert.busReg || arrivalAlert.busId} is ${stopEta.eta_minutes <= 0 ? "arriving now" : `${stopEta.eta_minutes} min away`} at ${arrivalAlert.stopName}`
      setToast(msg)
      haptic(40)
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
        try {
          new Notification("Swaym Yatri Arrival Alert", { body: msg })
        } catch {
          // Notification API unavailable in this context.
        }
      }
    }
  }, [arrivalAlert, etaByBus])

  useEffect(() => {
    if (screen !== "results" || searching || !searchResults.length) {
      return undefined
    }

    const requestId = searchRequestRef.current
    let active = true
    let timerId
    let controller

    async function refreshResults() {
      const currentResults = searchResultsRef.current
      if (!active || searchRequestRef.current !== requestId) return

      controller = new AbortController()
      try {
        const updates = await Promise.all(currentResults.map(async (item) => {
          try {
            const live = await apiGet(
              "/api/v1/public/buses/live/",
              { route_id: item.route.route_id, destination_stop_id: destination },
              controller.signal,
            )
            const refreshedBuses = await Promise.all((live.buses || []).map(async (bus) => {
              if (!origin) return { bus, eta: bus, destEta: null, etaError: "", etaLoading: false }
              try {
                const etaPayload = await apiGet(
                  `/api/v1/public/buses/${encodeURIComponent(bus.bus_id)}/eta/`,
                  undefined,
                  controller.signal,
                )
                const stopEta = pickUpcomingStopEta(etaPayload, origin)
                const destEta = destination ? pickUpcomingStopEta(etaPayload, destination) : null
                return {
                  bus,
                  eta: stopEta || { ...etaPayload, eta_minutes: null, estimated_arrival_iso: null },
                  destEta,
                  etaError: "",
                  etaLoading: false,
                }
              } catch (requestError) {
                if (controller.signal.aborted) throw requestError
                return { bus, eta: null, destEta: null, etaError: requestError.message, etaLoading: false }
              }
            }))
            return { routeId: item.route.route_id, buses: refreshedBuses, error: "" }
          } catch (requestError) {
            if (controller.signal.aborted) return null
            return { routeId: item.route.route_id, error: requestError.message }
          }
        }))

        if (!active || controller.signal.aborted || searchRequestRef.current !== requestId) return
        setSearchResults((current) => current.map((item) => {
          const update = updates.find((result) => result?.routeId === item.route.route_id)
          if (!update) return item
          return update.error
            ? { ...item, loading: false, error: update.error }
            : { ...item, buses: update.buses, loading: false, error: "" }
        }))
        setLastSync(new Date())
      } finally {
        if (active && searchRequestRef.current === requestId) {
          timerId = window.setTimeout(refreshResults, SEARCH_REFRESH_INTERVAL_MS)
        }
      }
    }

    timerId = window.setTimeout(refreshResults, SEARCH_REFRESH_INTERVAL_MS)
    return () => {
      active = false
      window.clearTimeout(timerId)
      controller?.abort()
    }
  }, [screen, searching, origin, destination, searchResults.length])

  useEffect(() => {
    if (screen !== "route" || !route?.route_id) return undefined
    const intervalId = window.setInterval(() => {
      refreshLiveBuses(route.route_id, boardingStopId, destination, route.route_stops)
        .catch((requestError) => {
          if (requestError?.name !== "AbortError") setError(requestError.message)
        })
    }, 10000)
    return () => {
      window.clearInterval(intervalId)
      routeControllerRef.current?.abort()
    }
  }, [screen, route?.route_id, route?.route_stops, boardingStopId, destination, refreshLiveBuses])

  const selectedBus = buses.find((bus) => bus.bus_id === selectedBusId) || null
  const selectedEta = etaByBus[selectedBusId]
  const selectedIsStale = Boolean(selectedBus?.is_stale || selectedEta?.is_stale)
  const selectedLastSeenAge = formatRelativeAge(selectedBus?.last_updated_at || selectedEta?.last_updated_at)
  const selectedTrafficNote = formatTrafficNote(selectedEta)
  const selectedAttribution = typeof selectedEta?.attribution === "string" && selectedEta.attribution.trim()
    ? selectedEta.attribution.trim()
    : ""
  const selectedCrowd = getCrowdDisplay(selectedBus)
  const selectedJourney = getJourneyProgress(
    selectedBus,
    route?.route_stops || [],
    boardingStopId,
    destination,
  )

  const routeOriginIndex = route?.route_stops?.findIndex((stop) => stop.stop_id === origin) ?? -1
  const routeDestinationIndex = route?.route_stops?.findIndex((stop) => stop.stop_id === destination) ?? -1
  const routeStartIndex = routeOriginIndex >= 0 ? routeOriginIndex : 0
  const routeEndIndex = routeDestinationIndex >= 0
    ? routeDestinationIndex
    : (route?.route_stops?.length || 0) - 1
  const currentStopIndex = route?.route_stops?.findIndex(
    (stop) => stop.stop_id === selectedBus?.current_stop_id,
  ) ?? -1
  const visibleStartIndex = currentStopIndex >= 0 && currentStopIndex < routeStartIndex
    ? currentStopIndex
    : routeStartIndex
  const visibleRouteStops = routeEndIndex >= visibleStartIndex
    ? route?.route_stops?.slice(visibleStartIndex, routeEndIndex + 1) || []
    : []
  const currentStopSequence = route?.route_stops?.find(
    (stop) => stop.stop_id === selectedBus?.current_stop_id,
  )?.sequence ?? null
  const selectedStop = useMemo(
    () => route?.route_stops?.find((stop) => stop.stop_id === boardingStopId),
    [route, boardingStopId],
  )
  const targetEndStop = useMemo(() => {
    if (!route?.route_stops?.length) return null
    return route.route_stops.find((stop) => stop.stop_id === destination)
      || route.route_stops[route.route_stops.length - 1]
  }, [route, destination])

  const segmentFare = useMemo(() => {
    if (!route?.fares?.length || !selectedStop || !targetEndStop) return null
    return route.fares.find(
      (item) => item.from_stop_id === selectedStop.stop_id && item.to_stop_id === targetEndStop.stop_id,
    ) || null
  }, [route, selectedStop, targetEndStop])

  const activeRoutesPreview = useMemo(
    () => routes.filter((item) => item.active_bus_count > 0),
    [routes],
  )
  const sortedSearchBuses = useMemo(
    () => searchResults
      .flatMap(({ route: item, buses: routeBuses }) => (
        routeBuses.map(({ bus, eta, destEta, etaLoading }) => {
          const tripFare = origin && destination && Array.isArray(item.fares)
            ? item.fares.find((f) => f.from_stop_id === origin && f.to_stop_id === destination) || null
            : null
          const origTime = formatArrivalTime(eta)
          const destTime = formatArrivalTime(destEta)
          const durMin = eta?.eta_minutes != null && destEta?.eta_minutes != null
            ? Math.max(0, Number(destEta.eta_minutes) - Number(eta.eta_minutes))
            : null
          return {
            route: item,
            bus,
            eta,
            destEta,
            etaLoading,
            arrivalTime: origTime,
            destTime,
            journeyDuration: formatDurationCompact(durMin),
            tripFare,
          }
        })
      ))
      .sort((left, right) => getArrivalTimestamp(left.eta) - getArrivalTimestamp(right.eta)),
    [searchResults, origin, destination],
  )
  const searchMapData = useMemo(() => {
    const routeStops = searchResults.flatMap(({ route: item }) => item.stops || item.route_stops || [])
    const uniqueStops = Array.from(
      new Map(routeStops.filter((stop) => stop.stop_id).map((stop) => [stop.stop_id, stop])).values(),
    )
    const mapBuses = searchResults.flatMap(({ route: item, buses: routeBuses }) => (
      routeBuses.map(({ bus }) => ({ ...bus, route_name: item.route_name }))
    ))
    return { stops: uniqueStops, buses: mapBuses }
  }, [searchResults])
  const searchAttribution = useMemo(() => {
    for (const item of searchResults) {
      for (const entry of item.buses || []) {
        const attr = typeof entry?.eta?.attribution === "string" ? entry.eta.attribution.trim() : ""
        if (attr) return attr
      }
    }
    return ""
  }, [searchResults])
  const hasSearchMapData = searchMapData.buses.length > 0 || searchMapData.stops.length > 0
  const displayError = error === "Failed to fetch"
    ? "Could not reach the bus server. Check your connection or retry."
    : error
  const staleBusCount = useMemo(
    () => buses.filter((bus) => bus.is_stale).length,
    [buses],
  )
  const adminDiscountPct = Number(route?.fare_rule?.discount_percentage || 0)

  const stopEtas = useMemo(() => {
    if (!selectedBus || !selectedEta) return {}
    if (selectedEta.error) {
      const errorStops = route?.route_stops?.slice(visibleStartIndex, routeEndIndex + 1) || []
      return Object.fromEntries(errorStops.map((stop) => [stop.stop_id, { error: selectedEta.error }]))
    }
    const upcoming = Array.isArray(selectedEta.upcoming_stops) ? selectedEta.upcoming_stops : []
    return Object.fromEntries(upcoming.map((stop) => [
      stop.stop_id,
      {
        ...stop,
        is_stale: Boolean(selectedEta.is_stale || selectedBus.is_stale),
        last_updated_at: selectedEta.last_updated_at || selectedBus.last_updated_at,
        arrival_time: formatArrivalTime({ ...stop, last_updated_at: selectedEta.last_updated_at }),
      },
    ]))
  }, [selectedBus, selectedEta, route?.route_stops, visibleStartIndex, routeEndIndex])

  function persistRecentSearches(next) {
    setRecentSearches(next)
    try {
      window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage failures.
    }
  }

  function saveRecentSearch(originId, destinationId) {
    const searchId = `${originId || ""}:${destinationId || ""}`
    const entry = { searchId, originStopId: originId, destinationStopId: destinationId }
    const next = [entry, ...recentSearches.filter((item) => item.searchId !== searchId)].slice(0, 5)
    persistRecentSearches(next)
  }

  function deleteRecentSearch(searchId) {
    haptic(8)
    persistRecentSearches(recentSearches.filter((item) => item.searchId !== searchId))
  }

  function updateSearchRoute(routeId, requestId, updates) {
    if (searchRequestRef.current !== requestId) return
    setSearchResults((current) => current.map((item) => (
      item.route.route_id === routeId ? { ...item, ...updates } : item
    )))
  }

  async function loadSearchBusEta(routeId, busId, originId, destinationId, requestId, signal) {
    let update
    try {
      const etaPayload = await apiGet(
        `/api/v1/public/buses/${encodeURIComponent(busId)}/eta/`,
        undefined,
        signal,
      )
      const stopEta = pickUpcomingStopEta(etaPayload, originId)
      const destEta = destinationId ? pickUpcomingStopEta(etaPayload, destinationId) : null
      update = {
        eta: stopEta || { ...etaPayload, eta_minutes: null, estimated_arrival_iso: null },
        destEta,
        etaError: "",
        etaLoading: false,
      }
    } catch (requestError) {
      if (signal.aborted) return
      update = { eta: null, destEta: null, etaError: requestError.message, etaLoading: false }
    }

    if (signal.aborted || searchRequestRef.current !== requestId) return
    setSearchResults((current) => current.map((item) => (
      item.route.route_id === routeId
        ? {
            ...item,
            buses: item.buses.map((entry) => (
              entry.bus.bus_id === busId ? { ...entry, ...update } : entry
            )),
          }
        : item
    )))
  }

  async function executeSearch(originId, destinationId) {
    if (Boolean(originId) !== Boolean(destinationId)) {
      setError("Pick both From and To stops, or leave both blank.")
      return
    }
    haptic(12)
    searchControllerRef.current?.abort()
    const controller = new AbortController()
    searchControllerRef.current = controller
    const requestId = ++searchRequestRef.current
    setOrigin(originId)
    setDestination(destinationId)
    setSearching(true)
    setError("")
    setShowMap(false)
    setScreen("results")
    setRoute(null)
    setBuses([])
    setSelectedBusId("")
    setSearchResults([])
    try {
      const result = await apiGet("/api/v1/public/routes/", {
        origin_stop_id: originId,
        destination_stop_id: destinationId,
      }, controller.signal)
      const matches = result.routes || []
      setSearchResults(matches.map((item) => ({
        route: item,
        buses: [],
        loading: Boolean(item.active_bus_count),
      })))
      let foundBuses = false
      await Promise.all(matches.map(async (item) => {
        if (!item.active_bus_count) return
        try {
          const live = await apiGet("/api/v1/public/buses/live/", {
            route_id: item.route_id,
            destination_stop_id: destinationId,
          }, controller.signal)
          const routeBuses = (live.buses || []).map((bus) => ({
            bus,
            eta: originId ? null : bus,
            destEta: null,
            etaError: "",
            etaLoading: Boolean(originId),
          }))
          if (routeBuses.length) foundBuses = true
          updateSearchRoute(item.route_id, requestId, {
            buses: routeBuses,
            loading: false,
          })
          if (originId) {
            routeBuses.forEach(({ bus }) => {
              void loadSearchBusEta(item.route_id, bus.bus_id, originId, destinationId, requestId, controller.signal)
            })
          }
        } catch (requestError) {
          if (controller.signal.aborted) return
          updateSearchRoute(item.route_id, requestId, {
            buses: [],
            loading: false,
            error: requestError.message,
          })
        }
      }))
      if (searchRequestRef.current === requestId && foundBuses) {
        saveRecentSearch(originId, destinationId)
      }
    } catch (requestError) {
      if (!controller.signal.aborted && searchRequestRef.current === requestId) {
        setError(requestError.message)
      }
    } finally {
      if (searchRequestRef.current === requestId) setSearching(false)
    }
  }

  async function openActiveRoute(routeItem) {
    haptic(12)
    searchControllerRef.current?.abort()
    const controller = new AbortController()
    searchControllerRef.current = controller
    const requestId = ++searchRequestRef.current
    setOrigin("")
    setDestination("")
    setSearching(true)
    setError("")
    setShowMap(false)
    setScreen("results")
    setRoute(null)
    setBuses([])
    setSelectedBusId("")
    setSearchResults([])
    try {
      const live = await apiGet(
        "/api/v1/public/buses/live/",
        { route_id: routeItem.route_id },
        controller.signal,
      )
      if (searchRequestRef.current !== requestId) return
      setSearchResults([{
        route: routeItem,
        buses: (live.buses || []).map((bus) => ({ bus, eta: bus, destEta: null })),
      }])
    } catch (requestError) {
      if (!controller.signal.aborted && searchRequestRef.current === requestId) {
        setError(requestError.message)
      }
    } finally {
      if (searchRequestRef.current === requestId) setSearching(false)
    }
  }

  function searchRoutes(event) {
    event.preventDefault()
    void executeSearch(origin, destination)
  }

  const showSearch = useCallback(() => {
    searchRequestRef.current += 1
    searchControllerRef.current?.abort()
    setSearching(false)
    setShowMap(false)
    setScreen("search")
  }, [])

  useGuideTargetPrepare("/", showSearch)
  useGuideTargetPrepare("/dashboard", showSearch)

  async function selectBus(routeItem, bus) {
    haptic(12)
    searchRequestRef.current += 1
    searchControllerRef.current?.abort()
    setSelectedBusId(bus.bus_id)
    setError("")
    setShowMap(false)
    try {
      await loadRoute(routeItem.route_id, origin, destination)
      setSelectedBusId(bus.bus_id)
      setScreen("route")
    } catch (requestError) {
      if (requestError?.name !== "AbortError") {
        setError(requestError.message)
        setRoute(null)
        setBuses([])
        setScreen("results")
      }
    }
  }

  async function changeBoardingStop(stopId) {
    haptic(8)
    setBoardingStopId(stopId)
    if (!route?.route_id) return
    try {
      await refreshLiveBuses(route.route_id, stopId, destination, route.route_stops)
    } catch (requestError) {
      if (requestError?.name !== "AbortError") setError(requestError.message)
    }
  }

  async function handleLogout() {
    haptic(10)
    try {
      const { csrf_token: csrfToken } = await apiGet("/api/v1/public/auth/csrf/")
      await apiPost("/api/v1/public/auth/logout/", {}, csrfToken)
      setSessionUser(null)
      setDrawerOpen(false)
      setToast("Signed out")
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  function swapStops() {
    haptic(10)
    setOrigin(destination)
    setDestination(origin)
  }

  function clearArrivalAlert() {
    haptic(8)
    setArrivalAlert(null)
    alertedKeyRef.current = ""
    try {
      window.localStorage.removeItem(ARRIVAL_ALERT_KEY)
    } catch {
      // Ignore storage failures.
    }
  }

  async function toggleArrivalAlert() {
    if (!selectedBus || !selectedStop) return
    const isSame = arrivalAlert?.busId === selectedBus.bus_id && arrivalAlert?.stopId === selectedStop.stop_id
    if (isSame) {
      clearArrivalAlert()
      setToast("Arrival alert cancelled")
      return
    }
    haptic(16)
    const nextAlert = {
      busId: selectedBus.bus_id,
      busReg: selectedBus.bus_registration,
      routeId: route?.route_id,
      stopId: selectedStop.stop_id,
      stopName: shortStopName(selectedStop.stop_name),
      thresholdMin: ALERT_THRESHOLD_MIN,
    }
    alertedKeyRef.current = ""
    setArrivalAlert(nextAlert)
    try {
      window.localStorage.setItem(ARRIVAL_ALERT_KEY, JSON.stringify(nextAlert))
    } catch {
      // Ignore storage failures.
    }
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {})
    }
    setToast(`Alert set for ${nextAlert.stopName} (${ALERT_THRESHOLD_MIN} min before)`)
  }

  const originName = stops.find((stop) => stop.stop_id === origin)?.stop_name || ""
  const destName = stops.find((stop) => stop.stop_id === destination)?.stop_name || ""
  const originShort = shortStopName(originName) || "Any"
  const destShort = shortStopName(destName) || "Any"
  const routeEndpoints = getRouteEndpoints(route, stops)
  const singleResultEndpoints = searchResults.length === 1
    ? getRouteEndpoints(searchResults[0].route, stops)
    : null
  const isAlertActiveForSelected = Boolean(
    selectedBus && selectedStop
    && arrivalAlert?.busId === selectedBus.bus_id
    && arrivalAlert?.stopId === selectedStop.stop_id,
  )

  const headerTitle = screen === "route" && route
    ? (routeEndpoints.originShort && routeEndpoints.destShort
      ? `${routeEndpoints.originShort} → ${routeEndpoints.destShort}`
      : route.route_name)
    : screen === "results"
      ? (originName && destName
        ? `${originShort} → ${destShort}`
        : singleResultEndpoints?.originShort && singleResultEndpoints?.destShort
          ? `${singleResultEndpoints.originShort} → ${singleResultEndpoints.destShort}`
          : "All running buses")
      : "Swaym Yatri"

  const displayPhone = sessionUser?.phone_number || sessionUser?.phone || "Signed-in commuter"

  return (
    <main className="app-shell">
      <header className="app-bar">
        <div className="app-bar-left">
          {screen === "route" ? (
            <button
              aria-label="Back to bus list"
              className="app-bar-back"
              onClick={() => { haptic(8); setShowMap(false); setScreen("results") }}
              type="button"
            >
              <ChevronLeft />
            </button>
          ) : screen === "results" ? (
            <button
              aria-label="Back to stop search"
              className="app-bar-back"
              onClick={() => { haptic(8); showSearch() }}
              type="button"
            >
              <ChevronLeft />
            </button>
          ) : (
            <BrandMark size={30} />
          )}
          <h1 className="app-bar-title">{headerTitle}</h1>
        </div>
        <div className="app-bar-actions">
          <GuideStartButton className="app-bar-icon-btn" />
          {authenticated ? (
            <button
              aria-expanded={drawerOpen}
              aria-label="Open account menu"
              className="app-bar-icon-btn account-btn"
              onClick={() => { haptic(10); setDrawerOpen(true) }}
              type="button"
            >
              <UserIcon />
            </button>
          ) : (
            <Link className="app-bar-link" href="/login">Sign in</Link>
          )}
        </div>
      </header>

      {drawerOpen && (
        <div className="drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <aside
            aria-label="Account menu"
            className="account-drawer"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="drawer-head">
              <div className="drawer-avatar" aria-hidden="true"><UserIcon /></div>
              <div className="drawer-identity">
                <b>Account</b>
                <small>{displayPhone}</small>
              </div>
              <button aria-label="Close menu" className="drawer-close" onClick={() => setDrawerOpen(false)} type="button">×</button>
            </div>
            <div className="drawer-body">
              <button className="drawer-item" onClick={() => { setDrawerOpen(false); showSearch() }} type="button">
                <span>Live tracker</span>
              </button>
              {startGuide && (
                <button className="drawer-item" onClick={() => { setDrawerOpen(false); startGuide() }} type="button">
                  <span>Help guide</span>
                </button>
              )}
              {arrivalAlert && (
                <div className="drawer-alert-box">
                  <small>Active arrival alert</small>
                  <b>{arrivalAlert.busReg} → {arrivalAlert.stopName}</b>
                  <button className="text-btn" onClick={clearArrivalAlert} type="button">Cancel alert</button>
                </div>
              )}
            </div>
            <div className="drawer-foot">
              <button className="btn-quiet btn-block" onClick={handleLogout} type="button">Sign out</button>
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div className="toast-bar" role="status" aria-live="polite">{toast}</div>
      )}

      <div className="app-body">
        {displayError && (
          <div className="inline-error-bar" role="alert">
            <span>{displayError}</span>
            <div className="error-actions">
              <button className="error-retry" onClick={() => void initialize()} type="button">Retry</button>
              <button aria-label="Dismiss error" className="error-close" onClick={() => setError("")} type="button">×</button>
            </div>
          </div>
        )}

        {screen === "search" && (
          <div className="search-screen screen-enter">
            <form className="flat-card spot-card" id="guide-route-search" onSubmit={searchRoutes}>
              <div className="spot-fields">
                <StopCombobox
                  accent="origin"
                  excludeStopId={destination}
                  label="From stop"
                  onChange={setOrigin}
                  placeholder="Search stop or code"
                  stops={stops}
                  value={origin}
                />
                <div className="spot-divider">
                  <button
                    aria-label="Swap From and To stops"
                    className="swap-btn"
                    onClick={swapStops}
                    title="Swap stops"
                    type="button"
                  >
                    ⇅
                  </button>
                </div>
                <StopCombobox
                  accent="dest"
                  excludeStopId={origin}
                  label="To stop"
                  onChange={setDestination}
                  placeholder="Search destination"
                  stops={stops}
                  value={destination}
                />
              </div>
              <button
                className="btn-primary btn-block spot-submit"
                disabled={searching || loading || Boolean(origin) !== Boolean(destination)}
                type="submit"
              >
                {searching ? "Finding buses…" : loading ? "Loading stops…" : "Find buses"}
              </button>
            </form>

            {recentSearches.length > 0 && (
              <section className="flat-card list-card" aria-label="Recent searches">
                <div className="list-head">Recent</div>
                <ul className="hairline-list">
                  {recentSearches.map((item) => {
                    const fromLabel = shortStopName(stops.find((s) => s.stop_id === item.originStopId)?.stop_name) || "Any"
                    const toLabel = shortStopName(stops.find((s) => s.stop_id === item.destinationStopId)?.stop_name) || "Any"
                    return (
                      <li className="recent-item" key={item.searchId}>
                        <button
                          className="recent-tap"
                          onClick={() => executeSearch(item.originStopId, item.destinationStopId)}
                          type="button"
                        >
                          <span className="recent-arrow" aria-hidden="true">↺</span>
                          <span className="recent-text">{fromLabel} → {toLabel}</span>
                        </button>
                        <button
                          aria-label={`Remove ${fromLabel} to ${toLabel}`}
                          className="row-clear"
                          onClick={() => deleteRecentSearch(item.searchId)}
                          type="button"
                        >
                          ×
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <section className="flat-card list-card" aria-label="Active routes">
              <div className="list-head">
                <span>Running now</span>
                <span>{loading ? "…" : error ? "Offline" : `${activeRoutesPreview.length} ${activeRoutesPreview.length === 1 ? "route" : "routes"}`}</span>
              </div>
              {activeRoutesPreview.length > 0 ? (
                <ul className="hairline-list">
                  {activeRoutesPreview.map((item) => {
                    const ep = getRouteEndpoints(item, stops)
                    return (
                      <li key={item.route_id}>
                        <button
                          className="route-row"
                          onClick={() => openActiveRoute(item)}
                          type="button"
                        >
                          <span className="code-badge">{item.route_id.replace("route-", "").toUpperCase()}</span>
                          <span className="route-row-copy">
                            <b>{item.route_name}</b>
                            {ep.originShort && ep.destShort && <small>{ep.originShort} → {ep.destShort}</small>}
                          </span>
                          <span className="route-row-count">
                            {item.active_bus_count} {item.active_bus_count === 1 ? "bus" : "buses"}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : error ? (
                <p className="list-empty">Routes could not be loaded. Tap Retry above.</p>
              ) : !loading ? (
                <p className="list-empty">No buses running right now.</p>
              ) : (
                <p className="list-empty">Loading routes…</p>
              )}
            </section>
          </div>
        )}

        {screen === "results" && (
          <div className="results-screen screen-enter">
            <div className="action-strip">
              <button className="strip-btn" onClick={() => { haptic(8); showSearch() }} type="button">Edit stops</button>
              <button
                aria-pressed={showMap && hasSearchMapData}
                className={`strip-btn strip-btn-map${showMap && hasSearchMapData ? " is-on" : ""}`}
                disabled={!hasSearchMapData}
                onClick={() => { haptic(10); setShowMap((value) => !value) }}
                title={hasSearchMapData ? "Toggle live map" : "No route or bus locations to plot"}
                type="button"
              >
                {showMap && hasSearchMapData ? "Hide map" : "View on map"}
              </button>
            </div>

            {showMap && hasSearchMapData && (
              <div className="map-reveal">
                <LiveBusMap stops={searchMapData.stops} buses={searchMapData.buses} />
              </div>
            )}

            <section className="flat-card list-card" aria-label="Matching buses">
              {searching && <p className="list-empty" role="status">Finding buses…</p>}
              {!searching && searchResults.length === 0 && (
                <p className="list-empty">
                  {error ? "Could not load matching buses. Tap Retry above." : "No routes match these stops."}
                </p>
              )}
              {searchResults.filter((item) => item.error).map(({ route: item, error: busError }) => (
                <p className="list-empty inline-error" key={item.route_id} role="alert">
                  {item.route_name}: {busError}
                </p>
              ))}
              {sortedSearchBuses.length > 0 && (
                <ul className="hairline-list">
                  {sortedSearchBuses.map(({ route: item, bus, eta, arrivalTime, destTime, journeyDuration, tripFare, etaLoading }) => {
                    const crowd = getCrowdDisplay(bus)
                    const isStale = Boolean(bus.is_stale || eta?.is_stale)
                    const age = formatRelativeAge(bus.last_updated_at || eta?.last_updated_at)
                    const ep = getRouteEndpoints(item, stops)
                    const awayLabel = eta?.eta_minutes != null
                      ? (eta.eta_minutes <= 0 ? (isStale ? "Est. now" : "At stop") : (isStale ? `Est. ${eta.eta_minutes}m · stale` : `${eta.eta_minutes} min away`))
                      : (isStale ? `Stale${age ? ` · ${age}` : ""}` : (etaLoading ? "Checking…" : "ETA N/A"))

                    return (
                      <li key={`${bus.route_id ?? item.route_id}-${bus.bus_id}`}>
                        <button
                          aria-label={`${bus.bus_registration} on ${item.route_name}, ${awayLabel}, ${crowd.label}${tripFare ? `, fare ₹${Math.round(Number(tripFare.fare))}` : ""}`}
                          className={`bus-row${isStale ? " is-stale" : ""}`}
                          onClick={() => selectBus(item, bus)}
                          type="button"
                        >
                          <div className="bus-row-top">
                            <span className="reg-badge">{bus.bus_registration}</span>
                            <span className={`bus-time-span${isStale ? " is-stale" : ""}`}>
                              {arrivalTime ? (
                                <>
                                  <b>{arrivalTime}</b>
                                  {destTime ? (
                                    <span className="time-connector" aria-hidden="true">
                                      {journeyDuration ? <small>{journeyDuration}</small> : null}
                                      <span className="time-rail" />
                                    </span>
                                  ) : null}
                                  {destTime ? <b>{destTime}</b> : null}
                                </>
                              ) : (
                                <small className="time-fallback">{etaLoading ? "…" : "No ETA"}</small>
                              )}
                            </span>
                          </div>
                          <div className="bus-row-route">
                            {ep.originShort && ep.destShort
                              ? `${item.route_name} · ${ep.originShort} → ${ep.destShort}`
                              : item.route_name}
                          </div>
                          <div className="bus-row-chips">
                            <span className={`info-chip ${isStale ? "chip-amber" : eta?.eta_minutes != null ? "chip-green" : "chip-muted"}`}>
                              {awayLabel}
                            </span>
                            <span className={`info-chip chip-crowd-${crowd.className}`}>
                              <i className="chip-dot" aria-hidden="true" /> {crowd.label}
                            </span>
                            {tripFare && (
                              <span className="info-chip chip-fare">₹{Math.round(Number(tripFare.fare))}</span>
                            )}
                          </div>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
              {!searching && searchResults.length > 0 && sortedSearchBuses.length === 0 && !searchResults.some((item) => item.error) && (
                <p className="list-empty">No active buses right now.</p>
              )}
              {searchAttribution && <p className="attribution-line">{searchAttribution}</p>}
            </section>
          </div>
        )}

        {screen === "route" && route && (
          <div className={`route-screen screen-enter${showMap ? " has-map" : ""}`}>
            <div className="route-main">
              <div className="flat-card route-meta-strip">
                <div className="route-meta-left">
                  <div className="route-meta-line">
                    {selectedBus ? (
                      <>
                        <span className="reg-badge">{selectedBus.bus_registration}</span>
                        <StatusChip isStale={selectedIsStale} age={selectedLastSeenAge} />
                      </>
                    ) : (
                      <StatusChip totalBuses={buses.length} staleCount={staleBusCount} />
                    )}
                  </div>
                  <div className="route-meta-sub">
                    <b>{selectedBus ? selectedJourney.label : "Waiting for an active bus"}</b>
                    {selectedTrafficNote && <span className="traffic-note">{selectedTrafficNote}</span>}
                  </div>
                  {selectedAttribution && <span className="attribution-inline">{selectedAttribution}</span>}
                </div>
                <div className="route-meta-right">
                  {segmentFare && (
                    <span className="fare-pill">₹{Number(segmentFare.fare).toFixed(0)}</span>
                  )}
                  <button
                    aria-pressed={showMap}
                    className={`strip-btn strip-btn-map${showMap ? " is-on" : ""}`}
                    onClick={() => { haptic(10); setShowMap((value) => !value) }}
                    type="button"
                  >
                    {showMap ? "Hide map" : "Map"}
                  </button>
                </div>
              </div>

              {buses.length > 1 && (
                <div className="bus-switcher" role="tablist" aria-label="Switch bus on this route">
                  {buses.map((bus) => (
                    <button
                      aria-selected={bus.bus_id === selectedBusId}
                      className={`switch-chip${bus.bus_id === selectedBusId ? " is-selected" : ""}${bus.is_stale ? " is-stale" : ""}`}
                      key={bus.bus_id}
                      onClick={() => { haptic(8); setSelectedBusId(bus.bus_id) }}
                      role="tab"
                      type="button"
                    >
                      {bus.bus_registration}{bus.is_stale ? " · Stale" : ""}
                    </button>
                  ))}
                </div>
              )}

              {route.route_stops?.length ? (
                <RouteProgress
                  stops={visibleRouteStops}
                  bus={selectedBus}
                  sourceStopId={origin}
                  destinationStopId={destination}
                  boardingStopId={boardingStopId}
                  currentStopSequence={currentStopSequence}
                  stopEtas={stopEtas}
                  lastSyncLabel={formatUpdated(lastSync)}
                  onSelectStop={changeBoardingStop}
                />
              ) : (
                <section className="flat-card"><p className="list-empty">No stops configured.</p></section>
              )}

              {selectedBus && (
                <section className="flat-card bus-bottom-card" aria-label="Crowd status and arrival alert">
                  <div className="crowd-compare">
                    <div className={`crowd-tile tile-${selectedCrowd.className}`}>
                      <span className="tile-label">Actual crowd</span>
                      <b>{selectedCrowd.label}</b>
                      <small>
                        {selectedCrowd.count != null ? `${selectedCrowd.count}/${selectedCrowd.capacity} onboard` : "No count"}
                      </small>
                      <div className="tile-bar"><span style={{ width: `${selectedCrowd.pct}%` }} /></div>
                    </div>
                    <div className="crowd-tile tile-unknown">
                      <span className="tile-label">Est. ahead</span>
                      <b>Pending</b>
                      <small>Forecast coming soon</small>
                      <div className="tile-bar"><span style={{ width: "0%" }} /></div>
                    </div>
                  </div>
                  <button
                    aria-pressed={isAlertActiveForSelected}
                    className={`alert-btn${isAlertActiveForSelected ? " is-active" : ""}`}
                    onClick={toggleArrivalAlert}
                    type="button"
                  >
                    {isAlertActiveForSelected
                      ? `Alert set for ${shortStopName(selectedStop?.stop_name)} · Tap to cancel`
                      : `Set arrival alert (${ALERT_THRESHOLD_MIN} min before ${shortStopName(selectedStop?.stop_name) || "stop"})`}
                  </button>
                  <p className="alert-note">Alerts fire while Swaym Yatri is open in your browser.</p>
                </section>
              )}

              {(adminDiscountPct > 0 || (!segmentFare && route.fare_rule)) && (
                <p className="fare-footnote">
                  {!segmentFare && route.fare_rule && `Base ₹${route.fare_rule.base_fare} + ₹${route.fare_rule.per_km_rate}/km`}
                  {adminDiscountPct > 0 && `${!segmentFare && route.fare_rule ? " · " : ""}${adminDiscountPct}% route discount`}
                </p>
              )}
            </div>

            {showMap && (
              <div className="route-map-pane map-reveal">
                <LiveBusMap stops={route.route_stops || []} buses={buses} />
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
