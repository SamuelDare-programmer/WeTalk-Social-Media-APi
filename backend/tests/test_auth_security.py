from urllib.parse import parse_qs, urlparse

from conftest import extract_token_from_url


async def test_health_endpoints(client):
    live = await client.get("/live")
    assert live.status_code == 200
    assert live.json()["status"] == "ok"

    ready = await client.get("/ready")
    assert ready.status_code == 200
    assert ready.json() == {"status": "ok", "checks": {"mongodb": "ok", "redis": "ok"}}

    health = await client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"


async def test_signup_verify_login_password_reset_rotation_logout_and_profile_privacy(
    client, mock_external_services
):
    from app.core.auth.utils import create_url_safe_token

    email = "alice.auth@example.com"
    username = "alice_auth"
    password = "InitialPassword123!"
    new_password = "RotatedPassword456!"

    # 1. Signup
    signup_resp = await client.post(
        "/api/v1/auth/users/signup",
        json={
            "username": username,
            "email": email,
            "password": password,
            "first_name": "Alice",
            "last_name": "Auth",
        },
    )
    assert signup_resp.status_code == 201, signup_resp.text
    assert mock_external_services["send_email"].call_count == 1
    verify_args, verify_kwargs = mock_external_services["send_email"].call_args
    assert verify_kwargs.get("template_name") == "verify_email.html"
    verify_link = verify_args[2]["link"]
    verify_token = extract_token_from_url(verify_link, "/api/v1/auth/users/verify/")

    # 2. Unverified login rejected with 403
    unverified_login = await client.post(
        "/api/v1/auth/users/login",
        data={"username": email, "password": password},
    )
    assert unverified_login.status_code == 403
    assert unverified_login.json()["error_code"] == "email_not_verified"

    # 3. Verify email via redirect endpoint
    verify_resp = await client.get(
        f"/api/v1/auth/users/verify/{verify_token}",
        follow_redirects=False,
    )
    assert verify_resp.status_code == 307
    assert "verified=true" in verify_resp.headers["location"]

    # 4. Login succeeds and returns token pair
    login_resp = await client.post(
        "/api/v1/auth/users/login",
        data={"username": email, "password": password},
    )
    assert login_resp.status_code == 200, login_resp.text
    tokens = login_resp.json()
    assert tokens["token_type"] == "bearer"
    pre_reset_access = tokens["access_token"]
    pre_reset_refresh = tokens["refresh_token"]

    # 5. Tokenless password reset confirm fails validation (422)
    tokenless_resp = await client.post(
        "/api/v1/auth/users/password_reset/confirm",
        json={"email": email, "new_password": new_password},
    )
    assert tokenless_resp.status_code == 422

    # 6. Cross-purpose tokens rejected
    for wrong_token in (
        verify_token,
        create_url_safe_token({"email": email}, purpose="email_verify"),
    ):
        cross_resp = await client.post(
            "/api/v1/auth/users/password_reset/confirm",
            json={"email": email, "token": wrong_token, "new_password": new_password},
        )
        assert cross_resp.status_code in (400, 401)

    # 7. Request password reset and verify redirect uses URL fragment (no query params)
    mock_external_services["send_email"].reset_mock()
    req_reset_resp = await client.post(
        "/api/v1/auth/users/password_reset",
        json={"email": email},
    )
    assert req_reset_resp.status_code == 200
    assert mock_external_services["send_email"].call_count == 1
    reset_args, reset_kwargs = mock_external_services["send_email"].call_args
    assert reset_kwargs.get("template_name") == "password_reset.html"
    reset_token = extract_token_from_url(
        reset_args[2]["reset_link"], "/api/v1/auth/users/password_reset/confirm/"
    )

    reset_redirect = await client.get(
        f"/api/v1/auth/users/password_reset/confirm/{reset_token}",
        follow_redirects=False,
    )
    assert reset_redirect.status_code == 307
    parsed = urlparse(reset_redirect.headers["location"])
    assert parsed.query == ""
    fragment_params = parse_qs(parsed.fragment)
    assert fragment_params.get("email") == [email]
    assert fragment_params.get("token") == [reset_token]

    # 8. Confirm password reset succeeds once, replay fails, and pre-reset token is revoked
    confirm_resp = await client.post(
        "/api/v1/auth/users/password_reset/confirm",
        json={"email": email, "token": reset_token, "new_password": new_password},
    )
    assert confirm_resp.status_code == 200, confirm_resp.text

    replay_reset_resp = await client.post(
        "/api/v1/auth/users/password_reset/confirm",
        json={"email": email, "token": reset_token, "new_password": "AnotherPassword789!"},
    )
    assert replay_reset_resp.status_code == 401

    stale_me_resp = await client.get(
        "/api/v1/auth/users/me",
        headers={"Authorization": f"Bearer {pre_reset_access}"},
    )
    assert stale_me_resp.status_code == 401

    stale_refresh_resp = await client.post(
        "/api/v1/auth/users/refresh-token",
        headers={"Authorization": f"Bearer {pre_reset_refresh}"},
    )
    assert stale_refresh_resp.status_code == 401

    # 9. Login with new password, rotate refresh token, and reject replay of old refresh token
    new_login = await client.post(
        "/api/v1/auth/users/login",
        data={"username": username, "password": new_password},
    )
    assert new_login.status_code == 200, new_login.text
    current_tokens = new_login.json()
    old_refresh = current_tokens["refresh_token"]

    rotate_resp = await client.post(
        "/api/v1/auth/users/refresh-token",
        headers={"Authorization": f"Bearer {old_refresh}"},
    )
    assert rotate_resp.status_code == 200, rotate_resp.text
    assert "no-store" in rotate_resp.headers.get("cache-control", "")
    rotated = rotate_resp.json()
    active_access = rotated["access_token"]
    active_refresh = rotated["refresh_token"]
    assert active_refresh != old_refresh

    replayed_refresh = await client.post(
        "/api/v1/auth/users/refresh-token",
        headers={"Authorization": f"Bearer {old_refresh}"},
    )
    assert replayed_refresh.status_code == 401

    # 10. Public profile requires auth and strips email / secrets
    unauth_profile = await client.get(f"/api/v1/auth/users/{username}")
    assert unauth_profile.status_code == 401

    auth_profile = await client.get(
        f"/api/v1/auth/users/{username}",
        headers={"Authorization": f"Bearer {active_access}"},
    )
    assert auth_profile.status_code == 200
    profile_data = auth_profile.json()
    assert profile_data["username"] == username
    assert "email" not in profile_data
    assert "password_hash" not in profile_data
    assert "token_version" not in profile_data

    # 11. Logout revokes both access and refresh tokens
    logout_resp = await client.post(
        "/api/v1/auth/users/logout",
        headers={"Authorization": f"Bearer {active_access}"},
        json={"refresh_token": active_refresh},
    )
    assert logout_resp.status_code == 200

    post_logout_me = await client.get(
        "/api/v1/auth/users/me",
        headers={"Authorization": f"Bearer {active_access}"},
    )
    assert post_logout_me.status_code == 401

    post_logout_refresh = await client.post(
        "/api/v1/auth/users/refresh-token",
        headers={"Authorization": f"Bearer {active_refresh}"},
    )
    assert post_logout_refresh.status_code == 401
