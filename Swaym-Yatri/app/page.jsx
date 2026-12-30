import Link from "next/link"
import { GuideStartButton } from "@/components/GuideProvider"

export default function HomePage() {
  return (
    <main className="welcome-page">
      <header className="topbar welcome-topbar">
        <Link className="brand" href="/" aria-label="Swaym Yatri home">
          <span className="brand-mark">s</span>
          <span>Swaym Yatri</span>
        </Link>
        <div className="welcome-header-actions">
          <GuideStartButton />
          <Link className="quiet-link" href="/login">Sign in</Link>
        </div>
      </header>

      <section className="welcome-minimal">
        <div className="hero-copy">
          <h1>Find your bus.<br />Know your trip.</h1>
          <p>Search stops to see live buses, arrival times, seat availability, and fares.</p>
          <div className="hero-actions">
            <Link className="button button-primary button-large" href="/dashboard" id="guide-home-action">
              Find buses <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  )
}
