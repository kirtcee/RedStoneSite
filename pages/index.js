// pages/index.js
import Link from "next/link";
import ConsoleDealCard from "../components/promos/ConsoleDealCard";
import PomoDealCard from "../components/promos/PomoDealCard";
import SpaceDealCard from "../components/promos/SpaceDealCard";
import TakeCareCard from "../components/promos/TakeCareCard";
import DreamDealCard from "../components/promos/DreamDealCard";
import SoftClubCard from "../components/promos/SoftClubCard";
import AhhhCard from "../components/promos/AhhhCard";

export default function Home() {
  return (
    <div className="home">
      <div className="container">
        {/* ===== Top: START YOUR ORDER + buttons (centered) =====
            Two markups, one CSS-toggled pair (.start-row / .mobile-start-row)
            — both always render; only visibility flips at the mobile
            breakpoint. Kept this way (not a JS width check) because this
            content is part of the page's initial server render, where a
            JS-only decision would disagree with the server's guess and
            cause a visible flash/hydration warning on real phones. */}
        <div className="start-row">
          <h1 className="home-title">START YOUR ORDER</h1>

          <Link href="/order?method=delivery" className="button start-btn">Delivery</Link>
          <span className="order-or" aria-hidden="true">or</span>
          <Link href="/order?method=carryout" className="button start-btn">Carryout</Link>
        </div>
        {/* a quieter second option for people used to the printed menu */}
        <div className="paper-row paper-row--desktop">
          <Link href="/paper-menu" className="paper-link">View our paper menu</Link>
        </div>

        <div className="mobile-start-row">
          {/* tells first-time visitors where to begin */}
          <p className="mobile-start-cue">
            Tap here to start your order
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M12 4v14M5 11l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </p>
          <Link href="/order" className="button mobile-start-btn">Order Online</Link>
          <Link href="/paper-menu" className="paper-link">View our paper menu</Link>
        </div>

        {/* ===== Deals collage ===== */}
        <section className="deals-wrap">
          {/* Row 1: 577x519 + (341x254 stacked) */}
          <div className="deals-grid-1">
            <div className="tile tile-577x519 tile--promo tile--bare">
              <ConsoleDealCard />
            </div>

            <div className="deals-right">
              <div className="tile tile-341x254 tile--promo">
                <PomoDealCard />
              </div>
              <div className="tile tile-341x254 tile--promo">
                <SpaceDealCard />
              </div>
            </div>
          </div>

          {/* Gap then 928x140 image/button */}
          <div className="tile tile-928x140 tile--promo">
            <TakeCareCard />
          </div>

          {/* Gap then 928x140 image/button */}
          <div className="tile tile-928x140 tile--promo">
            <DreamDealCard />
          </div>

          {/* Gap then 928x250 image/button */}
          <div className="tile tile-928x250 tile--promo">
            <SoftClubCard />
          </div>

          {/* Gap then 928x148 image/button */}
          <div className="tile tile-928x148 tile--promo tile--ahhh">
            <AhhhCard />
          </div>
        </section>

        {/* ===== Footer disclaimers with centered logo ===== */}
        <footer className="home-footer">
          <div className="disclaimers">
            <p className="disc disc-left">
              Prices and participation may vary. Limited time offers subject to change.
            </p>

            <div className="footer-logo">
              <img src="/images/email/logo.png" alt="Red Stone Pizza" />
            </div>

            <p className="disc disc-right">
              Delivery areas, charges, and minimums apply. Taxes extra where applicable.
            </p>
          </div>
          <p className="legal-links">
            <Link href="/terms">Terms of Ordering</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/contact">Contact Us</Link>
          </p>
        </footer>
      </div>

      {/* ===== Styles (scoped) ===== */}
      <style jsx>{`
        .home :global(.container) {}

        /* Top row */
        .start-row {
          margin: 28px 0 24px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 14px;
          flex-wrap: wrap;
          text-align: center;
        }
        .home-title {
          margin: 0 10px 0 0;
          font-family: var(--font-heading);
          text-transform: uppercase; /* Red Stone Face has lowercase; headings stay caps */
          font-weight: 900;
          letter-spacing: 0.5px;
          font-size: 1.9rem;
          line-height: 1;
          color: var(--brand-blue);
        }
        /* :global because the buttons are <Link>s (scoped styles can't reach them) */
        .start-row :global(.start-btn) { padding: 0.6rem 1.1rem; font-weight: 800; }

        /* Mobile-only single CTA — hidden by default, swapped in for
           .start-row at the same 640px breakpoint used elsewhere on this
           page (see the existing @media (max-width: 640px) block below). */
        .mobile-start-row {
          display: none;
          margin: 28px 0 24px;
          text-align: center;
        }
        .mobile-start-cue {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          margin: 0 0 10px;
          font-family: var(--font-display);
          font-size: var(--fs-md);
          line-height: 1.1;
          text-transform: uppercase;
          color: #000;
        }
        .mobile-start-cue svg {
          flex: 0 0 auto;
          color: #ff0000;
        }
        /* Mobile "Order Online": long red pill with heavy condensed text */
        .mobile-start-row :global(.mobile-start-btn) {
          display: block;
          width: 100%;
          max-width: 380px;
          margin: 0 auto;
          padding: 0.85rem 1.25rem;
          background: #ff0000;
          color: #fefaf6;
          border-radius: 999px;
          font-family: var(--font-display);
          text-transform: uppercase; /* Red Stone Face has lowercase; headings stay caps */
          font-weight: 400;
          font-size: 1.55rem;
          line-height: 1.15;
          letter-spacing: 0.04em;
          text-align: center;
          box-shadow: 0 4px 14px rgba(255, 0, 0, 0.35);
        }
        .mobile-start-row :global(.mobile-start-btn:hover),
        .mobile-start-row :global(.mobile-start-btn:active) {
          background: #910000;
        }
        /* While pressed: dotted red ring that follows the pill shape,
           with a small cream gap between it and the button. */
        .mobile-start-row :global(.mobile-start-btn:active) {
          outline: 2px dotted #d0343e;
          outline-offset: 2px;
        }
        /* "View our paper menu": a plain underlined link, clearly second to
           the order buttons so it doesn't pull people out of ordering */
        .paper-row {
          margin: -10px 0 22px;
          text-align: center;
        }
        .home :global(.paper-link) {
          display: inline-block;
          margin-top: 12px;
          padding: 6px 10px;
          font-family: var(--font-display);
          text-transform: uppercase;
          font-size: var(--fs-md);
          color: #000;
          text-decoration: underline;
          text-underline-offset: 4px;
        }
        .paper-row :global(.paper-link) {
          margin-top: 0;
        }
        .order-or {
          font-family: var(--font-face);
          color: #a9a9a9;
          font-size: var(--fs-min);
          line-height: 1;
          user-select: none;
        }

        /* Collage scaffold
           Make every child share ONE centered column whose inline size is min(100%, 928px).
           This avoids intrinsic-width quirks (e.g., column-gap not contributing to item width). */
        .deals-wrap {
          margin: 6px auto 28px;
          display: grid;
          gap: 16px;
          grid-template-columns: minmax(0, 928px);
          justify-content: center; /* center the single column */
        }
        /* Every row/item should fill the column */
        .deals-wrap > * {
          width: 100%;
        }

        .deals-grid-1 {
          display: grid;
          grid-template-columns: 577px 341px;
          column-gap: 10px; /* 577 + 10 + 341 = 928 total */
          width: 100%;
        }
        .deals-right {
          display: grid;
          grid-template-rows: 254px 254px;
          row-gap: 11px; /* 254 + 11 + 254 = 519 */
        }

        .tile {
          display: block;
          position: relative;
          width: 100%;
          overflow: hidden;
          border: 1px solid #e9e9e9;
          border-radius: 6px;
          background: #fff;
          box-shadow: var(--shadow);
          box-sizing: border-box; /* include border in set width/height */
        }
        .tile img { display: block; width: 100%; height: 100%; object-fit: cover; }
        .tile--promo { border: 0; background: #111; }
        /* the console card draws its own rounded shape and shadow */
        .tile--bare { background: transparent; box-shadow: none; overflow: visible; }
        .tile--bare:hover { box-shadow: none; }

        .tile-577x519 { aspect-ratio: 577 / 519; }
        .tile-341x254 { aspect-ratio: 341 / 254; }
        .tile-928x140 { aspect-ratio: 928 / 140; }
        .tile-928x250 { aspect-ratio: 928 / 250; }
        .tile-928x148 { aspect-ratio: 928 / 148; }

        /* Footer disclaimers + logo */
        .home-footer { margin: 28px 0 36px; }
        .disclaimers {
          max-width: 928px;
          margin: 0 auto;
          display: grid;
          grid-template-columns: 1fr auto 1fr;
          align-items: center;
          gap: 12px;
        }
        .disc { color: #888; font-size: var(--fs-min); line-height: 1.35; }
        .legal-links {
          display: flex;
          justify-content: center;
          flex-wrap: wrap;
          gap: 6px 22px;
          margin: 16px 0 0;
        }
        .legal-links :global(a) {
          color: #666;
          font-size: var(--fs-sm);
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .footer-logo { display: flex; justify-content: center; }
        .footer-logo img {
          width: 42px; height: 42px; object-fit: contain; display: block;
          filter: drop-shadow(0 1px 2px rgba(0,0,0,0.08));
        }

        .tile:hover { box-shadow: 0 2px 8px rgba(0,0,0,0.12); }

        @media (max-width: 1024px) {
          .deals-grid-1 { grid-template-columns: 1fr; row-gap: 12px; }
          .deals-right { grid-template-rows: none; grid-template-columns: 1fr 1fr; column-gap: 10px; }
          .tile-577x519 { aspect-ratio: 16 / 9; }
        }

        @media (max-width: 640px) {
          .start-row { display: none; }
          .paper-row--desktop { display: none; }
          .mobile-start-row { display: block; }
          .deals-right { grid-template-columns: 1fr; row-gap: 12px; }
          .tile-577x519 { aspect-ratio: 4 / 3; } /* a bit taller on phones */
          /* the wide banners: much taller on phones so they're readable,
             but still shorter than the three cards above */
          .tile-928x140, .tile-928x148, .tile-928x250 { aspect-ratio: 16 / 9; }
          /* the drinks strip: half the height of the banners above */
          .tile-928x148 { aspect-ratio: 32 / 9; }

          .disclaimers { grid-template-columns: 1fr; text-align: center; }
        }
      `}</style>
    </div>
  );
}
