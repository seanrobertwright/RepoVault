import { afterEach, beforeEach, expect, it } from "vitest";
import { waitFor } from "@testing-library/react";
import { address, closeShell, fakeApi, installBrowser, openShell } from "./open-shell";

beforeEach(installBrowser);
afterEach(closeShell);

it("sends /tags to the settings page, where tags are managed", async () => {
  fakeApi();
  openShell("/tags");

  await waitFor(() => expect(address()).toBe("/settings"));
});
