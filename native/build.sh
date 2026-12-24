#!/bin/sh
set -eu

native=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
root=$(dirname "$native")
stage=$(mktemp -d "${TMPDIR:-/tmp}/ip-popover-build.XXXXXXXX")
trap 'rm -rf "$stage"' EXIT
export CLANG_MODULE_CACHE_PATH="$stage/clang-module-cache"

tsc -p "$native/tsconfig.json" --outDir "$stage/js"
node "$native/bundle.mjs" "$stage/js/dashboard" "$root/src/dashboard" "$stage/web" "$native/preview-fixture.js"
if [ "${1:-}" != "--web-only" ]; then
  for arch in arm64 x86_64; do
    swiftc -swift-version 6 -O -target "$arch-apple-macosx14.0" \
      -framework AppKit -framework WebKit -framework Network \
      -o "$stage/IPPopover-$arch" "$native/IPPopover.swift"
  done
  lipo -create "$stage/IPPopover-arm64" "$stage/IPPopover-x86_64" -output "$stage/IPPopover"
  lipo "$stage/IPPopover" -verify_arch arm64
  lipo "$stage/IPPopover" -verify_arch x86_64
  codesign --force --sign - "$stage/IPPopover"
  codesign --verify --all-architectures "$stage/IPPopover"
fi
mkdir -p "$native/web"
mv "$stage/web/index.html" "$native/web/index.html"
mv "$stage/web/portable.html" "$native/web/portable.html"
mv "$stage/web/preview.html" "$native/preview.html"
if [ -f "$stage/IPPopover" ]; then
  mv "$stage/IPPopover" "$native/IPPopover"
fi
