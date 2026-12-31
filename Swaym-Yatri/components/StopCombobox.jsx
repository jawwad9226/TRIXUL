"use client"

import { useEffect, useId, useMemo, useRef, useState } from "react"

function normalize(value) {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()
}

function shortStopCode(stop) {
  const raw = String(stop?.code || stop?.stop_id || "").replace(/^STP-/i, "").toUpperCase()
  if (raw) return raw.slice(0, 6)
  return String(stop?.stop_name || "").slice(0, 3).toUpperCase()
}

function matchesStop(stop, query) {
  if (!query) return true
  const hay = `${normalize(stop?.stop_name)} ${normalize(stop?.stop_id)} ${normalize(stop?.code)}`
  const tokens = normalize(query).split(" ").filter(Boolean)
  return tokens.every((token) => hay.includes(token))
}

export default function StopCombobox({
  label,
  placeholder,
  stops = [],
  value,
  excludeStopId = "",
  onChange,
  accent = "origin",
}) {
  const inputId = useId()
  const listId = useId()
  const rootRef = useRef(null)
  const selectedStop = useMemo(
    () => stops.find((stop) => stop.stop_id === value) || null,
    [stops, value],
  )
  const [query, setQuery] = useState(selectedStop?.stop_name || "")
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    setQuery(selectedStop?.stop_name || "")
  }, [selectedStop])

  useEffect(() => {
    if (!open) return undefined
    const handlePointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false)
        setQuery(selectedStop?.stop_name || "")
      }
    }
    document.addEventListener("pointerdown", handlePointerDown)
    return () => document.removeEventListener("pointerdown", handlePointerDown)
  }, [open, selectedStop])

  const filtered = useMemo(() => {
    const pool = excludeStopId ? stops.filter((stop) => stop.stop_id !== excludeStopId) : stops
    const trimmed = open && query !== selectedStop?.stop_name ? query : ""
    const list = trimmed ? pool.filter((stop) => matchesStop(stop, trimmed)) : pool
    return list.slice(0, 8)
  }, [stops, excludeStopId, query, open, selectedStop])

  const selectStop = (stop) => {
    onChange(stop.stop_id)
    setQuery(stop.stop_name)
    setOpen(false)
  }

  const clearSelection = () => {
    onChange("")
    setQuery("")
    setActiveIndex(0)
    setOpen(true)
  }

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => (filtered.length ? (index + 1) % filtered.length : 0))
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => (filtered.length ? (index - 1 + filtered.length) % filtered.length : 0))
    } else if (event.key === "Enter" && open && filtered[activeIndex]) {
      event.preventDefault()
      selectStop(filtered[activeIndex])
    } else if (event.key === "Escape" && open) {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
      setQuery(selectedStop?.stop_name || "")
    }
  }

  return (
    <div className="stop-combo" ref={rootRef}>
      <span className={`stop-code-pill stop-code-${accent}`} aria-hidden="true">
        {selectedStop ? shortStopCode(selectedStop) : (accent === "origin" ? "FROM" : "TO")}
      </span>
      <div className="stop-combo-input-wrap">
        <label className="sr-only" htmlFor={inputId}>{label}</label>
        <input
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={open}
          autoComplete="off"
          className="stop-combo-input"
          id={inputId}
          onChange={(event) => {
            const next = event.target.value
            setQuery(next)
            setActiveIndex(0)
            setOpen(true)
            if (!next.trim()) onChange("")
          }}
          onFocus={(event) => {
            setOpen(true)
            setActiveIndex(0)
            event.target.select()
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          role="combobox"
          spellCheck="false"
          type="text"
          value={query}
        />
      </div>
      {(query || value) && (
        <button
          aria-label={`Clear ${label.toLowerCase()}`}
          className="stop-combo-clear"
          onClick={clearSelection}
          type="button"
        >
          ×
        </button>
      )}
      {open && (
        <ul className="stop-combo-list" id={listId} role="listbox">
          {filtered.length > 0 ? filtered.map((stop, index) => (
            <li key={stop.stop_id} role="option" aria-selected={stop.stop_id === value}>
              <button
                className={`stop-combo-option${index === activeIndex ? " is-active" : ""}`}
                onMouseDown={(event) => {
                  event.preventDefault()
                  selectStop(stop)
                }}
                type="button"
              >
                <span className="stop-option-code">{shortStopCode(stop)}</span>
                <span className="stop-option-name">{stop.stop_name}</span>
              </button>
            </li>
          )) : (
            <li className="stop-combo-empty">No stop matches “{query}”</li>
          )}
        </ul>
      )}
    </div>
  )
}
