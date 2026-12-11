// components/promos/SpaceDealCard.js
//
// Home page promo card for the 2 Medium Pizzas + 8 Wings deal.
// "Cosmic Pizza" art direction: a scene, not a collection of graphics, like
// a Y2K space album cover. A textured galaxy over a real-looking iridescent
// planet (one generated image, public/images/promos/space-bg.webp, made by
// scripts/space-card-bg.py), a tilted chrome UFO with cyan lights, lens
// flare and a soft tractor beam, the two pizzas and the wings floating in
// the beam with coloured light on their edges, and iridescent chrome
// lettering with a few four-point sparkles instead of neon glow.
// Palette: #05050C #241044 #6831A6 #F04AC4 #42DFFF #76FF41 #E5E9F5.
//
// Reading order: the keyhole emblem on the left reads as the deal ("8" in
// the round top with WINGS beside it, "+", "2" in the flared base with
// MEDIUM PIZZAS beside it, the labels on thin lines growing out of the
// outline), the UFO lifting the food, then the price and Order Now.
// Design notes: the Cosmic Pizza design revision manual (Dec 2026).
//
// Fills its box (the home page's 341x254 tile, about 4:3) and scales with it
// (cqw = percent of the card's width). Movement stops for reduced motion.
import Link from "next/link";
import { findDealById } from "../../utils/dealCatalog";
import { KEY_EIGHT, KEY_TWO } from "./spaceKeyDigits";

const DEAL_ID = "twopizzawings";

// four-point star sparkle
function Sparkle({ className }) {
  return (
    <svg className={className} viewBox="0 0 40 40" aria-hidden="true">
      <path d="M20 0 C21.5 14 26 18.5 40 20 C26 21.5 21.5 26 20 40 C18.5 26 14 21.5 0 20 C14 18.5 18.5 14 20 0 Z" fill="#fff" />
    </svg>
  );
}

export default function SpaceDealCard() {
  const deal = findDealById(DEAL_ID);
  const price = ((deal?.price ?? 2999) / 100).toFixed(2);

  return (
    <div className="space">
      {/* the scene: galaxy + planet (one image) */}
      <img className="space-bg" src="/images/promos/space-bg.webp" alt="" aria-hidden="true" />
      {/* the foreground falls into shadow, so the text stays readable */}
      <div className="space-shade" aria-hidden="true" />

      {/* the cone is clipped to a trapezoid, then the whole thing is blurred,
          which gives it soft edges; particles sit in their own unblurred layer */}
      {/* UFO at the back: the beam and the food are drawn over it */}
      <div className="space-ufo" aria-hidden="true">
        <div className="space-ufo__flare" />
        {/* chrome saucer seen from below (public/images/promos/ufo.webp; original in source-photos/ufo.png) */}
        <img className="space-ufo__img" src="/images/promos/ufo.webp" alt="" />
        {/* strong glow right underneath, where the beam starts */}
        <div className="space-ufo__glow" />
      </div>
      {/* soft atmospheric haze around the beam */}
      <div className="space-haze" aria-hidden="true" />
      <div className="space-beam" aria-hidden="true">
        <div className="space-beam__source" />
        <div className="space-beam__cone">
          <div className="space-beam__rays" />
        </div>
      </div>
      <div className="space-beam space-beam--dots" aria-hidden="true">
        {[12, 28, 41, 55, 63, 74, 86, 35, 50, 68, 22, 46, 59, 80, 31, 66].map((x, i) => (
          <span key={i} className="space-beam__dot" style={{ left: `${x}%`, animationDelay: `${-i * 0.55}s`, animationDuration: `${3.2 + (i % 4) * 0.7}s` }} />
        ))}
      </div>
      <div className="space-food" aria-hidden="true">
        {/* both pizzas and the wings as one picture, warped to the beam's cone
            so they look pulled up into the saucer (scripts/space-food.py) */}
        <img className="space-food__stack" src="/images/promos/space-food.webp" alt="" />
      </div>

      {/* 1. The offer as one emblem: "8 WINGS + 2 MEDIUM PIZZAS". A chrome
          keyhole with the 8 in its round top and the 2 in its flared base;
          WINGS and MEDIUM PIZZAS sit beside them on thin tapered lines that
          grow out of the outline (a retro cross-section look). One SVG in
          card units (1 unit = 1cqw), so everything lines up exactly. */}
      <svg className="space-emblem" viewBox="0 0 100 75" aria-hidden="true">
        <defs>
          {/* keyhole rim, connecting lines: the palette, kept bright on the left */}
          <linearGradient id="spaceRim" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.25" stopColor="#c9d0ff" />
            <stop offset="0.45" stopColor="#f4d9ff" />
            <stop offset="0.62" stopColor="#83edff" />
            <stop offset="0.8" stopColor="#f09ee8" />
            <stop offset="1" stopColor="#ffffff" />
          </linearGradient>
          {/* the same fade for all four lines (card units), ending on the shared right edge */}
          <linearGradient id="spaceLine" gradientUnits="userSpaceOnUse" x1="22" y1="0" x2="52.6" y2="0">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#83edff" />
            <stop offset="1" stopColor="#9566fa" stopOpacity="0" />
          </linearGradient>
          {/* the offer: deep blue at the top to icy cyan at the bottom */}
          <linearGradient id="spaceOffer" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3448d9" />
            <stop offset="0.5" stopColor="#4f86f0" />
            <stop offset="1" stopColor="#83edff" />
          </linearGradient>
          <linearGradient id="spaceGlass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="rgba(5,5,12,0.45)" />
            <stop offset="1" stopColor="rgba(36,16,68,0.45)" />
          </linearGradient>
          <filter id="spaceShadow" x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow dx="0" dy="0.45" stdDeviation="0.4" floodColor="#000" floodOpacity="0.65" />
          </filter>
        </defs>

        {/* connecting lines (behind the outline, so they grow out of it) */}
        <g fill="url(#spaceLine)">
          {/* each pair: a heavier line, then a lighter one 1.6 below; both
              pairs the same thickness, spacing, fade and end */}
          <polygon points="24,19.25 52.6,19.7 52.6,19.9 24,20.35" />
          <polygon points="23,21.1 50,21.35 50,21.45 23,21.7" />
          <polygon points="24,52.65 52.6,53.1 52.6,53.3 24,53.75" />
          {/* carries on the keyhole's bottom edge, starting where the corner rounds off */}
          <polygon points="21.6,54.5 50,54.75 50,54.85 21.6,55.1" />
        </g>

        <g transform="translate(4 4)">
          <path
            d="M 6.77 20.5 A 10.4 10.4 0 1 1 15.23 20.5 L 20.2 48.4 Q 20.5 50.8 18.2 50.8 L 3.8 50.8 Q 1.5 50.8 1.8 48.4 Z"
            fill="url(#spaceGlass)"
            stroke="url(#spaceRim)"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          {/* the 8 in the round top, the 2 in the flared base (scripts/space-keyhole-digits.py) */}
          <g fill="url(#spaceOffer)" stroke="#f4fbff" strokeWidth="0.2" strokeLinejoin="round" filter="url(#spaceShadow)">
            <path d={KEY_EIGHT} />
            <path d={KEY_TWO} />
            <text x="11" y="25.2" className="space-emblem__plus" textAnchor="middle" dominantBaseline="central">
              +
            </text>
          </g>
        </g>

        {/* labels: WINGS centred on the circle; MEDIUM over PIZZAS, PIZZAS
            stretched to MEDIUM's width and sitting on the 2's baseline; all
            three end on the same right edge */}
        <g fill="url(#spaceOffer)" stroke="#f4fbff" strokeWidth="0.2" strokeLinejoin="round" filter="url(#spaceShadow)" className="space-emblem__label">
          <text x="25.6" y="18.1" fontSize="8.1" textLength="27" lengthAdjust="spacingAndGlyphs">
            WINGS
          </text>
          <text x="24.6" y="45.9" fontSize="6.4" textLength="28" lengthAdjust="spacingAndGlyphs">
            MEDIUM
          </text>
          <text x="24.6" y="52" fontSize="6.4" textLength="28" lengthAdjust="spacingAndGlyphs">
            PIZZAS
          </text>
        </g>
      </svg>
      <Sparkle className="space-spark space-spark--a" />
      <Sparkle className="space-spark space-spark--b" />
      <Sparkle className="space-spark space-spark--d" />

      {/* film grain over everything, to tie the photo food and drawn parts together */}
      <div className="space-grain" aria-hidden="true" />

      {/* 2. the deal */}
      <div className="space-info">
        {/* the keyhole says it visually; this is for screen readers */}
        <h2 className="space-name">8 Wings + 2 Medium Pizzas</h2>
        <div className="space-row">
          <div className="space-price">
            ${price}
            <Sparkle className="space-spark space-spark--c" />
          </div>
          <Link href={`/coupons?deal=${DEAL_ID}`} className="space-btn" aria-label={`Order now: 8 wings and 2 medium pizzas for $${price}`}>
            Order Now
          </Link>
        </div>
      </div>

      <style jsx>{`
        .space {
          --black: #05050c;
          --deep: #241044;
          --purple: #6831a6;
          --pink: #f04ac4;
          --cyan: #42dfff;
          --green: #76ff41;
          --white: #e5e9f5;
          /* iridescent chrome for the big lettering */
          --chrome: linear-gradient(
            180deg,
            #ffffff 0%,
            #e5e9f5 20%,
            #a99be0 38%,
            #241044 48%,
            #ffffff 52%,
            #42dfff 64%,
            #f04ac4 80%,
            #76ff41 94%,
            #e5e9f5 100%
          );
          /* the price, top to bottom: lavender highlight, violet, deep blue, icy cyan, soft pink */
          --rainbow-rub: linear-gradient(180deg, #f4d9ff 0%, #9566fa 28%, #3448d9 52%, #83edff 76%, #f09ee8 100%);
          container-type: inline-size;
          position: absolute;
          inset: 0;
          overflow: hidden;
          background: var(--black);
          font-family: var(--font-display);
          text-transform: uppercase;
          color: #fff;
        }
        .space-bg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
          object-position: 50% 50%;
          user-select: none;
        }

        .space-shade {
          position: absolute;
          inset: 0;
          background:
            /* a little darker over the planet's edge behind MEDIUM PIZZAS */
            radial-gradient(22% 13% at 39% 64%, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0) 100%),
            linear-gradient(0deg, rgba(5, 5, 12, 0.85) 0%, rgba(5, 5, 12, 0.55) 22%, rgba(5, 5, 12, 0) 42%);
        }

        /* ---- UFO ---- */
        .space-ufo {
          position: absolute;
          right: 3%;
          top: 0.5%;
          width: 44cqw;
          transform: rotate(var(--tilt));
          animation: space-hover 5s ease-in-out infinite;
        }
        .space-ufo__img {
          position: relative;
          display: block;
          width: 100%;
          height: auto;
          filter: drop-shadow(0 0.8cqw 1.2cqw rgba(0, 0, 0, 0.6));
          user-select: none;
        }
        .space-ufo__glow {
          position: absolute;
          left: 50%;
          top: 62%;
          width: 56%;
          height: 40%;
          transform: translateX(-50%);
          background: radial-gradient(closest-side, rgba(255, 255, 255, 0.9), rgba(66, 223, 255, 0.55) 45%, transparent 100%);
          filter: blur(0.8cqw);
          mix-blend-mode: screen;
          pointer-events: none;
        }
        /* backlight and lens flare behind the saucer */
        .space-ufo__flare {
          position: absolute;
          left: 50%;
          top: 38%;
          width: 120%;
          height: 70%;
          transform: translate(-50%, -50%);
          background:
            radial-gradient(closest-side, rgba(255, 255, 255, 0.55), rgba(66, 223, 255, 0.25) 40%, transparent 72%),
            linear-gradient(90deg, transparent 0%, rgba(229, 233, 245, 0.55) 50%, transparent 100%) center / 100% 0.35cqw no-repeat;
          filter: blur(0.4cqw);
          pointer-events: none;
        }
        .space-ufo__glow {
          animation: space-blink 2.6s ease-in-out infinite;
        }
        @keyframes space-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.7; }
        }
        @keyframes space-hover {
          0%, 100% { transform: rotate(var(--tilt)) translateY(0); }
          50% { transform: rotate(var(--tilt)) translateY(-0.8cqw); }
        }

        /* ---- tractor beam: soft-edged cone, vertical rays, particles,
           brightest right under the UFO ---- */
        /* The beam starts at the centre of the UFO's underside (--beam-x,
           --beam-y, measured from the UFO picture: 50% across, 77% down) and
           tilts with the saucer (--tilt) so it comes straight out of it. */
        .space {
          --tilt: 7deg; /* saucer leans left, so the beam angles down-left over the food */
          --beam-x: 74.6cqw;
          --beam-y: 15.6cqw;
        }
        .space-beam {
          position: absolute;
          left: calc(var(--beam-x) - 28cqw);
          top: var(--beam-y);
          width: 56cqw;
          height: 50cqw;
          transform: rotate(var(--tilt));
          transform-origin: 50% 0;
          filter: blur(0.9cqw); /* soft edges */
          mix-blend-mode: screen;
          /* fades in at the top (flows out of the light) and out at the bottom */
          -webkit-mask-image: linear-gradient(180deg, transparent 0%, #000 14%, #000 62%, transparent 100%);
          mask-image: linear-gradient(180deg, transparent 0%, #000 14%, #000 62%, transparent 100%);
        }
        /* glow pooling under the saucer that the beam grows out of */
        .space-beam__source {
          position: absolute;
          left: 50%;
          top: -2cqw;
          width: 20cqw;
          height: 9cqw;
          transform: translateX(-50%);
          background: radial-gradient(closest-side, rgba(255, 255, 255, 0.95), rgba(199, 246, 255, 0.55) 50%, transparent 100%);
        }
        .space-beam--dots {
          filter: none;
        }
        .space-haze {
          position: absolute;
          left: calc(var(--beam-x) - 35cqw);
          top: calc(var(--beam-y) + 1cqw);
          width: 70cqw;
          height: 48cqw;
          background: radial-gradient(50% 60% at 50% 35%, rgba(66, 223, 255, 0.22), rgba(104, 49, 166, 0.16) 50%, transparent 80%);
          filter: blur(2.5cqw);
          mix-blend-mode: screen;
          pointer-events: none;
        }
        .space-beam__cone {
          position: absolute;
          inset: 0;
          clip-path: polygon(41% 0, 59% 0, 100% 100%, 0 100%);
          background:
            radial-gradient(40% 18% at 50% 0%, rgba(255, 255, 255, 1), rgba(199, 246, 255, 0.6) 50%, transparent 100%),
            linear-gradient(90deg, rgba(66, 223, 255, 0.15) 0%, rgba(66, 223, 255, 0.6) 25%, rgba(229, 233, 245, 0.75) 50%, rgba(66, 223, 255, 0.6) 75%, rgba(66, 223, 255, 0.15) 100%);
        }
        .space-beam__rays {
          position: absolute;
          inset: 0;
          background: repeating-linear-gradient(
            90deg,
            rgba(229, 233, 245, 0) 0,
            rgba(229, 233, 245, 0.35) 1.2cqw,
            rgba(229, 233, 245, 0) 2.4cqw,
            rgba(66, 223, 255, 0.25) 3.4cqw,
            rgba(229, 233, 245, 0) 4.6cqw
          );
          filter: blur(0.25cqw);
          animation: space-rays 4s ease-in-out infinite alternate;
        }
        @keyframes space-rays {
          from { opacity: 0.6; transform: translateX(-0.6cqw); }
          to { opacity: 1; transform: translateX(0.6cqw); }
        }
        .space-beam__dot {
          position: absolute;
          bottom: 0;
          width: 0.55cqw;
          height: 0.55cqw;
          border-radius: 50%;
          background: #fff;
          box-shadow: 0 0 0.8cqw #42dfff;
          animation: space-rise linear infinite;
        }
        @keyframes space-rise {
          from { transform: translateY(0); opacity: 0; }
          15% { opacity: 1; }
          to { transform: translateY(-40cqw); opacity: 0; }
        }

        /* ---- the food floating in the beam, lit by it ---- */
        .space-food {
          position: absolute;
          right: 7.2%; /* 10% bigger than before, same centre under the beam */
          top: 15cqw;
          width: 40.7cqw;
          height: 41.8cqw;
          animation: space-lift 5s ease-in-out infinite;
        }
        .space-food img {
          position: absolute;
          height: auto;
          user-select: none;
          /* rim light: cyan from the beam above-left, purple from below-right,
             plus a soft shadow far below so they float rather than sit */
          /* the beam's cool light: slightly bluer and a touch less contrasty,
             like the scene's lighting, not studio lighting */
          filter: saturate(0.92) brightness(0.96) hue-rotate(-4deg)
            drop-shadow(0 0 0.12cqw rgba(199, 246, 255, 0.9))
            drop-shadow(-0.3cqw -0.3cqw 0.25cqw rgba(66, 223, 255, 0.7)) drop-shadow(0.35cqw 0.4cqw 0.3cqw rgba(104, 49, 166, 0.8))
            drop-shadow(0 0 1.4cqw rgba(66, 223, 255, 0.35)) drop-shadow(0 2.6cqw 2cqw rgba(0, 0, 0, 0.5));
        }
        .space-food__stack { left: 0; top: -4cqw; width: 100%; } /* 4cqw margin on top, see scripts/space-food.py */
        @keyframes space-lift {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-1.1cqw); }
        }

        /* ---- the offer emblem (units = cqw) ---- */
        .space-emblem {
          position: absolute;
          left: 0;
          top: 0;
          width: 100cqw;
          height: 75cqw;
          overflow: visible;
          pointer-events: none;
          filter: drop-shadow(0 0 1.4cqw rgba(131, 237, 255, 0.2));
        }
        .space-emblem text {
          font-family: var(--font-display);
          text-transform: uppercase;
        }
        .space-emblem__plus {
          font-size: 7.7px; /* SVG units: about 20% bigger than before */
        }

        /* four-point sparkles on the lettering (instead of heavy glow) */
        .space :global(.space-spark) {
          position: absolute;
          width: 4.6cqw;
          height: 4.6cqw;
          filter: drop-shadow(0 0 0.6cqw #fff) drop-shadow(0 0 1.2cqw #42dfff);
          animation: space-twinkle 3s ease-in-out infinite;
          pointer-events: none;
        }
        .space :global(.space-spark--a) { left: 21.6cqw; top: 3.2cqw; }
        .space :global(.space-spark--b) { left: 2.4cqw; top: 49cqw; width: 3.2cqw; height: 3.2cqw; animation-delay: -1.2s; }
        /* at the end of the line under WINGS */
        .space :global(.space-spark--d) { left: 49.8cqw; top: 18.1cqw; width: 3.4cqw; height: 3.4cqw; animation-delay: -0.6s; }
        .space :global(.space-spark--c) { right: -2.6cqw; top: -1.2cqw; animation-delay: -2s; }
        @keyframes space-twinkle {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(0.6); opacity: 0.6; }
        }

        .space-grain {
          position: absolute;
          inset: 0;
          background: url(/images/promos/grain.png) repeat;
          background-size: 128px 128px;
          mix-blend-mode: overlay;
          opacity: 0.22;
          pointer-events: none;
        }

        /* ---- the deal ---- */
        .space-info {
          position: absolute;
          left: 4%;
          right: 4%;
          bottom: 3.5%;
        }
        /* "2 Medium Pizzas + 8 Wings": Red Stone Face, solid off-white (not
           chrome like the price), opened-up spacing, a faint cyan glow and a
           forward slant so it reads as moving */
        .space-name {
          position: absolute;
          width: 1px;
          height: 1px;
          overflow: hidden;
          clip: rect(0 0 0 0);
          white-space: nowrap;
        }
        .space-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 2cqw;
        }
        .space-price {
          position: relative;
          font-size: 14cqw;
          line-height: 0.95;
          background: var(--rainbow-rub);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          -webkit-text-stroke: 0.22cqw #ffffff;
          transform: scaleX(1.06); /* a touch wider, to anchor the left column */
          transform-origin: left center;
          /* clean dark-purple extrusion, then one soft shadow */
          filter: drop-shadow(0 0.35cqw 0 #241044) drop-shadow(0 0.25cqw 0 #120826) drop-shadow(0 0.8cqw 0.8cqw rgba(0, 0, 0, 0.75));
        }
        /* dark glossy button with a thin iridescent border */
        .space :global(.space-btn) {
          position: relative;
          top: -0.8cqw; /* lifted so its middle lines up with the price digits */
          flex: 0 0 auto;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 2.2cqw 4.4cqw;
          border: 0.4cqw solid transparent;
          border-radius: 999px;
          background:
            linear-gradient(180deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0) 45%) padding-box,
            linear-gradient(180deg, #0d0a18, #020205) padding-box,
            linear-gradient(110deg, #ffffff 0%, #83edff 18%, #3448d9 34%, #9566fa 50%, #f4d9ff 62%, #f09ee8 78%, #83edff 92%, #ffffff 100%) border-box;
          color: #fff;
          font-family: var(--font-display);
          font-size: 4.5cqw;
          line-height: 1;
          letter-spacing: 0.04em;
          text-decoration: none;
          box-shadow: inset 0 0 1.4cqw rgba(66, 223, 255, 0.28), inset 0 0.25cqw 0.3cqw rgba(255, 255, 255, 0.12),
            0 0.8cqw 1.6cqw rgba(0, 0, 0, 0.6), 0 0 1.6cqw rgba(66, 223, 255, 0.25);
          transition: transform 0.12s ease, box-shadow 0.12s ease;
        }
        .space :global(.space-btn:hover),
        .space :global(.space-btn:focus-visible) {
          transform: translateY(-0.2cqw);
          /* a soft blue glow inside, plus the lift */
          box-shadow: inset 0 0 2.2cqw rgba(131, 237, 255, 0.45), inset 0 0.25cqw 0.3cqw rgba(255, 255, 255, 0.16),
            0 1cqw 1.8cqw rgba(0, 0, 0, 0.6), 0 0 2.4cqw rgba(131, 237, 255, 0.35);
        }
        .space :global(.space-btn:focus-visible) {
          outline: 0.5cqw solid #83edff;
          outline-offset: 0.5cqw;
        }
        .space :global(.space-btn:active) {
          transform: translateY(0.2cqw);
        }

        @media (prefers-reduced-motion: reduce) {
          .space-ufo,
          .space-food,
          .space-ufo__glow,
          .space-beam__rays,
          .space-beam__dot,
          .space :global(.space-spark) {
            animation: none;
          }
        }
      `}</style>
    </div>
  );
}
