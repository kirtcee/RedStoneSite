// utils/savedAddresses.js
//
// Delivery addresses this device has ordered to (up to 5, newest first),
// so a returning customer picks one with one tap (components/ServiceSelector.js).
// Saved only after an order is placed to it (pages/checkout.js), and only on
// this device: there are no customer accounts yet.
const KEY = "rs_saved_addresses";
const MAX = 5;

// Same text for the same place, however it was typed.
export function addressKey(a) {
  if (!a || typeof a !== "object") return "";
  const n = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return [n(a.street), n(a.suite), n(a.postal)].join("|");
}

export function getSavedAddresses() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((x) => x?.address?.street).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {}
}

export function rememberAddress(address) {
  const key = addressKey(address);
  if (!key.replace(/\|/g, "")) return;
  const rest = getSavedAddresses().filter((x) => addressKey(x.address) !== key);
  write([{ address, usedAt: Date.now() }, ...rest]);
}

export function forgetAddress(address) {
  const key = addressKey(address);
  write(getSavedAddresses().filter((x) => addressKey(x.address) !== key));
}
