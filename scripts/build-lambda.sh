#!/usr/bin/env bash
# Builds lambda/page-thumbnail/build/: app.py + Pillow wheels for the Lambda
# runtime (Linux x86_64, Python 3.12). Terraform zips this folder.
set -euo pipefail

src="lambda/page-thumbnail"
out="$src/build"

rm -rf "$out"
mkdir -p "$out"
python3 -m pip install --quiet --disable-pip-version-check \
  --platform manylinux2014_x86_64 --implementation cp --python-version 3.12 \
  --only-binary=:all: --target "$out" -r "$src/requirements.txt"
cp "$src/app.py" "$out/"
echo "Lambda package ready in $out"
