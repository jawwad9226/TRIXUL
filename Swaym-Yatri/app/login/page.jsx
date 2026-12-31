"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"

import { apiGet, apiPost } from "@/lib/api"
import { GuideStartButton } from "@/components/GuideProvider"

export default function LoginPage() {
  const router = useRouter()
  const [phoneNumber, setPhoneNumber] = useState("")
  const [code, setCode] = useState("")
  const [step, setStep] = useState("phone")
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (step !== "code" || secondsLeft <= 0) return undefined
    const timer = window.setTimeout(() => setSecondsLeft((remaining) => remaining - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [secondsLeft, step])

  async function sendCode(event) {
    event.preventDefault()
    setBusy(true)
    setError("")
    setMessage("")
    try {
      const { csrf_token: csrfToken } = await apiGet("/api/v1/public/auth/csrf/")
      const result = await apiPost(
        "/api/v1/public/auth/otp/request/",
        { phone_number: phoneNumber.trim() },
        csrfToken,
      )
      setStep("code")
      setCode("")
      setSecondsLeft(result.expires_in)
      setMessage(
        result.delivery_mode === "console"
          ? "Code printed to the backend terminal."
          : "Enter the 6-digit code sent to your phone.",
      )
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  async function verifyCode(event) {
    event.preventDefault()
    setBusy(true)
    setError("")
    try {
      const { csrf_token: csrfToken } = await apiGet("/api/v1/public/auth/csrf/")
      await apiPost(
        "/api/v1/public/auth/otp/verify/",
        { phone_number: phoneNumber.trim(), code },
        csrfToken,
      )
      router.replace("/dashboard")
      router.refresh()
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="app-shell">
      <header className="app-bar">
        <div className="app-bar-left">
          <Link aria-label="Back to tracker" className="app-bar-back" href="/">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </Link>
          <span className="app-bar-title">Sign in</span>
        </div>
        <div className="app-bar-actions">
          <GuideStartButton className="app-bar-icon-btn" />
          <Link className="app-bar-link" href="/dashboard">Guest</Link>
        </div>
      </header>

      <section className="login-wrap">
        <section className="flat-card login-card" id="guide-login-card" aria-labelledby="login-title">
          <h1 id="login-title">{step === "phone" ? "Phone sign-in" : "Enter OTP"}</h1>
          <p className="login-sub">
            {step === "phone"
              ? "Optional — bus tracking works without signing in."
              : `Sent to ${phoneNumber} · ${secondsLeft}s left`}
          </p>

          {step === "phone" ? (
            <form className="login-form" onSubmit={sendCode}>
              <label htmlFor="phone-number">Phone number</label>
              <input
                autoComplete="tel"
                autoFocus
                id="phone-number"
                maxLength={16}
                onChange={(event) => setPhoneNumber(event.target.value)}
                pattern="\+[1-9][0-9]{7,14}"
                placeholder="+919876543210"
                required
                type="tel"
                value={phoneNumber}
              />
              <button className="btn-primary btn-block" disabled={busy} type="submit">
                {busy ? "Sending…" : "Send OTP"}
              </button>
            </form>
          ) : (
            <form className="login-form" onSubmit={verifyCode}>
              <label htmlFor="otp-code">6-digit code</label>
              <input
                autoComplete="one-time-code"
                autoFocus
                disabled={secondsLeft === 0}
                id="otp-code"
                inputMode="numeric"
                maxLength={6}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                pattern="[0-9]{6}"
                placeholder="000000"
                required
                type="text"
                value={code}
              />
              <button className="btn-primary btn-block" disabled={busy || secondsLeft === 0} type="submit">
                {busy ? "Verifying…" : "Verify"}
              </button>
              <div className="login-links">
                <button
                  className="text-btn"
                  disabled={busy || secondsLeft > 0}
                  onClick={sendCode}
                  type="button"
                >
                  {secondsLeft > 0 ? `Resend in ${secondsLeft}s` : "Resend code"}
                </button>
                <button
                  className="text-btn"
                  disabled={busy}
                  onClick={() => {
                    setStep("phone")
                    setCode("")
                    setSecondsLeft(0)
                    setMessage("")
                    setError("")
                  }}
                  type="button"
                >
                  Change number
                </button>
              </div>
            </form>
          )}

          {message && <p className="inline-note" role="status">{message}</p>}
          {error && <p className="inline-error" role="alert">{error}</p>}
        </section>
      </section>
    </main>
  )
}
