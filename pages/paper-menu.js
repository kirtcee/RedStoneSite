// pages/paper-menu.js
//
// Our printed 4-page menu, for customers used to the old website and for
// people who'd rather call. It's a side door, not the main path: Order Online
// stays one tap away (top of the page, and a bar stuck to the bottom of the
// screen), with Call to Order next to it.
//
// The pages are pictures in public/images/paper-menu/ (page-1.jpg to
// page-4.jpg) plus red-stone-pizza-menu.pdf for printing. When the paper menu
// changes, replace those files (keep the names).
//
// Analytics (utils/analytics.js): paper_menu_order_online / paper_menu_call /
// paper_menu_pdf, so we can see whether people go on to order online.
import Head from "next/head";
import Link from "next/link";
import { STORE_PHONE } from "../utils/orderRules";
import { track } from "../utils/analytics";

const PAGES = [1, 2, 3, 4].map((n) => ({
  src: `/images/paper-menu/page-${n}.jpg`,
  alt: [
    "Build your own pizza: toppings, pizza bases and prices by size",
    "Combos: two pizzas, double combo, pizza and wings, take care combo",
    "Sides, chicken wings, wing sauces and special menu",
    "Specialty and signature pizzas, dipping sauces, gluten free and dairy free",
  ][n - 1],
}));
const PDF = "/images/paper-menu/red-stone-pizza-menu.pdf";
const tel = `tel:+1${STORE_PHONE.replace(/\D/g, "")}`;

export default function PaperMenu() {
  return (
    <div className="pm">
      <Head>
        <title>Red Stone Pizza | Paper Menu</title>
        <meta name="description" content="Red Stone Pizza's full printed menu. Order online or call to order." />
      </Head>

      <div className="pm-top">
        <h1>Our Menu</h1>
        <div className="pm-actions">
          <Link href="/menu" className="pm-btn pm-btn--main" onClick={() => track("paper_menu_order_online", { from: "top" })}>
            Order Online
          </Link>
          <a href={tel} className="pm-btn pm-btn--call" onClick={() => track("paper_menu_call", { from: "top" })}>
            Call to Order
          </a>
        </div>
        <p className="pm-sub">
          Call us at <a href={tel}>{STORE_PHONE}</a>.
          <br />
          <a href={PDF} target="_blank" rel="noopener" onClick={() => track("paper_menu_pdf")}>
            Download the menu (PDF)
          </a>{" "}
          to print or save it.
        </p>
      </div>

      <div className="pm-pages">
        {PAGES.map((p, i) => (
          <a key={p.src} href={p.src} target="_blank" rel="noopener" className="pm-page" aria-label={`Page ${i + 1}, open full size`}>
            <img src={p.src} alt={`Menu page ${i + 1}: ${p.alt}`} width={1294} height={2000} loading={i === 0 ? "eager" : "lazy"} />
          </a>
        ))}
      </div>

      <div className="pm-bottom">
        <Link href="/menu" className="pm-btn pm-btn--main" onClick={() => track("paper_menu_order_online", { from: "bottom" })}>
          Order Online
        </Link>
        <a href={tel} className="pm-btn pm-btn--call" onClick={() => track("paper_menu_call", { from: "bottom" })}>
          Call
        </a>
      </div>

      <style jsx>{`
        .pm {
          max-width: 920px;
          margin: 0 auto;
          padding: 24px 16px 110px;
        }
        .pm-top {
          text-align: center;
          margin-bottom: 20px;
        }
        .pm-top h1 {
          margin: 0 0 14px;
          font-family: var(--font-display);
          text-transform: uppercase;
          font-size: var(--fs-3xl);
          line-height: 1;
        }
        .pm-actions {
          display: flex;
          gap: 12px;
          justify-content: center;
          flex-wrap: wrap;
        }
        .pm-sub {
          margin: 14px 0 0;
          font-family: var(--font-body);
          font-weight: var(--w-medium);
          font-size: var(--fs-base);
          line-height: 1.5;
        }
        .pm-sub a {
          color: inherit;
          font-weight: var(--w-bold);
        }
        .pm :global(.pm-btn) {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 180px;
          padding: 0.8rem 1.4rem;
          border-radius: 999px;
          font-family: var(--font-display);
          text-transform: uppercase;
          font-size: var(--fs-lg);
          line-height: 1.1;
          text-decoration: none;
          text-align: center;
        }
        .pm :global(.pm-btn--main) {
          background: #ff0000;
          color: #fefaf6;
          box-shadow: 0 4px 14px rgba(255, 0, 0, 0.3);
        }
        .pm :global(.pm-btn--main:hover) {
          background: #910000;
        }
        .pm :global(.pm-btn--call) {
          background: #fff;
          color: #000;
          border: 2px solid #000;
        }
        .pm-pages {
          display: grid;
          gap: 18px;
        }
        .pm-page {
          display: block;
          border-radius: 10px;
          overflow: hidden;
          box-shadow: 0 4px 18px rgba(0, 0, 0, 0.15);
        }
        .pm-page img {
          display: block;
          width: 100%;
          height: auto;
        }
        /* Order Online / Call, always on screen */
        .pm-bottom {
          position: fixed;
          left: 0;
          right: 0;
          bottom: 0;
          z-index: 40;
          display: flex;
          gap: 10px;
          justify-content: center;
          padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
          background: rgba(255, 255, 255, 0.96);
          box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.12);
        }
        .pm-bottom :global(.pm-btn--main) {
          flex: 1 1 auto;
          max-width: 420px;
        }
        .pm-bottom :global(.pm-btn--call) {
          flex: 0 0 auto;
          min-width: 110px;
        }
        @media (min-width: 760px) {
          .pm-pages {
            grid-template-columns: 1fr 1fr;
          }
        }
      `}</style>
    </div>
  );
}
