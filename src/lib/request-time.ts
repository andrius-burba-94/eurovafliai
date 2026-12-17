import "server-only";

import { cache } from "react";

/**
 * When this request began rendering, fixed by its first caller. A live
 * surface checks for writes since then instead of re-rendering the page on
 * its first connect (`connectCatchUp`), so pages call this before their reads.
 */
export const requestStartedAt = cache(() => new Date().toISOString());
