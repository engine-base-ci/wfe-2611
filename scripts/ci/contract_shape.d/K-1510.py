# K-1510 Bridge の 1 往復の確かめの口（askDeviceProbe・reportProbeResult）の契約の形の表に足す分（K-325 の断片）
REQUIRED_INPUTS = {
    "reportProbeResult": {"ok"},   # screen_api.d/K-1510.py の REQUIRED_INPUTS と同じ（ok が無いと parseProbeResult が 422・K1510-API-013）
}
NO_REQUIRED_INPUTS = {
    "askDeviceProbe": "体は空の形（strict）。頼む PC は道の :id で決まる",
}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "reportProbeResult": {"answer": {"maxLength": 40}, "code": {"maxLength": 20}},   # 口が 41 字・21 字を 422（K1510-API-013）。screen_api.d/K-1510.py と同じ
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
