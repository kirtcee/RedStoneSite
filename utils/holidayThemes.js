// utils/holidayThemes.js
// Holiday decorations on the customer site (components/HolidayDecor.js).
//
// HOW TO USE: add a line to HOLIDAY_SCHEDULE. Times are store time
// (Hamilton, America/Toronto), "YYYY-MM-DD HH:MM", 24-hour clock.
// The theme turns on at `start` and the site goes back to normal at `end`
// by itself, no redeploy needed at either moment.
//
// Preview any theme before its date: add ?theme=christmas (or any name
// below) to the address. ?theme=off hides decorations, ?theme=auto goes
// back to the schedule. The choice is remembered on that device only.
//
// Kitchen and stats pages never show decorations. Checkout shows the
// lights only (nothing moving over the card form).

export const HOLIDAY_SCHEDULE = [
  { theme: "christmas", start: "2026-12-01 00:00", end: "2026-12-27 00:00" },
  { theme: "newyear", start: "2026-12-31 00:00", end: "2027-01-02 00:00" },
  { theme: "valentines", start: "2027-02-12 00:00", end: "2027-02-15 00:00" },
  { theme: "stpatricks", start: "2027-03-16 00:00", end: "2027-03-18 00:00" },
  { theme: "easter", start: "2027-03-26 00:00", end: "2027-03-29 00:00" }, // Easter Sunday Mar 28, 2027
  { theme: "canadaday", start: "2027-06-29 00:00", end: "2027-07-02 00:00" },
  { theme: "thanksgiving", start: "2027-10-08 00:00", end: "2027-10-12 00:00" }, // Mon Oct 11, 2027
  { theme: "halloween", start: "2027-10-24 00:00", end: "2027-11-01 00:00" },
  { theme: "christmas", start: "2027-12-01 00:00", end: "2027-12-27 00:00" },
];

// What each theme looks like.
//   lights:    bulb colours for the string of lights under the header
//   particles: shape that drifts down the screen (see HolidayDecor.js SHAPES)
//   colors:    colours the particles are picked from
//   motion:    "fall" (drift down) or "rise" (float up)
export const HOLIDAY_THEMES = {
  christmas: {
    name: "Christmas",
    lights: ["#E53935", "#43A047", "#FDD835", "#1E88E5", "#FB8C00"],
    particles: "snowflake",
    colors: ["#90CAF9", "#64B5F6", "#BBDEFB"], // light blue shows on the white page
    motion: "fall",
  },
  newyear: {
    name: "New Year",
    lights: ["#FFD54F", "#FFFFFF", "#FFC107", "#E0E0E0"],
    particles: "confetti",
    colors: ["#FFC107", "#E53935", "#42A5F5", "#AB47BC", "#26A69A"],
    motion: "fall",
  },
  valentines: {
    name: "Valentine's Day",
    lights: ["#FF4081", "#FFFFFF", "#F06292", "#FF80AB"],
    particles: "heart",
    colors: ["#FF4081", "#F06292", "#FF80AB", "#E53935"],
    motion: "rise",
  },
  stpatricks: {
    name: "St. Patrick's Day",
    lights: ["#43A047", "#FFFFFF", "#66BB6A", "#FDD835"],
    particles: "shamrock",
    colors: ["#2E7D32", "#43A047", "#66BB6A"],
    motion: "fall",
  },
  easter: {
    name: "Easter",
    lights: ["#F8BBD0", "#B3E5FC", "#FFF59D", "#C5E1A5", "#D1C4E9"],
    particles: "egg",
    colors: ["#F8BBD0", "#B3E5FC", "#FFF59D", "#C5E1A5", "#D1C4E9"],
    motion: "fall",
  },
  canadaday: {
    name: "Canada Day",
    lights: ["#FFFFFF", "#E53935"],
    particles: "maple",
    colors: ["#E53935", "#C62828", "#D32F2F"],
    motion: "fall",
  },
  thanksgiving: {
    name: "Thanksgiving",
    lights: ["#FB8C00", "#FDD835", "#8D6E63", "#E65100"],
    particles: "leaf",
    colors: ["#E65100", "#FB8C00", "#FDD835", "#8D6E63", "#C62828"],
    motion: "fall",
  },
  halloween: {
    name: "Halloween",
    lights: ["#FF6D00", "#7E57C2", "#76FF03", "#FF6D00"],
    particles: "bat",
    colors: ["#212121", "#4A148C", "#FF6D00"],
    motion: "fall",
  },
};

// Same "YYYY-MM-DD HH:MM" (store time) -> milliseconds. Small copy of
// storeHours.torontoToDate so this file has no other imports.
function storeTimeMs(text) {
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

// Exposed for tests.
export { storeTimeMs };
