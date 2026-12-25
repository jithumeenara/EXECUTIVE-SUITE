import { describe, expect, it } from "vitest";
import { isParliament, regionOf, stateAt, stateFromName, stateFromText } from "@/lib/where-region";
import { STATE_CODES, STATES } from "@/lib/state-names";

describe("stateAt", () => {
  const cases: [string, number, number, string | null][] = [
    ["Thiruvananthapuram", 8.5241, 76.9366, "KL"],
    ["Parassala", 8.3465, 77.153, "KL"],
    ["Nagercoil", 8.1833, 77.4119, "TN"],
    ["Palakkad", 10.7867, 76.6548, "KL"],
    ["Walayar (Kerala side)", 10.8186, 76.8450, "KL"],
    ["Coimbatore", 11.0168, 76.9558, "TN"],
    ["Kasaragod", 12.4996, 74.9869, "KL"],
    ["Mangaluru", 12.9141, 74.856, "KA"],
    ["Kumily", 9.603, 77.17, "KL"],
    ["Theni", 10.0104, 77.4768, "TN"],
    ["Sulthan Bathery", 11.6642, 76.257, "KL"],
    ["Gudalur", 11.5036, 76.4912, "TN"],
    ["Mahe", 11.7014, 75.536, "PY"],
    ["Kochi", 9.9312, 76.2673, "KL"],
    ["Kollam", 8.8932, 76.6141, "KL"],
    ["Vypin", 10.0, 76.22, "KL"],
    ["New Delhi", 28.6139, 77.209, "DL"],
    ["Noida", 28.5355, 77.391, "UP"],
    ["Gurugram", 28.4595, 77.0266, "HR"],
    ["Mumbai", 19.076, 72.8777, "MH"],
    ["Bengaluru", 12.9716, 77.5946, "KA"],
    ["Hyderabad", 17.385, 78.4867, "TG"],
    ["Kavaratti", 10.5626, 72.6369, "LD"],
    ["Port Blair", 11.6234, 92.7265, "AN"],
    ["Chennai", 13.0827, 80.2707, "TN"],
    ["Kolkata", 22.5726, 88.3639, "WB"],
    ["Puducherry town", 11.9139, 79.8145, "PY"],
    ["Arabian Sea", 8.0, 74.0, null],
    ["Colombo", 6.9271, 79.8612, null],
    ["London", 51.5072, -0.1276, null],
    ["not a number", Number.NaN, 76, null],
  ];
  for (const [name, lat, lng, want] of cases) it(`${name}`, () => expect(stateAt(lat, lng)).toBe(want));

  it("a point just off the coast gets the nearest state", () => {
    expect(stateAt(8.5, 76.905)).toBe("KL"); // sea off Thiruvananthapuram, about 3 km
  });
});

describe("state names", () => {
  it("has both names for every code and 36 codes", () => {
    expect(STATE_CODES).toHaveLength(36);
    for (const c of STATE_CODES) expect(STATES[c].en && STATES[c].ml).toBeTruthy();
  });
});

describe("stateFromText", () => {
  it("reads Google style addresses", () => {
    expect(stateFromText("Vadakara, Kerala 673101, India")).toBe("KL");
    expect(stateFromText("Sansad Marg, New Delhi, Delhi 110001, India")).toBe("DL");
    expect(stateFromText("MG Road, Bengaluru, Karnataka 560001, India")).toBe("KA");
    expect(stateFromText("Gandhi Rd, Coimbatore, Tamil Nadu 641001, India")).toBe("TN");
  });
  it("takes the last state named", () => {
    expect(stateFromText("Kerala Bhavan, Kasturba Gandhi Marg, New Delhi, Delhi 110001, India")).toBe("DL");
    expect(stateFromText("Delhi Public School, Kochi, Kerala 682001, India")).toBe("KL");
  });
  it("is empty without a state", () => {
    expect(stateFromText(null)).toBeNull();
    expect(stateFromText("")).toBeNull();
    expect(stateFromText("Main Road, Kochi")).toBeNull();
  });
  it("needs whole words", () => {
    expect(stateFromText("Keralapuram Road, Kollam")).toBeNull();
    expect(stateFromText("Goanet Street")).toBeNull();
  });
  it("reads Malayalam", () => {
    expect(stateFromText("വടകര, കേരളം 673101, ഇന്ത്യ")).toBe("KL");
    expect(stateFromText("കോഴിക്കോട്, കേരളത്തിൽ")).toBe("KL");
    expect(stateFromText("സൻസദ് മാർഗ്, ന്യൂഡൽഹി")).toBe("DL");
    expect(stateFromText("ഡൽഹിയിൽ")).toBe("DL");
    expect(stateFromText("കോയമ്പത്തൂർ, തമിഴ്നാട്ടിൽ")).toBe("TN");
    expect(stateFromText("ഗോവണി റോഡ്")).toBeNull();
  });
  it("reads & and spelling variants", () => {
    expect(stateFromText("Srinagar, Jammu & Kashmir")).toBe("JK");
    expect(stateFromText("Cuttack, Orissa")).toBe("OD");
  });
});

describe("stateFromName", () => {
  it("is certain for a state or Delhi name", () => {
    expect(stateFromName("Kerala")).toBe("KL");
    expect(stateFromName("New Delhi")).toBe("DL");
    expect(stateFromName("Delhi")).toBe("DL");
    expect(stateFromName("ഡൽഹി")).toBe("DL");
    expect(stateFromName("ന്യൂഡൽഹി")).toBe("DL");
    expect(stateFromName("Karol Bagh, Delhi")).toBe("DL");
    expect(stateFromName("Munnar, Kerala, India")).toBe("KL");
    expect(stateFromName("Madurai, Tamil Nadu 625001")).toBe("TN");
  });
  it("is not certain otherwise", () => {
    expect(stateFromName("Delhi Public School, Kochi")).toBeNull();
    expect(stateFromName("Kerala Bhavan")).toBeNull();
    expect(stateFromName("Kochi")).toBeNull();
    expect(stateFromName("New Delhi Hotel, Kollam")).toBeNull();
    expect(stateFromName("")).toBeNull();
  });
  it("knows the Parliament building", () => {
    expect(stateFromName("Parliament House")).toBe("DL");
    expect(stateFromName("Sansad Bhavan, New Delhi")).toBe("DL");
  });
});

describe("isParliament", () => {
  const at = (name: string, latitude: number | null, longitude: number | null) => ({ name, latitude, longitude });
  it("by coordinates, about 450 m", () => {
    expect(isParliament(at("Office", 28.6172, 77.209))).toBe(true);
    expect(isParliament(at("Office", 28.6195, 77.2106))).toBe(true); // about 300 m
    expect(isParliament(at("Parliament House", 28.6139, 77.4))).toBe(false); // the name does not help with a wrong point
    expect(isParliament(at("Kerala House", 28.6247, 77.2154))).toBe(false); // about 900 m
  });
  it("by name without coordinates", () => {
    for (const n of ["Parliament House", "Sansad Bhavan", "Samvidhan Sadan", "Parliament", "Parliament, New Delhi", "പാർലമെന്റ് മന്ദിരം", "പാർലമെൻ്റ് മന്ദിരം", "പാർലമെൻറ് മന്ദിരം", "പാർലമെന്റ്"]) {
      expect(isParliament(at(n, null, null)), n).toBe(true);
    }
  });
  it("is not a place that only has the word", () => {
    expect(isParliament(at("Parliament constituency office, Kollam", null, null))).toBe(false);
    expect(isParliament(at("Parliament, Kollam", null, null))).toBe(false);
    expect(isParliament(at("Kochi", null, null))).toBe(false);
  });
});

describe("regionOf", () => {
  it("uses coordinates first", () => {
    expect(regionOf({ name: "Hotel", address: "x, Delhi", latitude: 9.9312, longitude: 76.2673 })).toEqual({ state: "KL", parliament: false });
  });
  it("then the address, then the name", () => {
    expect(regionOf({ name: "Hall", address: "Vadakara, Kerala 673101, India", latitude: null, longitude: null })).toEqual({ state: "KL", parliament: false });
    expect(regionOf({ name: "Munnar, Kerala", address: null, latitude: null, longitude: null })).toEqual({ state: "KL", parliament: false });
    expect(regionOf({ name: "Hall", address: null, latitude: null, longitude: null })).toBeNull();
    expect(regionOf({ name: "Delhi Public School, Kochi", address: null, latitude: null, longitude: null })).toBeNull();
  });
  it("marks Parliament", () => {
    expect(regionOf({ name: "Office", address: null, latitude: 28.6172, longitude: 77.209 })).toEqual({ state: "DL", parliament: true });
    expect(regionOf({ name: "Sansad Bhavan", address: null, latitude: null, longitude: null })).toEqual({ state: "DL", parliament: true });
    expect(regionOf({ name: "Connaught Place", address: null, latitude: 28.6315, longitude: 77.2167 })).toEqual({ state: "DL", parliament: false });
  });
  it("falls back to the address when the point is abroad or in the sea", () => {
    expect(regionOf({ name: "x", address: "Kochi, Kerala", latitude: 0, longitude: 0 })).toEqual({ state: "KL", parliament: false });
  });
});
