import { describe, expect, it } from "vitest";
import { placeLine, regionFrom } from "@/lib/place-region";

// A venue's country, state and district from Google's address parts (Places API "addressComponents").
const part = (longText: string, ...types: string[]) => ({ longText, shortText: longText.slice(0, 2).toUpperCase(), types: [...types, "political"] });

describe("country, state and district from Google", () => {
  it("reads an Indian address: the district is level 3, else level 2, else the town", () => {
    const r = regionFrom([part("Vadakara", "locality"), part("Kozhikode", "administrative_area_level_3"), part("Kerala", "administrative_area_level_1"), { longText: "India", shortText: "IN", types: ["country", "political"] }]);
    expect(r).toEqual({ country: "India", state: "Kerala", district: "Kozhikode" });
    expect(regionFrom([part("Kollam", "administrative_area_level_2"), part("Kerala", "administrative_area_level_1"), { longText: "India", shortText: "IN", types: ["country"] }]).district).toBe("Kollam");
    expect(regionFrom([part("Varkala", "locality"), part("Kerala", "administrative_area_level_1"), { longText: "India", shortText: "IN", types: ["country"] }]).district).toBe("Varkala");
  });

  it("reads an address abroad: region, then county or city", () => {
    expect(regionFrom([part("Dubai", "locality"), part("Dubai", "administrative_area_level_1"), { longText: "United Arab Emirates", shortText: "AE", types: ["country"] }])).toEqual({ country: "United Arab Emirates", state: "Dubai", district: "Dubai" });
    expect(regionFrom([part("Manchester", "postal_town"), part("Greater Manchester", "administrative_area_level_2"), part("England", "administrative_area_level_1"), { longText: "United Kingdom", shortText: "GB", types: ["country"] }])).toEqual({ country: "United Kingdom", state: "England", district: "Greater Manchester" });
  });

  it("gives nulls for what is missing or not text, and cleans what it keeps", () => {
    expect(regionFrom(undefined)).toEqual({ country: null, state: null, district: null });
    expect(regionFrom("nonsense")).toEqual({ country: null, state: null, district: null });
    expect(regionFrom([{ longText: 5, types: ["country"] }, { longText: "Ker‮ala", types: ["administrative_area_level_1"] }])).toEqual({ country: null, state: "Kerala", district: null });
    expect(regionFrom([{ longText: "x".repeat(200), types: ["country"] }]).country).toHaveLength(80);
  });

  it("writes the place line: district and state, and the country only when it is not India", () => {
    expect(placeLine({ district: "Kollam", state: "Kerala", country: "India" })).toBe("Kollam, Kerala");
    expect(placeLine({ district: "Kollam", state: null, country: null })).toBe("Kollam");
    expect(placeLine({ district: "Dubai", state: "Dubai", country: "United Arab Emirates" })).toBe("Dubai, United Arab Emirates");
    expect(placeLine({ district: null, state: null, country: null })).toBe("");
  });
});
