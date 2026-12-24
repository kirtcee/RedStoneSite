// utils/holidayThemes.js
// Holiday looks for the customer site's header (components/HolidayDecor.js).
//
// HOW IT WORKS: a theme shows only while one of its HOLIDAY_SCHEDULE lines
// is running. Times are store time (Hamilton, America/Toronto),
// "YYYY-MM-DD HH:MM", 24-hour clock. It turns on at `start` and the site
// goes back to normal at `end` by itself, even on a page that's already
// open (checked every minute). No update is needed at either moment.
//
// Preview a theme on one device before its date: add ?theme=christmas (or
// any name in HOLIDAY_THEMES) to the address. ?theme=off hides it on that
// device, ?theme=auto goes back to the schedule.
//
// Kitchen and stats pages never show a theme.

export const HOLIDAY_SCHEDULE = [
  { theme: "christmas", start: "2026-12-01 00:00", end: "2026-12-27 00:00" },
  // Not scheduled yet: each one gets designed when its holiday comes up.
  // { theme: "newyear", start: "2026-12-31 00:00", end: "2027-01-02 00:00" },
  // { theme: "valentines", start: "2027-02-12 00:00", end: "2027-02-15 00:00" },
  // { theme: "stpatricks", start: "2027-03-16 00:00", end: "2027-03-18 00:00" },
  // { theme: "easter", start: "2027-03-26 00:00", end: "2027-03-29 00:00" }, // Easter Sunday Mar 28, 2027
  // { theme: "canadaday", start: "2027-06-29 00:00", end: "2027-07-02 00:00" },
  // { theme: "thanksgiving", start: "2027-10-08 00:00", end: "2027-10-12 00:00" }, // Mon Oct 11, 2027
  // { theme: "halloween", start: "2027-10-24 00:00", end: "2027-11-01 00:00" },
];

// What each theme changes. Every part is optional:
//   lights: bulb colours for the string of lights under the header
//   logo:   true = the theme recolours the logo (its CSS is in HolidayDecor.js,
//           under html[data-holiday="<theme>"])
//   menu:   true = the theme restyles the phone menu (hamburger) button
//   cart:   { icon, label } = the header cart's picture and word
//           (icon names: HolidayDecor.js CART_ICONS)
// Only Christmas is designed so far; the others are just a starting colour set.
export const HOLIDAY_THEMES = {
  christmas: {
    name: "Christmas",
    lights: ["#E53935", "#43A047", "#FDD835", "#1E88E5", "#FB8C00"],
    logo: true,
    menu: true,
    cart: { icon: "sleigh", label: "Sleigh" },
  },
  newyear: { name: "New Year", lights: ["#FFD54F", "#FFFFFF", "#FFC107", "#E0E0E0"] },
  valentines: { name: "Valentine's Day", lights: ["#FF4081", "#FFFFFF", "#F06292", "#FF80AB"] },
  stpatricks: { name: "St. Patrick's Day", lights: ["#43A047", "#FFFFFF", "#66BB6A", "#FDD835"] },
  easter: { name: "Easter", lights: ["#F8BBD0", "#B3E5FC", "#FFF59D", "#C5E1A5", "#D1C4E9"] },
  canadaday: { name: "Canada Day", lights: ["#FFFFFF", "#E53935"] },
  thanksgiving: { name: "Thanksgiving", lights: ["#FB8C00", "#FDD835", "#8D6E63", "#E65100"] },
  halloween: { name: "Halloween", lights: ["#FF6D00", "#7E57C2", "#76FF03", "#FF6D00"] },
};

// "YYYY-MM-DD HH:MM" in store time -> milliseconds (handles daylight saving).
export function storeTimeMs(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(String(text).trim());
  if (!m) return NaN;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  let guess = asUtc;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Toronto",
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
        .formatToParts(new Date(guess))
        .map((x) => [x.type, Number(x.value)])
    );
    guess += asUtc - Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute);
  }
  return guess;
}

// The scheduled theme at a moment: { id, ...theme, endsAt } or null.
export function scheduledHoliday(ms = Date.now()) {
  for (const row of HOLIDAY_SCHEDULE) {
    const start = storeTimeMs(row.start);
    const end = storeTimeMs(row.end);
    if (HOLIDAY_THEMES[row.theme] && ms >= start && ms < end) {
      return { id: row.theme, ...HOLIDAY_THEMES[row.theme], endsAt: end };
    }
  }
  return null;
}
