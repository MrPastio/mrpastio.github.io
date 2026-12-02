# StrongWorld prototype artwork

These are original procedural SVG illustrations made specifically for StrongWorld, using the M0/M1 placeholder-art allowance. They are not final production art, downloaded assets, or image-generated art. All shapes, details, palette and silhouettes are defined in `src/assets/generate-sprites.mjs`; regeneration is deterministic.

Run `node src/assets/generate-sprites.mjs` from the project root to rebuild the 21 building sprites, tree, rock, two courier sprites and `manifest.json`.

Run `python src/assets/verify-sprites.py` to parse every SVG, compare the building catalog with the manifest, and check dimensions, anchors and self-contained markup using only the Python standard library.

Buildings, trees and rocks use a transparent 240 × 200 viewBox. Buildings share the ground diamond `(120,100) (230,145) (120,190) (10,145)`, with their image anchor at `(0.5,0.95)`; their vertical geometry rises above that footprint. Props use `(0.5,1)`. Couriers use a compact 64 × 96 viewBox for a roughly 14 × 21 world-pixel display: `courier` is empty and `courier-carry` visibly holds a crate. Direction is consistent across building sprites. Teal walls, ivory roofs, upper-left light and warm ground shadows follow the StrongWorld concept; clear silhouettes distinguish functions.

The developer contact sheet is available at `/assets/preview.html` on the local development server. It is an asset-inspection page and is not linked from the game interface.

No external fonts, linked images, scripts, brands, filters, or network resources occur inside the SVGs. Rotation and footprint occupation belong to the renderer and simulation, not these assets. See `manifest.json` for the renderer's explicit paths and anchors.
