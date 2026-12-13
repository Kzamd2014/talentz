import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "./site-footer";

describe("SiteFooter", () => {
  it("says the organization is responsible for the data it collects", () => {
    render(<SiteFooter />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(/responsible for the personal data it holds/);
    expect(footer).toHaveTextContent(/consent/);
    expect(footer).toHaveTextContent(/how long it is kept/);
    expect(footer).toHaveTextContent(/how it uses the results/);
  });

  it("says the software comes without warranty and links the license", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("contentinfo")).toHaveTextContent(/as is, without warranty/);
    expect(screen.getByRole("link", { name: "MIT license" })).toHaveAttribute(
      "href",
      "https://github.com/Kzamd2014/talentz/blob/main/LICENSE",
    );
  });
});
