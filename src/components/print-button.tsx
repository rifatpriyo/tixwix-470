"use client";

import { Button } from "@/components/ui/button";

/** Opens the browser's own print window, which also saves a PDF. */
export const PrintButton = () => (
  <Button className="needs-script" onClick={() => window.print()}>
    Print or save as PDF
  </Button>
);
