"use client";

import { useEffect } from "react";
import { markUpdatesSeen } from "./whats-new-actions";

/** Opening the archive counts as seeing every update (DECISIONS 03.12). Renders nothing. */
export function MarkUpdatesSeen() {
  useEffect(() => {
    void markUpdatesSeen().catch(() => {});
  }, []);
  return null;
}
