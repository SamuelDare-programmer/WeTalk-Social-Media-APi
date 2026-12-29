async def test_medialist_requires_admin(client, create_user):
    regular = await create_user(username="regular_user", role="user")
    admin = await create_user(username="admin_user", role="admin")

    user_resp = await client.get("/api/v1/posts/medialist", headers=regular["headers"])
    assert user_resp.status_code == 403

    admin_resp = await client.get("/api/v1/posts/medialist", headers=admin["headers"])
    assert admin_resp.status_code == 200
    assert isinstance(admin_resp.json(), list)


async def test_private_posts_visibility_and_follow_request_flow(client, create_user):
    owner = await create_user(username="private_owner", is_private=True)
    viewer = await create_user(username="public_viewer")

    create_post_resp = await client.post(
        "/api/v1/posts/",
        headers=owner["headers"],
        json={"caption": "Secret diary #privatetag", "media_ids": []},
    )
    assert create_post_resp.status_code == 201, create_post_resp.text
    post_id = create_post_resp.json()["_id"]

    # Non-follower cannot see private posts anywhere
    assert (
        await client.get(f"/api/v1/posts/user/{owner['id']}", headers=viewer["headers"])
    ).status_code == 403
    assert (
        await client.get(f"/api/v1/posts/{post_id}", headers=viewer["headers"])
    ).status_code == 404

    all_posts_resp = await client.get("/api/v1/posts/", headers=viewer["headers"])
    assert all_posts_resp.status_code == 200
    assert all(p["_id"] != post_id for p in all_posts_resp.json())

    explore_resp = await client.get("/api/v1/discovery/explore", headers=viewer["headers"])
    assert explore_resp.status_code == 200
    assert all(p["_id"] != post_id for p in explore_resp.json())

    tag_resp = await client.get("/api/v1/discovery/tags/privatetag", headers=viewer["headers"])
    assert tag_resp.status_code == 200
    assert all(p["_id"] != post_id for p in tag_resp.json())

    # /discovery/search only searches user|tag|place and never leaks post content
    search_resp = await client.get(
        "/api/v1/discovery/search",
        params={"q": "privatetag", "type": "tag"},
        headers=viewer["headers"],
    )
    assert search_resp.status_code == 200
    assert all("caption" not in item for item in search_resp.json())

    # Follow request -> pending list (flat items[]) -> accept -> access granted
    follow_resp = await client.post(
        f"/api/v1/users/{owner['id']}/follow",
        headers=viewer["headers"],
    )
    assert follow_resp.status_code == 200
    assert follow_resp.json()["relationship_status"] == "pending"

    pending_resp = await client.get(
        "/api/v1/users/requests/pending",
        headers=owner["headers"],
    )
    assert pending_resp.status_code == 200
    pending_items = pending_resp.json()["items"]
    assert len(pending_items) == 1
    assert pending_items[0]["id"] == viewer["id"]
    assert pending_items[0]["username"] == viewer["username"]

    accept_resp = await client.post(
        f"/api/v1/users/requests/{viewer['id']}/action",
        headers=owner["headers"],
        json={"action": "accept"},
    )
    assert accept_resp.status_code == 200
    assert accept_resp.json()["relationship_status"] == "active"

    # Accepted follower can now see private posts
    assert (
        await client.get(f"/api/v1/posts/user/{owner['id']}", headers=viewer["headers"])
    ).status_code == 200
    assert (
        await client.get(f"/api/v1/posts/{post_id}", headers=viewer["headers"])
    ).status_code == 200

    # Unfollow revokes access immediately
    unfollow_resp = await client.delete(
        f"/api/v1/users/{owner['id']}/follow",
        headers=viewer["headers"],
    )
    assert unfollow_resp.status_code == 200
    assert (
        await client.get(f"/api/v1/posts/user/{owner['id']}", headers=viewer["headers"])
    ).status_code == 403
    assert (
        await client.get(f"/api/v1/posts/{post_id}", headers=viewer["headers"])
    ).status_code == 404


async def test_bidirectional_block(client, create_user):
    alice = await create_user(username="block_alice")
    bob = await create_user(username="block_bob")

    bob_post_resp = await client.post(
        "/api/v1/posts/",
        headers=bob["headers"],
        json={"caption": "Bob public post", "media_ids": []},
    )
    assert bob_post_resp.status_code == 201
    bob_post_id = bob_post_resp.json()["_id"]

    # Alice blocks Bob
    block_resp = await client.post(
        f"/api/v1/users/{bob['id']}/block",
        headers=alice["headers"],
    )
    assert block_resp.status_code == 200

    blocked_list = await client.get("/api/v1/users/blocked", headers=alice["headers"])
    assert blocked_list.status_code == 200
    assert [item["id"] for item in blocked_list.json()["items"]] == [bob["id"]]

    # Profile hidden both ways
    assert (
        await client.get(f"/api/v1/users/{bob['id']}", headers=alice["headers"])
    ).status_code == 404
    assert (
        await client.get(f"/api/v1/users/{alice['id']}", headers=bob["headers"])
    ).status_code == 404
    assert (
        await client.get(f"/api/v1/auth/users/{bob['username']}", headers=alice["headers"])
    ).status_code == 404
    assert (
        await client.get(f"/api/v1/auth/users/{alice['username']}", headers=bob["headers"])
    ).status_code == 404

    # Posts hidden both ways
    assert (
        await client.get(f"/api/v1/posts/user/{bob['id']}", headers=alice["headers"])
    ).status_code == 404
    assert (
        await client.get(f"/api/v1/posts/{bob_post_id}", headers=alice["headers"])
    ).status_code == 404

    # User search excludes blocked users both ways
    search_bob = await client.get(
        "/api/v1/discovery/search",
        params={"q": bob["username"], "type": "user"},
        headers=alice["headers"],
    )
    assert search_bob.status_code == 200
    assert all(item["_id"] != bob["id"] for item in search_bob.json())

    search_alice = await client.get(
        "/api/v1/discovery/search",
        params={"q": alice["username"], "type": "user"},
        headers=bob["headers"],
    )
    assert search_alice.status_code == 200
    assert all(item["_id"] != alice["id"] for item in search_alice.json())

    # DM creation blocked both ways
    assert (
        await client.post(
            "/api/v1/conversations/",
            headers=alice["headers"],
            json={"participant_ids": [bob["id"]]},
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/conversations/",
            headers=bob["headers"],
            json={"participant_ids": [alice["id"]]},
        )
    ).status_code == 403

    # Unblock restores access
    unblock_resp = await client.delete(
        f"/api/v1/users/{bob['id']}/block",
        headers=alice["headers"],
    )
    assert unblock_resp.status_code == 200
    blocked_after = await client.get("/api/v1/users/blocked", headers=alice["headers"])
    assert blocked_after.status_code == 200
    assert blocked_after.json()["items"] == []
    assert (
        await client.get(f"/api/v1/users/{bob['id']}", headers=alice["headers"])
    ).status_code == 200


async def test_media_ownership_idor_across_post_story_and_dm(
    client, create_user, upload_test_image
):
    alice = await create_user(username="media_owner_alice")
    bob = await create_user(username="media_attacker_bob")
    charlie = await create_user(username="media_peer_charlie")

    uploaded = await upload_test_image(alice["headers"])
    alice_media_id = uploaded["media_id"]

    # Bob cannot attach Alice's media to a post
    post_resp = await client.post(
        "/api/v1/posts/",
        headers=bob["headers"],
        json={"caption": "Stolen media", "media_ids": [alice_media_id]},
    )
    assert post_resp.status_code == 403

    # Bob cannot attach Alice's media to a story
    story_resp = await client.post(
        "/api/v1/stories/",
        headers=bob["headers"],
        json={"media_id": alice_media_id, "caption": "Stolen story"},
    )
    assert story_resp.status_code == 403

    # Bob cannot attach Alice's media to a DM
    conv_resp = await client.post(
        "/api/v1/conversations/",
        headers=bob["headers"],
        json={"participant_ids": [charlie["id"]]},
    )
    assert conv_resp.status_code == 201
    conv_id = conv_resp.json()["_id"]

    msg_resp = await client.post(
        f"/api/v1/conversations/{conv_id}/messages",
        headers=bob["headers"],
        json={"content": "Stolen attachment", "media_id": alice_media_id},
    )
    assert msg_resp.status_code == 403
