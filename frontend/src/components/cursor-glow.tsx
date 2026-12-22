"use client";

import { useEffect, useRef } from "react";

/**
 * Sichqoncha ortidan yuradigan yumshoq ko'k nur (fon effekti).
 *
 * - Fon qatlamida (-z-10): oq kartochkalar va hero ustiga chiqmaydi, faqat nuqtali fonda ko'rinadi.
 * - Nur ichida nuqtalar ham ko'k rangda yorishadi (mask bilan).
 * - Har bir harakatda React qayta render qilinmaydi: faqat CSS o'zgaruvchilari yangilanadi,
 *   requestAnimationFrame bilan kadrga bir martadan ko'p emas.
 * - Sensorli ekranlarda (sichqoncha yo'q) va "harakatni kamaytirish" sozlamasi yoqilganda o'chiq.
 */
export function CursorGlow() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const finePointer = window.matchMedia("(pointer: fine)");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reduceMotion.matches) return;

    let frame = 0;
    let x = 0;
    let y = 0;

    const apply = () => {
      frame = 0;
      el.style.setProperty("--glow-x", `${x}px`);
      el.style.setProperty("--glow-y", `${y}px`);
    };
    const onMove = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      el.style.opacity = "1";
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onLeave = () => {
      el.style.opacity = "0";
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return <div ref={ref} aria-hidden className="cursor-glow pointer-events-none fixed inset-0 -z-10 opacity-0 transition-opacity duration-500" />;
}
