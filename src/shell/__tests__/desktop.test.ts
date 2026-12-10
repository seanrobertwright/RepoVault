import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { saveApiDownloads } from "../desktop";

const invoke = vi.fn();
let stop = () => {};

beforeEach(() => {
  invoke.mockReset().mockResolvedValue("C:\\Downloads\\logs.zip");
  vi.stubGlobal("__TAURI_INTERNALS__", { invoke });
});

afterEach(() => {
  stop();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

/** Clicks the link's content and says whether the browser would still follow the link. */
function click(link: string) {
  document.body.innerHTML = link;
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  document.querySelector("a span")!.dispatchEvent(event);
  const followed = !event.defaultPrevented;
  event.preventDefault(); // jsdom can't navigate
  return followed;
}

const FILE = '<a download href="/api/logs/1?owner=a&amp;repo=b"><span>Download</span></a>';

it("saves a file from the API through the app's command", () => {
  stop = saveApiDownloads();
  expect(click(FILE)).toBe(false);
  expect(invoke).toHaveBeenCalledExactlyOnceWith("save_response", {
    address: "/api/logs/1?owner=a&repo=b",
  });
});

it("says why a file could not be saved", async () => {
  const alert = vi.spyOn(window, "alert").mockImplementation(() => {});
  invoke.mockRejectedValue({ error: "The artifact has expired" });
  stop = saveApiDownloads();
  click(FILE);
  await vi.waitFor(() => expect(alert).toHaveBeenCalledWith("The artifact has expired"));
});

it.each([
  ["a page of the app", '<a href="/repos"><span>Repos</span></a>'],
  ["an API address that isn't a download", '<a href="/api/logs/1"><span>Logs</span></a>'],
  ["data made in the page", '<a download href="blob:http://localhost/1"><span>Export</span></a>'],
  ["a file elsewhere", '<a download href="https://example.com/api/a"><span>File</span></a>'],
])("leaves %s to the browser", (_name, link) => {
  stop = saveApiDownloads();
  expect(click(link)).toBe(true);
  expect(invoke).not.toHaveBeenCalled();
});

it("does nothing on the web", () => {
  vi.unstubAllGlobals();
  stop = saveApiDownloads();
  expect(click(FILE)).toBe(true);
});
