// @vitest-environment node
import { describe, it, expect } from "vitest";
import { cosineSimilarity, serializeEmbedding, deserializeEmbedding } from "../embeddings";

describe("embeddings", () => {
  it("cosineSimilarity returns 1 for identical vectors", () => {
    const a = new Float32Array([1, 0, 0]);
    expect(cosineSimilarity(a, a)).toBeCloseTo(1.0);
  });

  it("cosineSimilarity returns 0 for orthogonal vectors", () => {
    const a = new Float32Array([1, 0, 0]);
    const b = new Float32Array([0, 1, 0]);
    expect(cosineSimilarity(a, b)).toBeCloseTo(0.0);
  });

  it("cosineSimilarity returns -1 for opposite vectors", () => {
    const a = new Float32Array([1, 0]);
    const b = new Float32Array([-1, 0]);
    expect(cosineSimilarity(a, b)).toBeCloseTo(-1.0);
  });

  it("serialize/deserialize round-trips correctly", () => {
    const original = [0.5, -0.3, 0.8, 0.1];
    const buffer = serializeEmbedding(original);
    const restored = deserializeEmbedding(buffer);
    expect(Array.from(restored)).toEqual(original.map(n => expect.closeTo(n, 5)));
  });
});
