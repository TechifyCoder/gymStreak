import { describe, it, expect } from "vitest";
import { haversineMetres } from "../src/lib/haversine";

describe("haversineMetres", () => {
  it("returns 0 for the same point", () => {
    expect(haversineMetres(28.6139, 77.2090, 28.6139, 77.2090)).toBe(0);
  });

  it("returns roughly 111 km per degree of latitude", () => {
    const d = haversineMetres(0, 0, 1, 0);
    expect(d).toBeGreaterThan(110_000);
    expect(d).toBeLessThan(112_000);
  });

  it("computes known distance: Taj Mahal to India Gate (~179 km)", () => {
    // Taj Mahal: 27.1751, 78.0421  |  India Gate: 28.6129, 77.2295
    // Actual haversine distance ≈ 178-180 km
    const d = haversineMetres(27.1751, 78.0421, 28.6129, 77.2295);
    expect(d).toBeGreaterThan(170_000);
    expect(d).toBeLessThan(190_000);
  });

  it("returns small distance for points ~100 m apart", () => {
    // ~0.0009 degrees latitude ≈ 100 m
    const d = haversineMetres(28.6139, 77.2090, 28.6148, 77.2090);
    expect(d).toBeGreaterThan(80);
    expect(d).toBeLessThan(120);
  });

  it("is symmetric", () => {
    const a = haversineMetres(12.9716, 77.5946, 19.0760, 72.8777);
    const b = haversineMetres(19.0760, 72.8777, 12.9716, 77.5946);
    expect(Math.abs(a - b)).toBeLessThan(0.001);
  });
});
