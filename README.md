# Marketing ROI Observatory (`mmm-roi-observatory`)

**Interactive Marketing Mix Modeling (MMM) & Budget Allocation Simulator**

> Portfolio Slot `#03` — Built by **Muhamad Fadhli Alfarizi** (Statistics, Universitas Padjadjaran).
> Live target: `https://muhamad-fadhli-alfarizi.github.io/mmm-roi-observatory/`

---

## Executive Overview

Standard marketing dashboards report naive ROAS (`Revenue / Spend`), which ignores organic demand, advertising carryover, diminishing returns, and statistical uncertainty. **Marketing ROI Observatory** pairs an offline, reproducible econometric pipeline (`Python` + `NumPy` + `SciPy`) with a calm, executive-friendly interactive web app (`Three.js` 3D Ad Budget Landscape + automatic 2D Isometric SVG fallback + `Chart.js` + real-time client-side budget optimizer).

- **Tab `01 Summary`** — Plain-English takeaway banner, 4 executive KPIs with `(i)` tooltips, interactive 3D Ad Budget Landscape (`Gold dot` = current budget, `Green ring` = smarter split), *Actual vs. Predicted Weekly Sales* (182w Train / 26w Test divider), and *Where Sales Come From* (Waterfall / Stacked Area toggle + PNG export).
- **Tab `02 Channel Performance`** — *Spend Sweet Spot Curves* (focus channel filter + diminishing returns), *Return per $1 Spent* forest plot with 95% bootstrap confidence intervals & `$1.00` break-even line, and a sortable Channel Scorecard.
- **Tab `03 Budget Simulator`** — Real-time `< 5 ms` budget allocator with *Find Best Budget Split*, *Efficiency Cut (-15%)*, *Growth Push (+25%)*, *Keep Total Budget Same* toggle, individual channel locks, tactile sliders synced live at 60fps with the 3D/2D hills, side-by-side comparison bars, and CSV plan export.
- **Tab `04 Model Trust`** — Business-friendly holdout accuracy summary, plain-English explanations of carryover & saturation, honest observational caveats, and a **collapsible technical accordion** containing out-of-sample metrics vs. an organic-only baseline, truthful p-value diagnostic badges (`Shapiro–Wilk`, `Breusch–Pagan`, `Durbin–Watson`, `Ljung–Box`), fitted parameters & VIF, correlation heatmap, residual plots, and exact formulas.

---

## Latest Pipeline Results (`data/raw/dt_simulated_weekly.csv`)

Meta Robyn's public simulated weekly benchmark (`208 weeks`, `2015-11-23` to `2019-11-11`):

| Metric | Value | Notes |
| :--- | :---: | :--- |
| **Chronological Split** | **182w Train / 26w Test** | Inner chronological tuning (`156w / 26w`); Test untouched until final eval |
| **Train / Test R²** | **0.8945 / 0.9726** | Full MMM (`λ_media = 1.5`) vs. Organic-only Test R² `0.9868` |
| **Train / Test MAPE** | **7.26% / 8.17%** | Organic-only Test MAPE `4.75%` (reported transparently in Tab `04`) |
| **Attributed Media Share** | **18.2%** | Remaining `81.8%` explained by organic baseline & controls |
| **Blended ROI (95% CI)** | **`$4.75` (`$2.47 – $5.95`)** | 500× moving-block residual bootstrap (`block = 4 weeks`, `seed = 42`) |
| **Same-Budget Upside** | **`+19.19%` (`+$90.3K/wk`)** | Steady-state apples-to-apples comparison within `[0.5×, 1.8×]` bounds |

### Truthful Residual Diagnostics (Training Residuals)
- **Shapiro–Wilk (Normality):** `W` reported with exact `p = 0.0000` → **`Caution`** (skewness/holiday spikes).
- **Breusch–Pagan (Constant Variance):** `p = 0.0395` → **`Caution`** (wider error variance in peak weeks).
- **Durbin–Watson (Lag-1 Autocorrelation):** `DW = 1.970` → **`Pass`**.
- **Ljung–Box (10-Week Autocorrelation):** `p = 0.2876` → **`Pass`**.

---

## Repository Structure

```text
mmm-roi-observatory/
├── data/raw/
│   └── dt_simulated_weekly.csv      # Meta Robyn public simulated weekly dataset (208 rows)
├── model/
│   ├── run_mmm_pipeline.py          # Adstock + Hill + Non-Negative Ridge + 500x Bootstrap
│   └── validate_output.py           # Schema, math, CI ordering, FD mROI & honesty assertions
├── docs/                            # Zero-build static GitHub Pages root
│   ├── index.html
│   ├── og-image.svg
│   ├── css/
│   │   ├── tokens.css               # Layout tokens in :root + Dark/Light color themes
│   │   ├── base.css
│   │   └── components.css
│   ├── js/
│   │   ├── app.js
│   │   ├── charts.js
│   │   ├── icons.js
│   │   ├── optimizer.js             # Pure ES module (shared by browser & Node unit tests)
│   │   ├── topography-2d-fallback.js
│   │   ├── topography-3d.js
│   │   └── ui.js
│   └── data/
│       └── mmm_summary.json         # Verified exported model artifact
├── tests/
│   └── test_optimizer.mjs           # Node built-in unit tests (`node --test`)
├── .gitignore
├── LICENSE
└── README.md
```

---

## Reproduce Locally

```bash
# 1. Fit MMM, run 500x block bootstrap, export docs/data/mmm_summary.json
python model/run_mmm_pipeline.py

# 2. Verify schema, math invariants, finite-difference mROI, and truthful badges
python model/validate_output.py

# 3. Run pure JS optimizer unit tests (verifies Python ↔ JS parity)
node --test tests/test_optimizer.mjs

# 4. Serve the static GitHub Pages site locally
python -m http.server 4173 --directory docs
```

Open `http://localhost:4173/` (or add `?fallback2d=1` to inspect the 2D Isometric SVG fallback, or `?embed=1` to inspect the compact portfolio iframe layout).

## Data Provenance & License

- **Dataset:** Meta Robyn open-source simulated weekly benchmark (`dt_simulated_weekly`, `facebookexperimental/Robyn`).
- **Code License:** MIT © 2026 Muhamad Fadhli Alfarizi.
