# K-334 期限切れの招待の送り直しを頼む口（requestInvitationResend）
SCREEN_API = {
    "invite-accept": [
        ("POST", "/auth/invitations/:token/resend-request", "A03", "invitations", "requestInvitationResend", ["notifications"]),
    ],
}

PERMS = {
    "requestInvitationResend": ("public", "期限切れの招待のリンクを持つ人。招いた人（居なければ管理者）に送り直しを頼む知らせが届く。同じ招待で 1 日 1 回（D-128.63・K-334）", False),
}
