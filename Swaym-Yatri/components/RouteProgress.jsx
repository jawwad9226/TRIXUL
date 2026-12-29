"use client"

export default function RouteProgress({
  stops,
  bus,
  sourceStopId,
  destinationStopId,
  boardingStopId,
  currentStopSequence,
  stopEtas = {},
  onSelectStop,
}) {
  const currentStopId = bus?.current_stop_id
  const isBusStale = Boolean(bus?.is_stale)
  const firstStopId = sourceStopId || stops[0]?.stop_id
  const lastStopId = destinationStopId || stops[stops.length - 1]?.stop_id
  const sourceDistance = Number(
    stops.find((stop) => stop.stop_id === sourceStopId)?.distance_km
      ?? stops[0]?.distance_km
      ?? 0,
  )

  return (
    <section className="route-progress" aria-label="Route stops and selected bus position">
      <div className="route-progress-heading">
        <b>{isBusStale ? "Stop Timeline (Stale GPS)" : "Live Stop Timeline"}</b>
        <small>Tap any stop to set boarding point · PostGIS ETAs</small>
      </div>
      <ol className="route-progress-list">
        {stops.map((stop, index) => {
          const busAtStop = stop.stop_id === currentStopId
          const isPassed = currentStopSequence != null && stop.sequence < currentStopSequence
          const stopEta = stopEtas[stop.stop_id]
          const etaStale = isBusStale || Boolean(stopEta?.is_stale)
          const arrivalLabel = !bus
            ? ""
            : busAtStop
              ? (isBusStale ? "Last reported here (stale GPS)" : "Bus here now")
              : isPassed
                ? "Passed"
                : stopEta?.eta_minutes != null
                  ? (etaStale
                    ? `Est. ${stopEta.arrival_time || "soon"} (stale GPS)`
                    : `ETA ${stopEta.arrival_time || "soon"}`)
                  : stopEta?.error
                    ? "ETA unavailable"
                    : "Calculating ETA..."
          const isSource = stop.stop_id === firstStopId
          const isDestination = stop.stop_id === lastStopId
          const isBoardingStop = stop.stop_id === boardingStopId
          const distanceFromSource = Number(stop.distance_km) - sourceDistance
          const distanceLabel = distanceFromSource < 0
            ? `${Math.abs(distanceFromSource).toFixed(1)} km before origin`
            : `${distanceFromSource.toFixed(1)} km from origin`
          const endpointLabel = isSource ? "START" : isDestination ? "END" : ""

          return (
            <li className="route-progress-item" key={stop.stop_id}>
              <button
                aria-label={`${stop.stop_name}, ${endpointLabel || `stop ${stop.sequence || index + 1}`}${busAtStop ? (isBusStale ? ", last reported position (stale GPS)" : ", bus here") : ""}${isBoardingStop ? ", selected boarding stop" : ", select as boarding stop"}`}
                aria-pressed={isBoardingStop}
                className={`route-progress-stop ${isBoardingStop ? "route-progress-stop-selected" : ""} ${busAtStop ? (isBusStale ? "route-progress-stop-bus-stale" : "route-progress-stop-bus") : ""} ${isPassed ? "route-progress-stop-passed" : ""}`}
                onClick={() => onSelectStop(stop.stop_id)}
                type="button"
              >
                <span className="route-progress-step">{String(stop.sequence).padStart(2, "0")}</span>
                <span className="route-progress-rail" aria-hidden="true">
                  {index > 0 && <span className={`route-progress-connector-before ${isPassed || busAtStop ? "connector-active" : ""}`} />}
                  {index < stops.length - 1 && <span className={`route-progress-connector-after ${isPassed ? "connector-active" : ""}`} />}
                  <span className={`route-progress-dot ${isSource ? "route-progress-dot-source" : ""} ${busAtStop ? (isBusStale ? "route-progress-dot-stale" : "route-progress-dot-current") : ""}`} />
                  {busAtStop && <span className="route-progress-bus">🚌</span>}
                </span>
                <span className="route-progress-copy">
                  <b>{stop.stop_name}</b>
                  <small>{distanceLabel}{busAtStop ? (isBusStale ? " · Last reported position" : " · Live position") : ""}</small>
                  {arrivalLabel && (
                    <small className={`route-progress-arrival ${isPassed ? "arrival-passed" : etaStale ? "arrival-stale" : ""}`}>
                      {arrivalLabel}
                    </small>
                  )}
                </span>
                <span className="route-progress-status">
                  {busAtStop && (
                    <span className={`stop-chip ${isBusStale ? "stop-chip-stale" : "stop-chip-live"}`}>
                      {isBusStale ? "STALE SIGNAL" : "LIVE HERE"}
                    </span>
                  )}
                  {isBoardingStop && <span className="stop-chip stop-chip-board">BOARDING</span>}
                  {!busAtStop && !isBoardingStop && endpointLabel && (
                    <span className={`stop-chip ${isDestination ? "stop-chip-end" : "stop-chip-start"}`}>
                      {endpointLabel}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
