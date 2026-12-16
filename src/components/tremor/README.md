# Tremor components

Components in this folder are adapted from [Tremor](https://tremor.so)
(github.com/tremorlabs/tremor), Copyright 2024 Tremor Labs, Inc., licensed
under the Apache License 2.0 (see `LICENSE` here). Tremor's own components
are copied into a project rather than installed, so they live here.

Changes from the originals:

- Colors come from the Talentz palette (CSS variables in `src/app/globals.css`)
  instead of Tremor's blue, gray and emerald defaults.
- `tailwind-variants` is replaced with `class-variance-authority`, and Tremor's
  `cx` helper with our `cn`, so no new packages are needed.
- Accessible names are passed in by the caller instead of a fixed
  "Progress circle" label.

Charts themselves are drawn with Recharts, as Tremor's are.
