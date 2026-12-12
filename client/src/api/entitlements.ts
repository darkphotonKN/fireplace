import { api, apiErrorFrom } from "./client";
import type { components } from "./generated/schema";

/**
 * What the caller's role may do today (FS-Y3QMN R27, R31): its role, every
 * feature on or off, every limit (null = unlimited) and today's usage of each.
 * The server stays the authority; the client only reads this to shape the UI.
 */
export type Entitlements = components["schemas"]["Entitlements"];

export type Role = Entitlements["role"];

export const getEntitlements = async (): Promise<Entitlements> => {
  const { data, error, response } = await api.GET("/api/me/entitlements");
  if (error) throw apiErrorFrom(error, response.status);
  return data!;
};
