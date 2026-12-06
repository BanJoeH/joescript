import { describe, expect, it } from "vitest";

import {
  decodeMasterKey,
  generateMasterKey,
  keyedHash,
  loadLedgerKeys,
  seal,
  unseal,
} from "~/lib/crypto.server";

describe("field encryption", () => {
  it("round-trips a sealed value bound to its transaction id", async () => {
    const keys = await loadLedgerKeys(generateMasterKey());
    const sealed = await seal(keys, { name: "Corner Shop" }, "tx_1");
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain("Corner");
    expect(await unseal(keys, sealed, "tx_1")).toEqual({ name: "Corner Shop" });
  });

  it("refuses a different key or a blob moved to another row", async () => {
    const keys = await loadLedgerKeys(generateMasterKey());
    const otherKeys = await loadLedgerKeys(generateMasterKey());
    const sealed = await seal(keys, { name: "Corner Shop" }, "tx_1");
    await expect(unseal(otherKeys, sealed, "tx_1")).rejects.toThrow();
    await expect(unseal(keys, sealed, "tx_2")).rejects.toThrow();
  });

  it("uses a fresh IV each time", async () => {
    const keys = await loadLedgerKeys(generateMasterKey());
    expect(await seal(keys, "same", "tx_1")).not.toBe(await seal(keys, "same", "tx_1"));
  });

  it("keys row hashes and key ids to the master key", async () => {
    const a = await loadLedgerKeys(generateMasterKey());
    const b = await loadLedgerKeys(generateMasterKey());
    expect(await keyedHash(a, "row")).toBe(await keyedHash(a, "row"));
    expect(await keyedHash(a, "row")).not.toBe(await keyedHash(b, "row"));
    expect(a.keyId).not.toBe(b.keyId);
  });

  it("rejects keys that are not 32 bytes of base64", () => {
    expect(() => decodeMasterKey("too-short")).toThrow();
    expect(() => decodeMasterKey(btoa("x".repeat(16)))).toThrow(/32 bytes/);
  });
});
