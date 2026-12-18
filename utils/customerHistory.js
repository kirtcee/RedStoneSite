// utils/customerHistory.js
//
// SERVER-ONLY. How well we know the customer placing an order, stamped on
// the order when it's created so the kitchen can show "New customer" /
// "Returning, 4th order" and "New address" (components/KitchenOrderCard.js).
// Matched by phone number (checkout always saves it as "(905) 555-1234").
import { adminDb } from "./firebaseAdmin";
import { addressKey } from "./savedAddresses";

// { orderNumber, newAddress } for the order about to be saved, or null if
// it can't be worked out right now (never blocks an order).
// orderNumber: 1 = first order from this phone number.
// newAddress: a delivery to a different address than their last delivery.
export async function customerHistory(phone, deliveryAddress, excludeId = null) {
  if (!phone) return null;
  try {
    const snap = await adminDb
      .collection("orders")
      .where("contact.phone", "==", phone)
      .select("cancelled", "deliveryAddress", "createdAt")
      .limit(300)
      .get();
    const past = snap.docs
      .filter((d) => d.id !== excludeId && !d.data().cancelled)
      .map((d) => d.data());
    const lastDelivery = past
      .filter((o) => o.deliveryAddress)
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))[0];
    return {
      orderNumber: past.length + 1,
      newAddress:
        !!deliveryAddress && !!lastDelivery && addressKey(lastDelivery.deliveryAddress) !== addressKey(deliveryAddress),
    };
  } catch (e) {
    console.warn("customerHistory failed", e?.message);
    return null;
  }
}
