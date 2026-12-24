// components/HolidayDecor.js
// Holiday decorations: a string of twinkling lights hanging under the red
// header, and a few shapes drifting across the screen (snow, hearts...).
// Which theme, and when, lives in utils/holidayThemes.js.
// Rendered inside the header (components/Header.js). Purely decorative:
// never catches taps, hidden from screen readers, and the drifting shapes
// stop for people who ask their device for reduced motion.
import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/router";
import { HOLIDAY_THEMES, scheduledHoliday } from "../utils/holidayThemes";

const PREVIEW_KEY = "rs_theme_preview";

// 24x24 shapes, drawn in the particle's colour (currentColor)
const SHAPES = {
  snowflake: (
    <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
      <path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5M3.6 10.4L6.8 9.5 5.9 6.3M18.1 17.7l-.9-3.2 3.2-.9M3.6 13.6l3.2.9-.9 3.2M18.1 6.3l-.9 3.2 3.2.9" />
    </g>
  ),
  confetti: <rect x="8" y="3" width="8" height="18" rx="1.5" fill="currentColor" />,
  heart: (
    <path
      fill="currentColor"
      d="M12 21s-7.6-4.6-9.6-9.4C.9 7.9 3.3 4.4 6.8 4.4c2.1 0 3.5 1.1 5.2 3 1.7-1.9 3.1-3 5.2-3 3.5 0 5.9 3.5 4.4 7.2C19.6 16.4 12 21 12 21z"
    />
  ),
  shamrock: (
    <g fill="currentColor">
      <circle cx="12" cy="6.5" r="4.3" />
      <circle cx="6.7" cy="12" r="4.3" />
      <circle cx="17.3" cy="12" r="4.3" />
      <path d="M11.2 12h1.6c0 4 .9 7.2 2.6 9.6l-1.3.9c-1.9-2.7-2.9-6.1-2.9-10.5z" />
    </g>
  ),
  egg: (
    <g>
      <ellipse cx="12" cy="13" rx="7.5" ry="9.5" fill="currentColor" />
      <path d="M4.7 11.5l2.4-1.6 2.4 1.6 2.5-1.6 2.5 1.6 2.4-1.6 2.4 1.6" stroke="#fff" strokeWidth="1.6" fill="none" />
      <path d="M4.8 15.5l2.4-1.6 2.4 1.6 2.4-1.6 2.5 1.6 2.4-1.6 2.3 1.6" stroke="#fff" strokeWidth="1.6" fill="none" opacity=".7" />
    </g>
  ),
  maple: (
    <path
      fill="currentColor"
      d="M12 1.5l1.9 3.6 2-.9-.5 4.6 2.8-2.9.7 1.9 3.2-.6-1 3.4 1.5.8-4.6 3.9.5 1.7-4.6-.6.3 4.7h-1.4l.3-4.7-4.6.6.5-1.7-4.6-3.9 1.5-.8-1-3.4 3.2.6.7-1.9 2.8 2.9-.5-4.6 2 .9z"
    />
  ),
  leaf: (
    <g>
      <path fill="currentColor" d="M4 20C3 11 9 3.5 20.5 3.5 20.5 15 13 21 4 20z" />
      <path d="M4 20L15 9" stroke="rgba(0,0,0,.25)" strokeWidth="1.4" strokeLinecap="round" />
    </g>
  ),
  bat: (
    <path
      fill="currentColor"
      d="M12 9.5l1-2 .6 1.8c1.6-.2 2.9.3 3.6 1.4.9-1.4 2.6-2.2 4.8-2-1 1-1.3 2.3-1 3.8-1.2-.4-2.4-.2-3.4.6-.2-.9-.9-1.5-1.8-1.6-.4 1.3-1.4 2.6-2.8 3.6-1.4-1-2.4-2.3-2.8-3.6-.9.1-1.6.7-1.8 1.6-1-.8-2.2-1-3.4-.6.3-1.5 0-2.8-1-3.8 2.2-.2 3.9.6 4.8 2 .7-1.1 2-1.6 3.6-1.4L11 7.5z"
    />
  ),
};

// The theme to show now: a preview chosen with ?theme=..., else the schedule.
function pickTheme(preview) {
  if (preview === "off") return null;
  if (preview && HOLIDAY_THEMES[preview]) return { id: preview, ...HOLIDAY_THEMES[preview] };
  return scheduledHoliday();
}

function Particles({ theme }) {
  const items = useMemo(() => {
    const count = typeof window !== "undefined" && window.innerWidth < 700 ? 14 : 24;
    return Array.from({ length: count }, (_, i) => ({
      left: Math.random() * 100,
      size: 18 + Math.random() * 14,
      dur: 10 + Math.random() * 10,
      delay: -Math.random() * 20, // already spread over the screen at the start
      sway: 20 + Math.random() * 40,
      spin: (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 270),
      color: theme.colors[i % theme.colors.length],
    }));
  }, [theme]);
  return (
    <div className={`hd-particles hd-particles--${theme.motion}`} aria-hidden="true">
      {items.map((p, i) => (
        <span
          key={i}
          className="hd-p"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            color: p.color,
            animationDuration: `${p.dur}s`,
            animationDelay: `${p.delay}s`,
            "--sway": `${p.sway}px`,
            "--spin": `${p.spin}deg`,
          }}
        >
          <svg viewBox="0 0 24 24" width="100%" height="100%">
            {SHAPES[theme.particles]}
          </svg>
        </span>
      ))}
    </div>
  );
}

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

export default function HolidayDecor() {
  const router = useRouter();
  const [theme, setTheme] = useState(null);

  useEffect(() => {
    if (!router.isReady) return undefined;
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
  }, [router.isReady, router.query.theme]);

  if (!theme) return null;
  // keep checkout calm: lights only, nothing moving over the card form
  const showParticles = router.pathname !== "/checkout";

  return (
    <>
      <Lights colors={theme.lights} />
      {showParticles && <Particles theme={theme} />}
      <style jsx global>{`
        .hd-lights {
          position: absolute;
          left: 0;
          right: 0;
          /* just under every sticky bar (header, phone Deals bar, menu
             category bar): the site keeps their total in --header-offset */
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
          left: 1px;
          top: -3px;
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
        .hd-particles {
          position: fixed;
          inset: 0;
          overflow: hidden;
          pointer-events: none;
          z-index: -1; /* behind the header's buttons, over the page */
        }
        .hd-p {
          position: absolute;
          top: 0;
          opacity: 0.85;
          will-change: transform;
          animation: hd-fall linear infinite;
          filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.25));
        }
        .hd-particles--rise .hd-p {
          animation-name: hd-rise;
        }
        @keyframes hd-fall {
          0% {
            transform: translate3d(0, -40px, 0) rotate(0deg);
          }
          50% {
            transform: translate3d(var(--sway), 50vh, 0) rotate(calc(var(--spin) / 2));
          }
          100% {
            transform: translate3d(0, 105vh, 0) rotate(var(--spin));
          }
        }
        @keyframes hd-rise {
          0% {
            transform: translate3d(0, 105vh, 0) rotate(-10deg);
          }
          50% {
            transform: translate3d(var(--sway), 50vh, 0) rotate(10deg);
          }
          100% {
            transform: translate3d(0, -40px, 0) rotate(-10deg);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .hd-particles {
            display: none;
          }
          .hd-bulb {
            animation: none;
          }
        }
      `}</style>
    </>
  );
}
