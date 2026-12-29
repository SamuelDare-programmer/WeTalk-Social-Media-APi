import pytest
import pytest_asyncio
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from conftest import extract_token_from_url


@pytest_asyncio.fixture
async def restore_session_beanie(app_instance):
    from app.core.config import settings
    from app.core.db.registry import get_document_models
    from beanie import init_beanie

    app, session_mongo_client = app_instance
    yield
    app.state.mongo_client = session_mongo_client
    await init_beanie(
        database=session_mongo_client[settings.DB_NAME],
        document_models=get_document_models(),
    )


@pytest.fixture
def ws_client(restore_session_beanie):
    from app import app
    from app.messenger.service import manager as messenger_manager
    from app.notification.service import notification_manager

    async def _shutdown_pubsub() -> None:
        for mgr in (messenger_manager, notification_manager):
            task = getattr(mgr, "_pubsub_task", None)
            if task is not None and not task.done():
                task.cancel()
                try:
                    await task
                except BaseException:
                    pass
            mgr._pubsub_task = None
            mgr.active_connections.clear()

    with TestClient(app) as tc:
        try:
            yield tc
        finally:
            tc.portal.call(_shutdown_pubsub)


async def test_conversation_dedup_media_hydration_unread_and_delete(
    client, create_user, upload_test_image
):
    from app.messenger.models import Conversation

    alice = await create_user(username="dm_alice")
    bob = await create_user(username="dm_bob")

    # 1. Deduplicate 1-on-1 conversations via participants_key
    c1 = await client.post(
        "/api/v1/conversations/",
        headers=alice["headers"],
        json={"participant_ids": [bob["id"]]},
    )
    assert c1.status_code == 201, c1.text
    conv_id = c1.json()["_id"]

    c2 = await client.post(
        "/api/v1/conversations/",
        headers=bob["headers"],
        json={"participant_ids": [alice["id"]]},
    )
    assert c2.status_code == 201, c2.text
    assert c2.json()["_id"] == conv_id

    all_convs = await Conversation.find_all().to_list()
    assert len(all_convs) == 1
    assert all_convs[0].participants_key == ":".join(sorted([alice["id"], bob["id"]]))

    # 2. Send message with media hydrates media_url
    uploaded = await upload_test_image(alice["headers"], filename="dm.png")
    msg_resp = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=alice["headers"],
        json={"content": "Check this out", "media_id": uploaded["media_id"]},
    )
    assert msg_resp.status_code == 201, msg_resp.text
    msg_data = msg_resp.json()
    msg_id = msg_data["_id"]
    assert msg_data["media_url"] == uploaded["view_link"]
    assert msg_data["is_me"] is True

    # 3. Unread count increments for recipient and resets on POST /read
    bob_inbox = await client.get("/api/v1/conversations/", headers=bob["headers"])
    assert bob_inbox.status_code == 200
    assert bob_inbox.json()[0]["unread_count"] == 1

    alice_inbox = await client.get("/api/v1/conversations/", headers=alice["headers"])
    assert alice_inbox.status_code == 200
    assert alice_inbox.json()[0]["unread_count"] == 0

    read_resp = await client.post(
        f"/api/v1/conversations/{conv_id}/read",
        headers=bob["headers"],
    )
    assert read_resp.status_code == 200
    assert read_resp.json()["updated_count"] >= 1

    bob_inbox_after = await client.get("/api/v1/conversations/", headers=bob["headers"])
    assert bob_inbox_after.status_code == 200
    assert bob_inbox_after.json()[0]["unread_count"] == 0

    # 4. Non-sender cannot delete message; sender can
    bob_del = await client.delete(
        f"/api/v1/conversations/{conv_id}/messages/{msg_id}",
        headers=bob["headers"],
    )
    assert bob_del.status_code == 403

    alice_del = await client.delete(
        f"/api/v1/conversations/{conv_id}/messages/{msg_id}",
        headers=alice["headers"],
    )
    assert alice_del.status_code == 204
    assert alice_del.content == b""

    history = await client.get(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=alice["headers"],
    )
    assert history.status_code == 200
    assert history.json() == []


def test_websocket_ticket_auth_origin_and_replay_protection(ws_client, mock_external_services):
    email = "ws.user@example.com"
    password = "WsPassword123!"

    signup_resp = ws_client.post(
        "/api/v1/auth/users/signup",
        json={
            "username": "ws_user",
            "email": email,
            "password": password,
            "first_name": "Web",
            "last_name": "Socket",
        },
    )
    assert signup_resp.status_code == 201, signup_resp.text
    verify_link = mock_external_services["send_email"].call_args[0][2]["link"]
    verify_token = extract_token_from_url(verify_link, "/api/v1/auth/users/verify/")

    verify_resp = ws_client.get(
        f"/api/v1/auth/users/verify/{verify_token}",
        follow_redirects=False,
    )
    assert verify_resp.status_code == 307

    login_resp = ws_client.post(
        "/api/v1/auth/users/login",
        data={"username": email, "password": password},
    )
    assert login_resp.status_code == 200, login_resp.text
    headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    def issue_ticket() -> str:
        resp = ws_client.post("/api/v1/auth/users/ws-ticket", headers=headers)
        assert resp.status_code == 200, resp.text
        data = resp.json()
        assert data["expires_in"] == 60
        return data["ticket"]

    # Messenger WS: valid ticket + allowed Origin succeeds
    msg_ticket = issue_ticket()
    with ws_client.websocket_connect(
        f"/api/v1/conversations/ws?ticket={msg_ticket}",
        headers={"origin": "http://localhost:3000"},
    ):
        pass

    # Messenger WS: replayed ticket rejected (1008)
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with ws_client.websocket_connect(
            f"/api/v1/conversations/ws?ticket={msg_ticket}",
            headers={"origin": "http://localhost:3000"},
        ):
            pass
    assert exc_info.value.code == 1008

    # Notifications WS: valid ticket + allowed Origin succeeds
    notif_ticket = issue_ticket()
    with ws_client.websocket_connect(
        f"/api/v1/notifications/ws?ticket={notif_ticket}",
        headers={"origin": "http://localhost:3000"},
    ):
        pass

    # Notifications WS: replayed ticket rejected (1008)
    with pytest.raises(WebSocketDisconnect) as exc_info:
        with ws_client.websocket_connect(
            f"/api/v1/notifications/ws?ticket={notif_ticket}",
            headers={"origin": "http://localhost:3000"},
        ):
            pass
    assert exc_info.value.code == 1008

    # Disallowed Origin rejected on both endpoints (1008)
    for ws_path in ("/api/v1/conversations/ws", "/api/v1/notifications/ws"):
        bad_origin_ticket = issue_ticket()
        with pytest.raises(WebSocketDisconnect) as exc_info:
            with ws_client.websocket_connect(
                f"{ws_path}?ticket={bad_origin_ticket}",
                headers={"origin": "https://evil.example"},
            ):
                pass
        assert exc_info.value.code == 1008
