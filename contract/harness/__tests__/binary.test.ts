// @vitest-environment node
import { describe, expect, it } from "vitest";
import { describeFile } from "../binary";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const bytes = (text: string) => new TextEncoder().encode(text);

describe("describeFile", () => {
  it("names a PDF, whose bytes change with the time it was made", () => {
    expect(describeFile("application/pdf", bytes("%PDF-1.7\n..."))).toBe("<pdf>");
  });

  it("names a Word file, which is a zip", () => {
    expect(describeFile(DOCX, bytes("PK\u0003\u0004..."))).toBe("<docx>");
  });

  it("shows a file that isn't what its type says", () => {
    expect(describeFile("application/pdf", bytes("not a pdf"))).toBe("<not a pdf>");
    expect(describeFile(DOCX, bytes("%PDF-1.7"))).toBe("<not a docx>");
  });

  it("leaves text to be shown as it is", () => {
    expect(describeFile("text/markdown", bytes("# Title"))).toBeUndefined();
    expect(describeFile("", bytes("plain"))).toBeUndefined();
  });
});
