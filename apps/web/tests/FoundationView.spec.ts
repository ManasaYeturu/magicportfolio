import { render } from "@testing-library/vue";
import { describe, expect, it } from "vitest";
import FoundationView from "../src/views/FoundationView.vue";

describe("foundation view", () => {
  it("renders the application startup message", () => {
    const { getByRole, getByText } = render(FoundationView);
    expect(getByRole("heading", { name: "Foundation ready" })).toBeTruthy();
    expect(getByText(/server-rendering pipeline are running/i)).toBeTruthy();
  });
});
