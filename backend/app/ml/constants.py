"""Shared constants for the ML pipeline (names, mappings, horizon)."""

SENSORS = ["volt", "rotate", "pressure", "vibration"]
ERROR_CODES = ["error1", "error2", "error3", "error4", "error5"]
COMPONENTS = ["comp1", "comp2", "comp3", "comp4"]
MODELS = ["model1", "model2", "model3", "model4"]

# Class order used by the multiclass model. Index 0 = no failure.
CLASSES = ["none"] + COMPONENTS

HORIZON_HOURS = 24

# Dataset component -> real part. Confirmed in EDA (24 h before failure vs fleet mean):
# comp1 volt +12 %, comp2 rotate -17 %, comp3 pressure +24 %, comp4 vibration +25 %.
COMPONENT_NAMES = {
    "comp1": "Motor winding / electrical supply",
    "comp2": "Rotor / coupling",
    "comp3": "Pump impeller / mechanical seal",
    "comp4": "Bearings",
}
COMPONENT_SIGNAL = {"comp1": "volt", "comp2": "rotate", "comp3": "pressure", "comp4": "vibration"}

SENSOR_LABELS = {
    "volt": "Voltage",
    "rotate": "Rotation speed",
    "pressure": "Pressure",
    "vibration": "Vibration",
}
