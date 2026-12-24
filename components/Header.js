// components/Header.js
import useBackToClose from "../hooks/useBackToClose";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { CartToggle, useCart } from "./CartSystem";
import CarryoutIcon from "../public/carryoutRSP.svg";
import DeliveryIcon from "../public/deliveryRSP.svg";
import HomeIcon from "../public/homeRSP.svg";
import StoreLogo from "../public/storelogoRSP.svg";
import HeaderOrnaments from "./HeaderOrnaments";
import HolidayDecor, { CART_ICONS, useHolidayTheme } from "./HolidayDecor";
import OrderSettingsAside from "./OrderSettingsAside";
import { dealSections } from "../utils/dealCatalog";

/**
 * Paths that switch the top-nav into "menu mode"
 */
const MENU_MODE_PATHS = ["/order", "/menu"];

const buildMenuUrl = (q) => {
  const usp = new URLSearchParams();
  if (q.tab) usp.set("tab", q.tab);
  if (q.sub) usp.set("sub", q.sub);
  const qs = usp.toString();
  return `/menu${qs ? "?" + qs : ""}`;
};

const formatAddressFull = (addr) => {
  if (!addr) return "";
  if (typeof addr === "string") return addr;

  const { street, suite, city, province, postal } = addr;
  const parts = [
    street,
    suite ? `Unit ${suite}` : "",
    city && province ? `${city}, ${province}` : city || province,
    postal,
  ];
  return parts.filter(Boolean).join(", ");
};

export default function Header() {
  const router = useRouter();
  const { service, deliveryAddress, openServiceGate } = useCart();

  const tab = (router.query.tab || "").toString();
  const sub = (router.query.sub || "").toString();

  const inMenuMode = useMemo(() => {
    const p = router.pathname || "";
    return MENU_MODE_PATHS.some((base) => p.startsWith(base));
  }, [router.pathname]);

  // Opening a menu section/category starts at the top. Jump there FIRST, then
  // switch the content: if the new content drew while still scrolled down
  // and the jump came after, iPhone Safari briefly lost the sticky header.
  const goMenu = (q) => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    router.push(buildMenuUrl(q), undefined, { scroll: false });
  };

  const homeNav = [
    { key: "order", label: "ORDER\nONLINE", onClick: () => router.push("/order") },
    { key: "menu", label: "MENU", onClick: () => router.push("/menu") },
    { key: "deals", label: "DEALS", onClick: () => router.push("/coupons") },
    // Pizza Calculator is hidden for launch (see redirects in next.config.js)
    { key: "contact", label: "CONTACT", onClick: () => router.push("/contact") },
  ];

  const menuNav = [
    {
      key: "home",
      label: "HOME",
      onClick: () => router.push("/"),
    },
    { key: "deals", label: "DEALS", onClick: () => router.push("/coupons") },
    {
      key: "entrees",
      label: "ENTRÉES",
      onClick: () =>
        goMenu({ tab: "entrees" }),
    },
    {
      key: "sides",
      label: "SIDES",
      onClick: () =>
        goMenu({ tab: "sides", sub: "all" }),
    },
    {
      key: "drinks",
      label: "DRINKS",
      onClick: () =>
        goMenu({ tab: "drinks" }),
    },
    {
      key: "combos",
      label: "COMBOS",
      onClick: () =>
        goMenu({ tab: "entrees", sub: "combos" }),
    },
  ];

  const activeTopKey = useMemo(() => {
    const p = router.pathname || "/";
    if (inMenuMode) {
      if (tab === "sides") return "sides";
      if (tab === "drinks") return "drinks";
      if (sub === "combos") return "combos";
      if (p.startsWith("/order")) return "entrees";
      return "entrees";
    } else {
      if (p.startsWith("/order")) return "order";
      if (p.startsWith("/menu")) return "menu";
      if (p.startsWith("/coupons")) return "deals";
      if (p.startsWith("/pizza-calculator")) return "calculator";
      if (p.startsWith("/contact")) return "contact";
      return "";
    }
  }, [inMenuMode, router.pathname, tab, sub]);

  const showSubheader =
    (inMenuMode && ["entrees", "sides", "drinks", "combos"].includes(activeTopKey)) ||
    activeTopKey === "deals";

  const subnav = useMemo(() => {
    if (activeTopKey === "deals") {
      // Same sticky-subheader treatment as /order and /menu, but scoped to
      // /coupons: one tab per dealSections group, scrolling to that
      // section's anchor on the page rather than routing to /menu.
      return dealSections.map((sec, i) => ({
        key: `deal-${i}`,
        label: sec.type.toUpperCase(),
        anchor: `deal-section-${i}`,
      }));
    }
    if (activeTopKey === "entrees") {
      return [
        { key: "all", label: "VIEW ALL", qp: { tab: "entrees" } },
        { key: "build", label: "BUILD YOUR OWN PIZZA", qp: { tab: "entrees", sub: "build" } },
        { key: "signature", label: "SIGNATURE PIZZAS", qp: { tab: "entrees", sub: "signature" } },
        { key: "specialty", label: "SPECIALTY PIZZAS", qp: { tab: "entrees", sub: "specialty" } },
        { key: "wings", label: "WINGS", qp: { tab: "entrees", sub: "wings" } },
        { key: "special", label: "SPECIAL MENU", qp: { tab: "entrees", sub: "special" } },
      ];
    }
    if (activeTopKey === "sides") {
      return [
        { key: "all", label: "VIEW ALL", qp: { tab: "sides", sub: "all" } },
        { key: "sides", label: "SIDES", qp: { tab: "sides", sub: "sides" } },
        { key: "wings", label: "WINGS", qp: { tab: "sides", sub: "wings" } },
        { key: "drinks", label: "DRINKS & DIPS", qp: { tab: "drinks" } },
      ];
    }
    if (activeTopKey === "drinks") {
      return [{ key: "all", label: "VIEW ALL", qp: { tab: "drinks" } }];
    }
    if (activeTopKey === "combos") {
      return [
        {
          key: "all",
          label: "VIEW ALL COMBOS",
          qp: { tab: "entrees", sub: "combos" },
        },
      ];
    }
    return [];
  }, [activeTopKey]);

  const activeSubKey = useMemo(() => {
    if (!showSubheader) return "";
    if (activeTopKey === "deals") return ""; // anchor tabs, not a routed "current" tab
    const current = sub || "all";
    const match = subnav.find((s) => s.key === current);
    return match ? match.key : "all";
  }, [showSubheader, activeTopKey, sub, subnav]);

  const handleSubnavClick = (s) => {
    if (s.anchor) {
      if (router.pathname !== "/coupons") {
        router.push(`/coupons#${s.anchor}`);
        return;
      }
      document.getElementById(s.anchor)?.scrollIntoView({ behavior: "smooth" });
      return;
    }
    goMenu(s.qp); // new category starts at the top
  };

  const topItems = inMenuMode ? menuNav : homeNav;

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("has-subheader", showSubheader);
      // Menu-category subheader (VIEW ALL / BUILD YOUR OWN PIZZA / ...) is
      // hidden on phones via CSS; the /coupons deal tabs are kept.
      document.documentElement.classList.toggle(
        "has-menu-subheader",
        showSubheader && activeTopKey !== "deals"
      );
    }
  }, [showSubheader, activeTopKey]);

  // /order is technically "menu mode" (so the header nav switches to
  // HOME/ENTRÉES/SIDES.../COMBOS), but its category subnav doesn't fit the
  // single-purpose "pick carryout or delivery" screen it actually shows.
  // Scoped to a CSS class + mobile media query (not a JS width check) so it
  // stays consistent with the rest of this mobile pass and only changes the
  // mobile layout — desktop keeps its current behavior unless asked.
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle(
        "route-order",
        router.pathname === "/order"
      );
    }
  }, [router.pathname]);

  // Mobile hamburger drawer — desktop never sets this true (the toggle button
  // is CSS-hidden above the mobile breakpoint), and any navigation closes it.
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Lets CSS hide the fixed Total/Checkout bar while the drawer is open
  // (it's covered by the drawer anyway) so the drawer gets that space.
  useEffect(() => {
    document.documentElement.classList.toggle("mobile-nav-open", mobileNavOpen);
    return () => document.documentElement.classList.remove("mobile-nav-open");
  }, [mobileNavOpen]);
  useEffect(() => {
    setMobileNavOpen(false);
  }, [router.pathname, tab, sub]);
  // the phone's Back button closes the menu drawer
  useBackToClose(mobileNavOpen, () => setMobileNavOpen(false));

  const carryoutAddressFull = "576 Concession Street";
  const carryoutAddress = carryoutAddressFull;
  // Long addresses: first 16 characters (spaces count), then "...".
  // The full address is still in the chip's aria-label.
  const ADDRESS_CHARS = 16;
  const fullDeliveryAddress = formatAddressFull(deliveryAddress) || "Enter Address";
  const deliveryAddressDisplay =
    fullDeliveryAddress.length > ADDRESS_CHARS
      ? `${fullDeliveryAddress.slice(0, ADDRESS_CHARS).trimEnd()}...`
      : fullDeliveryAddress;

  // Carryout / Delivery chip (icon | separator | two lines of text). Used in
  // the desktop header and the mobile sub-bar below the header.
  const serviceChip = (
    !service ? (
    <span className="carryout-chip" aria-label="Choose Carryout or Delivery">
      <span className="carryout-iconbox" aria-hidden="true">
        <HomeIcon className="carryout-icon" focusable="false" />
      </span>
      <span className="carryout-sep" aria-hidden="true" />
      <span className="carryout-text">
        <span className="carryout-line carryout-line--sm">SELECT</span>
        <span className="carryout-line carryout-line--lg">
          Order Method
        </span>
      </span>
    </span>
  ) : service === "carryout" ? (
    <span
      className="carryout-chip"
      aria-label={`Carryout From ${carryoutAddressFull}`}
    >
      <span className="carryout-iconbox" aria-hidden="true">
        <CarryoutIcon className="carryout-icon" focusable="false" />
      </span>
      <span className="carryout-sep" aria-hidden="true" />
      <span className="carryout-text">
        <span className="carryout-line carryout-line--sm">CARRYOUT FROM</span>
        <span className="carryout-line carryout-line--lg">
          {carryoutAddress}
        </span>
      </span>
    </span>
  ) : (
    <span
      className="carryout-chip"
      aria-label={`Delivery To ${
        formatAddressFull(deliveryAddress) || "Enter Address"
      }`}
    >
      <span className="carryout-iconbox carryout-iconbox--car" aria-hidden="true">
        <DeliveryIcon className="carryout-icon" focusable="false" />
      </span>
      <span className="carryout-sep" aria-hidden="true" />
      <span className="carryout-text">
        <span className="carryout-line carryout-line--sm">DELIVERY TO</span>
        <span className="carryout-line carryout-line--lg">
          {deliveryAddressDisplay}
        </span>
      </span>
    </span>
  )
  );

  // Mobile sub-bar (phones/tablets, where the desktop header nav is hidden):
  // left = "◀ BACK" (or "DEALS" on the main menu page), right = the same
  // carryout/delivery chip as the desktop header, without its border box.
  const showMobileSubbar = ["/menu", "/cart", "/coupons"].some((p) =>
    (router.pathname || "").startsWith(p)
  );
  const isMenuHome =
    router.pathname === "/menu" &&
    (!tab || tab === "entrees") &&
    (!sub || sub === "all");
  // Only use the browser's back if the previous page was on this site;
  // otherwise (e.g. opened from a link) go to the menu.
  const inAppNavCountRef = useRef(0);
  useEffect(() => {
    const onDone = () => { inAppNavCountRef.current += 1; };
    router.events?.on("routeChangeComplete", onDone);
    return () => router.events?.off("routeChangeComplete", onDone);
  }, [router.events]);
  const goBack = () => {
    if (inAppNavCountRef.current > 0) router.back();
    else router.push("/menu");
  };
  useEffect(() => {
    document.documentElement.classList.toggle("has-mobile-subbar", showMobileSubbar);
    return () => document.documentElement.classList.remove("has-mobile-subbar");
  }, [showMobileSubbar]);

  // A fresh random bright color every hover, in the same vivid register as
  // the header rosette icons — fixed saturation/lightness so it's never a
  // dark or washed-out draw, only the hue changes. Set directly on the SVG
  // (not the wrapping Link) because .header-logo-mark declares --logo-light
  // itself — a value set on an ancestor would be overridden by that.
  const logoRef = useRef(null);
  // holiday look for the header (utils/holidayThemes.js), null most of the year
  const holiday = useHolidayTheme();
  const handleLogoEnter = () => {
    const hue = Math.floor(Math.random() * 360);
    if (logoRef.current) {
      logoRef.current.style.setProperty("--logo-light", `hsl(${hue}, 82%, 58%)`);
    }
  };
  const handleLogoLeave = () => {
    if (logoRef.current) logoRef.current.style.removeProperty("--logo-light");
  };

  return (
    <>
      <header className="site-header site-header--red">
        <div className="container site-header__inner">
          <div className="header-row">
            {/* Direct child of .header-row (not nested in header-row__end)
                so the mobile 3-column grid (hamburger | logo | cart) can
                place it first purely via DOM order — see the
                @media (max-width: 860px) block in globals.css. Desktop
                ignores it entirely (.header-hamburger is display:none
                there), so moving it here has no visual effect on desktop. */}
            <button
              type="button"
              className="header-hamburger"
              onClick={() => setMobileNavOpen((v) => !v)}
              aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileNavOpen}
            >
              <span className="header-hamburger__bar" />
              <span className="header-hamburger__bar" />
              <span className="header-hamburger__bar" />
            </button>

            <div className="header-row__start">
              <Link
                href="/"
                className="header-seg header-seg--logo"
                aria-label="Home"
                onMouseEnter={handleLogoEnter}
                onMouseLeave={handleLogoLeave}
              >
                <StoreLogo ref={logoRef} className="header-logo-mark" aria-hidden focusable="false" />
              </Link>

              {topItems.map((item) => (
                <button
                  key={item.key}
                  className={`header-seg header-seg--nav ${
                    inMenuMode ? "header-seg--nav-wide" : ""
                  } ${activeTopKey === item.key ? "is-active" : ""}`}
                  onClick={item.onClick}
                  aria-current={activeTopKey === item.key ? "page" : undefined}
                  title={item.label.replace(/\n/g, " ")}
                >
                  <span className="header-seg__label">
                    {item.label.split("\n").map((line, i) => (
                      <span key={i} style={{ display: "block" }}>
                        {line}
                      </span>
                    ))}
                  </span>
                </button>
              ))}
            </div>

            <HeaderOrnaments />

            <div className="header-row__end">
              <button
                className="header-seg header-seg--mode"
                onClick={() => openServiceGate()}
                aria-label="Choose carryout or delivery"
                title="Choose carryout or delivery"
              >
                {serviceChip}
              </button>

              <Link href="/cart" className="header-seg header-seg--cart" aria-label="Cart">
                <CartToggle icon={CART_ICONS[holiday?.cart?.icon] || null} />
                <div className="header-cart__label">{holiday?.cart?.label || "Cart"}</div>
              </Link>
            </div>
          </div>
        </div>
        <HolidayDecor theme={holiday} />
      </header>

      {/* Always rendered (not conditionally, per mobileNavOpen) so the
          transform transition below has a real "closed" state to animate
          from — a conditionally-mounted drawer would just appear instantly
          with no slide-in. pointer-events is toggled with the class so the
          off-screen drawer can't be tabbed/clicked into while closed. */}
      <div
        className={`mobile-drawer-backdrop ${mobileNavOpen ? "is-open" : ""}`}
        aria-hidden="true"
        onClick={() => setMobileNavOpen(false)}
      />
      <div
        className={`mobile-drawer ${mobileNavOpen ? "is-open" : ""}`}
        role="dialog"
        aria-label="Site menu"
        aria-hidden={!mobileNavOpen}
      >
        <nav className="mobile-drawer__nav">
          {topItems.map((item) => (
            <button
              key={item.key}
              className={`mobile-drawer__link ${activeTopKey === item.key ? "is-active" : ""}`}
              onClick={() => {
                // always close the menu, even when tapping the page you're already on
                setMobileNavOpen(false);
                item.onClick();
              }}
              aria-current={activeTopKey === item.key ? "page" : undefined}
              tabIndex={mobileNavOpen ? 0 : -1}
            >
              {item.label.replace(/\n/g, " ")}
            </button>
          ))}
        </nav>
        {/* Same ORDER SETTINGS card as the desktop sidebar */}
        <div className="mobile-drawer__settings">
          <OrderSettingsAside variant="drawer" />
        </div>
      </div>

      {showMobileSubbar && (
        <div className="mobile-subbar">
          {isMenuHome ? (
            <button
              type="button"
              className="mobile-subbar__left"
              onClick={() => router.push("/coupons")}
            >
              Deals
            </button>
          ) : (
            <button type="button" className="mobile-subbar__left" onClick={goBack}>
              <span className="mobile-subbar__tri" aria-hidden="true" />
              Back
            </button>
          )}
          <button
            type="button"
            className="mobile-subbar__service"
            onClick={() => openServiceGate()}
            aria-label="Choose carryout or delivery"
          >
            {serviceChip}
          </button>
        </div>
      )}

      {showSubheader && (
        <div className="subheader">
          <div className="container subheader__inner">
            <nav className="subnav">
              {subnav.map((s) => (
                <button
                  key={s.key}
                  className={`subnav__link ${
                    activeSubKey === s.key ? "is-active" : ""
                  }`}
                  onClick={() => handleSubnavClick(s)}
                  aria-current={activeSubKey === s.key ? "page" : undefined}
                >
                  {s.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Phones/tablets: the header bars above are position:fixed (iPhone
          Safari kept losing sticky ones when the page jumped), so this
          empty block holds the page content down by the same height.
          Sized from this render, so it's right from the very first paint. */}
      <div
        aria-hidden="true"
        className={`header-spacer${showMobileSubbar ? " header-spacer--subbar" : ""}${
          showSubheader && activeTopKey === "deals" ? " header-spacer--tabs" : ""
        }`}
      />
    </>
  );
}
