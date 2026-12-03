#!/usr/bin/env bash
set -euo pipefail

# =============================================================================
# Connecticut Real Estate Statistical Analytics Dashboard (2001-2024)
# macOS Launcher Script (Intel & Apple Silicon)
#
# Usage:
#   bash start_dashboard.sh
#   (or after chmod +x start_dashboard.sh: ./start_dashboard.sh)
#
# Optional overrides:
#   CONDA_ENV_NAME=my_env PORT=8001 bash start_dashboard.sh
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Include common Homebrew / macOS binary paths
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

CONDA_ENV_NAME="${CONDA_ENV_NAME:-realestate_stats}"
PORT="${PORT:-8000}"

echo "========================================================================"
echo " Connecticut Real Estate Statistical Analytics Dashboard (2001-2024)"
echo " macOS Launcher"
echo "========================================================================"
echo ""

# -----------------------------------------------------------------------------
# 1. Locate and initialize Conda
# -----------------------------------------------------------------------------
load_conda() {
    if command -v conda >/dev/null 2>&1; then
        local conda_base
        conda_base="$(conda info --base)"
        # shellcheck disable=SC1091
        set +u
        source "$conda_base/etc/profile.d/conda.sh"
        set -u
        return 0
    fi

    local candidates=(
        "$HOME/miniforge3/etc/profile.d/conda.sh"
        "$HOME/miniconda3/etc/profile.d/conda.sh"
        "$HOME/anaconda3/etc/profile.d/conda.sh"
        "$HOME/opt/miniforge3/etc/profile.d/conda.sh"
        "$HOME/opt/miniconda3/etc/profile.d/conda.sh"
        "$HOME/opt/anaconda3/etc/profile.d/conda.sh"
        "/opt/homebrew/Caskroom/miniforge/base/etc/profile.d/conda.sh"
        "/opt/homebrew/Caskroom/miniconda/base/etc/profile.d/conda.sh"
        "/opt/homebrew/Caskroom/anaconda/base/etc/profile.d/conda.sh"
        "/opt/anaconda3/etc/profile.d/conda.sh"
        "/usr/local/anaconda3/etc/profile.d/conda.sh"
        "/usr/local/miniconda3/etc/profile.d/conda.sh"
    )

    for candidate in "${candidates[@]}"; do
        if [ -f "$candidate" ]; then
            # shellcheck disable=SC1090
            set +u
            source "$candidate"
            set -u
            return 0
        fi
    done

    return 1
}

if load_conda; then
    if ! conda env list | awk '{print $1}' | grep -qx "$CONDA_ENV_NAME"; then
        echo "[INFO] Conda environment '$CONDA_ENV_NAME' not found. Creating with Python 3.11..."
        conda create -n "$CONDA_ENV_NAME" python=3.11 -y
    fi

    echo "[INFO] Activating Conda environment '$CONDA_ENV_NAME'..."
    set +u
    conda activate "$CONDA_ENV_NAME"
    set -u
    PYTHON_BIN="$(command -v python)"
else
    echo "[WARN] Conda was not found in standard macOS paths."
    if command -v python3 >/dev/null 2>&1 && python3 -c "import fastapi, uvicorn, duckdb" >/dev/null 2>&1; then
        echo "[INFO] Falling back to active python3: $(command -v python3)"
        PYTHON_BIN="$(command -v python3)"
    else
        echo "[ERROR] Please install Miniconda/Miniforge (e.g. 'brew install --cask miniconda')"
        echo "        or activate a Python 3.11 environment with requirements.txt installed."
        exit 1
    fi
fi

# -----------------------------------------------------------------------------
# 2. Verify Python packages (install from requirements.txt if missing)
# -----------------------------------------------------------------------------
if ! "$PYTHON_BIN" -c "import fastapi, uvicorn, pydantic, duckdb, pyarrow, pandas, numpy, scipy, statsmodels, sklearn" >/dev/null 2>&1; then
    echo "[INFO] Installing Python dependencies from requirements.txt ..."
    "$PYTHON_BIN" -m pip install -r requirements.txt
fi

# -----------------------------------------------------------------------------
# 3. Build React frontend if frontend/dist is missing
# -----------------------------------------------------------------------------
if [ ! -f "frontend/dist/index.html" ]; then
    echo "[INFO] Built frontend not found at frontend/dist/. Building React UI..."
    if ! command -v npm >/dev/null 2>&1; then
        echo "[ERROR] Node.js / npm is required to build the frontend UI."
        echo "        Install via Homebrew: brew install node"
        echo "        Or download from: https://nodejs.org/"
        exit 1
    fi
    (
        cd frontend
        if [ ! -d "node_modules" ]; then
            npm install
        fi
        npm run build
    )
fi

# -----------------------------------------------------------------------------
# 4. Run one-time ETL if data/real_estate_clean.parquet is missing
# -----------------------------------------------------------------------------
if [ ! -f "data/real_estate_clean.parquet" ]; then
    if [ ! -f "Real_Estate_Sales_2001-2024_GL.csv" ]; then
        echo "[ERROR] Neither data/real_estate_clean.parquet nor Real_Estate_Sales_2001-2024_GL.csv was found."
        echo "        Place Real_Estate_Sales_2001-2024_GL.csv in the project root folder and re-run."
        exit 1
    fi
    echo "[INFO] Running one-time ETL to generate data/real_estate_clean.parquet ..."
    "$PYTHON_BIN" backend/etl.py
fi

# -----------------------------------------------------------------------------
# 5. Launch FastAPI + Statistical Engine and open browser
# -----------------------------------------------------------------------------
URL="http://127.0.0.1:${PORT}"
echo ""
echo "[INFO] Starting FastAPI + Statistical Engine on ${URL} ..."
echo "[INFO] Press Ctrl+C to stop the server."
echo ""

(
    for _ in $(seq 1 40); do
        if curl -sf "${URL}/api/health" >/dev/null 2>&1; then
            if command -v open >/dev/null 2>&1; then
                open "${URL}"
            fi
            exit 0
        fi
        sleep 0.5
    done
) &

exec "$PYTHON_BIN" -m uvicorn backend.app.main:app --host 127.0.0.1 --port "$PORT"
