# K-837 知らせの設定の口（updateNotificationSettings・copyNotificationSettings）の契約の形の表に足す分（K-325 の断片）。getNotificationSettings は体を受けない GET
_EVENTS = ["approval_waiting", "mentioned", "handed_over", "clone_stopped", "clone_finished", "ticket_changed", "new_device"]
# 静かにする時間（K-1593・D-192.11）：夜の枠（30 分きざみ・null で使わない）・一日中止める曜日（重ならない）・祝日も
_TIME = {"type": "string", "pattern": "^(?:[01][0-9]|2[0-3]):(?:00|30)$"}
_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
_QUIET = {"type": "object", "additionalProperties": False, "required": ["night", "off_days", "holidays"],
          "properties": {"night": {"type": "object", "nullable": True, "additionalProperties": False, "required": ["start", "end"],
                                   "properties": {"start": dict(_TIME), "end": dict(_TIME)}},
                         "off_days": {"type": "array", "items": {"enum": _DAYS}, "maxItems": 7, "uniqueItems": True},
                         "holidays": {"type": "boolean"}}}
_URGENT = ["approval_due_today", "clone_stopped"]

# apps/api/src/features/F10/me/notify.ts の inputCopy（無ければ 422）
REQUIRED_INPUTS = {
    "copyNotificationSettings": {"from_workspace_id", "to_workspace_ids"},
}
NO_REQUIRED_INPUTS = {
    "updateNotificationSettings": "どの項目も無くてよい（送った項目だけを直す・apps/api/src/features/F10/me/notify.ts）。変える項目が 1 つも無い体は 422（INPUT_RULES の anyOf）。知らない欄は 422（契約の strict）",
}

# apps/api/src/features/F10/me/notify.ts の inputUpdate・inputCopy（05_flow/screen_api.d/K-837.py と同じ）
VALUE_RANGES = {
    "updateNotificationSettings": {
        "events": {"maxItems": 7, "items": {"type": "object", "additionalProperties": False, "required": ["key"],
                                            "properties": {"key": {"enum": _EVENTS}, "bell": {"type": "boolean"}, "mail": {"type": "boolean"}},
                                            "anyOf": [{"required": ["bell"]}, {"required": ["mail"]}]}},
        "urgent_override": {"items": {"enum": _URGENT}},
        "quiet_hours": _QUIET,
        "pause": {"enum": ["1h", "today", "tomorrow_morning", None]},
    },
    "copyNotificationSettings": {
        "to_workspace_ids": {"minItems": 1, "maxItems": 20},
    },
}

UNEXPRESSIBLE_422 = {
    "updateNotificationSettings": ["静かにする時間の夜の枠の始まりと終わりが同じ時刻（K-1593・欄 quiet_hours.night.end）"],
}
