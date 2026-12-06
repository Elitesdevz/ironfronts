# Europe map material

This directory contains the static map and opening ownership for Europe at War. The compiler builds from these files directly. The optional importer in `scripts/importers/extract-europe-har.mjs` can regenerate the sanitized input files.

- Map ID: `23114_3`, version 38, 5,935 × 3,950 map units.
- 634 provinces, 665 sea points, 53 territorial countries and 4,969 exact movement connections.
- Static boundaries, detached components, centers, terrain markers, ownership, resource production and original triangulations are retained.
- The captured opening state supplies province and sea labels, country names, colors and starting owners. Account identifiers, usernames, messages and live game state are excluded.
- The matching region files are empty because this map has no region (`rg`) assignments. Horizontal wrapping is disabled.

The build uses `MAP_KIND=europe node scripts/build/build-world.mjs` (or `npm run build:europe`) and writes `public/europe`. World remains the default map.
