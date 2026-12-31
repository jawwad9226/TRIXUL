"use client"

import Link from "next/link"
import dynamic from "next/dynamic"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { apiGet, apiPost } from "@/lib/api"
import { GuideStartButton, useGuideTargetPrepare } from "@/components/GuideProvider"
import RouteProgress from "@/components/RouteProgress"

const RECENT_SEARCHES_KEY = "swaym-yatri:recent-searches"
const LiveBusMap = dynamic(() => import("@/components/LiveBusMap"), {
  ssr: false,
  loading: () => <p className="live-map-loading">Loading live map…</p>,
})
const SEARCH_REFRESH_INTERVAL_MS = 10_000

const CROWD_TIER_LABELS = new Set(["LOW", "MODERATE", "FULL", "OVERLOAD"])

function getCrowdTier(bus) {
  const status = typeof bus?.crowd_status === "string" ? bus.crowd_status.trim().toUpperCase() : ""
  if (CROWD_TIER_LABELS.has(status)) {
    return { label: status, className: status.toLowerCase() }
  }
  if (bus?.passenger_count == null) {
    return { label: "UNKNOWN", className: "unknown" }
  }
  const passengerCount = Number(bus.passenger_count)
  if (!Number.isFinite(passengerCount) || passengerCount < 0) {
    return { label: "UNKNOWN", className: "unknown" }
  }
  if (passengerCount <= 35) return { label: "LOW", className: "low" }
  if (passengerCount <= 45) return { label: "MODERATE", className: "moderate" }
  if (passengerCount <= 56) return { label: "FULL", className: "full" }
  return { label: "OVERLOAD", className: "overload" }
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
  if (!value) return "Not checked yet"
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value))
}

function LiveBadge({ staleCount, totalBuses }) {
  if (totalBuses === 0) {
    return (
      <span className="data-pill data-pill-muted">
        <i /> NO ACTIVE BUSES
      </span>
    )
  }
  if (staleCount === totalBuses) {
    return (
      <span className="data-pill data-pill-stale">
        <i /> STALE SIGNAL
      </span>
    )
  }
  if (staleCount > 0) {
    return (
      <span className="data-pill data-pill-mixed">
        <i /> {totalBuses - staleCount} LIVE · {staleCount} STALE
      </span>
    )
  }
  return (
    <span className="data-pill data-pill-live">
      <i /> LIVE TELEMETRY
    </span>
  )
}

function getJourneyProgress(bus, routeStops, boardingStopId, destinationStopId) {
  const boardingStop = routeStops.find((stop) => stop.stop_id === boardingStopId) || routeStops[0]
  const destinationStop = routeStops.find((stop) => stop.stop_id === destinationStopId)
    || routeStops[routeStops.length - 1]
  const currentIndex = routeStops.findIndex((stop) => stop.stop_id === bus?.current_stop_id)
  const boardingIndex = routeStops.findIndex((stop) => stop.stop_id === boardingStop?.stop_id)
  const destinationIndex = routeStops.findIndex((stop) => stop.stop_id === destinationStop?.stop_id)

  if (currentIndex < 0 || boardingIndex < 0 || destinationIndex < boardingIndex) {
    return { state: "unknown", label: "Route position pending", targetStopId: null }
  }
  if (currentIndex > destinationIndex) {
    return { state: "passed", label: `Passed ${destinationStop.stop_name}`, targetStopId: null }
  }
  if (currentIndex === destinationIndex) {
    return { state: "arrived", label: `Reached ${destinationStop.stop_name}`, targetStopId: null }
  }
  if (currentIndex < boardingIndex) {
    return { state: "approaching", label: `On the way to ${boardingStop.stop_name}`, targetStopId: boardingStop.stop_id }
  }
  if (currentIndex === boardingIndex) {
    return {
      state: "at_source",
      label: `At ${boardingStop.stop_name}`,
      targetStopId: destinationIndex > boardingIndex ? destinationStop.stop_id : null,
    }
  }
  return { state: "departed", label: `Departed ${boardingStop.stop_name}`, targetStopId: destinationStop.stop_id }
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

function formatEtaDuration(minutes) {
  if (minutes <= 0) return "arriving now"
  const totalMinutes = Math.ceil(minutes)
  const hours = Math.floor(totalMinutes / 60)
  const remainingMinutes = totalMinutes % 60
  return [
    hours ? `${hours} hr${hours === 1 ? "" : "s"}` : "",
    remainingMinutes ? `${remainingMinutes} min` : "",
  ].filter(Boolean).join(" ")
}

export default function TransitDashboard() {
  const [stops, setStops] = useState([])
  const [routes, setRoutes] = useState([])
  const [route, setRoute] = useState(null)
  const [buses, setBuses] = useState([])
  const [selectedBusId, setSelectedBusId] = useState("")
  const [origin, setOrigin] = useState("")
  const [destination, setDestination] = useState("")
  const [boardingStopId, setBoardingStopId] = useState("")
  const [etaByBus, setEtaByBus] = useState({})
  const [authenticated, setAuthenticated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState("")
  const [lastSync, setLastSync] = useState(null)
  const [screen, setScreen] = useState("search")
  const [searchResults, setSearchResults] = useState([])
  const [recentSearches, setRecentSearches] = useState([])
  const searchRequestRef = useRef(0)
  const searchControllerRef = useRef(null)
  const routeControllerRef = useRef(null)
  const searchResultsRef = useRef(searchResults)
  searchResultsRef.current = searchResults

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
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }

    async function initialize() {
      try {
        const [stopResult, routeResult, sessionResult] = await Promise.all([
          apiGet("/api/v1/public/stops/"),
          apiGet("/api/v1/public/routes/"),
          apiGet("/api/v1/public/auth/session/").catch(() => ({ authenticated: false })),
        ])
        if (!active) return
        setAuthenticated(Boolean(sessionResult?.authenticated))
        setStops(stopResult.stops || [])
        setRoutes(routeResult.routes || [])
      } catch (requestError) {
        if (active) setError(requestError.message)
      } finally {
        if (active) setLoading(false)
      }
    }
    initialize()
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
  }, [])

  useEffect(() => () => {
    searchRequestRef.current += 1
    searchControllerRef.current?.abort()
    routeControllerRef.current?.abort()
  }, [])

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
              if (!origin) return { bus, eta: bus, etaError: "", etaLoading: false }
              try {
                const etaPayload = await apiGet(
                  `/api/v1/public/buses/${encodeURIComponent(bus.bus_id)}/eta/`,
                  undefined,
                  controller.signal,
                )
                const stopEta = pickUpcomingStopEta(etaPayload, origin)
                return { bus, eta: stopEta || { ...etaPayload, eta_minutes: null, estimated_arrival_iso: null }, etaError: "", etaLoading: false }
              } catch (requestError) {
                if (controller.signal.aborted) throw requestError
                return { bus, eta: null, etaError: requestError.message, etaLoading: false }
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
  const selectedHasCoords = Number.isFinite(Number(selectedBus?.latitude))
    && Number.isFinite(Number(selectedBus?.longitude))
    && selectedBus?.latitude != null
    && selectedBus?.longitude != null
  const selectedCrowdTier = getCrowdTier(selectedBus)
  const selectedJourney = getJourneyProgress(
    selectedBus,
    route?.route_stops || [],
    boardingStopId,
    destination,
  )
  const arrivalTime = formatArrivalTime(selectedEta)
  const etaTargetStop = route?.route_stops?.find((stop) => stop.stop_id === selectedEta?.target_stop_id)
  const arrivalDetail = selectedEta?.eta_minutes != null && etaTargetStop
    ? `${selectedIsStale ? "Est. (stale GPS) · " : ""}About ${formatEtaDuration(selectedEta.eta_minutes)} to ${etaTargetStop.stop_name}`
    : ""
  const arrivalValue = arrivalTime
    ? (selectedIsStale ? `Est. ${arrivalTime}` : arrivalTime)
    : (selectedJourney.state === "arrived"
      ? "Arrived at destination"
      : selectedJourney.state === "passed"
        ? "Destination passed"
        : selectedJourney.state === "at_source"
          ? (selectedIsStale ? "Last seen at boarding stop" : "At your boarding stop")
          : selectedEta?.error
            ? "ETA unavailable"
            : "Awaiting live ETA")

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

  const segmentDistanceKm = useMemo(() => {
    if (!selectedStop || !targetEndStop) return null
    return Math.max(0, Number(targetEndStop.distance_km) - Number(selectedStop.distance_km))
  }, [selectedStop, targetEndStop])

  const activeRoutesPreview = useMemo(
    () => routes.filter((item) => item.active_bus_count > 0),
    [routes],
  )
  const sortedSearchBuses = useMemo(
    () => searchResults
      .flatMap(({ route: item, buses: routeBuses }) => (
        routeBuses.map(({ bus, eta, etaLoading }) => ({
          route: item,
          bus,
          eta,
          etaLoading,
          arrivalTime: formatArrivalTime(eta),
        }))
      ))
      .sort((left, right) => getArrivalTimestamp(left.eta) - getArrivalTimestamp(right.eta)),
    [searchResults],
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
  const totalActiveNetworkBuses = useMemo(
    () => routes.reduce((sum, item) => sum + (item.active_bus_count || 0), 0),
    [routes],
  )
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
    persistRecentSearches(recentSearches.filter((item) => item.searchId !== searchId))
  }

  function updateSearchRoute(routeId, requestId, updates) {
    if (searchRequestRef.current !== requestId) return
    setSearchResults((current) => current.map((item) => (
      item.route.route_id === routeId ? { ...item, ...updates } : item
    )))
  }

  async function loadSearchBusEta(routeId, busId, originId, requestId, signal) {
    let update
    try {
      const etaPayload = await apiGet(
        `/api/v1/public/buses/${encodeURIComponent(busId)}/eta/`,
        undefined,
        signal,
      )
      const stopEta = pickUpcomingStopEta(etaPayload, originId)
      update = {
        eta: stopEta || { ...etaPayload, eta_minutes: null, estimated_arrival_iso: null },
        etaError: "",
        etaLoading: false,
      }
    } catch (requestError) {
      if (signal.aborted) return
      update = { eta: null, etaError: requestError.message, etaLoading: false }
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
      setError("Choose both a starting stop and destination, or clear both.")
      return
    }
    searchControllerRef.current?.abort()
    const controller = new AbortController()
    searchControllerRef.current = controller
    const requestId = ++searchRequestRef.current
    setOrigin(originId)
    setDestination(destinationId)
    setSearching(true)
    setError("")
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
          const buses = (live.buses || []).map((bus) => ({
            bus,
            eta: originId ? null : bus,
            etaError: "",
            etaLoading: Boolean(originId),
          }))
          if (buses.length) foundBuses = true
          updateSearchRoute(item.route_id, requestId, {
            buses,
            loading: false,
          })
          if (originId) {
            buses.forEach(({ bus }) => {
              void loadSearchBusEta(item.route_id, bus.bus_id, originId, requestId, controller.signal)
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
    searchControllerRef.current?.abort()
    const controller = new AbortController()
    searchControllerRef.current = controller
    const requestId = ++searchRequestRef.current
    setOrigin("")
    setDestination("")
    setSearching(true)
    setError("")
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
        buses: (live.buses || []).map((bus) => ({ bus, eta: bus })),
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
    setScreen("search")
  }, [])

  useGuideTargetPrepare("/dashboard", showSearch)

  async function selectBus(routeItem, bus) {
    searchRequestRef.current += 1
    searchControllerRef.current?.abort()
    setSelectedBusId(bus.bus_id)
    setError("")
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
    setBoardingStopId(stopId)
    if (!route?.route_id) return
    try {
      await refreshLiveBuses(route.route_id, stopId, destination, route.route_stops)
    } catch (requestError) {
      if (requestError?.name !== "AbortError") setError(requestError.message)
    }
  }

  async function handleLogout() {
    try {
      const { csrf_token: csrfToken } = await apiGet("/api/v1/public/auth/csrf/")
      await apiPost("/api/v1/public/auth/logout/", {}, csrfToken)
      setAuthenticated(false)
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  function swapStops() {
    setOrigin(destination)
    setDestination(origin)
  }

  const occupancyPct = selectedBus
    ? Math.min(100, Math.round(((selectedBus.passenger_count ?? 0) / (selectedBus.capacity_total || 56)) * 100))
    : 0

  return (
    <main className="dashboard-page">
      <header className="topbar dashboard-topbar">
        <div className="dashboard-brand-group">
          <Link aria-label="Back to home" className="back-button" href="/" title="Back to home">
            <span aria-hidden="true">←</span>
          </Link>
          <Link className="brand" href="/">
            <span className="brand-mark">s</span><span>Swaym Yatri</span>
          </Link>
        </div>
        <nav className="dashboard-nav" aria-label="Main navigation">
          <a className="nav-active" href="#bus-tracker" onClick={showSearch}>Live Tracker</a>
          {screen === "route" && route && <a href="#journey-summary">Fare & Fleet</a>}
        </nav>
        <div className="dashboard-header-actions">
          <GuideStartButton />
          {authenticated ? (
            <button className="quiet-link quiet-button" onClick={handleLogout} type="button">
              Sign out
            </button>
          ) : (
            <Link className="quiet-link" href="/login">Sign in</Link>
          )}
        </div>
      </header>

      <section className="dashboard-intro">
        <div>
          <span className="eyebrow"><span className="eyebrow-dot" /> LIVE PUBLIC TRANSIT</span>
          <h1>Where are you<br className="mobile-break" /> headed today?</h1>
        </div>
        <div className="intro-stats">
          <span className="intro-stat-icon">↗</span>
          <span>
            <b>{totalActiveNetworkBuses} active {totalActiveNetworkBuses === 1 ? "bus" : "buses"}</b>
            <small>10 sec live sync · {routes.length} routes</small>
          </span>
        </div>
      </section>

      <section className="tracker-card" id="bus-tracker">
        <div className="section-heading">
          <div className="section-title-wrap">
            <span className="section-icon">↗</span>
            <div>
              <h2>Find buses on your route</h2>
            </div>
          </div>
          {screen === "route" && route && <LiveBadge staleCount={staleBusCount} totalBuses={buses.length} />}
        </div>

        {screen === "search" && (
          <>
            <form className="route-search" id="guide-route-search" onSubmit={searchRoutes}>
              <label className="select-field">
                <span className="field-caption">FROM</span>
                <span className="field-control">
                  <i className="field-dot field-dot-origin" />
                  <select value={origin} onChange={(event) => setOrigin(event.target.value)} aria-label="Origin stop">
                    <option value="">Any starting stop</option>
                    {stops.map((stop) => <option value={stop.stop_id} key={stop.stop_id}>{stop.stop_name}</option>)}
                  </select>
                </span>
              </label>
              <button aria-label="Swap origin and destination" className="search-connector" onClick={swapStops} title="Swap stops" type="button">⇄</button>
              <label className="select-field">
                <span className="field-caption">TO</span>
                <span className="field-control">
                  <i className="field-dot field-dot-destination" />
                  <select value={destination} onChange={(event) => setDestination(event.target.value)} aria-label="Destination stop">
                    <option value="">Any destination</option>
                    {stops.filter((stop) => stop.stop_id !== origin).map((stop) => (
                      <option value={stop.stop_id} key={stop.stop_id}>{stop.stop_name}</option>
                    ))}
                  </select>
                </span>
              </label>
              <button
                className="button button-primary search-button"
                type="submit"
                disabled={searching || loading || Boolean(origin) !== Boolean(destination)}
              >
                {searching ? "Finding…" : "Find buses"} <span aria-hidden="true">→</span>
              </button>
            </form>

            {recentSearches.length > 0 && (
              <div className="search-preview-block">
                <div className="search-preview-head">
                  <b>Recent searches</b>
                  <small>{recentSearches.length} saved</small>
                </div>
                <div className="recent-list">
                  {recentSearches.map((item) => {
                    const fromName = stops.find((s) => s.stop_id === item.originStopId)?.stop_name || "Any starting stop"
                    const toName = stops.find((s) => s.stop_id === item.destinationStopId)?.stop_name || "Any destination"
                    return (
                      <div className="recent-row" key={item.searchId}>
                        <button
                          className="recent-open"
                          onClick={() => executeSearch(item.originStopId, item.destinationStopId)}
                          type="button"
                        >
                          <span>{fromName} → {toName}</span>
                          <small>Run search</small>
                        </button>
                        <button
                          aria-label={`Remove ${fromName} to ${toName}`}
                          className="recent-delete"
                          onClick={() => deleteRecentSearch(item.searchId)}
                          type="button"
                        >
                          ×
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="search-preview-block">
              <div className="search-preview-head">
                <b>Active buses right now</b>
                <small>{loading ? "Checking active shifts…" : `${activeRoutesPreview.length} routes running`}</small>
              </div>
              {activeRoutesPreview.length > 0 ? (
                <div className="active-preview-grid">
                  {activeRoutesPreview.map((item) => (
                    <button
                      className="active-preview-card"
                      key={item.route_id}
                      onClick={() => openActiveRoute(item)}
                      type="button"
                    >
                      <span className="route-badge">{item.route_id.replace("route-", "")}</span>
                      <span className="active-preview-copy">
                        <b>{item.route_name}</b>
                        <small>{item.active_bus_count} active {item.active_bus_count === 1 ? "bus" : "buses"} · {item.stop_count} stops</small>
                      </span>
                      <span className="search-bus-action">Track →</span>
                    </button>
                  ))}
                </div>
              ) : !loading ? (
                <p className="search-results-message">No buses are currently active across the network. Search above to browse route schedules.</p>
              ) : null}
            </div>
          </>
        )}

        {screen === "results" && (
          <section className="search-results" aria-labelledby="search-results-title">
            <div className="search-results-heading">
              <div>
                <span className="eyebrow">YOUR TRIP</span>
                <h2 id="search-results-title">Buses for your trip</h2>
                <p>
                  {stops.find((stop) => stop.stop_id === origin)?.stop_name || "Any starting stop"}{" "}
                  <span aria-hidden="true">→</span>{" "}
                  {stops.find((stop) => stop.stop_id === destination)?.stop_name || "Any destination"}
                </p>
              </div>
              <button className="results-back-button" onClick={showSearch} type="button">Edit stops</button>
            </div>
            {searching ? <p className="search-results-message" role="status">Finding routes and active buses…</p> : null}
            {!searching && searchResults.length === 0 && !error ? (
              <p className="search-results-message">No routes match these stops. Try changing or swapping them.</p>
            ) : null}
            <div className="search-results-list">
              {searchResults.filter((item) => item.error).map(({ route: item, error: busError }) => (
                <p className="search-results-message" key={item.route_id} role="alert">
                  Could not load buses for {item.route_name}: {busError}
                </p>
              ))}
              {sortedSearchBuses.map(({ route: item, bus, eta, arrivalTime, etaLoading }) => {
                const crowdTier = getCrowdTier(bus)
                const isStale = Boolean(bus.is_stale || eta?.is_stale)
                const age = formatRelativeAge(bus.last_updated_at || eta?.last_updated_at)
                const trafficNote = formatTrafficNote(eta)
                return (
                  <button
                    aria-label={`Track bus ${bus.bus_registration} on ${item.route_name}, ${arrivalTime ? `${isStale ? "estimated arrival (stale GPS)" : "arriving at"} ${arrivalTime}` : etaLoading ? "checking arrival time" : "arrival time unavailable"}, ${isStale ? `stale GPS${age ? ` ${age}` : ""}, ` : ""}crowd status ${crowdTier.label}, ${bus.passenger_count ?? 0} of ${bus.capacity_total ?? 56} seats occupied`}
                    className={`search-bus-option${isStale ? " search-bus-option-stale" : ""}`}
                    key={`${bus.route_id ?? item.route_id}-${bus.bus_id}`}
                    onClick={() => selectBus(item, bus)}
                    type="button"
                  >
                    <span className="search-bus-icon" aria-hidden="true">🚌</span>
                    <span className="search-bus-copy">
                      <b>{bus.bus_registration}</b>
                      <small>{item.route_name} · {bus.current_stop_name} · {bus.passenger_count ?? 0}/{bus.capacity_total ?? 56} seats</small>
                      <span className="badge-row">
                        <span className={`crowd-tier crowd-tier-${crowdTier.className}`}>{crowdTier.label}</span>
                        {isStale && <span className="stale-pill">Stale GPS{age ? ` · ${age}` : ""}</span>}
                      </span>
                      {trafficNote && <small className="eta-meta">{trafficNote}</small>}
                    </span>
                    <span className="search-bus-arrival">
                      {arrivalTime
                        ? <><b>{isStale ? `Est. ${arrivalTime}` : arrivalTime}</b><small>{isStale ? "Est. (stale GPS)" : "Arrival"}</small></>
                        : <small>{etaLoading ? "Checking ETA…" : "ETA unavailable"}</small>}
                    </span>
                  </button>
                )
              })}
              {searchAttribution && <small className="eta-attribution">{searchAttribution}</small>}
              {!searching && searchResults.length > 0 && sortedSearchBuses.length === 0 && !searchResults.some((item) => item.error) ? (
                <p className="search-results-message">No active buses are available for this trip right now.</p>
              ) : null}
              {searchResults.length > 0 && (
                <LiveBusMap stops={searchMapData.stops} buses={searchMapData.buses} />
              )}
            </div>
          </section>
        )}

        {error && (
          <div className="error-banner" role="alert">
            <span>!</span>
            <div>
              <b>Couldn’t load live transit information</b>
              <small>{error} Ensure the TRIXUL backend server is running and reachable.</small>
            </div>
          </div>
        )}

        {screen === "route" && route && (
          <>
            <div className="route-screen-heading">
              <button className="results-back-button" onClick={() => setScreen("results")} type="button">← Back to buses</button>
              <div>
                <b>{route.route_name}</b>
                <span>{route.route_stops?.[0]?.stop_name} → {route.route_stops?.[route.route_stops.length - 1]?.stop_name}</span>
                <small>{selectedBus?.bus_registration}</small>
              </div>
            </div>
            <div className="tracking-grid">
              <div className="route-overview">
                <div className="route-overview-heading">
                  <div>
                    <b>{route.route_name}</b>
                    <small>
                      {buses.length} active {buses.length === 1 ? "bus" : "buses"} on this route · {route.route_stops?.length || 0} stops
                    </small>
                  </div>
                  {segmentFare && (
                    <span className="route-fare-chip">
                      ₹{Number(segmentFare.fare).toFixed(2)} standard fare
                    </span>
                  )}
                </div>

                {route.route_stops?.length ? (
                  <RouteProgress
                    stops={visibleRouteStops}
                    bus={selectedBus}
                    sourceStopId={origin}
                    destinationStopId={destination}
                    boardingStopId={boardingStopId}
                    currentStopSequence={currentStopSequence}
                    stopEtas={stopEtas}
                    onSelectStop={changeBoardingStop}
                  />
                ) : (
                  <div className="route-overview-empty">
                    <span>↗</span>
                    <b>No stops configured on this route</b>
                  </div>
                )}

                {buses.length === 0 && (
                  <div className="empty-live">
                    <span aria-hidden="true">◷</span>
                    <span>
                      <b>No active bus dispatched on this route</b>
                      <small>Route stops and live fares remain available while waiting for an active shift.</small>
                    </span>
                    <i>No active shift</i>
                  </div>
                )}

                {selectedBus && (
                  <section className="bus-status-card" aria-label="Selected bus status">
                    <div className="bus-status-heading">
                      <span className="bus-status-icon" aria-hidden="true">🚌</span>
                      <div className="bus-status-identity">
                        <small>Active Vehicle · {selectedBus.bus_id}</small>
                        <b>{selectedBus.bus_registration}</b>
                      </div>
                      <span className={`bus-status-badge ${selectedIsStale ? "bus-status-stale" : ""}`}>
                        {selectedIsStale ? `Stale GPS${selectedLastSeenAge ? ` · ${selectedLastSeenAge}` : ""}` : "Live GPS"}
                      </span>
                    </div>

                    <div className={`bus-status-arrival${selectedIsStale ? " bus-status-arrival-stale" : ""}`}>
                      <small>{selectedJourney.label}</small>
                      <b>{arrivalValue}</b>
                      {arrivalDetail && <span className="bus-status-arrival-detail">{arrivalDetail}</span>}
                      {selectedTrafficNote && <span className="eta-meta">{selectedTrafficNote}</span>}
                      {selectedAttribution && <span className="eta-attribution">{selectedAttribution}</span>}
                    </div>

                    <div className="bus-status-location">
                      <span aria-hidden="true">●</span>
                      <div>
                        <small>Current nearest stop</small>
                        <b>{selectedBus.current_stop_name}</b>
                      </div>
                    </div>

                    <div className="crowd-box">
                      <div className="crowd-box-head">
                        <span className={`crowd-tier crowd-tier-${selectedCrowdTier.className}`}>
                          {selectedCrowdTier.label}
                        </span>
                        <span className="crowd-count">
                          <b>{selectedBus.passenger_count ?? 0}</b> / {selectedBus.capacity_total ?? 56} seats
                        </span>
                      </div>
                      <div className="crowd-meter" aria-label={`Bus occupancy ${occupancyPct}%`}>
                        <div className={`crowd-meter-fill crowd-meter-${selectedCrowdTier.className}`} style={{ width: `${occupancyPct}%` }} />
                      </div>
                    </div>

                    <div className="bus-status-footer">
                      <span>Speed <b>{Number.isFinite(Number(selectedBus.speed_kmh)) && selectedBus.speed_kmh != null ? `${selectedBus.speed_kmh} km/h` : "—"}</b></span>
                      <span>GPS {selectedHasCoords ? `${Number(selectedBus.latitude).toFixed(3)}, ${Number(selectedBus.longitude).toFixed(3)}` : "unavailable"}</span>
                      {lastSync && <span>Synced {formatUpdated(lastSync)}</span>}
                    </div>
                  </section>
                )}

                {buses.length > 0 && (
                  <div className="active-bus-list">
                    <div className="active-bus-heading">
                      <b>{buses.length > 1 ? "All active buses on this route" : "Active bus on this route"}</b>
                      <small>Tap a vehicle to inspect telemetry</small>
                    </div>
                    {buses.map((bus) => {
                      const crowdTier = getCrowdTier(bus)
                      const isStale = Boolean(bus.is_stale)
                      const age = formatRelativeAge(bus.last_updated_at)
                      return (
                        <button
                          aria-pressed={bus.bus_id === selectedBusId}
                          className={`active-bus-card ${bus.bus_id === selectedBusId ? "active-bus-card-selected" : ""}${isStale ? " active-bus-card-stale" : ""}`}
                          key={bus.bus_id}
                          onClick={() => setSelectedBusId(bus.bus_id)}
                          type="button"
                        >
                          <span className="active-bus-icon" aria-hidden="true">🚌</span>
                          <span className="active-bus-copy">
                            <b>{bus.bus_registration}</b>
                            <small>At {bus.current_stop_name} · {bus.passenger_count ?? 0}/{bus.capacity_total ?? 56} passengers</small>
                            <span className="badge-row">
                              <span className={`crowd-tier crowd-tier-${crowdTier.className}`}>{crowdTier.label}</span>
                              {isStale && <span className="stale-pill">Stale GPS{age ? ` · ${age}` : ""}</span>}
                            </span>
                          </span>
                          <span className="bus-select-indicator">{bus.bus_id === selectedBusId ? "Tracking" : "Inspect"}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              <LiveBusMap stops={route.route_stops || []} buses={buses} />
            </div>
          </>
        )}
      </section>

      {screen === "route" && route && (
        <section className="summary-section" id="journey-summary">
          <div className="summary-heading">
            <div>
              <span className="eyebrow">REAL-TIME TRIP DETAILS</span>
              <h2>Standard trip fare & network telemetry</h2>
            </div>
            {adminDiscountPct > 0 && (
              <span className="discount-badge">{adminDiscountPct}% ROUTE DISCOUNT ACTIVE</span>
            )}
          </div>
          <div className="summary-grid">
            <article className="summary-card">
              <span className="summary-icon">₹</span>
              <div>
                <small>STANDARD TRIP FARE</small>
                <b>
                  {segmentFare
                    ? `₹${Number(segmentFare.fare).toFixed(2)}`
                    : route.fare_rule
                      ? `From ₹${route.fare_rule.base_fare}`
                      : "Unavailable"}
                </b>
                <p>
                  {segmentFare && selectedStop && targetEndStop
                    ? `${selectedStop.stop_name} → ${targetEndStop.stop_name}`
                    : route.fare_rule
                      ? `Base ₹${route.fare_rule.base_fare} + ₹${route.fare_rule.per_km_rate}/km`
                      : "No fare rule configured"}
                </p>
              </div>
            </article>

            <article className="summary-card">
              <span className="summary-icon summary-icon-teal">⌖</span>
              <div>
                <small>ROUTE & DISTANCE</small>
                <b>{segmentDistanceKm != null ? `${segmentDistanceKm.toFixed(1)} km trip` : `${route.route_stops?.length || 0} stops`}</b>
                <p>
                  {route.fare_rule
                    ? `₹${route.fare_rule.per_km_rate}/km rate${adminDiscountPct > 0 ? ` · ${adminDiscountPct}% route discount applied` : ""}`
                    : "PostGIS stop coordinates synced"}
                </p>
              </div>
            </article>

            <article className="summary-card">
              <span className="summary-icon summary-icon-amber">↗</span>
              <div>
                <small>ACTIVE FLEET STATUS</small>
                <b>{totalActiveNetworkBuses} buses running</b>
                <p>
                  {lastSync ? `Updated at ${formatUpdated(lastSync)} · 10s cadence` : "Waiting for initial sync"}
                </p>
              </div>
            </article>
          </div>
        </section>
      )}

      <footer className="dashboard-footer">
        <Link className="brand brand-small" href="/">
          <span className="brand-mark">s</span><span>Swaym Yatri</span>
        </Link>
        <span>Connected to TRIXUL PostGIS & ETM Telemetry</span>
      </footer>

      <nav className="mobile-bottom-nav" aria-label="Quick navigation">
        <a href="#bus-tracker" onClick={showSearch}><span aria-hidden="true">↗</span><small>Tracker</small></a>
        {screen === "route" && route ? (
          <a href="#journey-summary"><span aria-hidden="true">₹</span><small>Fares</small></a>
        ) : (
          <button
            aria-label="Fares available after selecting a bus"
            className="mobile-nav-disabled"
            disabled
            title="Select a bus to view fares"
            type="button"
          >
            <span aria-hidden="true">₹</span><small>Fares</small>
          </button>
        )}
        <Link href="/login"><span aria-hidden="true">✦</span><small>{authenticated ? "Account" : "Sign in"}</small></Link>
      </nav>
    </main>
  )
}
