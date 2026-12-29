import { expect, test } from "bun:test"
import { inviteCode } from "../frontend/src/lib/invite"

test("reads the code from an invite link or a bare code, and nothing else", () => {
  expect(inviteCode("https://kuddkrig.trashhead.se/join/V3VXY")).toBe("V3VXY")
  expect(inviteCode("v3vxy")).toBe("V3VXY")
  expect(inviteCode("https://example.com/page")).toBeNull()
  expect(inviteCode("https://example.com/HELLO")).toBeNull()
  expect(inviteCode("WIFI:S:home;P:secret;;")).toBeNull()
})
