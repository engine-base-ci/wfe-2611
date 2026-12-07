# K-1517 プランごとの MCP の道具の可否の口 3 本の契約の形の表に足す分（K-325 の断片）。入力と答えの形は screen_api.d/K-1517.py のまま（足す物なし）
REQUIRED_INPUTS = {
    "previewOpsMcpPlanCaps": {'closed'},   # screen_api.d/K-1517.py の REQUIRED_INPUTS と同じ
    "updateOpsMcpPlanCaps": {'version', 'closed', 'reason'},   # screen_api.d/K-1517.py の REQUIRED_INPUTS と同じ
}
NO_REQUIRED_INPUTS = {}
PATH_PATTERNS = {}
VALUE_RANGES = {
    "previewOpsMcpPlanCaps": {'closed': {'type': 'object', 'additionalProperties': False, 'properties': {'free': {'type': 'array', 'maxItems': 12, 'uniqueItems': True, 'items': {'type': 'string', 'enum': ['view', 'create', 'update', 'talk', 'record', 'handover', 'run', 'knowledge', 'conversation', 'self', 'settings_read', 'settings_write']}}, 'team': {'type': 'array', 'maxItems': 12, 'uniqueItems': True, 'items': {'type': 'string', 'enum': ['view', 'create', 'update', 'talk', 'record', 'handover', 'run', 'knowledge', 'conversation', 'self', 'settings_read', 'settings_write']}}, 'business': {'type': 'array', 'maxItems': 12, 'uniqueItems': True, 'items': {'type': 'string', 'enum': ['view', 'create', 'update', 'talk', 'record', 'handover', 'run', 'knowledge', 'conversation', 'self', 'settings_read', 'settings_write']}}}}},   # screen_api.d/K-1517.py の VALUE_RANGES と同じ
    "updateOpsMcpPlanCaps": {'closed': {'type': 'object', 'additionalProperties': False, 'properties': {'free': {'type': 'array', 'maxItems': 12, 'uniqueItems': True, 'items': {'type': 'string', 'enum': ['view', 'create', 'update', 'talk', 'record', 'handover', 'run', 'knowledge', 'conversation', 'self', 'settings_read', 'settings_write']}}, 'team': {'type': 'array', 'maxItems': 12, 'uniqueItems': True, 'items': {'type': 'string', 'enum': ['view', 'create', 'update', 'talk', 'record', 'handover', 'run', 'knowledge', 'conversation', 'self', 'settings_read', 'settings_write']}}, 'business': {'type': 'array', 'maxItems': 12, 'uniqueItems': True, 'items': {'type': 'string', 'enum': ['view', 'create', 'update', 'talk', 'record', 'handover', 'run', 'knowledge', 'conversation', 'self', 'settings_read', 'settings_write']}}}}, 'version': {'minimum': 0}, 'reason': {'minLength': 1, 'maxLength': 500, 'pattern': '\\S'}},   # screen_api.d/K-1517.py の VALUE_RANGES と同じ
}
UNEXPRESSIBLE_422 = {}
AGENT_ANSWERS = {}
