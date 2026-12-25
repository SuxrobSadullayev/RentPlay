import { describe, expect, it } from "vitest";
import { localizeNotification, notificationPath } from "./notifications";

const templates = {
  "booking.PAID": { title: "Бронь оплачена", body: "Бронь {dates} оплачена." },
  "reminder.late": { title: "Возврат просрочен", body: "Консоль задерживается на {days} дн." },
  "admin.refund_pending": { title: "Нужно вернуть деньги", body: "Арендатору нужно вернуть {amount} сум." },
  "reminder.start": { title: "Аренда начинается завтра", body: "Договоритесь в чате." },
};

describe("localizeNotification", () => {
  it("andozaga sanani backend matnidan qo'yadi", () => {
    const n = { type: "booking.PAID", title: "Bron to'landi", body: "24.12–26.12 broni to'landi." };
    expect(localizeNotification(n, templates)).toEqual({ title: "Бронь оплачена", body: "Бронь 24.12–26.12 оплачена." });
  });

  it("kunlar soni", () => {
    const n = { type: "reminder.late", title: "Qaytarish kechikdi", body: "Konsol 3 kun kechikmoqda." };
    expect(localizeNotification(n, templates).body).toBe("Консоль задерживается на 3 дн.");
  });

  it("summa", () => {
    const n = { type: "admin.refund_pending", title: "Pul qaytarish kerak", body: "Bron yopildi: ijarachiga 1 150 000 so'm qaytarilishi kerak." };
    expect(localizeNotification(n, templates).body).toBe("Арендатору нужно вернуть 1 150 000 сум.");
    expect(localizeNotification({ ...n, body: "summasiz" }, templates)).toEqual({ title: n.title, body: "summasiz" });
  });

  it("andoza yo'q yoki raqam topilmasa — backend matni", () => {
    const unknown = { type: "booking.NEW_THING", title: "T", body: "B" };
    expect(localizeNotification(unknown, templates)).toEqual({ title: "T", body: "B" });
    const noDates = { type: "booking.PAID", title: "T", body: "sanasiz" };
    expect(localizeNotification(noDates, templates)).toEqual({ title: "T", body: "sanasiz" });
    expect(localizeNotification(unknown, {})).toEqual({ title: "T", body: "B" });
  });

  it("o'rinsiz andoza", () => {
    const n = { type: "reminder.start", title: "x", body: "y" };
    expect(localizeNotification(n, templates).title).toBe("Аренда начинается завтра");
  });
});

describe("notificationPath", () => {
  it("bronga olib boradi", () => {
    expect(notificationPath({ type: "booking.PAID", booking_id: "b1" })).toBe("/bookings/b1");
    expect(notificationPath({ type: "admin.sms_limit_near", booking_id: null })).toBeNull();
  });
  it("adminni pul qaytarish navbatiga olib boradi", () => {
    expect(notificationPath({ type: "payout.sent", booking_id: null })).toBe("/host/earnings");
    expect(notificationPath({ type: "admin.refund_pending", booking_id: null })).toBe("/admin/bookings?status=REFUND_PENDING");
  });
});
