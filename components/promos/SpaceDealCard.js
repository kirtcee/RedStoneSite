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
// Reading order: the stacked "2 + 8" on the left, the UFO lifting the food,
// then the deal name, price and Order Now at the bottom.
//
// Fills its box (the home page's 341x254 tile, about 4:3) and scales with it
// (cqw = percent of the card's width). Movement stops for reduced motion.
import Link from "next/link";
import { findDealById } from "../../utils/dealCatalog";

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

      {/* tractor beam, then the food floating in it, then the UFO on top */}
      {/* the cone is clipped to a trapezoid, then the whole thing is blurred,
          which gives it soft edges; particles sit in their own unblurred layer */}
      <div className="space-beam" aria-hidden="true">
        <div className="space-beam__cone">
          <div className="space-beam__rays" />
        </div>
      </div>
      <div className="space-beam space-beam--dots" aria-hidden="true">
        {[12, 28, 41, 55, 63, 74, 86, 35, 50, 68].map((x, i) => (
          <span key={i} className="space-beam__dot" style={{ left: `${x}%`, animationDelay: `${-i * 0.55}s`, animationDuration: `${3.2 + (i % 4) * 0.7}s` }} />
        ))}
      </div>
      <div className="space-food" aria-hidden="true">
        <img className="space-food__pizza space-food__pizza--back" src="/images/pizzas/angled/hawaiian.webp" alt="" />
        <img className="space-food__pizza space-food__pizza--front" src="/images/pizzas/angled/pepperoni.webp" alt="" />
        <img className="space-food__wings" src="/images/wings/plate-8.webp" alt="" />
      </div>
      <div className="space-ufo" aria-hidden="true">
        <div className="space-ufo__flare" />
        <svg viewBox="0 0 200 90">
          <defs>
            {/* chrome: sky reflection on top, dark horizon band, bright floor */}
            <linearGradient id="sp-chrome" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f4f7ff" />
              <stop offset="0.28" stopColor="#b9c3dd" />
              <stop offset="0.46" stopColor="#4a4f68" />
              <stop offset="0.52" stopColor="#1a1c2a" />
              <stop offset="0.58" stopColor="#8d96b4" />
              <stop offset="0.8" stopColor="#e5e9f5" />
              <stop offset="1" stopColor="#6c7493" />
            </linearGradient>
            <linearGradient id="sp-chrome-side" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#000" stopOpacity="0.45" />
              <stop offset="0.35" stopColor="#000" stopOpacity="0" />
              <stop offset="0.7" stopColor="#fff" stopOpacity="0.25" />
              <stop offset="1" stopColor="#000" stopOpacity="0.35" />
            </linearGradient>
            <radialGradient id="sp-dome" cx="0.38" cy="0.3" r="0.75">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.25" stopColor="#c7f6ff" />
              <stop offset="0.6" stopColor="#42dfff" stopOpacity="0.85" />
              <stop offset="1" stopColor="#241044" stopOpacity="0.9" />
            </radialGradient>
            {/* brushed metal streaks laid over the chrome */}
            <pattern id="sp-brushed" patternUnits="userSpaceOnUse" width="200" height="50">
              <image href="/images/promos/brushed-metal.webp" width="200" height="50" preserveAspectRatio="none" />
            </pattern>
            {/* dome: sky reflected on top, galaxy colours in the glass, shaded underneath */}
            <linearGradient id="sp-dome-shade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="0.55" stopColor="#241044" stopOpacity="0" />
              <stop offset="1" stopColor="#05050c" stopOpacity="0.7" />
            </linearGradient>
            <linearGradient id="sp-dome-env" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#f04ac4" stopOpacity="0.35" />
              <stop offset="0.45" stopColor="#f04ac4" stopOpacity="0" />
              <stop offset="0.7" stopColor="#76ff41" stopOpacity="0" />
              <stop offset="1" stopColor="#76ff41" stopOpacity="0.3" />
            </linearGradient>
            <radialGradient id="sp-source" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="0.35" stopColor="#c7f6ff" stopOpacity="0.9" />
              <stop offset="1" stopColor="#42dfff" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="sp-under" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2a2d40" />
              <stop offset="1" stopColor="#0c0d16" />
            </linearGradient>
          </defs>
          {/* dome: base colour, coloured environment reflections, shading, a
              curved window reflection and a sharp highlight */}
          <ellipse cx="100" cy="34" rx="36" ry="27" fill="url(#sp-dome)" />
          <ellipse cx="100" cy="34" rx="36" ry="27" fill="url(#sp-dome-env)" />
          <ellipse cx="100" cy="34" rx="36" ry="27" fill="url(#sp-dome-shade)" />
          <path d="M72 30 Q86 12 112 13" stroke="#ffffff" strokeWidth="3" fill="none" opacity="0.55" strokeLinecap="round" />
          <ellipse cx="86" cy="21" rx="7" ry="3.5" fill="#fff" opacity="0.9" />
          {/* underside, then the chrome disc */}
          <ellipse cx="100" cy="58" rx="74" ry="16" fill="url(#sp-under)" />
          <ellipse cx="100" cy="50" rx="96" ry="18" fill="url(#sp-chrome)" />
          <ellipse cx="100" cy="50" rx="96" ry="18" fill="url(#sp-brushed)" opacity="0.32" style={{ mixBlendMode: "overlay" }} />
          <ellipse cx="100" cy="50" rx="96" ry="18" fill="url(#sp-chrome-side)" />
          {/* planet glow reflected along the lower rim */}
          <path d="M14 56 Q100 74 186 56" stroke="#76ff41" strokeWidth="1.2" fill="none" opacity="0.45" />
          <path d="M20 58 Q100 72 180 58" stroke="#f04ac4" strokeWidth="0.9" fill="none" opacity="0.35" />
          <path d="M8 47 Q100 30 192 47" stroke="#fff" strokeWidth="1.6" fill="none" opacity="0.9" />
          {/* lights underneath */}
          {/* bright light source directly underneath, where the beam starts */}
          <ellipse cx="100" cy="68" rx="26" ry="8" fill="url(#sp-source)" />
          {[38, 62, 86, 114, 138, 162].map((x, i) => (
            <circle key={x} className="space-ufo__light" cx={x} cy={60 + (i === 0 || i === 5 ? -2 : 0)} r="3.4" style={{ animationDelay: `${i * 0.22}s` }} />
          ))}
        </svg>
      </div>

      {/* 1. stacked "2 + 8" in a metallic capsule */}
      <div className="space-capsule" aria-hidden="true">
        <span className="space-big">2</span>
        <span className="space-big space-big--plus">+</span>
        <span className="space-big">8</span>
        <Sparkle className="space-spark space-spark--a" />
        <Sparkle className="space-spark space-spark--b" />
      </div>

      {/* film grain over everything, to tie the photo food and drawn parts together */}
      <div className="space-grain" aria-hidden="true" />

      {/* 2. the deal */}
      <div className="space-info">
        <h2 className="space-name">
          <span>2 Medium Pizzas</span>
          <span>+ 8 Wings</span>
        </h2>
        <div className="space-row">
          <div className="space-price">
            ${price}
            <Sparkle className="space-spark space-spark--c" />
          </div>
          <Link href={`/coupons?deal=${DEAL_ID}`} className="space-btn">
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
          background: linear-gradient(0deg, rgba(5, 5, 12, 0.85) 0%, rgba(5, 5, 12, 0.55) 22%, rgba(5, 5, 12, 0) 42%);
        }

        /* ---- UFO ---- */
        .space-ufo {
          position: absolute;
          right: 2%;
          top: 1.5%;
          width: 46cqw;
          transform: rotate(-8deg);
          animation: space-hover 5s ease-in-out infinite;
        }
        .space-ufo svg {
          position: relative;
          display: block;
          width: 100%;
          height: auto;
          filter: drop-shadow(0 0.8cqw 1.2cqw rgba(0, 0, 0, 0.6));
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
        .space-ufo__light {
          fill: #9ff4ff;
          filter: drop-shadow(0 0 3px #42dfff) drop-shadow(0 0 6px #76ff41);
          animation: space-blink 1.8s ease-in-out infinite;
        }
        @keyframes space-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.45; }
        }
        @keyframes space-hover {
          0%, 100% { transform: rotate(-8deg) translateY(0); }
          50% { transform: rotate(-8deg) translateY(-0.8cqw); }
        }

        /* ---- tractor beam: soft-edged cone, vertical rays, particles,
           brightest right under the UFO ---- */
        .space-beam {
          position: absolute;
          right: 0%;
          top: 13cqw;
          width: 56cqw;
          height: 50cqw;
          filter: blur(0.9cqw); /* soft edges */
          mix-blend-mode: screen;
          -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 65%, transparent 100%);
          mask-image: linear-gradient(180deg, #000 0%, #000 65%, transparent 100%);
        }
        .space-beam--dots {
          filter: none;
        }
        .space-beam__cone {
          position: absolute;
          inset: 0;
          clip-path: polygon(38% 0, 62% 0, 100% 100%, 0 100%);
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
          right: 11%;
          top: 15cqw;
          width: 37cqw;
          height: 38cqw;
          animation: space-lift 5s ease-in-out infinite;
        }
        .space-food img {
          position: absolute;
          height: auto;
          user-select: none;
          /* rim light: cyan from the beam above-left, purple from below-right,
             plus a soft shadow far below so they float rather than sit */
          filter: drop-shadow(-0.25cqw -0.25cqw 0.15cqw rgba(66, 223, 255, 0.75)) drop-shadow(0.3cqw 0.35cqw 0.2cqw rgba(104, 49, 166, 0.8))
            drop-shadow(0 0 1.2cqw rgba(66, 223, 255, 0.35)) drop-shadow(0 2.6cqw 2cqw rgba(0, 0, 0, 0.5));
        }
        .space-food__pizza--back { right: 0; top: 0; width: 74%; transform: rotate(6deg); }
        .space-food__pizza--front { left: 0; top: 20%; width: 78%; transform: rotate(-5deg); }
        .space-food__wings { left: 18%; top: 57%; width: 58%; transform: rotate(4deg); }
        @keyframes space-lift {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-1.1cqw); }
        }

        /* ---- "2 + 8" capsule: metallic outline, dark glass inside ---- */
        .space-capsule {
          position: absolute;
          left: 4%;
          top: 6%;
          bottom: 6%;
          width: 17cqw;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: space-evenly;
          border-radius: 999px;
          background: linear-gradient(180deg, rgba(5, 5, 12, 0.32), rgba(36, 16, 68, 0.28));
          box-shadow: 0 0 2cqw rgba(66, 223, 255, 0.18), inset 0 0.6cqw 1cqw rgba(255, 255, 255, 0.12),
            inset 0.8cqw 0 1.2cqw rgba(255, 255, 255, 0.06);
          backdrop-filter: blur(0.35cqw) saturate(1.2); /* smoked glass: the galaxy shows through, softened */
        }
        /* reflective metallic outline (only the ring: the middle stays glass) */
        .space-capsule::before {
          content: "";
          position: absolute;
          inset: 0;
          padding: 0.55cqw;
          border-radius: inherit;
          background: linear-gradient(160deg, #ffffff 0%, #8f97b8 22%, #2a2d40 40%, #e5e9f5 55%, #42dfff 70%, #f04ac4 85%, #ffffff 100%);
          -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
          -webkit-mask-composite: xor;
          mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
          pointer-events: none;
        }
        .space-big {
          position: relative;
          font-size: 21.8cqw; /* +15% */
          line-height: 0.9;
          background: var(--chrome);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          -webkit-text-stroke: 0.22cqw rgba(255, 255, 255, 0.85);
          filter: drop-shadow(0 0.5cqw 0.5cqw rgba(0, 0, 0, 0.65));
        }
        .space-big--plus {
          font-size: 9cqw;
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
        .space :global(.space-spark--a) { right: 8%; top: 14%; }
        .space :global(.space-spark--b) { left: 6%; bottom: 20%; width: 3.2cqw; height: 3.2cqw; animation-delay: -1.2s; }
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
          left: 26%;
          right: 3.5%;
          bottom: 5%;
        }
        /* wide, futuristic lettering with a subtle metal finish */
        .space-name {
          margin: 0 0 1.4cqw;
          display: flex;
          flex-direction: column;
          font-family: "Promo Michroma", var(--font-display);
          font-size: 4.1cqw;
          font-weight: 400;
          line-height: 1.25;
          letter-spacing: 0.04em;
          -webkit-text-stroke: 0.22cqw #ffffff; /* Michroma only comes in one weight: the stroke makes it heavier */
          paint-order: stroke fill;
          background: linear-gradient(180deg, #ffffff 0%, #e5e9f5 45%, #9aa3c4 60%, #ffffff 100%);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          filter: drop-shadow(0 0.3cqw 0.4cqw rgba(0, 0, 0, 0.8));
        }
        .space-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 2cqw;
        }
        .space-price {
          position: relative;
          font-size: 12.5cqw;
          line-height: 0.95;
          background: var(--chrome);
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          -webkit-text-stroke: 0.2cqw rgba(255, 255, 255, 0.8);
          filter: drop-shadow(0 0.5cqw 0.6cqw rgba(0, 0, 0, 0.7));
        }
        /* dark glossy button with a thin iridescent border */
        .space :global(.space-btn) {
          flex: 0 0 auto;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 1.9cqw 3.6cqw;
          border: 0.4cqw solid transparent;
          border-radius: 999px;
          background:
            linear-gradient(180deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0) 48%) padding-box,
            linear-gradient(180deg, #1b1630, #05050c) padding-box,
            linear-gradient(90deg, #42dfff, #f04ac4, #76ff41, #42dfff) border-box;
          color: #fff;
          font-family: var(--font-display);
          font-size: 3.8cqw;
          line-height: 1;
          letter-spacing: 0.04em;
          text-decoration: none;
          box-shadow: 0 0.8cqw 1.6cqw rgba(0, 0, 0, 0.6), 0 0 1.6cqw rgba(66, 223, 255, 0.25);
          transition: transform 0.12s ease, box-shadow 0.12s ease;
        }
        .space :global(.space-btn:hover),
        .space :global(.space-btn:focus-visible) {
          transform: translateY(-0.2cqw);
          box-shadow: 0 1cqw 1.8cqw rgba(0, 0, 0, 0.6), 0 0 2.4cqw rgba(240, 74, 196, 0.45);
        }
        .space :global(.space-btn:active) {
          transform: translateY(0.2cqw);
        }

        @media (prefers-reduced-motion: reduce) {
          .space-ufo,
          .space-food,
          .space-ufo__light,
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
