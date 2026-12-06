#!/usr/bin/env bash
# Builds one registry entry's pack from source, the way the check and publish workflows both do.
#
#   scripts/build-entry.sh packs/<pack-id>.yaml <work dir>
#
# An entry names its source one of two ways:
#   - `repo`, `tag` and `commit`: the pack lives in its creator's own repo (made from the pack template);
#   - `path: packs/<pack-id>`: the pack's source is kept in this repo (packs curated here). It builds with this repo's
#     own SDK version (the root package.json and package-lock.json); without those a `path` entry fails here.
#
# A pack kept here may list other packs kept here in pack.json's `requires.packs` (it uses their cards, encounter sets or
# scenarios). Each one, and each pack those require in turn, must have its own `path` entry packs/<id>.yaml and folder
# under SOURCE_ROOT, with no DRAFT file; they are copied side by side into <work dir>/requires/<id> and handed to
# `mc-pack validate|test|build` with `--with` (SDK 1.4.0+, game issue #1222), so the games install them. A required pack
# is checked as its own entry, not here. A repo entry may not require other packs yet: its creator's repo can't be
# built against another approved pack's content. Both are refused early, before any of the pack's code runs.
#
# The validate step is `mc-pack validate --publish`, which also requires pack.json's permission to record the
# creator's grant; a pack with a DRAFT file is refused before that (--publish would skip the permission for it).
#
# SOURCE_ROOT, when set, is where a `path` entry's folder and the root package.json / package-lock.json are read from
# (the check workflow hands them over as data from the pull request); it defaults to this repo's checkout.
# scripts/build-entry-sdk.test.mjs uses it to run this script, unchanged, on a fixture pack with a real SDK tarball.
#
# Writes <work dir>/entry.json (the entry as JSON), <work dir>/src (the pack's source), <work dir>/out (what
# `mc-pack build --out` writes: pack.json, the zip, preview.json, thumb.webp, the data files and card pictures) and
# <work dir>/summary.md (what the check comments on the pull request). Fails if the entry is malformed, a repo entry's
# tag doesn't point at `commit`, the pack fails `mc-pack validate` or `mc-pack test`, or a repo entry's built zip is
# missing from, or differs from the zip on, the pack's own release.
#
# This script runs pack code (npm ci, mc-pack) and must run without a GitHub token: a repo entry's release zip is
# fetched beforehand, in its own step, by scripts/fetch-release.sh into <work dir>/release/.
set -euo pipefail

entry_file="$1"
work="$2"
root="$(cd "$(dirname "$0")/.." && pwd)"
source_root="${SOURCE_ROOT:-$root}"
mkdir -p "$work"
yq -o=json '.' "$entry_file" > "$work/entry.json"

field() { jq -er "$1" "$work/entry.json" || { echo "::error file=$entry_file::$1 is missing" >&2; exit 1; }; }
id=$(field '.id')
field '.creator' > /dev/null
field '.permission.by' > /dev/null
field '.permission.evidence' > /dev/null
field '.permission.date' > /dev/null

[[ "$(basename "$entry_file" .yaml)" == "$id" ]] || { echo "::error file=$entry_file::the file name must be <id>.yaml"; exit 1; }
[[ "$id" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || { echo "::error file=$entry_file::id must be lowercase letters, digits and single dashes"; exit 1; }

path=$(jq -r '.path // empty' "$work/entry.json")
# PREFLIGHT_ONLY (below) is for packs kept here: it checks the local folder, so a repo entry is refused for it.
[[ -z "${PREFLIGHT_ONLY:-}" || "$path" == "packs/$id" ]] \
  || { echo "::error file=$entry_file::the preflight only checks a pack kept here: the entry must be path: packs/$id"; exit 1; }
# `adopt: game` takes an id over from the game repo's own publish (README, "Packs kept in this repo"). Only a `path`
# entry may adopt, and the gate keeps those to the maintainer, so a submission can never take over another's id.
adopt=$(jq -r '.adopt // empty' "$work/entry.json")
if [[ -n "$adopt" ]]; then
  [[ "$adopt" == "game" ]] || { echo "::error file=$entry_file::adopt can only be game"; exit 1; }
  [[ -n "$path" ]] || { echo "::error file=$entry_file::only a path entry (a pack kept in this repo) may adopt an id"; exit 1; }
fi
if [[ -n "$path" ]]; then
  # A pack kept in this repo.
  [[ "$path" == "packs/$id" ]] || { echo "::error file=$entry_file::path must be packs/$id"; exit 1; }
  [[ -z "$(jq -r '.repo // .tag // .commit // empty' "$work/entry.json")" ]] \
    || { echo "::error file=$entry_file::give either path or repo/tag/commit, not both"; exit 1; }
  [[ -f "$source_root/$path/pack.json" ]] || { echo "::error file=$entry_file::$path/pack.json is missing"; exit 1; }
  if [[ ! -f "$source_root/package.json" || ! -f "$source_root/package-lock.json" ]]; then
    echo "::error file=$entry_file::path entries are not supported yet: they build with this repo's root package.json" \
      "and package-lock.json pinning the pack SDK, which arrive once the SDK is published on npm. Until then, keep" \
      "the pack in its own repo made from the pack template and give repo, tag and commit instead."
    exit 1
  fi
  rm -rf "$work/src"
  cp -r "$source_root/$path" "$work/src"
  cp "$source_root/package.json" "$source_root/package-lock.json" "$work/src/"
  source_note="kept in this repo at \`$path\`"
else
  repo=$(field '.repo')
  tag=$(field '.tag')
  commit=$(field '.commit')
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "::error file=$entry_file::commit must be a full 40-character sha"; exit 1; }
  [[ "$repo" =~ ^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "::error file=$entry_file::repo must be a https://github.com/<owner>/<repo> address"; exit 1; }

  # The tag must point at `commit` (an annotated tag's ^{} line wins).
  tag_sha=$(git ls-remote "$repo" "refs/tags/$tag" "refs/tags/$tag^{}" | awk '{print $1}' | tail -n 1)
  [[ "$tag_sha" == "$commit" ]] || { echo "::error file=$entry_file::tag $tag points at ${tag_sha:-nothing}, not $commit"; exit 1; }

  git init -q "$work/src"
  git -C "$work/src" fetch -q --depth 1 "$repo" "$commit"
  git -C "$work/src" checkout -q FETCH_HEAD
  source_note="$repo at \`$tag\`"
fi

pack_id=$(jq -er '.id' "$work/src/pack.json")
[[ "$pack_id" == "$id" ]] || { echo "::error file=$entry_file::pack.json's id is $pack_id, not $id"; exit 1; }
[[ ! -e "$work/src/DRAFT" ]] || { echo "::error file=$entry_file::the pack has a DRAFT file: it is not ready to publish"; exit 1; }
# requires.packs, checked before any pack code runs (and again on the built pack.json below): every pack it lists, and
# every pack those list in turn, must be a pack kept here with an approved-shape entry. They are copied into
# $work/requires/<id>/, side by side, which is also where mc-pack looks for a required pack's own requirements.
required_of() {
  jq -r '(.requires.packs // []) | if type == "array" then .[] else error("requires.packs must be a list") end' "$1" \
    || { echo "::error file=$entry_file::$1: requires.packs must be a list of pack ids" >&2; exit 1; }
}
# (Assigned first so a malformed list fails the script: a failure inside <(...) would not.)
direct_list=$(required_of "$work/src/pack.json")
mapfile -t direct <<< "$direct_list"
[[ -n "$direct_list" ]] || direct=()
with_args=()
rm -rf "$work/requires"
if (( ${#direct[@]} > 0 )); then
  [[ -n "$path" ]] || {
    echo "::error file=$entry_file::pack.json requires other packs (${direct[*]}): only a pack kept in this repo" \
      "(a path entry) may require other packs for now. Make the pack stand alone, or ask in the custom content discussion."
    exit 1
  }
  mkdir -p "$work/requires"
  queue=("${direct[@]}")
  seen=" "
  while (( ${#queue[@]} > 0 )); do
    rid="${queue[0]}"
    queue=("${queue[@]:1}")
    [[ "$seen" == *" $rid "* ]] && continue
    seen+="$rid "
    [[ "$rid" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] \
      || { echo "::error file=$entry_file::requires.packs lists \"$rid\", which is not a pack id"; exit 1; }
    [[ "$rid" != "$id" ]] \
      || { echo "::error file=$entry_file::requires.packs leads back to $id itself: packs can't require each other in a loop"; exit 1; }
    rentry="$source_root/packs/$rid.yaml"
    [[ -f "$rentry" ]] \
      || { echo "::error file=$entry_file::requires pack $rid, which has no entry packs/$rid.yaml in this registry"; exit 1; }
    [[ "$(yq -r '.path // ""' "$rentry")" == "packs/$rid" ]] \
      || { echo "::error file=$entry_file::requires pack $rid, which is not kept in this repo (packs/$rid.yaml is not path: packs/$rid): only packs kept here can be required for now"; exit 1; }
    [[ -f "$source_root/packs/$rid/pack.json" ]] \
      || { echo "::error file=$entry_file::requires pack $rid, but packs/$rid/pack.json is missing"; exit 1; }
    [[ "$(jq -r '.id' "$source_root/packs/$rid/pack.json")" == "$rid" ]] \
      || { echo "::error file=$entry_file::requires pack $rid, but packs/$rid/pack.json's id is not $rid"; exit 1; }
    [[ ! -e "$source_root/packs/$rid/DRAFT" ]] \
      || { echo "::error file=$entry_file::requires pack $rid, which has a DRAFT file: it is not ready to publish"; exit 1; }
    cp -r "$source_root/packs/$rid" "$work/requires/$rid"
    more_list=$(required_of "$work/requires/$rid/pack.json")
    [[ -z "$more_list" ]] || { mapfile -t more <<< "$more_list"; queue+=("${more[@]}"); }
  done
  for rid in "${direct[@]}"; do with_args+=(--with "$work/requires/$rid"); done
fi

# PREFLIGHT_ONLY=1 stops here, before any pack code runs: everything above is the registry's whole preflight (the
# entry, its source, pack.json's id, DRAFT, requires.packs). The validate-and-fix skill's `check.mjs --publish` runs
# this script that way, so its answer is the registry's own.
if [[ -n "${PREFLIGHT_ONLY:-}" ]]; then
  echo "preflight ok: $id"
  exit 0
fi

# The pack (or this repo, for packs kept here) pins its SDK version in its lockfile; install with scripts off so a
# pack can't run code here.
(cd "$work/src" && npm ci --ignore-scripts --no-audit --no-fund)
(cd "$work/src" && npx --no-install mc-pack validate . --publish "${with_args[@]}")
(cd "$work/src" && npx --no-install mc-pack test . "${with_args[@]}")
(cd "$work/src" && npx --no-install mc-pack build . --out "$work/out" "${with_args[@]}")

version=$(jq -er '.version' "$work/out/pack.json")
[[ "$(jq -c '.requires.packs // []' "$work/out/pack.json")" == "$(jq -c '.requires.packs // []' "$work/src/pack.json")" ]] \
  || { echo "::error file=$entry_file::the built pack.json's requires.packs differs from the source's"; exit 1; }
zip="$work/out/$id-$version.zip"
sha=$(sha256sum "$zip" | awk '{print $1}')

if [[ -n "$path" ]]; then
  release_note="built here"
else
  # The creator's own release must carry the same bytes, so what players get is what the creator published
  # (scripts/fetch-release.sh downloaded it; a missing zip fails here too).
  if ! problem=$(node "$root/scripts/compare-release-zip.mjs" "$zip" "$work/release/$id-$version.zip" 2>&1); then
    echo "::error file=$entry_file::$problem"
    exit 1
  fi
  release_note="matches the release's zip"
fi

{
  echo "### \`$id\` $version"
  echo
  echo "- Source: $source_note"
  echo "- Size: $(stat -c %s "$zip") bytes (zip), sha256 \`$sha\` ($release_note)"
  echo "- Needs app: \`$(jq -r '.requires.app' "$work/out/pack.json")\`"
  echo "- Needs packs: $(jq -r '.requires.packs | if length == 0 then "none" else join(", ") end' "$work/out/pack.json")"
  echo "- Cards: $(jq -r '.files | map(select(.path | startswith("cards/"))) | length' "$work/out/pack.json") card images"
  echo "- Permission: $(jq -r '.permission.by + ", " + .permission.date + " (" + .permission.evidence + ")"' "$work/entry.json")"
  echo
  echo "<details><summary>Engine features used</summary>"
  echo
  jq -r '.requires.dslFeatures[] | "- `" + . + "`"' "$work/out/pack.json"
  echo
  echo "</details>"
} > "$work/summary.md"
echo "$sha" > "$work/zip.sha256"
echo "$version" > "$work/version"
