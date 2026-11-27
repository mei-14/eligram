# Eligram — Deep-Logic & Keepsake Nonograms

**Eligram** is an offline-ready Web & Installable PWA puzzle game and custom keepsake studio featuring 6 advanced Nonogram logic topologies—every single puzzle mathematically verified by a **5-tier human-logic solver** to require **strictly zero guessing**.

## Modes Included
1. **Hexagonal Nonograms (3-Axis Picross)** — Pointy-top hex grids constrained across Horizontal, NE–SW, and NW–SE rays with a Zero-Head-Tilt 3-Axis Inspector HUD.
2. **Wrap-Around (Torus) Nonograms** — Cyclic (`↻`) grids with a live Ghost Mirror Margin and Free-Panning viewport seam controls.
3. **Partial / Fogged Clues + Killer Cages** — `?` and `Σ` line clues paired with planar 4-colored Killer Sudoku sum cages.
4. **Connected-Shape ("Single Island") Nonograms** — Nurikabe-inspired global orthogonal connectivity (`1 Island`) + **No `2×2` Solid Blocks**, with welded island contours and live `2×2` Pool Threat Guards.
5. **Dual-Grid Linked Nonograms** — Side-by-side & mobile **Onion-Skin** boards with mutual exclusion (`A ∩ B = ∅`) and shared `Σ` row sums that merge into 2-layer pixel art.
6. **Custom Memory Studio & Solution-Locked Gift Packs (`.eligram`)** — Import personal photos or sculpt pixel art up to `25×25`, auto-resolve switching ambiguities with **1-click Cage Rescue** (zero pixels altered), and export **AES-256-GCM** solution-locked Polaroid keepsakes.

## Quick Start

```powershell
npm.cmd install
npm.cmd run dev
```

## Verify Zero-Guess Campaign & Production Build

```powershell
npm.cmd test
npm.cmd run build
```
