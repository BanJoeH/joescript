import { createContext } from "react-router";

/** Per-request CSP nonce, set by the Worker and read by `entry.server.tsx`. */
export const cspNonceContext = createContext<string>("");
