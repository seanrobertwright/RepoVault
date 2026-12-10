import { act, fireEvent } from "@testing-library/react";
import { vi } from "vitest";

// jsdom has no layout, so a drag test says where its elements are.

export interface Point {
  x: number;
  y: number;
}

/**
 * Puts each element that `place` gives a centre at that point, 100 pixels square.
 * The rest have no size. Also answers what is under the pointer.
 */
export function layOut(place: (element: Element) => Point | undefined) {
  const box = (element: Element) => {
    const centre = place(element);
    return centre ? new DOMRect(centre.x - 50, centre.y - 50, 100, 100) : new DOMRect();
  };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return box(this);
  });
  document.elementsFromPoint = (x, y) =>
    [...document.querySelectorAll("*")].filter((element) => {
      const { left, right, top, bottom } = box(element);
      return x >= left && x < right && y >= top && y < bottom;
    });
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));

/** Drags with the pointer from one point to another, past the distance that starts a drag. */
export async function drag(element: Element, from: Point, to: Point) {
  const at = ({ x, y }: Point) => ({ clientX: x, clientY: y, button: 0, isPrimary: true });
  fireEvent.pointerDown(element, at(from));
  fireEvent.pointerMove(document, at({ x: from.x + 20, y: from.y + 20 }));
  await settle();
  fireEvent.pointerMove(document, at(to));
  await settle();
  fireEvent.pointerUp(document, at(to));
  await settle();
}
