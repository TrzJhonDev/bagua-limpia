from main import PredictionMode, configured_mode


def test_prediction_is_disabled_by_default(monkeypatch):
    monkeypatch.delenv("PREDICTION_SYSTEM_ENABLED", raising=False)
    monkeypatch.delenv("PREDICTION_MODE", raising=False)

    assert configured_mode() is PredictionMode.DISABLED


def test_technical_switch_overrides_predictive_mode(monkeypatch):
    monkeypatch.setenv("PREDICTION_SYSTEM_ENABLED", "false")
    monkeypatch.setenv("PREDICTION_MODE", "predictive")

    assert configured_mode() is PredictionMode.DISABLED
