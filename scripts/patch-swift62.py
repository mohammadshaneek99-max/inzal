"""Lets expo-modules-jsi compile with Swift 6.2 (Xcode 26.3).

Swift 6.3 accepts passing the raw slot pointer into the isolated closure; 6.2's
region checker reports it as a data race. Wrapping the pointer in an unchecked
Sendable box expresses the same thing the code already asserts with
nonisolated(unsafe). Remove once the build runner has Xcode 26.4 or newer.
"""
import pathlib, sys

path = pathlib.Path("node_modules/expo-modules-jsi/apple/Sources/ExpoModulesJSI/Runtime/Values/JavaScriptObject.swift")
src = path.read_text()
old = "        try encode(JavaScriptValue.Slot(slot), runtime)"
if old not in src:
    sys.exit(f"patch-swift62: expected line not found in {path}")
src = src.replace(
    "    nonisolated(unsafe) let slot = buffer.baseAddress!",
    "    nonisolated(unsafe) let slot = buffer.baseAddress!\n    let boxedSlot = _InzalSendableSlot(pointer: slot)",
    1,
).replace(old, "        try encode(JavaScriptValue.Slot(boxedSlot.pointer), runtime)", 1)
src += "\nprivate struct _InzalSendableSlot: @unchecked Sendable {\n  let pointer: UnsafeMutablePointer<facebook.jsi.Value>\n}\n"
path.write_text(src)
print("patch-swift62: applied")
