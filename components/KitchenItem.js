// components/KitchenItem.js
//
// How one order item reads on the kitchen screen, the kitchen receipt and
// Past Orders. Written for the people making the food, not for customers:
//   - a short title in caps ("LARGE 14\" PIZZA", "12 WINGS", "PANZEROTTI")
//   - every detail on its own line, halves as WHOLE / LEFT HALF / RIGHT HALF
//   - plain pizzas say CHEESE ONLY instead of showing nothing
//   - things that are easy to miss (no cheese, no sauce, a different
//     crust/sauce/cheese amount, sauce on the side, well done, gluten free,
//     dairy-free) are flagged in bold red, each on its own line
//   - dips read "2 Ranch, 1 Garlic" (count first)
//   - combos list each part under the combo's name, built the same way
// kitchenItemLines() is plain data (title + lines) so it can be tested.
import { comboNameFor, comboItemLabel } from "../utils/comboCatalog";

const SIZE_WORDS = { "10": 'Small 10"', "12": 'Medium 12"', "14": 'Large 14"', "16": 'X-Large 16"' };
const DEFAULT_CRUST = "Original Hand Tossed";
const PIZZA_DIPS = { garlic: "Garlic", ranch: "Ranch", marinara: "Marinara", blueCheese: "Blue Cheese" };

// parts of a pizza that are easy to miss, flagged in red
const line = (text, label = null, alert = false) => ({ text, label, alert });

function dipsText(dips, labels = {}) {
  const bits = Object.entries(dips || {})
    .filter(([, q]) => Number(q) > 0)
    .map(([k, q]) => `${q} ${labels[k] || k}`);
  return bits.length ? bits.join(", ") : null;
}

function pizzaTitle(p, name) {
  if (p.size === "gf" || p.crust === "Gluten Free") return `13" ${name || "Pizza"}`;
  return `${SIZE_WORDS[String(p.size)] || (p.size ? `${p.size}"` : "")} ${name || "Pizza"}`.trim();
}

// BYO pizza (also the pizzas inside combos and deals). Each kind of change
// gets its own line: cheese, sauce, toppings (by half), bake, extras, dips.
const AMOUNT = { None: "No", Light: "Light", Less: "Light", Normal: "", Extra: "Extra", Double: "Double" };
const amt = (a, name) => [AMOUNT[a] ?? a, name].filter(Boolean).join(" ");

function pizzaLines(p) {
  const out = [];
  if (p.size === "gf" || p.crust === "Gluten Free") out.push(line("GLUTEN FREE", null, true));
  else if (p.crust && p.crust !== DEFAULT_CRUST) out.push(line(p.crust, "Crust", true));

  // cheese
  const cheese = p.dairyFreeCheese ? "DAIRY-FREE Cheese" : "Cheese";
  if (p.cheeseIncluded === false) out.push(line("NO CHEESE", null, true));
  else {
    const cov = p.cheeseCoverage || "full";
    const a = p.cheeseAmount || "Normal";
    if (cov === "left" || cov === "right") {
      const other = p.secondAmount || "Normal";
      const l = cov === "left" ? a : other;
      const r = cov === "right" ? a : other;
      out.push(line(`Left ${amt(l, "") || "Normal"}, Right ${amt(r, "") || "Normal"}`, cheese, true));
    } else if (a !== "Normal" || p.dairyFreeCheese) out.push(line(amt(a, cheese), null, true));
  }

  // sauce
  if (p.sauceEnabled === false) out.push(line("NO SAUCE", null, true));
  else {
    const sauce = p.sauce || "Pizza Sauce";
    const a = p.sauceAmount || "Normal";
    if (sauce !== "Pizza Sauce" || a !== "Normal") out.push(line(amt(a, sauce), "Sauce", sauce !== "Pizza Sauce"));
  }

  // toppings, by half
  const toppings = Array.isArray(p.toppings) ? p.toppings : Array.isArray(p.selectedToppings) ? p.selectedToppings : [];
  const where = { left: [], right: [], full: [] };
  for (const t of toppings) {
    const at = (p.toppingPlacement || {})[t];
    (where[at] || where.full).push(amt((p.toppingAmount || {})[t] || "Normal", t));
  }
  const halves = where.left.length || where.right.length;
  // whole-pizza toppings first, then each half
  if (where.full.length) out.push(line(where.full.join(", "), halves ? "WHOLE" : "Toppings"));
  if (where.left.length) out.push(line(where.left.join(", "), "LEFT HALF"));
  if (where.right.length) out.push(line(where.right.join(", "), "RIGHT HALF"));
  if (!toppings.length) out.push(line(p.cheeseIncluded === false ? "NO TOPPINGS" : "CHEESE ONLY", null, true));

  // bake and extras
  if (p.bake && p.bake !== "normal") out.push(line(p.bake === "light" ? "LIGHTLY DONE" : "WELL DONE", null, true));
  const extras = [
    p.oregano === "with" && "Oregano",
    p.crushedRedPepper === "with" && "Chili Flakes",
    p.coriander === "with" && "Coriander",
    p.ginger === "with" && "Ginger",
  ].filter(Boolean);
  if (extras.length) out.push(line(extras.join(", "), "Add"));

  const dips = dipsText(p.dips, PIZZA_DIPS);
  if (dips) out.push(line(dips, "Dips"));
  return out;
}

function wingsLines(w) {
  const out = [];
  const onSide = /side/i.test(w.serveStyle || "");
  if (w.sauce) out.push(line(onSide ? `${w.sauce}, SAUCE ON THE SIDE` : `${w.sauce}, tossed`, null, onSide));
  const dips = dipsText(w.dips);
  if (dips) out.push(line(dips, "Dips"));
  return out;
}

// side / special summaries start with "2 × Onion Rings (Medium)"; the
// title already says that, so only the lines after it are kept
const summaryRest = (s) =>
  String(s || "")
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((t) => {
      const m = t.match(/^Dips: (.*)$/);
      if (m) {
        const dips = m[1].split(",").map((d) => d.trim().replace(/^(.+?) × (\d+)$/, "$2 $1"));
        return line(dips.join(", "), "Dips");
      }
      const k = t.match(/^([^:]+): (.*)$/);
      return k ? line(k[2], k[1]) : line(t);
    });

function specialLines(it) {
  const name = it.name || "Special";
  if (/meatball/i.test(name)) return [];
  const t = it.toppings || {};
  const out = [];
  if (t.meats?.length) out.push(line(t.meats.join(", "), "Meats"));
  if (t.veggies?.length) out.push(line(t.veggies.join(", "), "Veggies"));
  if (t.cheeses?.length) out.push(line(t.cheeses.join(", "), "Cheeses"));
  if (!out.length) out.push(line(/panzerotti/i.test(name) ? "CHEESE ONLY" : "NO TOPPINGS", null, true));
  const dips = dipsText(it.dips);
  if (dips) out.push(line(dips, "Dips"));
  return out;
}

function sideTitle(it) {
  if (it.side) return `${it.side}${it.size ? ` (${it.size})` : ""}`;
  const first = String(it.summary || "").split("\n")[0].replace(/^\d+\s*×\s*/, "");
  return first || it.name || "Side";
}

// one combo part: a pizza (raw builder data), wings, or a fixed item
function comboChild(key, child, size) {
  const label = comboItemLabel(key);
  if (!child) return { label, title: "NOT CHOSEN", lines: [] };
  if (key.startsWith("pizza")) {
    const p = { ...child, size: child.size || size };
    return { label, title: pizzaTitle(p, child.pizzaName), lines: pizzaLines(p) };
  }
  if (child.type === "wings" || key === "wings") {
    return { label, title: child.count ? `${child.count} Wings` : "Wings", lines: wingsLines(child) };
  }
  const [first, ...rest] = String(child.summary || label).split("\n");
  return { label, title: first, lines: rest.filter(Boolean).map((t) => line(t)) };
}

export function kitchenItemLines(it) {
  if (!it) return { title: "Item", lines: [], parts: [] };
  switch (it.type) {
    case "pizza-byo":
      return { title: pizzaTitle(it, it.pizzaName), lines: pizzaLines(it), parts: [] };
    case "pizza-specialty": {
      const lines = [];
      if (it.crust && it.crust !== DEFAULT_CRUST) lines.push(line(it.crust, "Crust", true));
      return { title: pizzaTitle(it, it.name || "Specialty Pizza"), lines, parts: [] };
    }
    case "wings":
      return { title: `${it.count} Wings`, lines: wingsLines(it), parts: [] };
    case "side":
      return { title: sideTitle(it), lines: summaryRest(it.summary), parts: [] };
    case "special":
      return { title: it.name || "Special", lines: specialLines(it), parts: [] };
    case "combo": {
      const size = it.meta?.sizeLocked;
      const sizeWord = SIZE_WORDS[String(size)];
      const title = `${comboNameFor(it.comboId)}${sizeWord ? ` (${sizeWord.split(" ")[0]})` : ""}`;
      const parts = Object.entries(it.meta?.items || {}).map(([k, c]) => comboChild(k, c, size));
      return { title, lines: [], parts };
    }
    default:
      return { title: String(it.summary || "Item").split("\n")[0], lines: [], parts: [] };
  }
}

function Lines({ lines }) {
  return lines.map((l, i) => (
    <div key={i} className={`ki-line${l.alert ? " ki-line--alert" : ""}`}>
      {l.label && <span className="ki-label">{l.label}: </span>}
      {l.text}
    </div>
  ));
}

// The item, its details, combo parts and its note. Quantity is shown by the caller.
export default function KitchenItem({ item }) {
  const { title, lines, parts } = kitchenItemLines(item);
  return (
    <span className="ki">
      <span className="ki-title">{title}</span>
      <Lines lines={lines} />
      {parts.map((p, i) => (
        <div key={i} className="ki-part">
          <div className="ki-part__title">
            {p.title.toLowerCase() === p.label.toLowerCase() ? (
              p.title
            ) : (
              <>
                <span className="ki-label">{p.label}: </span>
                {p.title}
              </>
            )}
          </div>
          <Lines lines={p.lines} />
        </div>
      ))}
      {item?.note && <div className="ki-note">NOTE: {item.note}</div>}
      <style jsx>{`
        .ki { display: inline; }
        .ki-title { font-weight: 800; text-transform: uppercase; }
        .ki :global(.ki-line) { padding-left: 14px; line-height: 1.35; }
        .ki :global(.ki-line--alert) { color: #c62828; font-weight: 800; }
        .ki :global(.ki-label) { font-weight: 700; }
        .ki-part { margin: 4px 0 0 14px; padding-left: 8px; border-left: 3px solid #ccc; }
        .ki-part__title { font-weight: 800; text-transform: uppercase; }
        .ki-part :global(.ki-line) { padding-left: 10px; }
        .ki-note {
          margin: 4px 0 0 14px;
          padding: 2px 6px;
          background: #fff3cd;
          color: #5a3d00;
          font-weight: 800;
        }
        @media print {
          .ki :global(.ki-line--alert) { color: #000; text-decoration: underline; }
          .ki-note { background: none; color: #000; border: 1px solid #000; }
        }
      `}</style>
    </span>
  );
}
