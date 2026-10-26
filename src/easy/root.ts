// The package root: the public API plus the easy API.
import { createMimirAuditedDirectReadConsumerInstructions as auditedDirectRead, createMimirCompositeRefreshReadConsumerInstructions as compositeRefreshRead,
  createMimirRefreshReadConsumerInstructions as refreshRead } from "../consumer.js";

export * from "../publicApi.js";
export * from "./index.js";

/** @deprecated No known user (legacy V0 consumer model). Use `withFreshPrice`. */
export const createMimirRefreshReadConsumerInstructions = refreshRead;
/** @deprecated No known user (legacy V0 consumer model). Use `withFreshPrice`. */
export const createMimirAuditedDirectReadConsumerInstructions = auditedDirectRead;
/** @deprecated No known user (legacy V0 consumer model). Use `withFreshPrice`. */
export const createMimirCompositeRefreshReadConsumerInstructions = compositeRefreshRead;
