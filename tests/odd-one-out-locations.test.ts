/**
 * Tests for src/lib/locations.ts
 *
 * Verifies all locations have valid structure, no duplicates,
 * and helper functions work correctly.
 */

import { LOCATIONS, pickRandomLocation, getLocationNames } from "../src/lib/locations";

describe("LOCATIONS — structure validation", () => {
  test("every location has a non-empty name string", () => {
    for (const loc of LOCATIONS) {
      expect(typeof loc.name).toBe("string");
      expect(loc.name.trim().length).toBeGreaterThan(0);
    }
  });

  test("every location has exactly 4 roles", () => {
    for (const loc of LOCATIONS) {
      expect(loc.roles).toHaveLength(4);
    }
  });

  test("every role is a non-empty string", () => {
    for (const loc of LOCATIONS) {
      for (const role of loc.roles) {
        expect(typeof role).toBe("string");
        expect(role.trim().length).toBeGreaterThan(0);
      }
    }
  });

  test("no duplicate location names", () => {
    const names = LOCATIONS.map((l) => l.name);
    const unique = new Set(names);
    if (unique.size !== names.length) {
      const seen = new Set<string>();
      const dupes = names.filter((n) => {
        if (seen.has(n)) return true;
        seen.add(n);
        return false;
      });
      throw new Error(`Duplicate location names found: ${dupes.join(", ")}`);
    }
    expect(unique.size).toBe(names.length);
  });

  test("has at least 50 locations", () => {
    expect(LOCATIONS.length).toBeGreaterThanOrEqual(50);
  });

  test("no location has duplicate roles within itself", () => {
    for (const loc of LOCATIONS) {
      const unique = new Set(loc.roles);
      if (unique.size !== loc.roles.length) {
        throw new Error(
          `Location "${loc.name}" has duplicate roles: ${loc.roles.join(", ")}`
        );
      }
    }
  });
});

describe("pickRandomLocation", () => {
  test("returns a valid location from the list", () => {
    const loc = pickRandomLocation();
    expect(LOCATIONS).toContainEqual(loc);
  });

  test("returns different locations across many calls (not always the same)", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      seen.add(pickRandomLocation().name);
    }
    // With 50+ locations and 100 draws, we expect at least 5 distinct locations
    expect(seen.size).toBeGreaterThan(5);
  });
});

describe("getLocationNames", () => {
  test("returns an array of strings", () => {
    const names = getLocationNames();
    expect(Array.isArray(names)).toBe(true);
    for (const n of names) expect(typeof n).toBe("string");
  });

  test("length matches LOCATIONS array", () => {
    expect(getLocationNames().length).toBe(LOCATIONS.length);
  });

  test("is sorted alphabetically", () => {
    const names = getLocationNames();
    for (let i = 1; i < names.length; i++) {
      expect(names[i].localeCompare(names[i - 1])).toBeGreaterThanOrEqual(0);
    }
  });

  test("contains every location name exactly once", () => {
    const names = getLocationNames();
    for (const loc of LOCATIONS) {
      expect(names).toContain(loc.name);
    }
  });
});
