// components/HolidayDecor.js
// Holiday looks for the customer site's header. Which theme and when lives
// in utils/holidayThemes.js.
//   useHolidayTheme(): the theme showing now (or null). Header.js calls it.
//   <HolidayDecor theme>: the string of lights under the header, plus the
//     theme's header styling (logo, menu button), which hangs off
//     html[data-holiday="<theme>"] so it disappears with the theme.
//   CART_ICONS: pictures a theme can swap in for the header cart.
// Purely decorative: nothing here catches taps or is read by screen readers.
import React, { useEffect, useState } from "react";
import { useRouter } from "next/router";
import { HOLIDAY_THEMES, scheduledHoliday } from "../utils/holidayThemes";

const PREVIEW_KEY = "rs_theme_preview";

// The theme to show now: a preview chosen with ?theme=..., else the schedule.
function pickTheme(preview) {
  if (preview === "off") return null;
  if (preview && HOLIDAY_THEMES[preview]) return { id: preview, ...HOLIDAY_THEMES[preview] };
  return scheduledHoliday();
}

export function useHolidayTheme() {
  const router = useRouter();
  const [theme, setTheme] = useState(null);
  const staffPage = /^\/(kitchen|stats)/.test(router.pathname);

  useEffect(() => {
    if (!router.isReady || staffPage) return undefined;
    const asked = String(router.query.theme || "").toLowerCase();
    try {
      if (asked === "auto") localStorage.removeItem(PREVIEW_KEY);
      else if (asked === "off" || HOLIDAY_THEMES[asked]) localStorage.setItem(PREVIEW_KEY, asked);
    } catch {}
    const check = () => {
      let preview = null;
      try {
        preview = localStorage.getItem(PREVIEW_KEY);
      } catch {}
      setTheme((old) => {
        const next = pickTheme(preview);
        return old?.id === next?.id ? old : next;
      });
    };
    check();
    // turns itself off (or on) at the scheduled minute, even on an open page
    const t = setInterval(check, 60 * 1000);
    return () => clearInterval(t);
  }, [router.isReady, router.query.theme, staffPage]);

  return staffPage ? null : theme;
}

// Header cart pictures (same 28px box as the normal cart). Colours are set
// on the shapes themselves so the header's white-cart styling doesn't apply.
export const CART_ICONS = {
  sleigh: (
    <svg className="hd-cart-icon" width="34" height="28" viewBox="0 0 32 26" aria-hidden="true">
      {/* Santa's sack of presents, behind the seat */}
      <path d="M8.6 11.5C7.4 6.8 10.2 3.6 13.4 4.4c1.5-2.2 4.9-1.5 4.9 1.3 1.6 1.4 1.5 4.2.5 5.8z" fill="#2FB24C" stroke="none" />
      <path d="M12.8 4.7c.8.9 2.4 1 3.3.1" stroke="#FDD835" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      {/* sleigh body: low back on the right, tall curled front on the left */}
      <path
        d="M29.5 11v6.4c0 2.1-1.5 3.6-3.6 3.6H11.4c-3.4 0-5.6-2.4-6.2-5.8l-.9-4.8c-.4-2.2.9-3.7 2.7-3.5 1.7.2 2.2 2.2.8 2.8 1.4 1.2 3 1.3 4.6 1.3z"
        fill="#E8323C"
        stroke="none"
      />
      <path d="M12.4 11h17.1" stroke="#FDD835" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M9 15.6h17" stroke="#B71C1C" strokeWidth="1.2" strokeLinecap="round" opacity=".7" />
      {/* runners */}
      <path
        d="M12.5 21v2.8M24.5 21v2.8M30.2 23.8H6.4c-3.4 0-4.6-3.4-2.6-5M30.2 23.8c1.2 0 1.3-1.7 0-1.7"
        stroke="#FDD835"
        strokeWidth="1.6"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ),
};

function Lights({ colors }) {
  // enough bulbs for a very wide screen; the extra ones are cut off
  const bulbs = Array.from({ length: 64 }, (_, i) => i);
  return (
    <div className="hd-lights" aria-hidden="true">
      {bulbs.map((i) => (
        <span key={i} className="hd-seg">
          <span
            className="hd-bulb"
            style={{
              "--c": colors[i % colors.length],
              animationDelay: `${(i % colors.length) * 0.35}s`,
            }}
          />
        </span>
      ))}
    </div>
  );
}

// wavy menu-button lines (Christmas): red, green, red
const wave = (color) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='26' height='6'%3E%3Cpath d='M1 3c2-2.6 4-2.6 6 0s4 2.6 6 0 4-2.6 6 0 4 2.6 6 0' stroke='%23${color}' stroke-width='2.2' fill='none' stroke-linecap='round'/%3E%3C/svg%3E")`;

export default function HolidayDecor({ theme }) {
  // the theme's header styling hangs off <html data-holiday="...">
  useEffect(() => {
    const html = document.documentElement;
    if (theme) html.dataset.holiday = theme.id;
    else delete html.dataset.holiday;
    return () => {
      delete html.dataset.holiday;
    };
  }, [theme]);

  if (!theme) return null;

  return (
    <>
      {theme.lights && <Lights colors={theme.lights} />}
      <style jsx global>{`
        /* ---- string of lights ---- */
        .hd-lights {
          position: absolute;
          left: 0;
          right: 0;
          /* just under every sticky bar (header, menu category bar): the
             site keeps their total in --header-offset */
          top: var(--header-offset, 100%);
          height: 22px;
          display: flex;
          overflow: hidden;
          pointer-events: none;
          z-index: 1;
        }
        /* phones: under the sticky white Deals / Order Method bar (the
           menu page reports a shorter offset there, so spell it out) */
        @media (max-width: 860px) {
          html.has-mobile-subbar .hd-lights {
            top: calc(100% + 48px);
          }
          html.has-mobile-subbar.has-subheader:not(.has-menu-subheader) .hd-lights {
            top: calc(100% + 48px + var(--subheader-h, 0px));
          }
        }
        .hd-seg {
          position: relative;
          flex: 0 0 44px;
          height: 22px;
          /* the drooping wire between two hooks */
          background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='22'%3E%3Cpath d='M0 1 Q22 12 44 1' stroke='%231b1b1b' stroke-width='1.6' fill='none'/%3E%3C/svg%3E")
            no-repeat top left;
        }
        .hd-bulb {
          position: absolute;
          left: 50%;
          top: 6px;
          width: 8px;
          height: 13px;
          margin-left: -4px;
          border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%;
          background: var(--c);
          border: 1px solid rgba(0, 0, 0, 0.18); /* so white bulbs show on the white page */
          box-sizing: border-box;
          box-shadow: 0 0 6px 1px var(--c);
          animation: hd-twinkle 2.1s ease-in-out infinite;
        }
        .hd-bulb::before {
          /* the little socket on top */
          content: "";
          position: absolute;
          left: 0;
          top: -4px;
          width: 6px;
          height: 4px;
          border-radius: 1px;
          background: #2b2b2b;
        }
        @keyframes hd-twinkle {
          0%,
          100% {
            opacity: 1;
            box-shadow: 0 0 7px 2px var(--c);
          }
          50% {
            opacity: 0.55;
            box-shadow: 0 0 2px 0 var(--c);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .hd-bulb {
            animation: none;
          }
        }

        /* ---- Christmas: logo (pieces are tagged in public/storelogoRSP.svg; the
           build prefixes those names, so match the end) ---- */
        /* words: RED red, STONE green, PIZZA red */
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-l1"],
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-l3"] {
          fill: #e8323c;
        }
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-l2"] {
          fill: #2fb24c;
        }
        /* pizza: each slice with its crust, top to bottom red, green, red */
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-tri1"],
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-crust1"],
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-tri3"],
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-crust3"] {
          fill: #e8323c;
        }
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-tri2"],
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-crust2"] {
          fill: #2fb24c;
        }
        html[data-holiday="christmas"] .header-logo-mark [class$="lg-cane"] {
          opacity: 1; /* candy-cane outline */
        }

        /* ---- Christmas: wavy menu button, red / green / red ---- */
        html[data-holiday="christmas"] .header-hamburger__bar {
          width: 26px;
          height: 6px;
          border-radius: 0;
          background: ${wave("E8323C")} no-repeat center / 26px 6px;
        }
        html[data-holiday="christmas"] .header-hamburger__bar:nth-child(2) {
          background-image: ${wave("2FB24C")};
        }
        html[data-holiday="christmas"] .header-hamburger {
          gap: 2px;
        }
      `}</style>
    </>
  );
}
