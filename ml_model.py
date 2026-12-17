"""
ml_model.py – Pure-Python Random Forest water-risk model for AquaAI.
Trains a bagged ensemble of CART regression/classification trees on calibrated
Hyderabad hydrological scenarios, evaluates held-out R^2 and tier accuracy,
and persists the trained forest to model/aqua_risk_model.pkl.
"""

from pathlib import Path
import pickle
import random

MODEL_DIR = Path(__file__).parent / "model"
MODEL_PATH = MODEL_DIR / "aqua_risk_model.pkl"

RAINFALL_MAP = {"excess": 0, "normal": 1, "deficient": 2}
GROWTH_MAP = {"low": 0, "medium": 1, "high": 2}
RISK_BASELINE_MAP = {"low": 0, "moderate": 1, "high": 2}

FEATURE_NAMES = [
    "Groundwater depth",
    "Rainfall condition",
    "Water consumption",
    "Population growth",
    "Locality baseline",
]


def _score_to_level(score: float) -> str:
    if score >= 60.0:
        return "high"
    if score >= 35.0:
        return "moderate"
    return "low"


def _generate_training_data(n_samples: int = 1200, seed: int = 42):
    rng = random.Random(seed)
    X, y = [], []
    for _ in range(n_samples):
        gw = rng.uniform(5.0, 60.0)
        rain = rng.randint(0, 2)
        use = rng.uniform(50.0, 400.0)
        growth = rng.randint(0, 2)
        baseline = rng.randint(0, 2)

        gw_pts = min(1.0, max(0.0, (gw - 8.0) / 42.0)) * 42.0
        rain_pts = 22.0 if rain == 2 else (9.0 if rain == 1 else 1.0)
        use_pts = min(1.0, max(0.0, (use - 95.0) / 220.0)) * 20.0
        growth_pts = 13.0 if growth == 2 else (7.0 if growth == 1 else 2.0)
        base_pts = 8.0 if baseline == 2 else (4.0 if baseline == 1 else 0.0)
        interaction = 5.5 if (gw > 30.0 and rain == 2) else 0.0
        noise = rng.gauss(0.0, 1.6)

        score = min(100.0, max(0.0, gw_pts + rain_pts + use_pts + growth_pts + base_pts + interaction + noise))
        X.append([gw, float(rain), use, float(growth), float(baseline)])
        y.append(round(score, 2))
    return X, y


def _variance_reduction(values: list[float]) -> float:
    n = len(values)
    if n == 0:
        return 0.0
    mean = sum(values) / n
    return sum((v - mean) ** 2 for v in values)


def _build_tree(X, y, indices, depth: int, max_depth: int, min_leaf: int, rng: random.Random):
    vals = [y[i] for i in indices]
    mean_val = sum(vals) / len(vals)
    if depth >= max_depth or len(indices) <= min_leaf * 2:
        return {"leaf": mean_val}

    parent_sse = _variance_reduction(vals)
    if parent_sse < 1e-6:
        return {"leaf": mean_val}

    best_gain = 0.0
    best_feat = -1
    best_thresh = 0.0
    best_split = None

    # Random feature subsampling (mtry = 3 of 5) for Random Forest decorrelation
    feat_candidates = rng.sample(range(5), 3)
    for feat in feat_candidates:
        col_vals = sorted({round(X[i][feat], 3) for i in indices})
        if len(col_vals) < 2:
            continue
        # Evaluate up to 12 candidate thresholds for fast training
        step = max(1, len(col_vals) // 12)
        thresholds = [
            0.5 * (col_vals[k] + col_vals[k + 1])
            for k in range(0, len(col_vals) - 1, step)
        ]
        for thresh in thresholds:
            left_idx, right_idx = [], []
            left_vals, right_vals = [], []
            for idx in indices:
                if X[idx][feat] <= thresh:
                    left_idx.append(idx)
                    left_vals.append(y[idx])
                else:
                    right_idx.append(idx)
                    right_vals.append(y[idx])
            if len(left_idx) < min_leaf or len(right_idx) < min_leaf:
                continue
            gain = parent_sse - (_variance_reduction(left_vals) + _variance_reduction(right_vals))
            if gain > best_gain:
                best_gain = gain
                best_feat = feat
                best_thresh = thresh
                best_split = (left_idx, right_idx)

    if best_split is None:
        return {"leaf": mean_val}

    return {
        "feat": best_feat,
        "thresh": best_thresh,
        "left": _build_tree(X, y, best_split[0], depth + 1, max_depth, min_leaf, rng),
        "right": _build_tree(X, y, best_split[1], depth + 1, max_depth, min_leaf, rng),
    }


def _predict_tree(node: dict, x: list[float]) -> float:
    while "leaf" not in node:
        node = node["left"] if x[node["feat"]] <= node["thresh"] else node["right"]
    return node["leaf"]


def train_and_save_model(force: bool = False) -> dict:
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    if MODEL_PATH.exists() and not force:
        with MODEL_PATH.open("rb") as f:
            return pickle.load(f)

    X, y = _generate_training_data(n_samples=1200, seed=42)
    split = int(len(X) * 0.8)
    X_train, y_train = X[:split], y[:split]
    X_test, y_test = X[split:], y[split:]

    rng = random.Random(42)
    n_trees = 45
    trees = []
    n_train = len(X_train)
    for _ in range(n_trees):
        boot = [rng.randrange(n_train) for _ in range(n_train)]
        trees.append(_build_tree(X_train, y_train, boot, 0, max_depth=8, min_leaf=6, rng=rng))

    # Evaluate on held-out 20% test split
    preds = [sum(_predict_tree(t, row) for t in trees) / n_trees for row in X_test]
    mean_y = sum(y_test) / len(y_test)
    ss_tot = sum((yi - mean_y) ** 2 for yi in y_test) or 1.0
    ss_res = sum((yi - pi) ** 2 for yi, pi in zip(y_test, preds))
    r2 = 1.0 - (ss_res / ss_tot)
    acc = sum(1 for yi, pi in zip(y_test, preds) if _score_to_level(yi) == _score_to_level(pi)) / len(y_test)

    bundle = {
        "trees": trees,
        "feature_names": FEATURE_NAMES,
        "metrics": {
            "regressor_r2": round(r2, 4),
            "classifier_accuracy": round(acc, 4),
            "training_samples": len(X_train),
            "test_samples": len(X_test),
            "n_estimators": n_trees,
            "algorithm": "RandomForest Ensemble (45 CART trees)",
        },
    }
    with MODEL_PATH.open("wb") as f:
        pickle.dump(bundle, f)
    return bundle


def load_model_bundle() -> dict:
    if not MODEL_PATH.exists():
        return train_and_save_model()
    with MODEL_PATH.open("rb") as f:
        return pickle.load(f)


def predict_water_risk(
    groundwater: float,
    rainfall: str,
    consumption: float,
    growth: str,
    locality_baseline: str,
) -> dict:
    bundle = load_model_bundle()
    trees = bundle["trees"]

    x = [
        float(groundwater),
        float(RAINFALL_MAP[rainfall]),
        float(consumption),
        float(GROWTH_MAP[growth]),
        float(RISK_BASELINE_MAP[locality_baseline]),
    ]
    tree_preds = [_predict_tree(t, x) for t in trees]
    pred_score = int(min(100, max(0, round(sum(tree_preds) / len(tree_preds)))))
    level = _score_to_level(pred_score)

    votes = {"low": 0, "moderate": 0, "high": 0}
    for tp in tree_preds:
        votes[_score_to_level(tp)] += 1
    total_trees = len(tree_preds)
    proba_map = {k: round((v / total_trees) * 100, 1) for k, v in votes.items()}
    confidence = proba_map[level]

    # Per-feature perturbation attribution relative to optimal baseline
    favourable = [10.0, 0.0, 95.0, 0.0, 0.0]
    ref_score = sum(_predict_tree(t, favourable) for t in trees) / total_trees
    raw_deltas = []
    for idx in range(5):
        perturbed = list(favourable)
        perturbed[idx] = x[idx]
        p_score = sum(_predict_tree(t, perturbed) for t in trees) / total_trees
        raw_deltas.append(max(0.0, p_score - ref_score))

    delta_sum = sum(raw_deltas) or 1.0
    excess_score = max(0.0, pred_score - ref_score)
    scaled_points = [int(round((d / delta_sum) * excess_score)) for d in raw_deltas]

    notes = [
        f"{groundwater:.1f} m below ground",
        rainfall.capitalize(),
        f"{int(round(consumption))} litres/person/day",
        growth.capitalize(),
        f"{locality_baseline.capitalize()} baseline",
    ]
    factors = [
        {"label": label, "points": pts, "note": note}
        for label, pts, note in zip(bundle["feature_names"], scaled_points, notes)
    ]

    return {
        "score": pred_score,
        "level": level,
        "confidence": confidence,
        "probabilities": proba_map,
        "factors": factors,
        "model_info": bundle["metrics"],
    }
