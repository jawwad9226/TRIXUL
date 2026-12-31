"use client"

export default function RouteProgress({
  stops,
  bus,
  sourceStopId,
  destinationStopId,
  boardingStopId,
  currentStopSequence,
  stopEtas = {},
  lastSyncLabel = "",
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
    <section className="timeline-card" aria-label="Stop timeline">
      <div className="timeline-head">
        <span>ETA</span>
        <span>Stop</span>
        <span className="timeline-sync">{lastSyncLabel ? `Updated ${lastSyncLabel}` : "Tap stop to board"}</span>
      </div>
      <ol className="timeline-list">
        {stops.map((stop, index) => {
          const busAtStop = stop.stop_id === currentStopId
          const isPassed = currentStopSequence != null && stop.sequence < currentStopSequence
          const stopEta = stopEtas[stop.stop_id]
          const etaStale = isBusStale || Boolean(stopEta?.is_stale)
          const timeText = !bus
            ? "—"
            : busAtStop
              ? (isBusStale ? "Last" : "Now")
              : isPassed
                ? "Done"
                : stopEta?.eta_minutes != null
                  ? (stopEta.arrival_time || `${stopEta.eta_minutes}m`)
                  : stopEta?.error
                    ? "—"
                    : "…"
          const isSource = stop.stop_id === firstStopId
          const isDestination = stop.stop_id === lastStopId
          const isBoardingStop = stop.stop_id === boardingStopId
          const distanceFromSource = Number(stop.distance_km) - sourceDistance
          const distLabel = `${Math.abs(distanceFromSource).toFixed(0)} km${distanceFromSource < 0 ? " before" : ""}`
          const endTag = isSource ? "START" : isDestination ? "END" : ""

          return (
            <li className="timeline-item" key={stop.stop_id}>
              <button
                aria-label={`${stop.stop_name}${busAtStop ? (isBusStale ? ", last reported position (stale GPS)" : ", bus here") : ""}${isBoardingStop ? ", selected boarding stop" : ", set as boarding stop"}`}
                aria-pressed={isBoardingStop}
                className={`timeline-row${isBoardingStop ? " is-boarding" : ""}${busAtStop ? (isBusStale ? " is-bus-stale" : " is-bus") : ""}${isPassed ? " is-passed" : ""}`}
                onClick={() => onSelectStop(stop.stop_id)}
                type="button"
              >
                <span className={`timeline-time${isPassed ? " is-muted" : etaStale ? " is-stale" : busAtStop ? " is-live" : ""}`}>
                  <b>{timeText}</b>
                  {stopEta?.eta_minutes != null && !isPassed && !busAtStop && (
                    <small>{etaStale ? "Est. stale" : `${stopEta.eta_minutes}m`}</small>
                  )}
                </span>

                <span className="timeline-rail" aria-hidden="true">
                  {index > 0 && <span className={`rail-seg rail-top${isPassed || busAtStop ? " rail-done" : ""}${isBusStale && busAtStop ? " rail-stale" : ""}`} />}
                  {index < stops.length - 1 && <span className={`rail-seg rail-bot${isPassed ? " rail-done" : ""}`} />}
                  <span className={`rail-dot${busAtStop ? (isBusStale ? " dot-bus-stale" : " dot-bus") : isPassed ? " dot-done" : ""}`}>
                    {busAtStop ? "🚌" : ""}
                  </span>
                </span>

                <span className="timeline-copy">
                  <b>{stop.stop_name}</b>
                  <small>
                    {distLabel}
                    {busAtStop ? (isBusStale ? " · Last reported" : " · Here now") : ""}
                  </small>
                </span>

                <span className="timeline-tags">
                  {isBoardingStop && <span className="tag tag-board">BOARD</span>}
                  {!isBoardingStop && busAtStop && isBusStale && <span className="tag tag-stale">STALE</span>}
                  {!isBoardingStop && !busAtStop && endTag && <span className="tag tag-end">{endTag}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
