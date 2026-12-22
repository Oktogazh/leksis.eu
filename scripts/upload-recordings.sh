#!/usr/bin/env bash
# Upload a course's converted recordings (NN.m4a) to an existing public Hugging Face dataset.
#
# How to run it, once `hf auth login` has been done in a terminal:
#   scripts/upload-recordings.sh <account>/<dataset> [folder]
# The folder defaults to ~/Documents/fluens-export/m4a.
#
# - Only files named with digits and .m4a are sent; anything else in the folder stays on the Mac.
# - It never creates the dataset nor changes its visibility: it stops if the dataset is missing
#   or private.
# - If the dataset has no README.md, one is added that states the licence (CC BY-NC-SA 4.0).
#   An existing one is left alone.
# - Safe to run again: files already there and unchanged are not sent a second time.
# - It holds no secret: `hf` uses its own login.
# Each file is then at https://huggingface.co/datasets/<account>/<dataset>/resolve/main/NN.m4a
set -euo pipefail

dataset="${1:?usage: scripts/upload-recordings.sh <account>/<dataset> [folder]}"
folder="${2:-$HOME/Documents/fluens-export/m4a}"

command -v hf >/dev/null || { echo "hf is not installed" >&2; exit 1; }
hf auth whoami >/dev/null || { echo "not logged in: run hf auth login" >&2; exit 1; }
folder="$(cd "$folder" && pwd)"
info="$(hf datasets info "$dataset" --json)" || { echo "dataset $dataset not found" >&2; exit 1; }
node -e 'process.exit(JSON.parse(process.argv[1]).private === false ? 0 : 1)' "$info" ||
  { echo "dataset $dataset is not public" >&2; exit 1; }

count="$(find "$folder" -maxdepth 1 -type f -name '[0-9]*.m4a' ! -name '*[!0-9]*.m4a' | wc -l | tr -d ' ')"
[ "$count" -gt 0 ] || { echo "no recording in $folder" >&2; exit 1; }
echo "Uploading $count recordings to $dataset"

if ! node -e 'process.exit(JSON.parse(process.argv[1]).siblings.some((f) => f.rfilename === "README.md") ? 0 : 1)' "$info"; then
  card="$(mktemp)"
  trap 'rm -f "$card"' EXIT
  printf '%s\n' '---' 'license: cc-by-nc-sa-4.0' '---' '' \
    'Lesson recordings used by [Leksis](https://leksis.eu).' '' \
    'Licence: [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).' >"$card"
  hf upload "$dataset" "$card" README.md --type dataset --commit-message "State the licence"
fi

# Hand hf a folder that holds only the recordings, so nothing else can be sent.
stage="$(mktemp -d)"
trap 'rm -rf "$stage" "${card:-}"' EXIT
find "$folder" -maxdepth 1 -type f -name '[0-9]*.m4a' ! -name '*[!0-9]*.m4a' -exec ln -s {} "$stage/" \;
hf upload "$dataset" "$stage" . --type dataset --commit-message "Add recordings"
