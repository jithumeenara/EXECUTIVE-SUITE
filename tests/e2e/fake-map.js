// A played Google Maps for the tests: enough of the Maps JavaScript API for public/map-frame.js.
// Nothing of Google is ever loaded; the place of a pin on the screen is worked out as Google does.
(() => {
  const world = (z) => 256 * 2 ** z;
  const px = (p, z) => {
    const s = Math.sin((p.lat * Math.PI) / 180);
    return { x: ((p.lng + 180) / 360) * world(z), y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * world(z) };
  };
  const plain = (p) => ({ lat: typeof p.lat === "function" ? p.lat() : p.lat, lng: typeof p.lng === "function" ? p.lng() : p.lng });
  class LatLng {
    constructor(lat, lng) {
      this.lat = () => lat;
      this.lng = () => lng;
    }
  }
  class LatLngBounds {
    list = [];
    extend(p) {
      this.list.push(plain(p));
      return this;
    }
  }
  const once = [];
  class Map {
    layers = [];
    constructor(el, o) {
      this.el = el;
      this.z = o.zoom;
      this.c = plain(o.center);
      el.style.background = o.colorScheme === "DARK" ? "#232a30" : "repeating-linear-gradient(40deg,#eef1ec 0 60px,#e3e8e0 60px 64px)";
      el.style.position = "relative";
      el.style.overflow = "hidden";
      window.esMap = this;
      this.changed();
    }
    changed() {
      setTimeout(() => {
        for (const l of this.layers) l.draw();
        for (const f of once.splice(0)) f();
      }, 20);
    }
    getZoom() {
      return this.z;
    }
    setZoom(z) {
      this.z = z;
      this.changed();
    }
    setCenter(c) {
      this.c = plain(c);
      this.changed();
    }
    panTo(c) {
      this.setCenter(c);
    }
    panBy(dx, dy) {
      const n = world(this.z);
      this.c = { lat: this.c.lat - (dy * 360 * Math.cos((this.c.lat * Math.PI) / 180)) / n, lng: this.c.lng + (dx * 360) / n };
      this.changed();
    }
    fitBounds(b, pad) {
      const la = b.list.map((p) => p.lat);
      const lo = b.list.map((p) => p.lng);
      const [a, c] = [{ lat: Math.max(...la), lng: Math.min(...lo) }, { lat: Math.min(...la), lng: Math.max(...lo) }];
      this.c = { lat: (a.lat + c.lat) / 2, lng: (a.lng + c.lng) / 2 };
      this.z = 21;
      while (this.z > 2 && (px(c, this.z).x - px(a, this.z).x > innerWidth - 2 * pad || px(c, this.z).y - px(a, this.z).y > innerHeight - 2 * pad)) this.z--;
      this.changed();
    }
  }
  class OverlayView {
    static preventMapHitsAndGesturesFrom() {}
    setMap(m) {
      this.map = m;
      m.layers.push(this);
      this.onAdd();
      this.draw();
    }
    getPanes() {
      return { overlayMouseTarget: this.map.el };
    }
    getProjection() {
      const m = this.map;
      return {
        fromLatLngToDivPixel: (p) => {
          const [a, c] = [px(plain(p), m.z), px(m.c, m.z)];
          return { x: a.x - c.x + innerWidth / 2, y: a.y - c.y + innerHeight / 2 };
        },
      };
    }
  }
  window.google = { maps: { Map, LatLng, LatLngBounds, OverlayView, ControlPosition: { RIGHT_TOP: 1 }, event: { addListenerOnce: (_m, _e, f) => once.push(f) } } };
  window[new URL(document.querySelector('script[src*="maps.googleapis.com"]').src).searchParams.get("callback")]();
})();
