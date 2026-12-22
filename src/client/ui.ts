export type Child = Node | string | number | null | undefined | false | Child[];

export function h(tag: string, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") {
      el.className = String(value);
    } else if (key === "style" && typeof value === "object") {
      Object.assign(el.style, value as Record<string, string>);
    } else if (key === "dataset" && typeof value === "object") {
      for (const [dk, dv] of Object.entries(value as Record<string, string>)) el.dataset[dk] = String(dv);
    } else if (key.startsWith("on") && typeof value === "function") {
      el.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    } else if (key in el && typeof value !== "object") {
      try {
        (el as unknown as Record<string, unknown>)[key] = value;
      } catch {
        el.setAttribute(key, String(value));
      }
    } else {
      el.setAttribute(key, value === true ? "" : String(value));
    }
  }
  append(el, children);
  return el;
}

function append(parent: Node, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      append(parent, child);
    } else if (typeof child === "string" || typeof child === "number") {
      parent.appendChild(document.createTextNode(String(child)));
    } else {
      parent.appendChild(child);
    }
  }
}

type Shape = { d: string } | { c: [number, number, number] } | { l: [number, number, number, number] };

const ICONS: Record<string, Shape[]> = {
  pulse: [{ d: "M3 12h4l3-7 4 14 3-7h4" }],
  calendar: [{ d: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" }, { d: "M3 10h18" }, { d: "M8 3v4" }, { d: "M16 3v4" }],
  medal: [{ c: [12, 9, 5] }, { d: "M9 13.5L8 21l4-2.5L16 21l-1-7.5" }],
  sliders: [{ l: [4, 8, 20, 8] }, { c: [9, 8, 2.3] }, { l: [4, 16, 20, 16] }, { c: [15, 16, 2.3] }],
  left: [{ d: "M15 5L8 12l7 7" }],
  right: [{ d: "M9 5l7 7-7 7" }],
  close: [{ l: [6, 6, 18, 18] }, { l: [18, 6, 6, 18] }],
  check: [{ d: "M4 12.5L9 17.5L20 6.5" }],
  plus: [{ l: [12, 5, 12, 19] }, { l: [5, 12, 19, 12] }],
  minus: [{ l: [5, 12, 19, 12] }],
  cloudOk: [{ c: [12, 12, 9] }, { d: "M8 12.5l3 3 5-6" }],
  cloudUp: [{ d: "M12 16V8" }, { d: "M8.5 11.5L12 8l3.5 3.5" }, { d: "M4 17a4 4 0 0 1 1-7.9 6 6 0 0 1 11.6-1A4 4 0 0 1 20 17" }],
  flame: [{ d: "M12 3c1.6 3 4.6 4.6 4.6 8.6a4.6 4.6 0 0 1-9.2 0c0-1.8.8-2.9 1.8-4.1C10 6.4 10.6 5.4 12 3z" }],
  globe: [{ c: [12, 12, 9] }, { d: "M3 12h18" }, { d: "M12 3c3 3.4 3 14.6 0 18" }, { d: "M12 3c-3 3.4-3 14.6 0 18" }],
  time: [{ c: [12, 12, 9] }, { d: "M12 7v5l3.2 2" }],
  pin: [{ d: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" }, { c: [12, 10, 2.4] }],
  bolt: [{ d: "M13 2 4.5 13.5H11l-1 8.5L19 10h-6.5z" }],
  star: [{ d: "M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.2 6-5.5-3-5.5 3 1.2-6L3.2 9.6l6.1-.8z" }],
  drop: [{ d: "M12 3s5.5 6.4 5.5 10.5a5.5 5.5 0 0 1-11 0C6.5 9.4 12 3 12 3z" }],
  trash: [{ d: "M4 7h16" }, { d: "M9 7V4h6v3" }, { d: "M6 7l1 13h10l1-13" }],
  download: [{ d: "M12 4v11" }, { d: "M8 11.5l4 4 4-4" }, { d: "M5 19h14" }],
  dots: [{ c: [5, 12, 1.6] }, { c: [12, 12, 1.6] }, { c: [19, 12, 1.6] }],
  week: [{ c: [5, 12, 1.8] }, { c: [12, 12, 1.8] }, { c: [19, 12, 1.8] }],
  route: [{ c: [5, 18, 1.8] }, { c: [19, 6, 1.8] }, { d: "M7 17c6 0 4-8 10-8" }],
  upload: [{ d: "M12 16V5" }, { d: "M8 8.5L12 4.5l4 4" }, { d: "M5 19h14" }],
  lock: [{ d: "M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" }, { d: "M9 11V8a3 3 0 0 1 6 0v3" }],
  pencil: [{ d: "M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1z" }, { d: "M14 7l3 3" }],
  crown: [{ d: "M4 17l2-9 4 4 2-7 2 7 4-4 2 9z" }, { d: "M4 20h16" }],
  passport: [{ d: "M6 4h12a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" }, { c: [12, 10, 3] }, { d: "M9 17h6" }],
};

const SVG_NS = "http://www.w3.org/2000/svg";

export function icon(name: string, size = 22, strokeWidth = 1.8): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(strokeWidth));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "ico");
  for (const shape of ICONS[name] ?? []) {
    if ("d" in shape) {
      const el = document.createElementNS(SVG_NS, "path");
      el.setAttribute("d", shape.d);
      svg.appendChild(el);
    } else if ("c" in shape) {
      const el = document.createElementNS(SVG_NS, "circle");
      el.setAttribute("cx", String(shape.c[0]));
      el.setAttribute("cy", String(shape.c[1]));
      el.setAttribute("r", String(shape.c[2]));
      svg.appendChild(el);
    } else if ("l" in shape) {
      const el = document.createElementNS(SVG_NS, "line");
      el.setAttribute("x1", String(shape.l[0]));
      el.setAttribute("y1", String(shape.l[1]));
      el.setAttribute("x2", String(shape.l[2]));
      el.setAttribute("y2", String(shape.l[3]));
      svg.appendChild(el);
    }
  }
  return svg;
}

export function reducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function animateNumber(el: HTMLElement, from: number, to: number, format: (n: number) => string, ms = 700): void {
  if (reducedMotion() || from === to || !Number.isFinite(from)) {
    el.textContent = format(to);
    return;
  }
  const start = performance.now();
  const tick = (now: number): void => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(tick);
    else el.textContent = format(to);
  };
  requestAnimationFrame(tick);
}

export type RingHandle = { el: SVGSVGElement; setPercent: (percent: number) => void };

export function createRing(size: number, stroke: number, percent: number): RingHandle {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("class", "ring");
  const track = document.createElementNS(SVG_NS, "circle");
  for (const [k, v] of Object.entries({ cx: size / 2, cy: size / 2, r: radius, class: "ring-track", fill: "none", "stroke-width": stroke })) track.setAttribute(k, String(v));
  const progress = document.createElementNS(SVG_NS, "circle");
  for (const [k, v] of Object.entries({ cx: size / 2, cy: size / 2, r: radius, class: "ring-progress", fill: "none", "stroke-width": stroke, "stroke-linecap": "round", transform: `rotate(-90 ${size / 2} ${size / 2})` })) progress.setAttribute(k, String(v));
  progress.style.strokeDasharray = `${circumference}`;
  progress.style.strokeDashoffset = `${circumference * (1 - Math.max(0, Math.min(100, percent)) / 100)}`;
  svg.appendChild(track);
  svg.appendChild(progress);
  return {
    el: svg,
    setPercent(p: number) {
      progress.style.strokeDashoffset = `${circumference * (1 - Math.max(0, Math.min(100, p)) / 100)}`;
    },
  };
}

export type ToastOptions = { actionLabel?: string; onAction?: () => void; duration?: number; icon?: string; progress?: boolean };

export function agoText(ts: number, now: number = Date.now()): string {
  const secs = Math.max(0, Math.round((now - ts) / 1000));
  if (secs < 5) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

let actionToastUntil = 0;

/** True while a toast with an action button (Undo) is still on screen. */
export function toastActionActive(): boolean {
  return Date.now() < actionToastUntil;
}

export function toastActionRemaining(): number {
  return Math.max(0, actionToastUntil - Date.now());
}

export function toast(message: string, opts: ToastOptions = {}): void {
  const host = document.getElementById("toast-host");
  if (!host) return;
  host.replaceChildren();
  const pill = h(
    "div",
    { class: "toast", role: "status" },
    opts.icon ? h("span", { class: "toast-icon" }, icon(opts.icon, 16, 2.4)) : null,
    h("span", { class: "toast-text" }, message),
  );
  if (opts.actionLabel && opts.onAction) {
    pill.appendChild(
      h("button", {
        class: "toast-action",
        onclick: () => {
          actionToastUntil = 0;
          opts.onAction?.();
          pill.remove();
        },
      }, opts.actionLabel),
    );
  }
  const duration = opts.duration ?? 2400;
  if (opts.actionLabel && opts.onAction) actionToastUntil = Date.now() + duration;
  else actionToastUntil = 0;
  if (!reducedMotion() && duration > 0 && (opts.progress ?? Boolean(opts.actionLabel))) {
    const bar = h("i", { class: "toast-progress" });
    bar.style.animationDuration = `${duration}ms`;
    pill.appendChild(bar);
  }
  host.appendChild(pill);
  if (!reducedMotion()) {
    pill.animate(
      [
        { transform: "translateY(16px) scale(.96)", opacity: 0 },
        { transform: "translateY(0) scale(1)", opacity: 1 },
      ],
      { duration: 300, easing: "cubic-bezier(.32,.72,0,1)" },
    );
  }
  window.setTimeout(() => {
    if (!pill.isConnected) return;
    if (reducedMotion()) {
      pill.remove();
      return;
    }
    const out = pill.animate(
      [
        { transform: "translateY(0) scale(1)", opacity: 1 },
        { transform: "translateY(10px) scale(.98)", opacity: 0 },
      ],
      { duration: 220, easing: "cubic-bezier(.4,0,1,1)" },
    );
    out.onfinish = () => pill.remove();
  }, duration);
}

export function animateSheetOut(el: HTMLElement, done: () => void): void {
  if (reducedMotion()) {
    done();
    return;
  }
  const anim = el.animate(
    [
      { transform: "translateY(0)", opacity: 1 },
      { transform: "translateY(110%)", opacity: 1 },
    ],
    { duration: 240, easing: "cubic-bezier(.4,0,1,1)" },
  );
  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    done();
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
  window.setTimeout(finish, 320);
}

export function downloadBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadFile(name: string, content: string, type = "application/json"): void {
  downloadBlob(name, new Blob([content], { type }));
}

/** Swipe the sheet down to dismiss, iOS style. Taps are never intercepted. */
export function bindSheetDrag(sheet: HTMLElement, onClose: () => void): void {
  let startY = 0;
  let dy = 0;
  let active = false;
  let dragging = false;

  const finish = (): void => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    active = false;
  };

  const onMove = (e: PointerEvent): void => {
    if (!active) return;
    if (sheet.scrollTop > 0) {
      if (dragging) sheet.style.transform = "";
      dragging = false;
      return;
    }
    dy = Math.max(0, e.clientY - startY);
    if (!dragging && dy > 8) {
      dragging = true;
      sheet.style.transition = "none";
    }
    if (dragging) sheet.style.transform = `translateY(${dy}px)`;
  };

  const onUp = (): void => {
    if (!active) return;
    finish();
    if (!dragging) return;
    sheet.style.transition = "transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)";
    if (dy > 110) {
      onClose();
    } else {
      sheet.style.transform = "translateY(0)";
    }
    dragging = false;
    dy = 0;
  };

  const onCancel = (): void => {
    if (!active) return;
    finish();
    dragging = false;
    sheet.style.transition = "transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)";
    sheet.style.transform = "translateY(0)";
  };

  sheet.addEventListener("pointerdown", (e: PointerEvent) => {
    if (sheet.scrollTop > 0) return;
    active = true;
    dragging = false;
    startY = e.clientY;
    dy = 0;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  });
}
