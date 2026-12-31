"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react"
import { usePathname, useRouter } from "next/navigation"

const guideSteps = [
  {
    route: "/",
    target: "#guide-home-action",
    title: "Start with bus tracking",
    description: "Open the live tracker to search routes, stops, arrival times, and fares.",
  },
  {
    route: "/dashboard",
    target: "#guide-route-search",
    title: "Search for a trip",
    description: "Choose an origin and destination, then find available buses and live arrival details.",
  },
  {
    route: "/login",
    target: "#guide-login-card",
    title: "Optional sign-in",
    description: "Sign in with your phone for account access. Public bus tracking remains available without signing in.",
  },
]

const TARGET_TIMEOUT_MS = 2_500
const GuideContext = createContext(null)

function initialState(pathname) {
  const step = Math.max(0, guideSteps.findIndex((item) => item.route === pathname))
  return {
    isGuideActive: false,
    currentStep: step,
    currentRoute: pathname,
    totalSteps: guideSteps.length,
    isNavigating: false,
  }
}

function guideReducer(state, action) {
  switch (action.type) {
    case "start":
      return {
        ...state,
        isGuideActive: true,
        currentStep: action.step,
        currentRoute: action.route,
        isNavigating: true,
      }
    case "step":
      return {
        ...state,
        currentStep: action.step,
        currentRoute: action.route,
        isNavigating: action.navigating,
      }
    case "route":
      return {
        ...state,
        currentRoute: action.route,
        currentStep: action.step >= 0 ? action.step : state.currentStep,
        isNavigating: state.isGuideActive,
      }
    case "target-ready":
      return state.isNavigating ? { ...state, isNavigating: false } : state
    case "close":
    case "complete":
      return { ...state, isGuideActive: false, isNavigating: false }
    default:
      return state
  }
}

export function GuideStartButton({ className = "quiet-link" }) {
  const controller = useContext(GuideContext)
  if (!controller) throw new Error("GuideStartButton must be inside GuideProvider")
  return (
    <button
      className={`guide-start-button ${className}`}
      onClick={controller.startGuide}
      type="button"
    >
      Help guide
    </button>
  )
}

export function useGuideTargetPrepare(routePath, prepareFn) {
  const controller = useContext(GuideContext)
  const registerTargetPrepare = controller?.registerTargetPrepare
  useEffect(() => {
    if (!registerTargetPrepare) return undefined
    return registerTargetPrepare(routePath, prepareFn)
  }, [registerTargetPrepare, routePath, prepareFn])
}

export default function GuideProvider({ children }) {
  const pathname = usePathname()
  const router = useRouter()
  const [state, dispatch] = useReducer(guideReducer, pathname, initialState)
  const [measurement, setMeasurement] = useState(null)
  const [targetMissing, setTargetMissing] = useState(false)
  const prepareHandlersRef = useRef(new Map())
  const scrolledTargetRef = useRef("")

  const targetKey = `${pathname}:${state.currentStep}`
  const step = guideSteps[state.currentStep]
  const targetRect = measurement?.key === targetKey ? measurement.rect : null
  const targetReady = Boolean(targetRect) && !state.isNavigating
  const canNavigate = targetReady || targetMissing

  const registerTargetPrepare = useCallback((routePath, handler) => {
    prepareHandlersRef.current.set(routePath, handler)
    return () => {
      if (prepareHandlersRef.current.get(routePath) === handler) {
        prepareHandlersRef.current.delete(routePath)
      }
    }
  }, [])

  useEffect(() => {
    const index = guideSteps.findIndex((item) => item.route === pathname)
    dispatch({ type: "route", route: pathname, step: index })
  }, [pathname])

  const startGuide = useCallback(() => {
    const index = Math.max(0, guideSteps.findIndex((item) => item.route === pathname))
    const targetStep = guideSteps[index]
    setTargetMissing(false)
    prepareHandlersRef.current.get(targetStep.route)?.()
    dispatch({ type: "start", route: pathname, step: index })
  }, [pathname])

  const closeGuide = useCallback(() => {
    setTargetMissing(false)
    dispatch({ type: "close" })
  }, [])

  const moveToStep = useCallback((index) => {
    const nextStep = guideSteps[index]
    if (!nextStep) return
    setTargetMissing(false)
    prepareHandlersRef.current.get(nextStep.route)?.()
    const navigating = nextStep.route !== pathname
    dispatch({
      type: "step",
      route: nextStep.route,
      step: index,
      navigating,
    })
    if (navigating) router.push(nextStep.route)
  }, [pathname, router])

  const next = useCallback(() => {
    if (state.currentStep >= guideSteps.length - 1) {
      setTargetMissing(false)
      dispatch({ type: "complete" })
      return
    }
    moveToStep(state.currentStep + 1)
  }, [moveToStep, state.currentStep])

  const previous = useCallback(() => {
    if (state.currentStep > 0) moveToStep(state.currentStep - 1)
  }, [moveToStep, state.currentStep])

  useEffect(() => {
    if (!state.isGuideActive) return undefined
    const handleKeyDown = (event) => {
      if (event.key === "Escape") closeGuide()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [state.isGuideActive, closeGuide])

  useEffect(() => {
    if (!state.isGuideActive || !step || pathname !== step.route) return undefined

    let frame = 0
    let found = false
    prepareHandlersRef.current.get(step.route)?.()
    const updateTarget = () => {
      const target = document.querySelector(step.target)
      if (!target) return
      const rect = target.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      found = true
      setTargetMissing(false)
      if (
        scrolledTargetRef.current !== targetKey &&
        (rect.top < 0 || rect.bottom > window.innerHeight)
      ) {
        scrolledTargetRef.current = targetKey
        target.scrollIntoView({ block: "center", behavior: "smooth" })
      }
      const nextRect = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      }
      setMeasurement((current) => {
        if (
          current?.key === targetKey &&
          Math.abs(current.rect.left - nextRect.left) < 1 &&
          Math.abs(current.rect.top - nextRect.top) < 1 &&
          Math.abs(current.rect.width - nextRect.width) < 1 &&
          Math.abs(current.rect.height - nextRect.height) < 1
        ) return current
        return {
          key: targetKey,
          rect: nextRect,
        }
      })
      dispatch({ type: "target-ready" })
    }
    const scheduleMeasure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(updateTarget)
    }

    const observer = new MutationObserver(scheduleMeasure)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    })
    const fallbackTimer = window.setTimeout(() => {
      if (!found) {
        setTargetMissing(true)
        dispatch({ type: "target-ready" })
      }
    }, TARGET_TIMEOUT_MS)
    window.addEventListener("resize", scheduleMeasure)
    window.addEventListener("scroll", scheduleMeasure, true)
    scheduleMeasure()

    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(fallbackTimer)
      observer.disconnect()
      window.removeEventListener("resize", scheduleMeasure)
      window.removeEventListener("scroll", scheduleMeasure, true)
    }
  }, [pathname, state.isGuideActive, step, targetKey])

  const controller = useMemo(() => ({
    ...state,
    startGuide,
    registerTargetPrepare,
  }), [state, startGuide, registerTargetPrepare])

  const viewportWidth = typeof window === "undefined" ? 1024 : window.innerWidth
  const viewportHeight = typeof window === "undefined" ? 768 : window.innerHeight
  const cardTop = targetRect
    ? targetRect.top + targetRect.height + 16 + 210 < viewportHeight
      ? targetRect.top + targetRect.height + 12
      : Math.max(12, targetRect.top - 222)
    : 16
  const cardLeft = targetRect
    ? Math.max(12, Math.min(targetRect.left, viewportWidth - 372))
    : 12

  return (
    <GuideContext.Provider value={controller}>
      {children}
      {state.isGuideActive && step ? (
        <div className="guide-layer" data-guide-active="true">
          {targetRect ? (
            <div
              aria-hidden="true"
              className="guide-spotlight"
              style={{
                left: targetRect.left - 5,
                top: targetRect.top - 5,
                width: targetRect.width + 10,
                height: targetRect.height + 10,
              }}
            />
          ) : null}
          <section
            aria-label="Help guide"
            aria-live="polite"
            className="guide-card"
            style={{ left: cardLeft, top: cardTop }}
          >
            <header className="guide-card-header">
              <span>Step {state.currentStep + 1} of {state.totalSteps}</span>
              <button aria-label="Close guide" onClick={closeGuide} type="button">×</button>
            </header>
            {targetReady || targetMissing ? (
              <>
                <h2>{step.title}</h2>
                <p>
                  {targetReady
                    ? step.description
                    : `${step.description} (This control is not currently visible on screen — you can continue or close the guide.)`}
                </p>
              </>
            ) : (
              <p className="guide-status" role="status">
                Locating this feature…
              </p>
            )}
            <footer className="guide-actions">
              <button disabled={state.currentStep === 0 || !canNavigate} onClick={previous} type="button">Previous</button>
              <button className="guide-next" disabled={!canNavigate} onClick={next} type="button">
                {state.currentStep === state.totalSteps - 1 ? "Finish" : "Next"}
              </button>
            </footer>
          </section>
        </div>
      ) : null}
    </GuideContext.Provider>
  )
}
