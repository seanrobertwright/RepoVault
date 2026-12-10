import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RadioTiles } from "./radio-tiles";

afterEach(cleanup);

const OPTIONS = [
  { value: "#f00", label: "Color #f00" },
  { value: "#0f0", label: "Color #0f0" },
];

describe("RadioTiles", () => {
  it("tells assistive technology which option is chosen", () => {
    render(<RadioTiles label="Accent color" options={OPTIONS} value="#0f0" onChange={() => {}} />);

    expect(screen.getByRole("radiogroup", { name: "Accent color" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Color #f00" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Color #0f0" })).toBeChecked();
  });

  it("reports the option the user picks", () => {
    const onChange = vi.fn();
    render(<RadioTiles label="Accent color" options={OPTIONS} value="#0f0" onChange={onChange} />);

    fireEvent.click(screen.getByRole("radio", { name: "Color #f00" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("#f00");
  });

  it("keeps two groups on one page apart", () => {
    render(
      <>
        <RadioTiles label="One" options={OPTIONS} value="#f00" onChange={() => {}} />
        <RadioTiles label="Two" options={OPTIONS} value="#0f0" onChange={() => {}} />
      </>,
    );
    expect(screen.getAllByRole("radio", { checked: true })).toHaveLength(2);
  });
});
