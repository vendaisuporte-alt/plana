"use client";
import { createContext, useContext } from "react";
export type OrgState = { org?: string; role?: string; orgName?: string; email?: string; ready: boolean; reload: () => void };
export const OrgCtx = createContext<OrgState>({ ready: false, reload: () => {} });
export const useOrg = () => useContext(OrgCtx);
