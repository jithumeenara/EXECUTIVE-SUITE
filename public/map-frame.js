// The Google map in its own frame (src/app/api/map-frame/route.ts). It draws the pins the page sends
// and tells the page which one was tapped. It knows no programme, only a key, a name and a number,
// and every word from the page is written as text, never as HTML.
(() => {
  const root = document.getElementById("map");
  const { key, lang, dark, fail } = root.dataset;
  const tell = (m) => parent.postMessage(m, location.origin);
  if (parent === window) return;
  if (fail) return tell({ type: "failed", why: fail });

  const COLOR = { done: "#1d8a50", next: "#c79200", work: "#2f6fd0" };
  const MARK = {
    done: '<path d="M11.5 16.500l3.800 3.800 7-7.600" fill="none" stroke="#fff" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/>',
    next: '<circle cx="17" cy="16" r="5" fill="#fff"/>',
    work: '<path d="M11 21v-7l6-4 6 4v7z" fill="#fff"/>',
  };
  /** Kerala with a little around it: pins outside do not make the map show half of India. */
  const HOME = { south: 8, north: 13, west: 74.5, east: 77.8 };
  const home = (p) => p.lat >= HOME.south && p.lat <= HOME.north && p.lng >= HOME.west && p.lng <= HOME.east;
  const NEAR = 46;

  let map = null;
  let layer = null;
  let pins = [];
  let words = { outside: "", inside: "" };
  let selected = null;
  let fresh = true;
  let showsHome = true;
  let over = false;

  const failed = (detail) => {
    if (over) return;
    over = true;
    tell({ type: "failed", why: "google", detail });
  };
  // Google says why it refuses a key only on the console ("Google Maps JavaScript API error:
  // RefererNotAllowedMapError"): the name goes to the page, which tells what to do about it.
  let reason = "";
  const log = console.error;
  console.error = (...a) => {
    log.apply(console, a);
    reason ||= /Google Maps JavaScript API error: (\w{3,60})/.exec(String(a[0]))?.[1] ?? "";
  };
  window.gm_authFailure = () => setTimeout(() => failed(reason), 400);
  const timer = setTimeout(() => failed(reason || "slow"), 15000);

  const fit = (list) => {
    if (!list.length) {
      map.setCenter({ lat: 10.2, lng: 76.5 });
      map.setZoom(7);
      return;
    }
    const b = new google.maps.LatLngBounds();
    for (const p of list) b.extend({ lat: p.lat, lng: p.lng });
    // One place, or places close together: not down to a single roof.
    google.maps.event.addListenerOnce(map, "idle", () => map.getZoom() > 14 && map.setZoom(14));
    map.fitBounds(b, 56);
  };

  const away = document.createElement("button");
  away.id = "away";
  away.type = "button";
  away.hidden = true;
  away.addEventListener("click", () => {
    showsHome = !showsHome;
    fit(pins.filter((p) => home(p) === showsHome));
    corner();
  });
  /** "Outside Kerala · 3" when some pins are far away, and the way back. */
  const corner = () => {
    const there = pins.filter((p) => home(p) !== showsHome);
    away.hidden = !there.length;
    away.textContent = `${showsHome ? words.outside : words.inside} · ${there.reduce((n, p) => n + p.n, 0)}`;
  };

  const pinButton = (p, x, y, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `pin${fresh ? " new" : ""}`;
    b.style.left = `${x}px`;
    b.style.top = `${y}px`;
    b.style.setProperty("--d", `${Math.min(i * 30, 420)}ms`);
    b.dataset.pin = p.key;
    b.dataset.kind = p.kind;
    b.setAttribute("aria-label", `${p.name}, ${p.n}`);
    b.setAttribute("aria-pressed", String(selected === p.key));
    b.innerHTML = `<svg viewBox="0 0 34 44" aria-hidden="true"><path d="M17 43S32 27 32 16A15 15 0 002 16c0 11 15 27 15 27z" fill="${COLOR[p.kind]}" stroke="#fff" stroke-width="2"/>${MARK[p.kind]}</svg>`;
    if (p.n > 1) b.append(Object.assign(document.createElement("b"), { textContent: p.n > 99 ? "99+" : String(p.n) }));
    b.addEventListener("click", () => tell({ type: "open", key: p.key }));
    return b;
  };

  const start = () => {
    clearTimeout(timer);
    if (over) return;
    map = new google.maps.Map(root, {
      center: { lat: 10.2, lng: 76.5 },
      zoom: 7,
      disableDefaultUI: true,
      zoomControl: true,
      zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_TOP },
      controlSize: 44,
      gestureHandling: "greedy",
      clickableIcons: false,
      colorScheme: dark ? "DARK" : "LIGHT",
      backgroundColor: dark ? "#1b2126" : "#eef1ec",
    });
    class Pins extends google.maps.OverlayView {
      onAdd() {
        this.box = document.createElement("div");
        this.getPanes().overlayMouseTarget.append(this.box);
        google.maps.OverlayView.preventMapHitsAndGesturesFrom?.(this.box);
      }
      onRemove() {
        this.box?.remove();
      }
      draw() {
        const at = this.getProjection();
        if (!at || !this.box) return;
        // The pins of one place stay side by side; places that would touch join into one number.
        const groups = [];
        const places = new Map();
        for (const p of pins) places.set(p.key, [...(places.get(p.key) ?? []), p]);
        for (const list of places.values()) {
          const q = at.fromLatLngToDivPixel(new google.maps.LatLng(list[0].lat, list[0].lng));
          const g = groups.find((o) => Math.abs(o.x - q.x) < NEAR && Math.abs(o.y - q.y) < NEAR);
          if (g) g.lists.push(list);
          else groups.push({ x: q.x, y: q.y, lists: [list] });
        }
        const out = [];
        let i = 0;
        for (const g of groups) {
          if (g.lists.length === 1) {
            const list = g.lists[0];
            const label = document.createElement("span");
            label.textContent = list[0].name;
            list.forEach((p, k) => {
              const b = pinButton(p, g.x + k * 44, g.y, i++);
              if (!k) b.append(label);
              out.push(b);
            });
            continue;
          }
          const all = g.lists.flat();
          const n = all.reduce((s, p) => s + p.n, 0);
          const b = document.createElement("button");
          b.type = "button";
          b.className = "many";
          b.style.left = `${g.x}px`;
          b.style.top = `${g.y}px`;
          b.style.background = all.every((p) => p.kind === all[0].kind) ? COLOR[all[0].kind] : "#1b1f27";
          b.textContent = n > 999 ? "999+" : String(n);
          b.setAttribute("aria-label", `${g.lists.map((l) => l[0].name).slice(0, 4).join(", ")}, ${n}`);
          b.addEventListener("click", () => {
            const bounds = new google.maps.LatLngBounds();
            for (const p of all) bounds.extend({ lat: p.lat, lng: p.lng });
            if (map.getZoom() >= 19) tell({ type: "open", key: all[0].key });
            else map.fitBounds(bounds, 72);
          });
          out.push(b);
        }
        this.box.replaceChildren(...out);
      }
    }
    layer = new Pins();
    layer.setMap(map);
    document.body.append(away);
    google.maps.event.addListenerOnce(map, "idle", () => tell({ type: "drawn" }));
    tell({ type: "ready" });
  };

  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.source !== parent || !map) return;
    const m = e.data;
    if (m?.type === "select") {
      selected = m.key;
      for (const b of document.querySelectorAll(".pin")) b.setAttribute("aria-pressed", String(b.dataset.pin === selected));
      const p = pins.find((x) => x.key === selected);
      if (p) {
        map.panTo({ lat: p.lat, lng: p.lng });
        // The card covers the lower half: the pin goes to the upper one.
        map.panBy(0, Math.round(innerHeight * 0.22));
      }
    }
    if (m?.type === "pins" && Array.isArray(m.pins)) {
      pins = m.pins;
      words = m.words;
      fresh = true;
      showsHome = pins.some(home) || !pins.length;
      fit(pins.filter((p) => home(p) === showsHome));
      corner();
      layer.draw();
      setTimeout(() => (fresh = false), 900);
    }
  });

  window.esMapReady = start;
  const s = document.createElement("script");
  s.async = true;
  s.nonce = document.currentScript?.nonce ?? "";
  s.onerror = () => failed("net");
  s.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: "quarterly", loading: "async", callback: "esMapReady", region: "IN", language: lang, auth_referrer_policy: "origin" })}`;
  document.head.append(s);
})();
